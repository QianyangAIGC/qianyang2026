import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { databaseOptions } from "../postgres";
import * as schema from "./schema";

export function connectStudioDatabase(options = databaseOptions()) {
  const pool = new Pool({ ...options, application_name: "aigc-studio" });
  pool.on("error", () => console.error("STUDIO_DATABASE_IDLE_ERROR"));
  return { db: drizzle(pool, { schema }), pool, close: () => pool.end() };
}

type Connection = ReturnType<typeof connectStudioDatabase>;
export type StudioDatabase = Connection["db"];
const state = globalThis as typeof globalThis & { studioDatabaseConnection?: Connection };

export function getStudioDatabase(): StudioDatabase {
  state.studioDatabaseConnection ??= connectStudioDatabase();
  return state.studioDatabaseConnection.db;
}

export async function closeStudioDatabase() {
  const connection = state.studioDatabaseConnection;
  state.studioDatabaseConnection = undefined;
  await connection?.close();
}
