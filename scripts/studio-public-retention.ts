import { connectStudioDatabase } from "../src/db/studio/client";
import { databaseOptions } from "../src/db/postgres";
import { purgeExpiredPublicData } from "../src/server/studio/public-retention";

async function main() {
  const connectionString = process.env.STUDIO_RETENTION_DATABASE_URL;
  if (!connectionString) throw new Error("STUDIO_RETENTION_DATABASE_URL is required");
  const connection = connectStudioDatabase(databaseOptions({ ...process.env, STUDIO_DATABASE_URL: connectionString }));
  try { console.log(await purgeExpiredPublicData(connection.db)); }
  finally { await connection.close(); }
}

main().catch(() => {
  console.error("Public retention maintenance failed. Check the dedicated maintenance database connection and permissions.");
  process.exitCode = 1;
});
