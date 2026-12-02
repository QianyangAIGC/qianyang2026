import { loadEnvConfig } from "@next/env";
import { readFile } from "node:fs/promises";
import { getVerificationPool, closeVerificationPool } from "../src/db/postgres";
import { requireIsolatedServices } from "../src/server/verification/access";

async function main() {
 loadEnvConfig(process.cwd());
 try {
  requireIsolatedServices();
  const sql = await readFile(new URL("../db/verification.sql", import.meta.url), "utf8");
  await getVerificationPool().query(sql);
  console.log("Verification schema prepared in the explicitly configured isolated database.");
} catch {
  console.error("DATABASE_SETUP_FAILED: check isolated database settings and schema permissions locally; details suppressed.");
  process.exitCode = 1;
} finally {
  await closeVerificationPool();
 }
}
void main();
