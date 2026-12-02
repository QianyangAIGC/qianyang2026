"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { FormDialog, MediaSelector } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { FormField } from "@/components/studio/controls";
import { LoadingSkeleton } from "@/components/studio/primitives";
import { blockLabels } from "@/features/studio-content/block-editors";
import { contentBlockSchema } from "@/features/studio-content/blocks";
import { ProjectBlocks } from "@/features/studio-content/block-renderers";
import styles from "@/features/studio-content/block-editor.module.css";
import { projectEditorInput, type CategoryRow, type ProjectEditorData, type ProjectRow } from "./contracts";
import { adminJson, adminRequest } from "./http";

import { BlockList, ordered, type BlockItem } from "@/features/studio-content/block-list";

const endpoint = "/api/v1/admin/projects";
type EditorProps = {
  existing?: ProjectRow;
  categories: CategoryRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
};
export function ProjectEditor(props: EditorProps) {
  const { existing, onClose } = props;
  const existingId = existing?.id;
  const [data, setData] = useState<ProjectEditorData>();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!existingId) return;
    const controller = new AbortController();
    void adminRequest<ProjectEditorData>(`${endpoint}/${existingId}`, { signal: controller.signal })
      .then((value) => { if (!controller.signal.aborted) setData(value); })
      .catch((error: Error) => { if (!controller.signal.aborted) setFailure(error.message); });
    return () => controller.abort();
  }, [existingId]);

  return <FormDialog title={existing ? "编辑作品" : "新建作品"} description="保存基础资料与有序区块。发布后可隐藏或撤回为草稿。"
    busy={busy} onClose={onClose} wide>
    {failure ? <p role="alert">{failure}</p> : existing && !data ? <LoadingSkeleton label="正在读取作品内容" />
      : <EditorForm {...props} data={data} busy={busy} setBusy={setBusy} />}
  </FormDialog>;
}

function EditorForm({ data, categories, onClose, onSaved, busy, setBusy }: EditorProps & {
  data?: ProjectEditorData; busy: boolean; setBusy: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<BlockItem[]>(() => (data?.blocks ?? []).map((block, index) => ({ key: `stored-${index}`, block })));
  const [title, setTitle] = useState(data?.title ?? "");
  const [summary, setSummary] = useState(data?.summary ?? "");
  const [cover, setCover] = useState(data?.coverAssetId ?? null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [slugError, setSlugError] = useState("");
  const split = (value: FormDataEntryValue | null) => String(value ?? "").split(/[,，]/).map((entry) => entry.trim()).filter(Boolean);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSlugError("");
    const values = new FormData(event.currentTarget);
    const blocks = ordered(items);
    const invalid = blocks.findIndex((block) => !contentBlockSchema.safeParse(block).success);
    if (invalid >= 0) {
      setError(`请检查第 ${invalid + 1} 个区块（${blockLabels[blocks[invalid].kind]}）的必填内容。`);
      return;
    }
    const parsed = projectEditorInput.safeParse({
      title, summary, slug: values.get("slug"), position: Number(values.get("position")), coverAssetId: cover,
      englishTitle: values.get("englishTitle"), customerName: values.get("customerName"), customerPublic: values.has("customerPublic"),
      publicAuthorized: values.has("publicAuthorized"), productionDate: values.get("productionDate") || null,
      tools: split(values.get("tools")), projectRole: values.get("projectRole"), tags: split(values.get("tags")),
      featured: values.has("featured"), categoryIds: values.getAll("categories"), blocks,
    });
    if (!parsed.success) {
      setSlugError(parsed.error.issues.find((issue) => issue.path[0] === "slug")?.message ?? "");
      setError(parsed.error.issues[0]?.message ?? "请检查作品字段。");
      return;
    }
    setBusy(true);
    try {
      await adminRequest(data ? `${endpoint}/${data.id}` : endpoint, adminJson(data ? "PATCH" : "POST",
        data ? { ...parsed.data, expectedVersion: data.version } : parsed.data));
      onSaved(data ? "作品已保存。" : "作品草稿已创建。");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败。"); }
    finally { setBusy(false); }
  }

  return <form onSubmit={(event) => void save(event)}>
    <div className={styles.details}>
      <FormField label="作品名称" required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      <FormField label="英文名称" name="englishTitle" maxLength={200} defaultValue={data?.englishTitle} />
      <FormField label="链接标识" name="slug" required maxLength={120} defaultValue={data?.slug} error={slugError} />
      <FormField label="排序" name="position" type="number" required min={0} max={1_000_000} defaultValue={data?.position ?? 0} />
      <FormField label="客户名称" name="customerName" maxLength={160} defaultValue={data?.customerName} />
      <FormField label="制作日期" name="productionDate" type="date" defaultValue={data?.productionDate ?? ""} />
      <FormField label="制作工具" name="tools" maxLength={1550} help="使用逗号分隔。" defaultValue={data?.tools.join("，")} />
      <FormField label="项目角色" name="projectRole" maxLength={120} defaultValue={data?.projectRole} />
      <FormField label="技术标签" name="tags" maxLength={1550} help="使用逗号分隔。" defaultValue={data?.tags.join("，")} />
    </div>
    <label className={ui.field}>作品简介<textarea className={ui.input} rows={3} maxLength={2000}
      value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
    <MediaSelector initialId={cover} onSelect={setCover} />
    <Link href="/admin/assets" target="_blank" rel="noopener noreferrer">打开素材资源库 ↗</Link>
    <fieldset className={ui.field}>
      <legend>作品分类</legend>
      <div className={styles.categoryList}>{categories.map((category) => <label key={category.id}>
        <input type="checkbox" name="categories" value={category.id} defaultChecked={data?.categoryIds.includes(category.id)} />
        {category.name}{category.enabled ? "" : "（停用）"}
      </label>)}</div>
    </fieldset>
    <div className={styles.categoryList}>
      <label><input name="featured" type="checkbox" defaultChecked={data?.featured} /> 首页精选</label>
      <label><input name="publicAuthorized" type="checkbox" defaultChecked={data?.publicAuthorized} /> 作品已获公开展示授权</label>
      <label><input name="customerPublic" type="checkbox" defaultChecked={data?.customerPublic} /> 客户名称已获公开授权</label>
    </div>
    <BlockList items={items} setItems={setItems} />
    <div className={ui.actions}><button className={ui.button} type="button" aria-expanded={preview}
      onClick={() => setPreview(!preview)}>{preview ? "关闭实时预览" : "打开实时预览"}</button></div>
    {preview && <section className={styles.preview} aria-label="实时预览">
      <h2>{title || "未命名作品"}</h2>{summary && <p>{summary}</p>}
      {cover && <Image className={styles.coverPreview} src={`/api/v1/admin/assets/${cover}/file`} alt={title || "封面"} width={800} height={450} unoptimized />}
      <ProjectBlocks blocks={ordered(items)} preview />
    </section>}
    {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    <div className={ui.actions}>
      <button className={ui.button} type="button" disabled={busy} onClick={onClose}>取消</button>
      <button className={ui.button} type="submit" data-kind="primary" disabled={busy}>{busy ? "保存中…" : "保存作品"}</button>
    </div>
  </form>;
}
