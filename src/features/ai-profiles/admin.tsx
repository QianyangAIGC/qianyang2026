"use client";

import { useState, type FormEvent } from "react";
import { DataTable, FormDialog, StatusIndicator } from "@/components/admin/controls";
import { FormField } from "@/components/studio/controls";
import { StudioIcon } from "@/components/studio/primitives";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import type { GatewayReply } from "@/features/ai-gateway/contracts";
import type { getProfile, profileWorkspace } from "@/server/studio/ai/profiles";
import { draftInput, profileFields, type ProfileDraft, type ProfileRevision } from "./contracts";
import styles from "./admin.module.css";

type Workspace = Awaited<ReturnType<typeof profileWorkspace>>;
type Detail = Awaited<ReturnType<typeof getProfile>>;
type Choice = { profileId: string; revision: ProfileRevision };
type Preview = Choice & { result?: GatewayReply; error?: string };
const endpoint = "/api/v1/admin/ai-profiles";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "无法完成操作。";
const multiline = [
  ["role", "角色定位", 500], ["systemPrompt", "系统提示词", 8000], ["structure", "回答结构", 1600],
  ["style", "语言风格", 800], ["welcome", "欢迎语", 500], ["questions", "推荐问题（每行一项）", 2100],
  ["prohibitions", "禁止事项（每行一项）", 3100],
] as const;

