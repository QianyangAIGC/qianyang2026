import { brandMetadata } from "@/server/studio/brand-public";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { StudioIcon } from "@/components/studio/primitives";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import { publicProjectQuery } from "@/features/studio-content/public-contract";
import styles from "@/features/studio-content/projects.module.css";
import { readPublicProjects } from "@/server/studio/public-projects";

export const generateMetadata = () => brandMetadata("商业作品");

export default async function Projects({ searchParams }: PageProps<"/projects">) {
  await connection();
  const query = publicProjectQuery.safeParse(await searchParams);
  const options = query.success ? query.data : { page: 1, category: undefined, featured: false, q: "" };
  const { rows, categories, total, page, pageSize } = await readPublicProjects(options);
  const link = (category?: string, page = 1, featured = options.featured) => {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (page !== 1) params.set("page", String(page));
    if (featured) params.set("featured", "1");
    if (options.q) params.set("q", options.q);
    return params.size ? `/projects?${params}` : "/projects";
  };
  return <>
    <div className={styles.hero}><h1>商业作品</h1></div>
    <form id="search" className={styles.search} action="/projects" role="search" aria-label="搜索商业作品">
      {options.category && <input type="hidden" name="category" value={options.category} />}
      {options.featured && <input type="hidden" name="featured" value="1" />}
      <label>作品关键词<input type="search" name="q" maxLength={100}
        placeholder="作品名称、简介或技术标签" defaultValue={options.q} /></label>
      <button className={styles.action} type="submit">搜索</button>
      {!!options.q && <Link className={styles.action} href="/projects">清除搜索</Link>}
    </form>
    <nav className={styles.chips} aria-label="作品分类">
      <Link className={styles.action} href={link(undefined, 1, false)} aria-current={!options.category && !options.featured ? "page" : undefined}>全部</Link>
      <Link className={styles.action} href={link(undefined, 1, true)} aria-current={options.featured ? "page" : undefined}>精选</Link>
      {categories.map((category) => <Link className={styles.action} key={category.slug} href={link(category.slug, 1, false)}
        aria-current={options.category === category.slug ? "page" : undefined}>
        {category.icon && isStudioIconName(category.icon) && <StudioIcon name={category.icon} size={16} />}{category.name}
      </Link>)}
    </nav>
    {rows.length ? <div className={styles.cards}>{rows.map((project) => <Link key={project.slug} className={styles.card} href={`/projects/${project.slug}`} prefetch={false}>
      {project.coverAssetId && <Image className={styles.picture} width={900} height={600} unoptimized
        src={`/api/v1/assets/${project.coverAssetId}`} alt="" />}
      <div><h2>{project.title}</h2>{project.englishTitle && <p lang="en">{project.englishTitle}</p>}
        {project.categories.length > 0 && <p>{project.categories.join(" · ")}</p>}</div>
    </Link>)}</div> : <p className={styles.empty}>此分类暂无公开作品。</p>}
    {total > pageSize && <nav className={styles.chips} aria-label="作品分页">
      {page > 1 && <Link className={styles.action} href={link(options.category, page - 1)}>上一页</Link>}
      {page * pageSize < total && <Link className={styles.action} href={link(options.category, page + 1)}>下一页</Link>}
    </nav>}
  </>;
}
