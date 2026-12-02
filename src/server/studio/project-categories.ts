import "server-only";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getStudioDatabase } from "@/db/studio/client";
import { auditLogs, icons, projectCategories } from "@/db/studio/schema";
import { categoryFields, type CategoryIcon, type CategoryRow } from "@/features/admin/contracts";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import { AppError } from "@/server/errors";
import type { StudioActor } from "./contracts";

export async function readCategories(): Promise<CategoryRow[]> {
  return getStudioDatabase().select({
    id: projectCategories.id, name: projectCategories.name, slug: projectCategories.slug,
    enabled: projectCategories.enabled, position: projectCategories.position, iconId: projectCategories.iconId,
    iconKey: icons.registryKey,
  }).from(projectCategories).leftJoin(icons, eq(projectCategories.iconId, icons.id))
    .orderBy(asc(projectCategories.position), asc(projectCategories.id));
}

export async function readCategoryIcons(): Promise<CategoryIcon[]> {
  const rows = await getStudioDatabase().select({ id: icons.id, label: icons.label, key: icons.registryKey })
    .from(icons).where(eq(icons.enabled, true)).orderBy(asc(icons.label));
  return rows.filter((icon) => isStudioIconName(icon.key));
}

const notFound = () => new AppError("CATEGORY_NOT_FOUND", 404, "作品分类不存在。");

export async function writeCategory(actor: StudioActor, action: "create" | "update" | "delete", id?: string, input?: unknown) {
  const categoryId = id === undefined ? null : z.uuid().parse(id);
  const fields = action === "delete" ? null : categoryFields.parse(input);
  try {
    return await getStudioDatabase().transaction(async (tx) => {
      if (fields?.iconId) {
        const [icon] = await tx.select({ key: icons.registryKey, enabled: icons.enabled }).from(icons)
          .where(eq(icons.id, fields.iconId)).for("key share");
        if (!icon?.enabled || !isStudioIconName(icon.key)) throw new AppError("INVALID_ICON", 422, "请选择已启用的注册图标。");
      }
      let target;
      if (action === "create" && fields) {
        [target] = await tx.insert(projectCategories).values(fields).returning({ id: projectCategories.id });
      } else if (action === "update" && categoryId && fields) {
        [target] = await tx.update(projectCategories).set({ ...fields, updatedAt: new Date() })
          .where(eq(projectCategories.id, categoryId)).returning({ id: projectCategories.id });
      } else if (action === "delete" && categoryId) {
        [target] = await tx.delete(projectCategories).where(eq(projectCategories.id, categoryId)).returning({ id: projectCategories.id });
      }
      if (!target) throw notFound();
      await tx.insert(auditLogs).values({
        actorId: actor.userId, requestId: actor.requestId, action: `project_category.${action}`,
        entityType: "project_category", entityId: target.id,
      });
      return target;
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : null;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    if (code === "23503" && action === "delete") throw new AppError("CATEGORY_IN_USE", 409, "该分类仍被作品引用。请移除作品关联，或停用分类。");
    if (code === "23505") throw new AppError("CATEGORY_SLUG_TAKEN", 409, "该分类链接标识已使用。");
    throw error;
  }
}
