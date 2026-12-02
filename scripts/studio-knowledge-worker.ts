import { loadEnvConfig } from "@next/env";
import { setTimeout as wait } from "node:timers/promises";
import { closeStudioDatabase } from "../src/db/studio/client";
import { processOneKnowledgeJob } from "../src/server/studio/knowledge/worker";

async function main() {
  loadEnvConfig(process.cwd());
  if (!process.env.STUDIO_APP_ENV || !process.env.STUDIO_DATABASE_URL) throw new Error("Configure an explicit Studio database and environment.");
  const runContinuously = process.argv.includes("--watch");
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    do {
      const completed = await processOneKnowledgeJob(controller.signal);
      if (!completed && !runContinuously) break;
      if (!completed) await wait(1250, undefined, { signal: controller.signal });
    } while (!controller.signal.aborted);
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    await closeStudioDatabase();
  }
}
void main().catch(() => { console.error("Knowledge indexing worker failed. Check the Studio database and object storage configuration."); process.exitCode = 1; });
