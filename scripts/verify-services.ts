import { loadEnvConfig } from "@next/env";
import { closeVerificationPool } from "../src/db/postgres";
import { verifyDatabase } from "../src/server/verification/database";
import { verifyStorage } from "../src/server/verification/storage";
import { VerificationError } from "../src/lib/verification-error";

async function main() {
 loadEnvConfig(process.cwd());
 try {
  for (const [name, run] of [["PostgreSQL committed write/read/cleanup", verifyDatabase], ["Storage persisted write/read/cleanup", verifyStorage]] as const) {
    try {
      const result = await run();
      console.log(`${name}: ${result.status}`);
    } catch (error) {
      console.error(`${name}: FAILED (${error instanceof VerificationError ? error.code : "SERVICE_UNAVAILABLE"}); sensitive details suppressed.`);
      process.exitCode = 1;
    }
  }
} finally {
  await closeVerificationPool();
 }
}
void main();
