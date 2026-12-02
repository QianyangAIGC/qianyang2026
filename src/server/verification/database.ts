import "server-only";
import { randomUUID } from "node:crypto";
import { getVerificationPool } from "@/db/postgres";
import { requireIsolatedServices } from "./access";
import { VerificationError } from "@/lib/verification-error";

export async function verifyDatabase() {
  requireIsolatedServices();
  const pool = getVerificationPool();
  const id = randomUUID();
  const marker = `phase02-${randomUUID()}`;
  // Autocommit, release, then reacquire: this checks persisted data, not RETURNING or a mock.
  const writer = await pool.connect();
  try {
    await writer.query("INSERT INTO studio_verification.roundtrips (id, marker) VALUES ($1, $2)", [id, marker]);
  } finally {
    writer.release();
  }
  try {
    const reader = await pool.connect();
    try {
      const result = await reader.query<{ marker: string }>(
        "SELECT marker FROM studio_verification.roundtrips WHERE id = $1", [id],
      );
      if (result.rows[0]?.marker !== marker) throw new VerificationError("DATABASE_ROUNDTRIP_FAILED", 503);
    } finally {
      reader.release();
    }
  } finally {
    await pool.query("DELETE FROM studio_verification.roundtrips WHERE id = $1", [id]);
  }
  return { status: "passed", write: true, committedRead: true, cleanup: true } as const;
}
