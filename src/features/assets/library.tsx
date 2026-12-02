"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DataTable, FormDialog, ConfirmDialog, Pagination } from "@/components/admin/controls";
import control from "@/components/admin/workspace.module.css";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/studio/primitives";
import { adminJson, adminRequest } from "@/features/admin/http";
import {
  assetKinds, assetKindNames, assetMetadataSchema, assetQuerySchema,
  type AssetPage, type AssetQuery, type AssetReference, type AssetRow,
} from "./contracts";
import { AssetUploads } from "./upload";
import { assetFile, AssetPreview } from "./preview";
import { EmbedWorkspace } from "./embed-workspace";
import type { SavedEmbed } from "./embed";
import styles from "./workspace.module.css";

type DialogState = { mode: "preview" | "edit" | "delete"; asset: AssetRow };
const endpoint = "/api/v1/admin/assets";
const defaults: AssetQuery = { q: "", kind: "all", visibility: "all", category: "", tag: "", page: 1 };
const readableSize = (size: number) => size < 1024 ? `${size} B` : size < 1048576
  ? `${(size / 1024).toFixed(1)} KiB` : `${(size / 1048576).toFixed(1)} MiB`;

function AssetDetails({ asset }: { asset: AssetRow }) {
  const [references, setReferences] = useState<AssetReference[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void adminRequest<AssetReference[]>(`${endpoint}/${asset.id}`, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setReferences(result); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [asset.id]);
  return <>
    <AssetPreview asset={asset} />
    <p>{assetKindNames[asset.kind]} · {readableSize(asset.size)} · {asset.visibility === "public" ? "公开" : "私有"}</p>
    <h3 className={styles.editorTitle}>引用关系</h3>
    {error ? <p role="alert">{error}</p> : !references ? <p role="status">正在查询引用…</p>
      : references.length === 0 ? <p>暂无业务引用。</p>
        : <ul>{references.map((item, index) => <li key={`${item.module}-${item.id}-${index}`}>{item.module} · {item.id}</li>)}</ul>}
    <a href={`${assetFile(asset.id)}?download=1`} className={control.button}>下载原文件</a>
  </>;
}

function EditAsset({ asset, onSave, onClose }: { asset: AssetRow; onSave: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = assetMetadataSchema.safeParse({
      name: data.get("name"),
      category: String(data.get("category") ?? "").trim() || null,
      tags: String(data.get("tags") ?? "").split(/[,，]/).map((value) => value.trim()).filter(Boolean),
      visibility: data.get("visibility"),
    });
    if (!result.success) { setError("检查名称、分类及标签长度，标签最多 12 个。"); return; }
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${endpoint}/${asset.id}`, adminJson("PATCH", result.data));
      onSave();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "保存失败。"); }
    finally { setBusy(false); }
  }
  return <FormDialog title="编辑素材" description="调整显示名称、分类、标签及访问权限。" busy={busy} onClose={onClose}>
    <form onSubmit={(event) => void save(event)}>
      <label className={control.field}>素材名称<input name="name" className={control.input} required maxLength={160} defaultValue={asset.name} /></label>
      <label className={control.field}>分类<input name="category" className={control.input} maxLength={48} defaultValue={asset.category ?? ""} placeholder="例如 品牌素材" /></label>
      <label className={control.field}>标签<input name="tags" className={control.input} maxLength={400} defaultValue={asset.tags.join("，")} placeholder="逗号分隔，最多 12 个" /></label>
      <label className={control.field}>访问权限<select name="visibility" className={control.select} defaultValue={asset.visibility}>
        <option value="private">私有 · 仅授权后台访问</option>
        {asset.kind !== "archive" && <option value="public">公开 · 持链接者可访问</option>}
      </select></label>
      {error && <p role="alert" data-error="true" className={control.feedback}>{error}</p>}
      <div className={control.actions}>
        <button type="submit" className={control.button} data-kind="primary" disabled={busy}>保存素材</button>
        <button type="button" className={control.button} disabled={busy} onClick={onClose}>取消</button>
      </div>
    </form>
  </FormDialog>;
}

export function AssetLibrary({ initial, initialEmbeds }: { initial: AssetPage; initialEmbeds: SavedEmbed[] }) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<"library" | "embed">("library");
  const [query, setQuery] = useState<AssetQuery>(defaults);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inflight = useRef<AbortController | null>(null);
  const triggers = useRef<HTMLElement | null>(null);
  useEffect(() => () => inflight.current?.abort(), []);

  async function reload(filter = query) {
    inflight.current?.abort();
    const controller = new AbortController();
    inflight.current = controller;
    setQuery(filter);
    setLoading(true);
    setListError("");
    try {
      const params = new URLSearchParams({ ...filter, page: String(filter.page) });
      const response = await adminRequest<AssetPage>(`${endpoint}?${params}`, { signal: controller.signal });
      if (!controller.signal.aborted) setData(response);
    } catch (failure) {
      if (!controller.signal.aborted) setListError(failure instanceof Error ? failure.message : "无法读取素材。");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = assetQuerySchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (params.success) void reload(params.data);
  }

  function open(asset: AssetRow, mode: DialogState["mode"]) {
    triggers.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError("");
    setDialog({ asset, mode });
  }

  function close() {
    setDialog(null);
    requestAnimationFrame(() => { if (triggers.current?.isConnected) triggers.current.focus(); });
  }

  async function remove(asset: AssetRow) {
    setBusy(true);
    setError("");
    try {
      const result = await adminRequest<{ cleaned: boolean }>(`${endpoint}/${asset.id}`, { method: "DELETE" });
      setNotice(result.cleaned ? "素材已删除。" : "索引已删除，文件等待清理。");
      close();
      void reload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "删除失败。"); }
    finally { setBusy(false); }
  }

  return <>
    <div className={styles.tabs} role="group" aria-label="素材资源类型">
      <button type="button" aria-pressed={tab === "library"} className={control.button} onClick={() => setTab("library")}>文件素材</button>
      <button type="button" aria-pressed={tab === "embed"} className={control.button} onClick={() => setTab("embed")}>嵌入与视频链接</button>
    </div>
    <div hidden={tab !== "embed"}><EmbedWorkspace initial={initialEmbeds} /></div>
    <div hidden={tab !== "library"}>
      <AssetUploads onUploaded={() => { setNotice("素材索引已更新。"); void reload({ ...query, page: 1 }); }} />
      <form className={styles.filters} onSubmit={search} onReset={() => void reload(defaults)}>
        <label>素材关键词<input className={control.input} name="q" type="search" maxLength={100} placeholder="显示名称或文件名" /></label>
        <label>文件类型<select className={control.select} name="kind"><option value="all">全部类型</option>
          {assetKinds.map((kind) => <option key={kind} value={kind}>{assetKindNames[kind]}</option>)}
        </select></label>
        <label>访问权限<select className={control.select} name="visibility"><option value="all">全部权限</option><option value="public">公开</option><option value="private">私有</option></select></label>
        <label>分类<input className={control.input} name="category" maxLength={48} /></label>
        <label>标签<input className={control.input} name="tag" maxLength={32} /></label>
        <button type="submit" className={control.button}>筛选</button><button type="reset" className={control.button}>重置</button>
      </form>
      <p role="status" className={control.feedback}>{notice}</p>
      {listError ? <ErrorState title="加载素材失败" description={listError} action={<button className={control.button} onClick={() => void reload()}>重试</button>} />
        : loading ? <LoadingSkeleton label="正在读取素材" />
          : data.rows.length === 0 ? <EmptyState title="暂无符合条件的素材" description="上传新素材或调整筛选条件。" />
            : <DataTable label="素材列表" rows={data.rows} columns={[
              { key: "name", label: "素材", cell: (row) => <><strong>{row.name}</strong><small>{row.fileName}</small></> },
              { key: "kind", label: "类型", cell: (row) => <>{assetKindNames[row.kind]}<small>{readableSize(row.size)}</small></> },
              { key: "category", label: "分类与标签", cell: (row) => <>{row.category ?? "未分类"}{row.tags.length > 0 && <small>{row.tags.join(" · ")}</small>}</> },
              { key: "visibility", label: "权限", cell: (row) => row.visibility === "public" ? "公开" : "私有" },
              { key: "actions", label: "操作", cell: (row) => <div className={control.actions}>
                <button className={control.button} onClick={() => open(row, "preview")}>预览与引用</button>
                <button className={control.button} onClick={() => open(row, "edit")}>编辑</button>
                <a className={control.button} href={`${assetFile(row.id)}?download=1`}>下载</a>
                <button className={control.button} data-kind="danger" onClick={() => open(row, "delete")}>删除</button>
              </div> },
            ]} />}
      {!listError && !loading && <Pagination page={data.page} total={data.total} pageSize={data.pageSize}
        onPage={(page) => void reload({ ...query, page })} />}
    </div>
    {dialog?.mode === "preview" && <FormDialog title={dialog.asset.name} description="素材预览与业务引用。" busy={false} onClose={close}><AssetDetails asset={dialog.asset} /></FormDialog>}
    {dialog?.mode === "edit" && <EditAsset asset={dialog.asset} onClose={close} onSave={() => { close(); setNotice("素材已保存。"); void reload(); }} />}
    {dialog?.mode === "delete" && <ConfirmDialog title="删除素材" description={`将从资源库删除「${dialog.asset.name}」。被引用的素材无法直接删除。`}
      onClose={close} onConfirm={() => void remove(dialog.asset)} busy={busy} error={error} danger />}
  </>;
}
