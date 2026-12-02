import { notFound } from "next/navigation";
import { z } from "zod";
import { BrandHome } from "@/features/brand/home";
import { requireAdminPage } from "@/server/studio/admin/page";
import { readSettingsRevision } from "@/server/studio/brand-settings";
import { AppError } from "@/server/errors";

export const metadata = { title: "网站配置预览", robots: { index: false, follow: false } };

export default async function SettingsPreview({ searchParams }: PageProps<"/admin/settings/preview">) {
  await requireAdminPage("site:manage");
  const revision = z.uuid().safeParse((await searchParams).revision);
  if (!revision.success) notFound();
  const preview = await readSettingsRevision(revision.data).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  return <><p role="status">配置预览</p><BrandHome preview={preview} /></>;
}
