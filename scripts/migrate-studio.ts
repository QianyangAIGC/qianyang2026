import { loadEnvConfig } from "@next/env";
import { migrateStudio } from "../src/db/studio/migrate";

async function main() {
  loadEnvConfig(process.cwd());
  const url = process.env.STUDIO_MIGRATION_DATABASE_URL;
  if (!url || !process.env.STUDIO_APP_ENV) {
    console.error("Studio migration needs explicit STUDIO_MIGRATION_DATABASE_URL and STUDIO_APP_ENV.");
    process.exitCode = 1;
    return;
  }
  try {
    await migrateStudio(url);
    console.log("Studio schema migration completed.");
  } catch {
    console.error("Studio migration failed. Check privileges, TLS and the migration journal without logging connection credentials.");
    process.exitCode = 1;
  }
}
void main();
