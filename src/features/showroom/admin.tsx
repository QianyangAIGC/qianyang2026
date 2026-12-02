"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog, DataTable, FormDialog, MediaSelector, StatusIndicator } from "@/components/admin/controls";
import { FormField } from "@/components/studio/controls";
import { LoadingSkeleton } from "@/components/studio/primitives";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import { backgrounds, defaultViewer, environments, modelCategories, modelInput, type ModelEditorRecord, type ModelRow } from "./contracts";
import styles from "./showroom.module.css";

const endpoint = "/api/v1/admin/models";
const states = { draft: "草稿", published: "已发布", hidden: "已隐藏" };
type ProjectOption = { id: string; title: string };

export function ModelWorkspace({ initial, projects, canWrite, canPublish }: {
  initial: ModelRow[]; projects: ProjectOption[]; canWrite: boolean; canPublish: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [editor, setEditor] = useState<{ id?: string } | null>(null);
  const [confirmation, setConfirmation] = useState<ModelRow | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const filtered = rows.filter((row) => (!filter || row.category === filter)
    && `${row.title} ${row.slug}`.toLowerCase().includes(query.trim().toLowerCase()));
  const action = confirmation?.status === "published" ? "隐藏" : "发布";

  async function reload(message: string) {
    setEditor(null);
    setConfirmation(null);
    setNotice(message);
    try { setRows(await adminRequest<ModelRow[]>(endpoint)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "展品列表刷新失败。"); }
  }
  async function confirm() {
    if (!confirmation) return;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${endpoint}/${confirmation.id}`, adminJson("PATCH", {
        action: confirmation.status === "published" ? "hide" : "publish", version: confirmation.version,
      }));
      await reload(`已${action}「${confirmation.title}」。`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "状态更新失败。"); }
    finally { setBusy(false); }
  }
  return <>
    <div className={ui.filters}>
      <label className={ui.searchField}>关键词<input className={ui.input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label>展品分类<select className={ui.select} value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">全部</option>{Object.entries(modelCategories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      {canWrite && <button type="button" className={ui.button} data-kind="primary" onClick={() => { setError(""); setEditor({}); }}>新建 3D 展品</button>}
    </div>
    {notice && <p role="status" className={ui.feedback}>{notice}</p>}
    {error && !confirmation && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    {filtered.length ? <DataTable label="3D 展品列表" rows={filtered} columns={[
      { key: "title", label: "名称", cell: (row) => <><strong>{row.title}</strong><small>{row.slug}</small></> },
      { key: "category", label: "分类", cell: (row) => modelCategories[row.category] },
      { key: "status", label: "状态", cell: (row) => <StatusIndicator state={row.status}>{states[row.status]}</StatusIndicator> },
      { key: "position", label: "排序", cell: (row) => row.position },
      { key: "actions", label: "操作", cell: (row) => <div className={ui.actions}>
        {canWrite && row.status !== "published" && <button type="button" className={ui.button} onClick={() => { setError(""); setEditor({ id: row.id }); }}>编辑</button>}
        {canPublish && <button type="button" className={ui.button} onClick={() => { setError(""); setConfirmation(row); }}>{row.status === "published" ? "隐藏" : "发布"}</button>}
      </div> },
    ]} /> : <p className={ui.feedback}>暂无符合条件的 3D 展品。</p>}
    {editor && <ModelEditor key={editor.id ?? "new"} id={editor.id} projects={projects} close={() => setEditor(null)} onSaved={reload} />}
    {confirmation && <ConfirmDialog title={`${action} 3D 展品`} description={`即将${action}「${confirmation.title}」。`}
      onConfirm={() => void confirm()} onClose={() => setConfirmation(null)} busy={busy} error={error} />}
  </>;
}

function ModelEditor({ id, projects, close, onSaved }: { id?: string; projects: ProjectOption[]; close: () => void; onSaved: (message: string) => Promise<void> }) {
  const [record, setRecord] = useState<ModelEditorRecord>();
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void adminRequest<ModelEditorRecord>(`${endpoint}/${id}`, { signal: controller.signal }).then(setRecord).catch((failure: Error) => {
      if (!controller.signal.aborted) { setLoadError(true); setError(failure.message); }
    });
    return () => controller.abort();
  }, [id]);
  const viewer = record?.viewer ?? defaultViewer;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const requiredNumber = (key: string) => value(key) === "" ? NaN : Number(value(key));
    const lines = (key: string) => value(key).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const input = modelInput.safeParse({
      title: value("title"), slug: value("slug"), summary: value("summary"), position: requiredNumber("position"), category: value("category"),
      mediaAssetId: value("model"), posterAssetId: value("poster") || null, previewVideoId: value("video") || null,
      engineeringAssetId: value("engineering") || null, engineeringDownload: data.has("engineeringDownload"),
      publicAuthorized: data.has("publicAuthorized"), software: value("software").split(/[,，]/).map((item) => item.trim()).filter(Boolean),
      faceCount: value("faces") ? Number(value("faces")) : null, materialNotes: value("materials"), projectIds: data.getAll("project"),
      parameters: lines("parameters").map((line) => {
        const [name, ...rest] = line.split("|");
        return { name, value: rest.join("|") };
      }),
      viewer: {
        yaw: requiredNumber("yaw"), pitch: requiredNumber("pitch"), distance: requiredNumber("distance"),
        rotation: ["rotationX", "rotationY", "rotationZ"].map(requiredNumber),
        environment: value("environment"), intensity: requiredNumber("intensity"), background: value("background"),
        autoRotate: data.has("autoRotate"), defaultAnimation: value("defaultAnimation"),
        hotspots: lines("hotspots").map((line) => {
          const [label, x, y, z, ...detail] = line.split("|");
          return { label, location: [x, y, z].map((item) => item?.trim() ? Number(item) : NaN), detail: detail.join("|") };
        }),
      },
    });
    if (!input.success) {
      const issue = input.error.issues[0];
      setError(issue.path.includes("hotspots") ? "请按格式填写热点，三轴坐标必须介于 -5 与 5 之间。"
        : issue.path.includes("parameters") ? "请为每条工程参数填写名称和值。"
          : issue.path.includes("mediaAssetId") ? "请选择模型文件。" : `展品资料未通过验证（${issue.path.join(".")}）。`);
      return;
    }
    setError("");
    setBusy(true);
    try {
      await adminRequest(id ? `${endpoint}/${id}` : endpoint, id
        ? adminJson("PUT", { data: input.data, version: record?.version }) : adminJson("POST", input.data));
      await onSaved("展品配置已保存。");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "展品保存失败。"); }
    finally { setBusy(false); }
  }
  return <FormDialog title={id ? "编辑 3D 展品" : "新建 3D 展品"} description="发布需要公开授权的模型和封面。已发布展品须先隐藏再编辑。"
    wide busy={busy} onClose={close}>
    {loadError ? <p role="alert">{error}</p> : id && !record ? <LoadingSkeleton label="正在读取展品" /> :
      <form onSubmit={(event) => void save(event)}>
        <div className={styles.fields}>
          <FormField label="展品名称" name="title" defaultValue={record?.title} required />
          <FormField label="链接标识" name="slug" defaultValue={record?.slug} required />
          <label className={ui.field}>分类<select aria-label="分类" className={ui.select} name="category" defaultValue={record?.category ?? "prop"}>
            {Object.entries(modelCategories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
          <FormField label="排序" name="position" type="number" defaultValue={record?.position ?? 0} required />
        </div>
        <label className={ui.field}>简介<textarea className={ui.input} name="summary" rows={3} defaultValue={record?.summary} /></label>
        <div className={styles.fields}>
          <MediaSelector kind="model" label="模型文件" fieldName="model" initialId={record?.mediaAssetId ?? null} />
          <MediaSelector label="静态封面" fieldName="poster" initialId={record?.posterAssetId ?? null} />
          <MediaSelector kind="video" label="预览视频" fieldName="video" initialId={record?.previewVideoId ?? null} />
          <MediaSelector kind="archive" visibility="private" label="原始工程附件" fieldName="engineering" initialId={record?.engineeringAssetId ?? null} />
          <label><input type="checkbox" name="publicAuthorized" defaultChecked={record?.publicAuthorized} /> 展品已获公开授权</label>
          <label><input type="checkbox" name="engineeringDownload" defaultChecked={record?.engineeringDownload} /> 允许授权账号下载原始工程</label>
        </div>
        <div className={styles.fields}>
          <FormField label="制作软件" name="software" defaultValue={record?.software.join(", ")} help="使用逗号分隔。" />
          <FormField label="面数" type="number" name="faces" min={0} max={100_000_000} defaultValue={record?.faceCount ?? ""} />
        </div>
        <label className={ui.field}>材质说明<textarea className={ui.input} name="materials" rows={2} defaultValue={record?.materialNotes} /></label>
        <label className={ui.field}>工程参数<textarea className={ui.input} name="parameters" rows={3}
          defaultValue={record?.parameters.map(({ name, value }) => `${name} | ${value}`).join("\n")} /><small>每行填写 参数名称 | 参数值</small></label>
        <fieldset className={ui.field}><legend>查看器初始配置</legend>
          <div className={styles.fields}>
            <FormField label="相机水平角" name="yaw" type="number" min={-360} max={360} step="any" defaultValue={viewer.yaw} required />
            <FormField label="相机俯仰角" name="pitch" type="number" min={-80} max={80} step="any" defaultValue={viewer.pitch} required />
            <FormField label="相机距离倍率" name="distance" type="number" min={0.85} max={3} step="any" defaultValue={viewer.distance} required />
            {[["rotationX", "模型 X 轴角度"], ["rotationY", "模型 Y 轴角度"], ["rotationZ", "模型 Z 轴角度"]].map(([name, label], index) =>
              <FormField key={name} {...{ name, label }} type="number" min={-360} max={360} step="any" defaultValue={viewer.rotation[index]} required />)}
            <label className={ui.field}>默认背景<select className={ui.select} name="background" defaultValue={viewer.background}>
              {Object.entries(backgrounds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label className={ui.field}>默认环境光<select className={ui.select} name="environment" defaultValue={viewer.environment}>
              {Object.entries(environments).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <FormField label="环境光强度" name="intensity" type="number" min={0.1} max={2} step="any" defaultValue={viewer.intensity} required />
            <FormField label="默认动画名称" name="defaultAnimation" maxLength={160} defaultValue={viewer.defaultAnimation} help="匹配模型内片段名称。" />
            <label><input type="checkbox" name="autoRotate" defaultChecked={viewer.autoRotate} /> 默认自动旋转</label>
          </div>
          <label className={ui.field}>热点标记<textarea className={ui.input} name="hotspots" rows={3}
            defaultValue={viewer.hotspots.map((spot) => `${spot.label} | ${spot.location.join(" | ")} | ${spot.detail}`).join("\n")} />
            <small>每行填写 名称 | X | Y | Z | 说明。坐标以居中归一化后的模型为基准。</small></label>
        </fieldset>
        {!!projects.length && <fieldset><legend>关联商业作品</legend><div className={styles.projectOptions}>{projects.map((project) =>
          <label key={project.id}><input type="checkbox" name="project" value={project.id} defaultChecked={record?.projectIds.includes(project.id)} />
            {project.title}</label>)}</div></fieldset>}
        {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
        <div className={ui.actions}>
          <button type="button" className={ui.button} disabled={busy} onClick={close}>取消</button>
          <button type="submit" className={ui.button} data-kind="primary" disabled={busy}>{busy ? "保存中…" : "保存配置"}</button>
        </div>
      </form>}
  </FormDialog>;
}
