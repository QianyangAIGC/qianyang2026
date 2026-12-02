import "server-only";
import { Pool } from "pg";
import { z } from "zod";
import { VerificationError } from "@/lib/verification-error";
import { runtimeConfig, type RuntimeEnvironment } from "@/server/platform/runtime";

export function databaseOptions(env: RuntimeEnvironment = process.env) {
  const parsed = z.object({
    STUDIO_DATABASE_URL: z.url().refine((value) => ["postgres:", "postgresql:"].includes(new URL(value).protocol)),
    STUDIO_DATABASE_SSL: z.enum(["disable", "verify-full"]).default("verify-full"),
    STUDIO_DATABASE_CA: z.string().optional(),
  }).safeParse(env);
  if (!parsed.success) throw new VerificationError("DATABASE_NOT_CONFIGURED", 503);
  const config = parsed.data;
  const url = new URL(config.STUDIO_DATABASE_URL);
  // pg may replace explicit SSL settings with connection-string parameters.
  if (["sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"].some((key) => url.searchParams.has(key))) {
    throw new VerificationError("DATABASE_SSL_OPTIONS_CONFLICT", 503);
  }
  const local = ["local", "test"].includes(runtimeConfig(env).environment);
  if (config.STUDIO_DATABASE_SSL === "disable" && !local) {
    throw new VerificationError("DATABASE_TLS_REQUIRED", 503);
  }
  return {
    connectionString: config.STUDIO_DATABASE_URL,
    ssl: config.STUDIO_DATABASE_SSL === "disable" ? false as const : {
      rejectUnauthorized: true,
      ...(config.STUDIO_DATABASE_CA ? { ca: config.STUDIO_DATABASE_CA.replace(/\\n/g, "\n") } : {}),
    },
    max: 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    statement_timeout: 5000,
    query_timeout: 6000,
    application_name: "studio-verification",
  };
}

const state = globalThis as typeof globalThis & { studioVerificationPool?: Pool };
export function getVerificationPool() {
  if (!state.studioVerificationPool) {
    const pool = new Pool(databaseOptions());
    // Idle client errors must not crash the server or print connection details.
    pool.on("error", () => console.error("STUDIO_DATABASE_IDLE_ERROR"));
    state.studioVerificationPool = pool;
  }
  return state.studioVerificationPool;
}

export async function closeVerificationPool() {
  const pool = state.studioVerificationPool;
  state.studioVerificationPool = undefined;
  if (pool) await pool.end();
}
