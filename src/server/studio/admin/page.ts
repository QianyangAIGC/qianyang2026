import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { AppError } from "@/server/errors";
import type { StudioCapability } from "../contracts";
import { requireStudioAdmin } from "./auth";

export const requireAdminPage = cache(async (capability: StudioCapability = "admin:access") => {
  try { return await requireStudioAdmin(capability); } catch (error) {
    if (error instanceof AppError && error.status === 401) redirect("/admin/login");
    if (error instanceof AppError && error.status === 403) notFound();
    throw error;
  }
});
