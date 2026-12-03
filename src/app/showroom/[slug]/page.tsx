import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import { modelCategories } from "@/features/showroom/contracts";
import styles from "@/features/showroom/showroom.module.css";
import { ShowroomViewer } from "@/features/showroom/viewer";
import { readWebsite } from "@/server/studio/brand-public";
import { readShowroom } from "@/server/studio/showroom";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { AppError } from "@/server/errors";
import { OutlineButton } from "@/components/studio/primitives";

const file = (id: string) => `/api/v1/assets/${id}`;
async function canAccessEngineering() {
  try { await requireStudioAdmin("assets:manage"); return true; }
  catch (error) {
    if (error instanceof AppError && (error.status === 401 || error.status === 403)) return false;
    throw error;
  }
}

export default async function ShowroomDetail({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const [site, model] = await Promise.all([readWebsite(), readShowroom(slug)]);
  if (!model) notFound();
  const canDownload = model.engineeringDownload && await canAccessEngineering();
  const poster = model.posterId ? file(model.posterId) : null;
  return <BrandFrame site={site} current="/showroom" mainClass={brand.secondary}>
    <header className={brand.pageTitle}>
      <Link href="/showroom" className={brand.eyebrow}>3D 展厅 / {modelCategories[model.category]}</Link>
      <h1>{model.title}</h1>{model.summary && <p>{model.summary}</p>}
      <OutlineButton href={`/assistant?from=${encodeURIComponent(`/showroom/${model.slug}`)}`}>向企业顾问咨询此作品 ↗</OutlineButton>
    </header>
    <ShowroomViewer source={model.source ? { url: file(model.source.id), bytes: model.source.bytes } : null}
      poster={poster} settings={model.viewer} product={model.category === "product"} />
    <div className={styles.detail}>
      <div>
        {model.videoId && <section><h2>视频演示</h2><video controls playsInline preload="none"
          poster={poster ?? undefined} src={file(model.videoId)} aria-label="展品视频演示" /></section>}
        {!!model.projects.length && <section><h2>关联商业作品</h2><ul>{model.projects.map((project) =>
          <li key={project.slug}><Link href={`/projects/${project.slug}`}>{project.title}</Link></li>)}</ul></section>}
      </div>
      <div>
        <section><h2>工程参数</h2><dl>
          {!!model.software.length && <div><dt>制作软件</dt><dd>{model.software.join(" / ")}</dd></div>}
          {model.faceCount !== null && <div><dt>面数</dt><dd>{model.faceCount.toLocaleString("zh-CN")}</dd></div>}
          {model.materialNotes && <div><dt>材质说明</dt><dd>{model.materialNotes}</dd></div>}
          {model.parameters.map(({ name, value }, i) => <div key={i}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl></section>
        {model.engineeringDownload && <section><h2>原始工程</h2>
          {canDownload ? <a href={`/api/v1/showroom/${model.slug}/engineering`}>下载已授权工程附件</a> : <p>原始工程仅向授权企业账号开放。</p>}
        </section>}
      </div>
    </div>
  </BrandFrame>;
}
