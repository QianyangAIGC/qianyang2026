"use client";

import { useState } from "react";
import Image from "next/image";
import { CategoryTabs, Dialog, FormField, SearchBox } from "@/components/studio/controls";
import { EmptyState, ErrorState, IconButton, LoadingSkeleton, OutlineButton, PrimaryButton, ProjectCard, StudioIcon } from "@/components/studio/primitives";
import styles from "@/components/studio/studio.module.css";

const categories = [
  { value: "all", label: "全部" },
  { value: "material", label: "材质" },
  { value: "composition", label: "构图" },
] as const;
const samples = [
  { title: "完整雕塑", type: "composition", label: "构图示例", image: "limestone-study" },
  { title: "石材肌理", type: "material", label: "材质示例", image: "limestone-detail" },
  { title: "光影局部", type: "material", label: "裁切示例", image: "limestone-light" },
] as const;

export function ProjectShowcase() {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const projects = samples.filter((project) => (
    (category === "all" || project.type === category) &&
    `${project.title} ${project.label}`.includes(query.trim())
  ));
  function reset() { setCategory("all"); setQuery(""); }
  return <>
    <div className={styles.collection}>
      <CategoryTabs options={categories} value={category} onChange={setCategory} />
      <SearchBox label="搜索展示卡片" value={query} onChange={setQuery} placeholder="搜索展示卡片" />
    </div>
    <p className={styles.srOnly} role="status">{projects.length} 个展示结果</p>
    {projects.length > 0
      ? <div className={styles.projects}>{projects.map((project) => <ProjectCard
        key={project.title} title={project.title} category={project.label} href="#media"
        media={<Image fill sizes="(max-width: 767px) 100vw, 50vw" src={`/design-preview/${project.image}.webp`} alt="" />}
      />)}</div>
      : <EmptyState title="没有匹配的示例" description="调整搜索词或切换分类。" action={<OutlineButton onClick={reset}>清除筛选</OutlineButton>} />}
  </>;
}

export function ControlsShowcase() {
  return <div className={styles.grid}>
    <section className={styles.group} aria-label="按钮与表单">
      <h3 className={styles.smallHeading}>按钮与表单</h3>
      <div className={styles.row}>
        <Dialog trigger={<PrimaryButton>打开弹窗 <StudioIcon name="arrowUpRight" size={17} /></PrimaryButton>} title="组件预览" description="这个弹窗支持 Escape 关闭，关闭后焦点会返回触发按钮。" />
        <OutlineButton href="#foundations">查看色板 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
        <Dialog trigger={<IconButton icon="image" label="图标按钮弹窗" />} title="图标按钮" description="圆形按钮通过可访问名称描述操作。" />
      </div>
      <FormField label="项目名称" required placeholder="输入名称" help="示例字段，仅展示输入状态。" />
      <FormField label="联系邮箱" type="email" defaultValue="studio@" error="请输入完整邮箱地址。" />
    </section>
    <section className={styles.group} aria-label="反馈状态">
      <h3 className={styles.smallHeading}>反馈状态</h3>
      <LoadingSkeleton />
      <EmptyState title="暂无内容" description="资源为空时显示原因和可用操作。" />
      <ErrorState title="预览暂不可用" description="这是异常状态示例。" action={<OutlineButton href="#media">查看可用媒体</OutlineButton>} />
    </section>
  </div>;
}