export function ProfilesWorkspace({ initial }: { initial: Workspace }) {
  const [data, setData] = useState(initial);
  const [detail, setDetail] = useState<Detail>();
  const [editor, setEditor] = useState<{ revision?: ProfileRevision; create?: boolean }>();
  const [copy, setCopy] = useState<ProfileRevision>();
  const [confirm, setConfirm] = useState<{ action: "publish" | "disable" | "rollback"; row: ProfileRevision }>();
  const [choices, setChoices] = useState<Choice[]>([]);
  const [results, setResults] = useState<Preview[]>([]);
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = detail?.revisions.find((row) => row.status === "published");
  const actions = { publish: "发布", disable: "停用", rollback: "回滚" } as const;

  async function load(id: string) { setDetail(await adminRequest<Detail>(`${endpoint}/${id}`)); }
  async function mutate(task: () => Promise<{ id: string }>, message: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { id } = await task();
      const [workspace, selected] = await Promise.all([adminRequest<Workspace>(endpoint), adminRequest<Detail>(`${endpoint}/${id}`)]);
      setData(workspace); setDetail(selected); setEditor(undefined); setCopy(undefined); setConfirm(undefined);
      setNotice(message);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  function choose(row: ProfileRevision) {
    if (!detail) return;
    setChoices((prior) => prior.some(({ revision }) => revision.id === row.id) ? prior
      : [...prior, { profileId: detail.id, revision: row }].slice(-2));
    setResults([]);
  }

  async function test(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setTesting(true);
    setResults([]);
    try {
      for (const choice of choices) {
        const { profileId, revision } = choice;
        try {
          const result = await adminRequest<GatewayReply>(`${endpoint}/${profileId}/test`, adminJson("POST", {
            versionId: revision.id, message: fields.get("message"), pagePath: fields.get("pagePath") || undefined,
          }));
          setResults((prior) => [...prior, { ...choice, result }]);
        } catch (failure) { setResults((prior) => [...prior, { ...choice, error: errorMessage(failure) }]); }
      }
    } finally { setTesting(false); }
  }

  return <>
    {notice && <p role="status">{notice}</p>}
    {error && !editor && !copy && !confirm && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    <section className={styles.section} aria-label="回答范式列表">
      <div className={ui.actions}><button type="button" className={ui.button} data-kind="primary"
        onClick={() => { setError(""); setEditor({ create: true }); }}>新建范式</button></div>
      <DataTable label="企业 AI 模式" rows={data.profiles} columns={[
        { key: "name", label: "范式", cell: (row) => <><strong>{row.name}</strong><small>{row.key}</small></> },
        { key: "status", label: "状态", cell: (row) => <StatusIndicator state={row.enabled ? "published" : "draft"}>
          {row.enabled ? `已发布 · v${row.publishedVersion}` : row.publishedVersion ? "已停用" : "草稿"}</StatusIndicator> },
        { key: "version", label: "最新版本", cell: (row) => row.latestVersion ? `v${row.latestVersion}` : "—" },
        { key: "open", label: "操作", cell: (row) => <button type="button" className={ui.button} disabled={busy}
          onClick={() => { setError(""); void load(row.id).catch((failure) => setError(errorMessage(failure))); }}>管理范式</button> },
      ]} />
    </section>
    {detail && <section className={styles.section} aria-label="范式版本记录">
      <div className={ui.actions}><h2>{detail.name} · 版本记录</h2>
        <button type="button" className={ui.button} onClick={() => { setError(""); setEditor({ revision: detail.revisions[0] }); }}>编辑为新草稿</button>
        {detail.enabled && current && <button type="button" className={ui.button} onClick={() => { setError(""); setConfirm({ action: "disable", row: current }); }}>停用范式</button>}
      </div>
      <ul className={styles.history}>{detail.revisions.map((row) => <li key={row.id}>
        <span><strong>v{row.version} · {row.name}</strong>{" "}
          <StatusIndicator state={row.status}>{row.status === "hidden" ? "历史发布" : row.status === "published" && !detail.enabled ? "已停用" : undefined}</StatusIndicator>
          {row.restoredFromId && ` · 回滚自 v${detail.revisions.find((item) => item.id === row.restoredFromId)?.version ?? "?"}`}
        </span>
        <div className={ui.actions}>
          <button type="button" className={ui.button} onClick={() => { setError(""); setEditor({ revision: row }); }}>查看及编辑</button>
          <button type="button" className={ui.button} onClick={() => { setError(""); setCopy(row); }}>复制</button>
          <button type="button" className={ui.button} disabled={testing} onClick={() => choose(row)}>加入试答</button>
          {(row.status === "draft" && row.id === detail.revisions[0]?.id || row.status === "published" && !detail.enabled)
            && <button type="button" className={ui.button} onClick={() => { setError(""); setConfirm({ action: "publish", row }); }}>发布</button>}
          {row.status === "hidden" && row.publishedAt && <button type="button" className={ui.button}
            onClick={() => { setError(""); setConfirm({ action: "rollback", row }); }}>回滚到此版本</button>}
        </div>
      </li>)}</ul>
    </section>}
    <section className={styles.section} aria-label="试答对比">
      <h2>试答对比</h2>
      {!choices.length ? <p className={ui.feedback}>从版本记录加入最多两个版本，以同一问题试答。</p> : <>
        <ul className={styles.history}>{choices.map(({ revision }) => <li key={revision.id}>
          <span>{revision.name} · v{revision.version}</span>
          <button type="button" className={ui.button} disabled={testing} onClick={() => {
            setChoices((prior) => prior.filter((item) => item.revision.id !== revision.id)); setResults([]);
          }}>移除</button>
        </li>)}</ul>
        <form onSubmit={(event) => void test(event)} className={styles.columns}>
          <FormField name="message" label="试答问题" required maxLength={2000} disabled={testing} />
          <FormField name="pagePath" label="企业页面路径（可选）" placeholder="/services" maxLength={160} disabled={testing} />
          <button type="submit" className={ui.button} data-kind="primary" disabled={testing}>{testing ? "生成中…" : "开始试答"}</button>
        </form>
        <div className={styles.columns} aria-live="polite">{results.map(({ revision, result, error: failure }) => <article className={styles.result} key={revision.id}>
          <h3>{revision.name} · v{revision.version}</h3>
          {failure && <p role="alert">{failure}</p>}
          {result && <><small>模型 {result.model}</small><p>{result.text}</p>
            <ul aria-label="引用">{result.citations?.map((item, index) => <li key={index}>[{index + 1}] {item.fileName} · v{item.version}{item.page ? ` · 第 ${item.page} 页` : ""}</li>)}</ul>
          </>}
        </article>)}</div>
      </>}
    </section>
    {editor && <DraftEditor key={editor.revision?.id ?? "blank"} workspace={data} revision={editor.revision} create={!!editor.create}
      error={error} busy={busy} close={() => { setEditor(undefined); setError(""); }} onSave={(draft, key) => void mutate(() => editor.create
        ? adminRequest(endpoint, adminJson("POST", { ...draft, key }))
        : adminRequest(`${endpoint}/${detail?.id}`, adminJson("PUT", { expectedLatest: detail?.revisions[0]?.version ?? 0, draft })), "草稿已保存。")} />}
    {copy && <FormDialog title="复制回答范式" description={`复制 ${copy.name} · v${copy.version} 为独立草稿。`} busy={busy} onClose={() => setCopy(undefined)}>
      <form onSubmit={(event) => {
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        void mutate(() => adminRequest(`${endpoint}/${detail?.id}`, adminJson("PATCH", {
          action: "copy", versionId: copy.id, name: input.get("name"), key: input.get("key"),
        })), "已复制为新草稿。");
      }}>
        <FormField label="新范式名称" name="name" defaultValue={`${copy.name} 副本`} required maxLength={120} />
        <FormField label="新范式标识" name="key" required maxLength={60} />
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={ui.button} disabled={busy}>复制为草稿</button>
      </form>
    </FormDialog>}
    {confirm && <FormDialog title={`${actions[confirm.action]}回答范式`} description={`${confirm.row.name} · v${confirm.row.version}`}
      busy={busy} onClose={() => setConfirm(undefined)}>
      {error && <p role="alert">{error}</p>}
      <button type="button" className={ui.button} disabled={busy} onClick={() => void mutate(() =>
        adminRequest(`${endpoint}/${detail?.id}`, adminJson("PATCH", { action: confirm.action, versionId: confirm.row.id })), `${actions[confirm.action]}成功。`)}>
        确认{actions[confirm.action]}
      </button>
    </FormDialog>}
  </>;
}

function DraftEditor({ revision, workspace, create, error, busy, close, onSave }: {
  revision?: ProfileRevision; workspace: Workspace; create: boolean; error: string; busy: boolean;
  close: () => void; onSave: (draft: ProfileDraft, key: FormDataEntryValue | null) => void;
}) {
  const [modelId, setModelId] = useState(revision?.modelId ?? "");
  const [iconId, setIconId] = useState(revision?.iconId ?? "");
  const [examples, setExamples] = useState(revision?.examples ?? []);
  const [localError, setLocalError] = useState("");
  const model = workspace.models.find((item) => item.id === modelId);
  const icon = workspace.icons.find((item) => item.id === iconId);
  const inaccessible = revision?.knowledgeIds.filter((id) => !workspace.bases.some((base) => base.id === id)) ?? [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const lines = (value: FormDataEntryValue | null) => String(value ?? "").split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
    const textFields = Object.fromEntries(Object.keys(profileFields.shape).map((name) => [name,
      name === "publicMode" ? data.has(name) : name === "questions" || name === "prohibitions" ? lines(data.get(name)) : data.get(name)]));
    const parsed = draftInput.safeParse({ ...textFields, name: data.get("name"), modelId: modelId || null, iconId: iconId || null,
      systemPrompt: data.get("systemPrompt"), examples, knowledgeIds: [...data.getAll("knowledge"), ...(data.has("dropUnavailable") ? [] : inaccessible)] });
    if (!parsed.success) { setLocalError("请检查必填内容、提示词长度及列表数量。"); return; }
    setLocalError(""); onSave(parsed.data, data.get("key"));
  }

  return <FormDialog wide title={create ? "新建企业回答范式" : "编辑回答范式"} description="每次保存生成独立草稿。发布后在下一次问答读取。"
    busy={busy} onClose={close}><form onSubmit={submit}>
    <div className={styles.columns}>
      <FormField label="中文名称" name="name" required maxLength={120} defaultValue={revision?.name} />
      <FormField label="英文名称" name="englishName" maxLength={120} defaultValue={revision?.englishName} />
      {create && <FormField label="范式标识" name="key" required maxLength={60} placeholder="business-advisor" />}
      <label className={ui.field}>图标<select aria-label="图标" className={ui.select} value={iconId} onChange={(event) => setIconId(event.target.value)}>
        <option value="">无图标</option>
        {iconId && !icon && <option value={iconId}>原图标已停用</option>}
        {workspace.icons.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select>{icon && <span className={styles.icon}><StudioIcon name={icon.key} size={16} />{icon.label}</span>}</label>
      <label className={ui.field}>关联模型<select aria-label="关联模型" className={ui.select} value={modelId} onChange={(event) => setModelId(event.target.value)}>
        <option value="">待配置</option>
        {modelId && !model && <option value={modelId}>原模型已停用</option>}
        {workspace.models.map((item) => <option key={item.id} value={item.id}>{item.name}{item.supportsPrompt ? "" : " · 动态提示词不可用"}</option>)}
      </select>{model && !model.supportsPrompt && <small>此协议仅可保存草稿。Coze 工作流需要独立确认输入输出契约。</small>}</label>
    </div>
    {multiline.map(([name, label, size]) => <label className={ui.field} key={name}>{label}
      <textarea className={ui.input} name={name} required={name === "systemPrompt"} maxLength={size} rows={name === "systemPrompt" ? 5 : 2}
        defaultValue={name === "questions" || name === "prohibitions" ? revision?.[name].join("\n") : revision?.[name]} />
    </label>)}
    <label><input type="checkbox" name="publicMode" defaultChecked={revision?.publicMode} /> 发布后在访客顾问显示此范式</label>
    <fieldset><legend>授权知识库</legend><div className={styles.checklist}>
      {workspace.bases.map((base) => <label key={base.id}><input name="knowledge" type="checkbox" value={base.id}
        defaultChecked={revision?.knowledgeIds.includes(base.id)} /> {base.title} · {base.visibility === "public" ? "公开" : "内部"}</label>)}
      {!workspace.bases.length && <span>暂无可选知识库。</span>}
    </div>{!!inaccessible.length && <label><input type="checkbox" name="dropUnavailable" /> 移除 {inaccessible.length} 个已停用或未授权的关联</label>}</fieldset>
    <fieldset><legend>Few-shot 问答示例</legend>
      {examples.map((example, index) => <div key={index} className={styles.example}>
        <FormField label={`示例 ${index + 1} · 问题`} value={example.question} maxLength={400} required
          onChange={(event) => { const value = event.target.value; setExamples((items) => items.map((item, i) => i === index ? { ...item, question: value } : item)); }} />
        <label className={ui.field}>示例 {index + 1} · 答复<textarea className={ui.input} value={example.answer} maxLength={1000} required
          onChange={(event) => { const value = event.target.value; setExamples((items) => items.map((item, i) => i === index ? { ...item, answer: value } : item)); }} /></label>
        <button type="button" className={ui.button} onClick={() => setExamples((items) => items.filter((_, i) => i !== index))}>移除示例</button>
      </div>)}
      <button type="button" className={ui.button} disabled={examples.length >= 5} onClick={() => setExamples((items) => [...items, { question: "", answer: "" }])}>添加问答示例</button>
    </fieldset>
    {(localError || error) && <p role="alert">{localError || error}</p>}
    <button type="submit" className={ui.button} data-kind="primary" disabled={busy}>保存草稿</button>
  </form></FormDialog>;
}
