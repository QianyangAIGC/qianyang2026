import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { interactiveDemos, labGenerationDays } from "@/db/studio/schema";
import { AppError } from "@/server/errors";
import { capabilitySlug } from "@/features/capabilities/contracts";

type QuotaDb = Pick<StudioDatabase, "insert">;
type LabProvider = { generate(brief: string, signal: AbortSignal): Promise<string> };
const environment = z.object({
  STUDIO_LAB_OPENAI_API_KEY: z.string().trim().min(20),
  STUDIO_LAB_OPENAI_MODEL: z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/),
  STUDIO_LAB_ORIGIN: z.url().refine((value) => {
    try {
      const url = new URL(value);
      return url.origin === value && (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
    } catch { return false; }
  }),
  STUDIO_LAB_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(5),
});

export function isLiveLabConfigured() {
  return environment.safeParse(process.env).success;
}

export async function reserveLabGeneration(db: QuotaDb, day: string, limit: number) {
  const [slot] = await db.insert(labGenerationDays).values({ day, attempts: 1 }).onConflictDoUpdate({
    target: labGenerationDays.day, set: { attempts: sql`${labGenerationDays.attempts} + 1` },
    setWhere: lt(labGenerationDays.attempts, limit),
  }).returning({ attempts: labGenerationDays.attempts });
  return slot?.attempts ?? null;
}

const output = z.object({
  status: z.enum(["completed", "incomplete"]),
  output: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

export function openAILabProvider(key: string, model: string, send = fetch): LabProvider {
  return {
    async generate(brief, signal) {
      const response = await send("https://api.openai.com/v1/responses", {
        method: "POST", redirect: "error", signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, input: brief, max_output_tokens: 512, store: false,
          instructions: "你在企业影视工作室的技术体验中提供镜头构思。根据用户提供的公开项目简报，用简体中文给出三条带景别、运动和光线的简短镜头建议。无需工具或外部信息。不要宣称已制作、渲染或交付任何内容。",
        }),
      });
      if (!response.ok) throw new Error("LAB_PROVIDER_ERROR");
      const data = output.parse(await response.json());
      const text = data.output.filter((entry) => entry.type === "message")
        .flatMap((entry) => entry.content ?? []).filter((part) => part.type === "output_text")
        .map((part) => part.text ?? "").join("\n").trim();
      if (!text) throw new Error("LAB_EMPTY_OUTPUT");
      return text.slice(0, 4000);
    },
  };
}

export async function generateLabConcept(request: Request, slug: string, raw: unknown) {
  const config = environment.safeParse(process.env);
  const { brief } = z.strictObject({ brief: z.string().trim().min(12).max(500) }).parse(raw);
  if (!config.success) throw new AppError("LAB_NOT_CONFIGURED", 503, "实时 AI 体验暂未开放。");
  if (request.headers.get("origin") !== config.data.STUDIO_LAB_ORIGIN) throw new AppError("INVALID_ORIGIN", 403, "请从官网互动体验页提交。");
  const now = new Date();
  await getStudioDatabase().transaction(async (tx) => {
    const [demo] = await tx.select({ id: interactiveDemos.id }).from(interactiveDemos).where(and(
      eq(interactiveDemos.slug, capabilitySlug.parse(slug)), eq(interactiveDemos.demoKey, "live_ai"),
      eq(interactiveDemos.status, "published"), eq(interactiveDemos.publicAuthorized, true), isNull(interactiveDemos.deletedAt),
    )).for("share");
    if (!demo) throw new AppError("DEMO_NOT_FOUND", 404, "该体验当前不可用。");
    const reserved = await reserveLabGeneration(tx, now.toISOString().slice(0, 10), config.data.STUDIO_LAB_DAILY_LIMIT);
    if (reserved === null) throw new AppError("LAB_DAILY_LIMIT", 429, "今日实时生成额度已用完。");
  });
  try {
    const provider = openAILabProvider(config.data.STUDIO_LAB_OPENAI_API_KEY, config.data.STUDIO_LAB_OPENAI_MODEL);
    return { text: await provider.generate(brief, AbortSignal.any([request.signal, AbortSignal.timeout(20_000)])) };
  } catch {
    throw new AppError("LAB_PROVIDER_UNAVAILABLE", 502, "生成服务暂不可用，请稍后重试。");
  }
}
