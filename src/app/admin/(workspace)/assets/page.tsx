import { requireAdminPage } from "@/server/studio/admin/page";
import { assetQuerySchema } from "@/features/assets/contracts";
import { AssetLibrary } from "@/features/assets/library";
import { listAssets } from "@/server/studio/assets/service";
import { listEmbeds } from "@/server/studio/assets/embed";
import styles from "@/components/admin/workspace.module.css";

export const metadata = { title: "素材资源库" };

export default async function AssetsPage() {
  await requireAdminPage("assets:manage");
  const [initial, initialEmbeds] = await Promise.all([listAssets(assetQuerySchema.parse({})), listEmbeds()]);
  return <>
    <div className={styles.pageTitle}><h1>素材资源库</h1><p>管理作品媒体、工程文件、预览权限和第三方嵌入。</p></div>
    <AssetLibrary initial={initial} initialEmbeds={initialEmbeds} />
  </>;
}
