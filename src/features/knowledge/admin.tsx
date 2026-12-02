"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog, DataTable, FormDialog, MediaSelector, StatusIndicator } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { FormField } from "@/components/studio/controls";
import { adminJson, adminRequest } from "@/features/admin/http";
import { AssetUploads } from "@/features/assets/upload";
import { knowledgeBaseInput, knowledgeDocumentInput, knowledgeStates, type KnowledgeBaseRecord, type KnowledgeCitation,
  type KnowledgeDocumentRecord, type KnowledgeRevision } from "./contracts";
import styles from "./admin.module.css";

type Workspace = { bases: KnowledgeBaseRecord[]; documents: KnowledgeDocumentRecord[]; accounts: { id: string; name: string }[] };
const api = "/api/v1/admin/knowledge";
const actionLabels = { enable: "启用", disable: "停用", delete: "删除", retry: "重试" } as const;
type DocAction = keyof typeof actionLabels;
type Editor = { kind: "base"; row?: KnowledgeBaseRecord } | { kind: "document"; row?: KnowledgeDocumentRecord };

export function KnowledgeWorkspace({ initial, canUpload }: { initial: Workspace; canUpload: boolean }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [baseId, setBaseId] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmation, setConfirmation] = useState<{ row: KnowledgeDocumentRecord; action: DocAction }>();
  const [versions, setVersions] = useState<{ row: KnowledgeDocumentRecord; items: KnowledgeRevision[] }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const pending = snapshot.documents.some(({ state, failure }) => !failure && ["pending", "processing", "deleting"].includes(state));

  useEffect(() => {
    if (!pending) return;
    const interval = window.setInterval(() => {
      void adminRequest<Workspace>(`${api}${baseId ? `?baseId=${baseId}` : ""}`).then(setSnapshot).catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(interval);
  }, [baseId, pending]);

  async function refresh(message = "", filter = baseId) {
    setSnapshot(await adminRequest<Workspace>(`${api}${filter ? `?baseId=${filter}` : ""}`));
    setNotice(message);
  }

  function handleError(failure: unknown) { setError(failure instanceof Error ? failure.message : "知识库请求失败。"); }

  async function transition() {
    if (!confirmation) return;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${api}/documents/${confirmation.row.id}`, adminJson("PATCH", {
        action: confirmation.action, version: confirmation.row.stateVersion,
      }));
      setConfirmation(undefined);
      await refresh(`已提交「${confirmation.row.title}」的${actionLabels[confirmation.action]}操作。`);
    } catch (failure) { handleError(failure); }
    finally { setBusy(false); }
  }

  return <>
    {notice && <p role="status" className={ui.feedback}>{notice}</p>}
    {error && !confirmation && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    <section className={styles.section}>
      <div className={ui.actions}><h2>知识库与访问权限</h2>
        <button type="button" className={ui.button} data-kind="primary" onClick={() => setEditor({ kind: "base" })}>新建知识库</button></div>
      <DataTable label="知识库列表" rows={snapshot.bases} columns={[
        { key: "title", label: "名称", cell: (row) => <><strong>{row.title}</strong><small>{row.key}</small></> },
        { key: "visibility", label: "范围", cell: (row) => row.visibility === "public" ? "公开" : "企业内部" },
        { key: "state", label: "状态", cell: (row) => <StatusIndicator state={row.enabled ? "published" : "hidden"}>{row.enabled ? "已启用" : "已停用"}</StatusIndicator> },
        { key: "members", label: "授权账号", cell: (row) => row.userIds.length },
        { key: "actions", label: "操作", cell: (row) => <button type="button" className={ui.button}
          onClick={() => setEditor({ kind: "base", row })}>编辑权限</button> },
      ]} />
    </section>

    <section className={styles.section}>
      <h2>文档与索引</h2>
      {canUpload && <details><summary>上传私有原件</summary><AssetUploads documentsOnly onUploaded={() => setNotice("文件已入库。新建文档时可选择已上传的原件。")} /></details>}
      <div className={ui.filters}>
        <label>筛选知识库<select aria-label="筛选知识库" className={ui.select} value={baseId} onChange={(event) => {
          const id = event.target.value;
          setBaseId(id);
          void refresh("", id).catch(handleError);
        }}><option value="">全部知识库</option>{snapshot.bases.map((base) => <option key={base.id} value={base.id}>{base.title}</option>)}</select></label>
        <button type="button" className={ui.button} data-kind="primary" onClick={() => setEditor({ kind: "document" })}>新建知识文档</button>
        <button type="button" className={ui.button} onClick={() => void refresh().catch(handleError)}>刷新进度</button>
      </div>
      {snapshot.documents.length ? <DataTable label="知识文档列表" rows={snapshot.documents} columns={[
        { key: "title", label: "文档名称", cell: (row) => <><strong>{row.title}</strong><small>{row.fileName}</small></> },
        { key: "scope", label: "引用授权", cell: (row) => row.publicAuthorized ? "已授权公开引用" : "限授权账号" },
        { key: "version", label: "版本", cell: (row) => <>{row.version}{row.indexedVersion !== null && <small>可检索版本 {row.indexedVersion}</small>}</> },
        { key: "state", label: "索引状态", cell: (row) => <>
          <StatusIndicator state={row.state === "indexed" ? "published" : row.state === "failed" ? "hidden" : "draft"}>
            {knowledgeStates[row.state]}
          </StatusIndicator>
          {row.failure ? <small role="alert">{row.failure}</small> : ["pending", "processing"].includes(row.state)
            && <progress className={styles.progress} max={100} value={row.progress} aria-label={`${row.title}的处理进度`} />}
        </> },
        { key: "actions", label: "操作", cell: (row) => <div className={ui.actions}>
          {row.state !== "deleting" && <button type="button" className={ui.button} onClick={() => setEditor({ kind: "document", row })}>更新文档</button>}
          <button type="button" className={ui.button} onClick={() => void adminRequest<KnowledgeRevision[]>(`${api}/documents/${row.id}`)
            .then((items) => setVersions({ row, items })).catch(handleError)}>版本记录</button>
          {((row.state === "deleting" ? row.failure ? ["retry"] : [] : [row.enabled ? "disable" : "enable", "delete", ...(row.failure ? ["retry"] : [])]) as DocAction[])
            .map((action) => <button key={action} type="button" className={ui.button} onClick={() => { setError(""); setConfirmation({ row, action }); }}>{actionLabels[action]}</button>)}
        </div> },
      ]} /> : <p className={ui.feedback}>此范围暂无文档。</p>}
    </section>

    <KnowledgePreview bases={snapshot.bases} />
    {editor && <KnowledgeEditor key={editor.row?.id ?? editor.kind} editor={editor} workspace={snapshot} baseId={baseId}
      close={() => setEditor(null)} onSaved={async () => { setEditor(null); await refresh("已保存知识配置。"); }} />}
    {confirmation && <ConfirmDialog title={`${actionLabels[confirmation.action]}知识文档`}
      description={confirmation.action === "delete" ? "提交后停止召回并清理索引，素材库保留私有原件。" : `更新「${confirmation.row.title}」的处理状态。`}
      danger={confirmation.action === "delete"} busy={busy} error={error} onClose={() => setConfirmation(undefined)} onConfirm={() => void transition()} />}
    {versions && <FormDialog title="文档版本记录" description={versions.row.title} onClose={() => setVersions(undefined)} busy={false}>
      <ul className={styles.results}>{versions.items.map((item) => <li key={item.version}>
        <strong>版本 {item.version} · {item.fileName}</strong>
        <p><small>{new Date(item.createdAt).toLocaleString("zh-CN")} · {item.indexedAt ? `${item.chunkCount} 个片段` : "尚无索引"}</small></p>
        <a href={`${api}/documents/${versions.row.id}/source?version=${item.version}`}>下载私有原件</a>
      </li>)}</ul>
    </FormDialog>}
  </>;
}

function KnowledgeEditor({ editor, workspace, baseId, close, onSaved }: {
  editor: Editor; workspace: Workspace; baseId: string; close: () => void; onSaved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = editor.kind === "base" ? editor.row : undefined;
  const document = editor.kind === "document" ? editor.row : undefined;
  const [sourceBase, setSourceBase] = useState(document?.baseId || baseId || workspace.bases[0]?.id || "");
  const [publicReady, setPublicReady] = useState(false);
  const isPublic = workspace.bases.find(({ id }) => id === sourceBase)?.visibility === "public";
  const title = editor.kind === "base" ? base ? "编辑知识库权限" : "新建知识库" : document ? "更新知识文档" : "新建知识文档";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const parsed = editor.kind === "base" ? knowledgeBaseInput.safeParse({ title: fields.get("title"), key: fields.get("key"),
      enabled: fields.has("enabled"), visibility: fields.get("visibility"), userIds: fields.getAll("user") })
      : knowledgeDocumentInput.safeParse({ title: fields.get("title"), baseId: sourceBase, sourceAssetId: fields.get("source"),
        enabled: fields.has("enabled"), publicAuthorized: isPublic && publicReady });
    if (!parsed.success) { setError("请检查名称、知识库、授权和私有素材。"); return; }
    setError("");
    setBusy(true);
    const url = editor.kind === "base" ? base ? `${api}/bases/${base.id}` : api : `${api}/documents${document ? `/${document.id}` : ""}`;
    try {
      await adminRequest(url, base || document
        ? adminJson("PUT", { data: parsed.data, version: base?.version ?? document?.stateVersion })
        : adminJson("POST", parsed.data));
      await onSaved();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败。"); }
    finally { setBusy(false); }
  }

  return <FormDialog title={title} description={editor.kind === "base" ? "内部问答仅检索明确授权给当前账号的知识库。" : "原件保持私有。公开引用需要知识库与文档同时授权。"}
    wide busy={busy} onClose={close}>
    <form onSubmit={(event) => void submit(event)}>
      <FormField name="title" label={editor.kind === "base" ? "知识库名称" : "文档名称"} required maxLength={120} defaultValue={editor.row?.title} />
      {editor.kind === "base" ? <>
        <div className={styles.fields}>
          <FormField name="key" label="知识库标识" required defaultValue={base?.key} />
          <label className={ui.field}>访问级别<select aria-label="访问级别" name="visibility" defaultValue={base?.visibility ?? "private"} className={ui.select}>
            <option value="private">企业内部</option><option value="public">公开</option></select></label>
        </div>
        <label><input type="checkbox" name="enabled" defaultChecked={base?.enabled ?? true} /> 启用知识库</label>
        <fieldset><legend>授权企业账号</legend><div className={styles.grants}>
          {workspace.accounts.map((user) => <label key={user.id}><input type="checkbox" name="user" value={user.id}
            defaultChecked={base?.userIds.includes(user.id)} />{user.name}</label>)}
        </div></fieldset>
      </> : <>
        <label className={ui.field}>所属知识库<select aria-label="所属知识库" className={ui.select} value={sourceBase} onChange={(event) => {
          setSourceBase(event.target.value);
          setPublicReady(false);
        }}>{workspace.bases.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <MediaSelector label="知识文档原件" fieldName="source" scope="knowledge" kind="document" visibility="private"
          initialId={document?.sourceAssetId ?? null} onSelect={() => setPublicReady(false)} />
        <label><input type="checkbox" name="enabled" defaultChecked={document?.enabled ?? true} /> 启用并排队索引</label>
        {isPublic && <label><input type="checkbox" checked={publicReady} onChange={(event) => setPublicReady(event.target.checked)} />
          我确认本版本内容已获公开引用授权</label>}
      </>}
      {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
      <div className={ui.actions}><button type="button" className={ui.button} onClick={close} disabled={busy}>取消</button>
        <button type="submit" className={ui.button} data-kind="primary" disabled={busy}>{busy ? "保存中…" : "保存"}</button></div>
    </form>
  </FormDialog>;
}

function KnowledgePreview({ bases }: { bases: KnowledgeBaseRecord[] }) {
  const [records, setRecords] = useState<KnowledgeCitation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    setRecords(null);
    try {
      setRecords(await adminRequest<KnowledgeCitation[]>(`${api}/search`, adminJson("POST", {
        query: fields.get("query"), scope: fields.get("scope"), baseId: fields.get("baseId") || undefined, profileKey: fields.get("profile") || undefined,
      })));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "检索失败。"); }
    finally { setBusy(false); }
  }
  return <section className={styles.section}><h2>检索测试</h2>
    <form className={styles.fields} onSubmit={(event) => void search(event)}>
      <FormField name="query" label="查找内容" minLength={2} maxLength={300} required />
      <label className={ui.field}>身份范围<select aria-label="身份范围" name="scope" className={ui.select}>
        <option value="public">公开访客</option><option value="internal">当前企业账号</option></select></label>
      <label className={ui.field}>限定知识库<select name="baseId" className={ui.select}>
        <option value="">所有授权库</option>{bases.map((base) => <option key={base.id} value={base.id}>{base.title}</option>)}</select></label>
      <FormField name="profile" label="已发布范式标识（可选）" maxLength={60} />
      <button type="submit" className={ui.button} data-kind="primary" disabled={busy}>{busy ? "检索中…" : "检索"}</button>
    </form>
    {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    {records && (records.length ? <ul className={styles.results} aria-label="检索引用">{records.map((item, index) => <li key={index}>
      <strong>{item.title}</strong> <small><a href={`${api}/documents/${item.documentId}/source?version=${item.version}`}>{item.fileName}</a>
        {" · "}版本 {item.version}{item.page ? ` · 第 ${item.page} 页` : ""}</small>
      <p>{item.excerpt}</p>
    </li>)}</ul> : <p role="status">当前授权范围未找到匹配内容。</p>)}
  </section>;
}
