import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { fileURLToPath } from "node:url";
import { databaseOptions } from "../postgres";

const folder = fileURLToPath(new URL("../../../db/studio/migrations/", import.meta.url));

export async function migrateStudio(connectionString: string) {
  // A dedicated owner connection serializes concurrent applications of this journal.
  const options = databaseOptions({ ...process.env, STUDIO_DATABASE_URL: connectionString });
  const client = new Client({ ...options, application_name: "studio-migrate" });
  try {
    await client.connect();
    await client.query("SELECT pg_advisory_lock($1, $2)", [1937010068, 4]);
    await migrate(drizzle(client), {
      migrationsFolder: folder,
      migrationsSchema: "studio_migrations",
      migrationsTable: "applied",
    });
  } finally {
    // Ending the dedicated session releases the advisory lock on every path.
    await client.end();
  }
}
