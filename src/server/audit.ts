import "server-only";
import { serviceClient } from "./supabase";

const forbidden =
  /password|token|cookie|authorization|service_role|internal[_-]?email/i;

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object")
    return sanitizeMetadata(value as Record<string, unknown>);
  if (
    typeof value === "string" &&
    (/^[^\s@]+@[^\s@]+$/i.test(value) || /^bearer\s+/i.test(value))
  )
    return "[REDACTED]";
  return value;
}

export function sanitizeMetadata(input: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(input)
      .filter(([key]) => !forbidden.test(key))
      .map(([key, value]) => [key, sanitizeValue(value)]),
  );
}
export async function audit(
  actorUserId: string | null,
  action: string,
  outcome: "success" | "failure",
  metadata: Record<string, unknown> = {},
) {
  await serviceClient()
    .from("audit_logs")
    .insert({
      actor_user_id: actorUserId,
      action,
      outcome,
      metadata: sanitizeMetadata(metadata),
    });
}
