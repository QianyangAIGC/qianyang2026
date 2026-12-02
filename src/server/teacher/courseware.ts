import "server-only";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";
import {
  coursewareDocumentSchema,
  type CoursewareDocument,
} from "@/features/courseware/types";
import { normalizeDocumentCoordinates } from "@/features/courseware/coordinates";

export async function getCourseware(actorId: string, id: string) {
  const db = serviceClient();
  const { data: c } = await db
    .from("courseware")
    .select(
      "id,title,theme_json,current_version,lesson_id,owner_teacher_id,lessons(title)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!c || c.owner_teacher_id !== actorId)
    throw new AppError("FORBIDDEN", 403, "无权访问该课件");
  const { data: slides, error } = await db
    .from("slides")
    .select(
      "id,sort_order,background_json,notes,slide_elements(id,type,content_json,style_json,position_json,z_index)",
    )
    .eq("courseware_id", id)
    .order("sort_order");
  if (error) throw new AppError("COURSEWARE_LOAD_FAILED", 500, "课件加载失败");
  const lessonRelation = c.lessons as unknown as
    { title?: string } | { title?: string }[] | null;
  const lessonTitle = Array.isArray(lessonRelation)
    ? (lessonRelation[0]?.title ?? "")
    : (lessonRelation?.title ?? "");
  const document = normalizeDocumentCoordinates({
    title: c.title,
    theme: c.theme_json as CoursewareDocument["theme"],
    slides: (slides ?? []).map((s) => ({
      id: s.id,
      sortOrder: s.sort_order,
      background: s.background_json,
      notes: s.notes ?? "",
      elements: (s.slide_elements ?? []).map((e) => ({
        id: e.id,
        type: e.type,
        content: e.content_json,
        style: e.style_json,
        position: e.position_json,
        zIndex: e.z_index,
      })),
    })),
  } as CoursewareDocument);
  await signDocumentImages(document);
  return {
    courseware: {
      id: c.id,
      lessonId: c.lesson_id,
      lessonTitle,
      version: c.current_version,
      document,
    },
  };
}

export async function signDocumentImages(document: CoursewareDocument) {
  const db = serviceClient();
  const images = document.slides.flatMap((slide) =>
    slide.elements.filter(
      (element) =>
        element.type === "image" && typeof element.content.storagePath === "string",
    ),
  );
  await Promise.all(
    images.map(async (element) => {
      const path = String(element.content.storagePath);
      const { data, error } = await db.storage
        .from("courseware-assets")
        .createSignedUrl(path, 60 * 60);
      element.content.url = error ? "" : data.signedUrl;
    }),
  );
  return document;
}

function stripTransientAssetUrls(document: CoursewareDocument) {
  const stored = structuredClone(document);
  for (const slide of stored.slides) {
    for (const element of slide.elements) {
      if (element.type === "image" && element.content.storagePath)
        element.content.url = "";
    }
  }
  return stored;
}

export async function updateLessonTitle(
  actorId: string,
  lessonId: string,
  title: string,
) {
  const { data, error } = await serviceClient()
    .from("lessons")
    .update({ title })
    .eq("id", lessonId)
    .eq("owner_teacher_id", actorId)
    .select("id,title")
    .maybeSingle();
  if (error)
    throw new AppError("LESSON_UPDATE_FAILED", 400, "课次标题保存失败");
  if (!data) throw new AppError("FORBIDDEN", 403, "无权修改该课次");
  return data;
}

export async function saveCourseware(
  actorId: string,
  id: string,
  expectedVersion: number,
  input: unknown,
) {
  const document = stripTransientAssetUrls(coursewareDocumentSchema.parse(input));
  const { data, error } = await serviceClient().rpc(
    "save_courseware_document",
    {
      target_courseware_id: id,
      expected_version: expectedVersion,
      document,
      actor_id: actorId,
    },
  );
  if (error?.code === "40001" || error?.message.includes("version_conflict"))
    throw new AppError(
      "VERSION_CONFLICT",
      409,
      "课件已在其他窗口更新，请刷新后合并修改",
    );
  if (error) throw new AppError("COURSEWARE_SAVE_FAILED", 400, "课件保存失败");
  return { version: data as number };
}

export function makeDefaultDocument(title: string): CoursewareDocument {
  return {
    title,
    canvas: { width: 1600, height: 900, coordinateSpace: "logical" },
    theme: {
      primaryColor: "#dc2626",
      backgroundColor: "#ffffff",
      fontFamily: "system-ui",
      canvasCoordinateSpace: "logical",
    },
    slides: [
      {
        id: crypto.randomUUID(),
        sortOrder: 0,
        background: {},
        notes: "",
        elements: [
          {
            id: crypto.randomUUID(),
            type: "text",
            content: { text: title },
            style: { fontSize: 48, fontWeight: 700 },
            position: { x: 160, y: 270, width: 1280, height: 180 },
            zIndex: 1,
          },
        ],
      },
    ],
  };
}
