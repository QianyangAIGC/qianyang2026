import { loadEnvConfig } from "@next/env";
import { closeStudioDatabase } from "../src/db/studio/client";
import { maintainAssetStorage } from "../src/server/studio/assets/service";

async function main() {
  loadEnvConfig(process.cwd());
  try {
    if (!process.env.STUDIO_APP_ENV || !process.env.STUDIO_DATABASE_URL) {
      throw new Error("Explicit environment and database are required.");
    }
    const { attempted, failed } = await maintainAssetStorage();
    console.log(`Asset storage cleanup: attempted=${attempted} deferred=${failed}`);
    if (failed) process.exitCode = 1;
  } catch {
    console.error("Asset maintenance failed. Check the explicitly configured database and object storage.");
    process.exitCode = 1;
  } finally { await closeStudioDatabase(); }
}
void main();
