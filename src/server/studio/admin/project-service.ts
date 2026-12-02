import "server-only";
import { getStudioDatabase } from "@/db/studio/client";
import { AppError } from "@/server/errors";
import type { StudioCapability } from "../contracts";
import { createProjectContentService } from "../project-content";
import { studioAuthService } from "./auth";

export async function authorizedProjectService(request: Request, capability: StudioCapability) {
  const actor = await studioAuthService.requireCapability(request, capability);
  return createProjectContentService(getStudioDatabase(), {
    async requireCapability(nextRequest, nextCapability) {
      if (nextRequest !== request || nextCapability !== capability) {
        throw new AppError("FORBIDDEN", 403, "当前请求不具备此操作权限");
      }
      return actor;
    },
  });
}
