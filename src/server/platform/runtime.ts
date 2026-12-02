import "server-only";
import { z } from "zod";
import { VerificationError } from "@/lib/verification-error";

// Only explicit application configuration is used. No guessed COZE_* mappings.
export type RuntimeEnvironment = Readonly<Record<string, string | undefined>>;

export function runtimeConfig(env: RuntimeEnvironment = process.env) {
  const result = z.object({
    STUDIO_APP_ENV: z.enum(["local", "test", "staging", "production"]).default("production"),
    STUDIO_PLATFORM: z.enum(["generic", "coze"]).default("generic"),
    STUDIO_ENABLE_PROBES: z.enum(["true", "false"]).default("false"),
  }).safeParse(env);
  if (!result.success) throw new VerificationError("INVALID_RUNTIME_CONFIGURATION", 503);
  return {
    environment: result.data.STUDIO_APP_ENV,
    platform: result.data.STUDIO_PLATFORM,
    probesEnabled: result.data.STUDIO_ENABLE_PROBES === "true",
  };
}
