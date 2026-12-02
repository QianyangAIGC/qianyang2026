"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog, DataTable, FormDialog, MediaSelector, StatusIndicator } from "@/components/admin/controls";
import { FormField } from "@/components/studio/controls";
import { LoadingSkeleton } from "@/components/studio/primitives";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import { BlockList, ordered, type BlockItem } from "@/features/studio-content/block-list";
import { ProjectBlocks } from "@/features/studio-content/block-renderers";
import { demoStyles, capabilityTitles, demoInput, serviceInput, technologyInput,
  type CapabilityKind, type CapabilityRecord, type CapabilityRow, type ContentOption, type DemoKind } from "./contracts";
import styles from "./capabilities.module.css";

type Options = { projectOptions: ContentOption[]; technologyOptions: ContentOption[] };
type Action = "publish" | "hide";
const actions = { publish: "发布", hide: "隐藏" };
const endpoint = (kind: CapabilityKind) => `/api/v1/admin/capabilities/${kind}`;
const phaseState = { draft: "草稿", published: "已发布", hidden: "已隐藏" } as const;

export function CapabilityWorkspace({ kind, initial, options, canWrite, canPublish }: {
  kind: CapabilityKind; initial: CapabilityRow[]; options: Options; canWrite: boolean; canPublish: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [editor, setEditor] = useState<{ id?: string } | null>(null);
  const [updating, setUpdating] = useState<{ action: Action; row: CapabilityRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState("all");
  const returnFocus = useRef<HTMLElement | null>(null);
  const title = capabilityTitles[kind];
  const filtered = rows.filter((row) => (status === "all" || status === row.status)
    && `${row.title} ${row.slug}`.toLowerCase().includes(keyword.trim().toLowerCase()));

  function rememberFocus() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
  }
  function close() {
    setEditor(null);
    setUpdating(null);
    requestAnimationFrame(() => returnFocus.current?.focus());
  }
  async function refresh(message: string) {
    close();
    setNotice(message);
    try { setRows(await adminRequest<CapabilityRow[]>(endpoint(kind))); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "内容列表刷新失败。"); }
  }
  async function transition() {
    if (!updating) return;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${endpoint(kind)}/${updating.row.id}`,
        adminJson("PATCH", { action: updating.action, expectedVersion: updating.row.version }));
      await refresh(`已${actions[updating.action]}「${updating.row.title}」。`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "操作失败。"); }
    finally { setBusy(false); }
  }

  return <>
    <div className={ui.filters}>
      <label className={ui.searchField}>关键词<input type="search" className={ui.input} value={keyword} onChange={(event) => setKeyword(event.target.value)} /></label>
      <label>发布状态<select className={ui.select} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="all">全部</option>{Object.entries(phaseState).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {canWrite && <button type="button" className={ui.button} data-kind="primary" onClick={() => { rememberFocus(); setEditor({}); }}>新建{title}</button>}
    </div>
    {notice && <p role="status" className={ui.feedback}>{notice}</p>}
    {error && !updating && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    {filtered.length ? <DataTable label={`${title}列表`} rows={filtered} columns={[
      { key: "title", label: "名称", cell: (row) => <><strong>{row.title}</strong><small>{row.slug}</small></> },
      { key: "status", label: "状态", cell: (row) => <StatusIndicator state={row.status}>{phaseState[row.status]}</StatusIndicator> },
      { key: "position", label: "排序", cell: (row) => row.position },
      { key: "actions", label: "操作", cell: (row) => <div className={ui.actions}>
        {canWrite && row.status !== "published" && <button type="button" className={ui.button}
          onClick={() => { rememberFocus(); setEditor({ id: row.id }); }}>编辑</button>}
        {canPublish && <button type="button" className={ui.button} onClick={() => {
          rememberFocus();
          setUpdating({ row, action: row.status === "published" ? "hide" : "publish" });
        }}>{row.status === "published" ? "隐藏" : "发布"}</button>}
      </div> },
    ]} /> : <p className={ui.feedback}>暂无符合条件的内容。</p>}
    {editor && <CapabilityEditor key={editor.id ?? "new"} {...{ kind, options }} id={editor.id} onClose={close} onSaved={refresh} />}
    {updating && <ConfirmDialog title={`${actions[updating.action]}${title}`}
      description={`即将${actions[updating.action]}「${updating.row.title}」。`} busy={busy} error={error}
      onClose={close} onConfirm={() => void transition()} />}
  </>;
}

function CapabilityEditor({ kind, options, id, onClose, onSaved }: {
  kind: CapabilityKind; options: Options; id?: string; onClose: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [record, setRecord] = useState<CapabilityRecord>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void adminRequest<CapabilityRecord>(`${endpoint(kind)}/${id}`, { signal: controller.signal })
      .then(setRecord).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [id, kind]);
  return <FormDialog title={`${id ? "编辑" : "新建"}${capabilityTitles[kind]}`}
    description="保存为草稿后，可从列表发布。已发布内容须先隐藏再编辑。" wide busy={busy} onClose={onClose}>
    {error ? <p role="alert">{error}</p> : id && !record ? <LoadingSkeleton label="正在读取内容" />
      : <CapabilityForm {...{ kind, options, record, onSaved, onClose, busy, setBusy }} />}
  </FormDialog>;
}

function Area({ label, name, value, maximum = 12000, help }: { label: string; name: string; value?: string; maximum?: number; help?: string }) {
  return <label className={ui.field}>{label}<textarea className={ui.input} name={name} defaultValue={value} maxLength={maximum} rows={3} />
    {help && <small className={ui.subtle}>{help}</small>}</label>;
}
const lines = (value: FormDataEntryValue | null) => String(value ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
const steps = (value: FormDataEntryValue | null) => lines(value).map((line) => {
  const divider = line.indexOf("|");
  return divider < 0 ? { title: line, detail: "" } : { title: line.slice(0, divider).trim(), detail: line.slice(divider + 1).trim() };
});
const stepText = (items?: { title: string; detail: string }[]) => items?.map(({ title, detail }) => `${title} | ${detail}`).join("\n");

function DemoFields({ record, options, mode, selectMode }: {
  record?: CapabilityRecord; options: ContentOption[]; mode: DemoKind; selectMode: (mode: DemoKind) => void;
}) {
  const config = record?.config;
  return <>
    <label className={ui.field}>关联技术模块<select className={ui.select} name="technology" defaultValue={record?.technologyModuleId ?? ""}>
      <option value="">无关联</option>{options.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>
    <label className={ui.field}>体验方式<select className={ui.select} value={mode} onChange={(event) => selectMode(event.target.value as DemoKind)}>
      {Object.entries(demoStyles).map(([key, text]) => <option value={key} key={key}>{text}</option>)}
    </select></label>
    <div key={mode} className={styles.fields}>
      {mode === "comparison" && <>
        <MediaSelector label="调整前图片" fieldName="primary" initialId={config?.kind === mode ? record?.primaryAssetId ?? null : null} />
        <MediaSelector label="调整后图片" fieldName="secondary" initialId={config?.kind === mode ? record?.secondaryAssetId ?? null : null} />
        <FormField label="调整前标签" name="before" defaultValue={config?.kind === mode ? config.before : "调整前"} />
        <FormField label="调整后标签" name="after" defaultValue={config?.kind === mode ? config.after : "调整后"} />
      </>}
      {mode === "model" && <MediaSelector label="互动模型" fieldName="primary" kind="model"
        initialId={config?.kind === mode ? record?.primaryAssetId ?? null : null} />}
      {mode === "parameters" && <>
        <MediaSelector label="曝光素材" fieldName="primary" initialId={config?.kind === mode ? record?.primaryAssetId ?? null : null} />
        <FormField label="默认曝光值" name="initial" type="number" min={-2} max={2} defaultValue={config?.kind === mode ? config.initial : 0} />
      </>}
      {(mode === "workflow" || mode === "ai_workflow") && <Area label="流程步骤" name="steps"
        value={config?.kind === mode ? stepText(config.steps) : undefined} help="每行一个步骤，步骤名称和说明用 | 分隔。" />}
      {mode === "embed" && <>
        <Area label="工具嵌入网址或 iframe" name="source" maximum={8000} value={config?.kind === mode ? config.source : undefined} />
        <label><input type="checkbox" name="embedAuthorized" defaultChecked={config?.kind === mode && config.authorized} /> 已获第三方嵌入许可</label>
      </>}
      {mode === "live_ai" && <p className={ui.subtle}>实时 AI 生成镜头文字构思。开放时间取决于服务端配置与每日额度。</p>}
    </div>
  </>;
}

function demoConfig(value: FormData, kind: DemoKind) {
  if (kind === "comparison") return { kind, before: value.get("before"), after: value.get("after") };
  if (kind === "workflow" || kind === "ai_workflow") return { kind, steps: steps(value.get("steps")) };
  if (kind === "parameters") return { kind, initial: Number(value.get("initial")) };
  if (kind === "embed") return { kind, source: value.get("source"), authorized: value.has("embedAuthorized") };
  return { kind };
}

function CapabilityForm({ kind, options, record, busy, setBusy, onClose, onSaved }: {
  kind: CapabilityKind; options: Options; record?: CapabilityRecord; busy: boolean; setBusy: (busy: boolean) => void;
  onClose: () => void; onSaved: (message: string) => Promise<void>;
}) {
  const [items, setItems] = useState<BlockItem[]>((record?.blocks ?? []).map((block, index) => ({ block, key: String(index) })));
  const [mode, setMode] = useState<DemoKind>(record?.config?.kind ?? "workflow");
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const details = record?.details;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const base = { title: fields.get("title"), slug: fields.get("slug"), summary: fields.get("summary"),
      position: Number(fields.get("position")), coverAssetId: fields.get("cover") || null, publicAuthorized: fields.has("publicAuthorized") };
    const blocks = ordered(items);
    const parsed = kind === "services" ? serviceInput.safeParse({ ...base, blocks, projectIds: fields.getAll("cases"), details: {
      description: fields.get("description"), scenes: lines(fields.get("scenes")), offerings: lines(fields.get("offerings")),
      workflow: steps(fields.get("workflow")), deliverables: lines(fields.get("deliverables")), strengths: lines(fields.get("strengths")),
    } }) : kind === "technology" ? technologyInput.safeParse({ ...base, blocks, description: fields.get("description") })
      : demoInput.safeParse({ ...base, config: demoConfig(fields, mode), primaryAssetId: fields.get("primary") || null,
        secondaryAssetId: fields.get("secondary") || null, technologyModuleId: fields.get("technology") || null });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(`请检查必填内容和格式（${issue.path.join(" / ")}）。`);
      return;
    }
    setBusy(true);
    try {
      await adminRequest(record ? `${endpoint(kind)}/${record.id}` : endpoint(kind),
        adminJson(record ? "PUT" : "POST", record ? { expectedVersion: record.version, data: parsed.data } : parsed.data));
      await onSaved("内容已保存。");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败。"); }
    finally { setBusy(false); }
  }

  return <form onSubmit={(event) => void save(event)}>
    <div className={styles.fields}>
      <FormField label="内容名称" name="title" required maxLength={200} defaultValue={record?.title} />
      <FormField label="链接标识" name="slug" required maxLength={120} defaultValue={record?.slug} />
      <FormField label="排序" name="position" type="number" min={0} max={1_000_000} defaultValue={record?.position ?? 0} required />
    </div>
    <Area label="列表摘要" name="summary" value={record?.summary} maximum={2000} />
    <MediaSelector initialId={record?.coverAssetId ?? null} />
    {kind === "services" && <>
      <Area label="业务介绍" name="description" value={details?.description} />
      <Area label="适用场景" name="scenes" value={details?.scenes.join("\n")} help="每行一项。" />
      <Area label="服务内容" name="offerings" value={details?.offerings.join("\n")} />
      <Area label="制作流程" name="workflow" value={stepText(details?.workflow)} help="每行一个步骤，步骤名称和说明用 | 分隔。" />
      <Area label="交付形式" name="deliverables" value={details?.deliverables.join("\n")} />
      <Area label="技术优势" name="strengths" value={details?.strengths.join("\n")} />
      <fieldset className={ui.field}><legend>关联商业案例</legend>
        {options.projectOptions.map((item) => <label key={item.id}><input type="checkbox" name="cases" value={item.id}
          defaultChecked={record?.projectIds?.includes(item.id)} /> {item.title}</label>)}
      </fieldset>
    </>}
    {kind === "technology" && <Area label="技术介绍" name="description" value={record?.description} />}
    {kind === "lab" ? <DemoFields record={record} options={options.technologyOptions} mode={mode} selectMode={setMode} />
      : <>
        <BlockList label="服务与技术区块" items={items} setItems={setItems} />
        <button className={ui.button} type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? "关闭区块预览" : "预览内容区块"}</button>
        {preview && <ProjectBlocks preview blocks={ordered(items)} />}
      </>}
    <label><input type="checkbox" name="publicAuthorized" defaultChecked={record?.publicAuthorized} /> 内容已获公开授权</label>
    {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    <div className={ui.actions}><button className={ui.button} type="button" disabled={busy} onClick={onClose}>取消</button>
      <button className={ui.button} data-kind="primary" type="submit" disabled={busy}>{busy ? "保存中…" : "保存草稿"}</button></div>
  </form>;
}
