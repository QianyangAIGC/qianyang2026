import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProjectBlocks } from "@/features/studio-content/block-renderers";
import styles from "@/features/studio-content/projects.module.css";
import { readPublicProject } from "@/server/studio/public-projects";

export default async function Project({ params }: PageProps<"/projects/[slug]">) {
  await connection();
  const project = await readPublicProject((await params).slug);
  if (!project) notFound();
  return <article className={styles.publicArticle}>
    <header className={styles.hero}>
      <h1>{project.title}</h1>
      {project.englishTitle && <p className={styles.english} lang="en">{project.englishTitle}</p>}
      {project.summary && <p className={styles.description}>{project.summary}</p>}
      <Link className={styles.action} href={`/assistant?from=${encodeURIComponent(`/projects/${project.slug}`)}`}>向企业顾问咨询此案例 ↗</Link>
      <nav className={styles.chips} aria-label="此作品的分类">{project.categories.map((category) =>
        <Link key={category.slug} className={styles.action} href={`/projects?category=${category.slug}`}>{category.name}</Link>)}</nav>
      {project.productionDate || project.customerName || project.projectRole || project.tools.length ? <dl className={styles.specs}>
        {project.customerName && <div><dt>客户</dt><dd>{project.customerName}</dd></div>}
        {project.productionDate && <div><dt>制作日期</dt><dd><time dateTime={project.productionDate}>{project.productionDate}</time></dd></div>}
        {project.projectRole && <div><dt>项目角色</dt><dd>{project.projectRole}</dd></div>}
        {project.tools.length > 0 && <div><dt>制作工具</dt><dd>{project.tools.join(" · ")}</dd></div>}
      </dl> : null}
      {project.tags.length > 0 && <p className={styles.description}>{project.tags.join(" · ")}</p>}
    </header>
    {project.coverAssetId && <Image className={styles.cover} width={1600} height={900} unoptimized preload
      src={`/api/v1/assets/${project.coverAssetId}`} alt={project.title} />}
    <ProjectBlocks blocks={project.blocks} />
  </article>;
}
