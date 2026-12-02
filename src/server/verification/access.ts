import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { runtimeConfig, type RuntimeEnvironment } from "@/server/platform/runtime";
import { VerificationError } from "@/lib/verification-error";

export function verificationEnabled(env: RuntimeEnvironment = process.env) {
  const config = runtimeConfig(env);
  return config.probesEnabled && config.environment !== "production";
}

export function requireVerificationAccess(request: Request, env: RuntimeEnvironment = process.env) {
  if (!verificationEnabled(env)) {
    throw new VerificationError("NOT_FOUND", 404);
  }
  const secret = env.STUDIO_PROBE_TOKEN;
  if (!secret || secret.length < 32) throw new VerificationError("PROBE_NOT_CONFIGURED", 503);
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization.length > 512 || !authorization.startsWith("Bearer ")) {
    throw new VerificationError("UNAUTHORIZED", 401);
  }
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(hash(secret), hash(authorization.slice(7)))) {
    throw new VerificationError("UNAUTHORIZED", 401);
  }
  return runtimeConfig(env);
}

export function requireIsolatedServices(env: RuntimeEnvironment = process.env) {
  const config = runtimeConfig(env);
  if (config.environment === "production") throw new VerificationError("ISOLATED_ENVIRONMENT_REQUIRED", 403);
}
