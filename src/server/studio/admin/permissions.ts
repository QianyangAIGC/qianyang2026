import type { StudioCapability } from "@/server/studio/contracts";

export const adminCapabilities: readonly StudioCapability[] = [
  "admin:access", "content:read", "content:write", "content:publish", "content:delete",
  "assets:manage", "knowledge:manage", "ai:configure", "site:manage", "leads:read", "audit:read",
];
