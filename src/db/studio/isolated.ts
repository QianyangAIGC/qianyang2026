import "server-only";
import { runtimeConfig } from "@/server/platform/runtime";

export function isolatedDatabaseUrl(key: "STUDIO_SEED_DATABASE_URL" | "STUDIO_TEST_DATABASE_URL") {
  const runtime = runtimeConfig();
  const value = process.env[key];
  if (!value || runtime.platform !== "generic") throw new Error("ISOLATED_DATABASE_REQUIRED");
  const url = new URL(value);
  const local = runtime.environment === "local" || runtime.environment === "test";
  const expected = key === "STUDIO_TEST_DATABASE_URL" ? /^\/studio_test(?:_[a-z0-9_]+)?$/ : /^\/studio_(dev|test)(?:_[a-z0-9_]+)?$/;
  if (!local || (key === "STUDIO_TEST_DATABASE_URL" && runtime.environment !== "test") ||
      !["postgres:", "postgresql:"].includes(url.protocol) || !expected.test(url.pathname)) {
    throw new Error("ISOLATED_DATABASE_REQUIRED");
  }
  return value;
}
