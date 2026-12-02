import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const sourcePath = resolve(".local", "coze-db-details.json");
const source = await readFile(sourcePath);
const sourceText =
  source[0] === 0xff && source[1] === 0xfe
    ? source.subarray(2).toString("utf16le")
    : source.toString("utf8").replace(/^\uFEFF/, "");
const details = JSON.parse(sourceText);
for (const key of ["database_id", "supabase_url", "service_role_key"]) {
  if (!details[key]) throw new Error(`Coze数据库详情缺少必要字段：${key}`);
}
const pepper = randomBytes(48).toString("base64url");
const env = [
  `NEXT_PUBLIC_SUPABASE_URL=${details.supabase_url}`,
  `SUPABASE_SERVICE_ROLE_KEY=${details.service_role_key}`,
  `SESSION_PEPPER=${pepper}`,
  "INTERNAL_AUTH_EMAIL_DOMAIN=auth.invalid",
  "ACCEPTANCE_DATABASE_ENV=coze-dev-isolated",
  `ACCEPTANCE_DATABASE_ID=${details.database_id}`,
  "",
].join("\n");
await writeFile(resolve(".env.local"), env, { encoding: "utf8", mode: 0o600 });
await writeFile(
  resolve(".local", "environment-summary.json"),
  JSON.stringify(
    {
      databaseId: details.database_id,
      databaseEnv: details.database_env,
      status: details.status,
      supabaseHost: new URL(details.supabase_url).host,
      configuredAt: new Date().toISOString(),
    },
    null,
    2,
  ),
  { encoding: "utf8", mode: 0o600 },
);
console.log("独立Coze开发数据库环境已写入Git忽略的.env.local。未输出任何密钥。");
