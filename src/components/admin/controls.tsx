"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Dialog } from "@/components/studio/controls";
import { adminRequest } from "@/features/admin/http";
import type { MediaOption, ProjectQuery } from "@/features/admin/contracts";
import type { AssetKind } from "@/features/assets/contracts";
import { MediaImageUpload } from "@/features/assets/image-upload";
import styles from "./workspace.module.css";

type Column<T> = { key: string; label: string; cell: (row: T) => ReactNode };
export function DataTable<T extends { id: string }>({ rows, columns, label }: { rows: T[]; columns: Column<T>[]; label: string }) {
  return <div className={styles.tableRegion} role="region" aria-label={label} tabIndex={0}>
    <table className={styles.table}><caption className={styles.screenReader}>{label}</caption>
      <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>{columns.map((column) => <td key={column.key}>{column.cell(row)}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

export function StatusIndicator({ state, children }: { state: string; children?: ReactNode }) {
  const label = { draft: "草稿", published: "已发布", hidden: "已隐藏", pending: "待开发", enabled: "已配置" }[state];
  return <span className={styles.tag} data-state={state}>{children ?? label ?? state}</span>;
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <nav aria-label="作品分页" className={styles.pagination}>
    <span>共 {total} 条 · 第 {page} / {pages} 页</span>
    <div className={styles.actions}>
      <button type="button" className={styles.button} disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
      <button type="button" className={styles.button} disabled={page >= pages} onClick={() => onPage(page + 1)}>下一页</button>
    </div>
  </nav>;
}

export function SearchFilter({ onSearch }: { onSearch: (query: ProjectQuery) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSearch({ q: String(data.get("keywords") ?? "").trim(), status: data.get("status") as ProjectQuery["status"], page: 1 });
  }
  return <form className={styles.filters} onSubmit={submit} onReset={() => onSearch({ q: "", status: "all", page: 1 })}>
    <label className={styles.searchField}>作品关键词<input className={styles.input} name="keywords" type="search" maxLength={100} placeholder="搜索名称或链接标识" /></label>
    <label>发布状态<select className={styles.select} name="status">
      <option value="all">全部状态</option><option value="draft">草稿</option>
      <option value="published">已发布</option><option value="hidden">已隐藏</option>
    </select></label>
    <button className={styles.button} type="submit">筛选</button>
    <button className={styles.button} type="reset">重置</button>
  </form>;
}

type DialogShell = { title: string; description: string; onClose: () => void; busy: boolean };

export function FormDialog({ title, description, children, onClose, busy, wide }: DialogShell & { children: ReactNode; wide?: boolean }) {
  return <Dialog open wide={wide} onOpenChange={(open) => { if (!open && !busy) onClose(); }} title={title} description={description}>
    <div className={styles.dialogBody}>{children}</div>
  </Dialog>;
}

export function ConfirmDialog({ title, description, onClose, onConfirm, busy, error, danger = false }: DialogShell & {
  onConfirm: () => void; error: string; danger?: boolean;
}) {
  return <FormDialog title={title} description={description} onClose={onClose} busy={busy}>
    {error && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
    <div className={styles.actions}>
      <button type="button" className={styles.button} onClick={onClose} disabled={busy}>取消</button>
      <button type="button" className={styles.button} data-kind={danger ? "danger" : "primary"} onClick={onConfirm} disabled={busy}>
        {busy ? "处理中…" : danger ? "确认删除" : "确认"}
      </button>
    </div>
  </FormDialog>;
}

export function MediaSelector({ initialId, kind = "image", fieldName = "cover", label = "封面素材", visibility, scope, onSelect }: {
  initialId: string | null;
  kind?: AssetKind | "all" | "attachment" | "hero";
  fieldName?: string;
  label?: string;
  visibility?: "public" | "private";
  scope?: "site" | "knowledge";
  onSelect?: (id: string | null) => void;
}) {
  const [selection, setSelection] = useState(initialId ?? "");
  const [text, setText] = useState("");
  const [search, setSearch] = useState({ q: "", attempt: 0 });
  const [result, setResult] = useState<{ items?: MediaOption[]; error?: string }>({});
  const [uploaded, setUploaded] = useState<MediaOption>();
  const supportsImageUpload = scope !== "knowledge" && (kind === "image" || kind === "hero");
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: search.q, kind });
    if (visibility) params.set("visibility", visibility);
    if (scope) params.set("scope", scope);
    void adminRequest<MediaOption[]>(`/api/v1/admin/media?${params}`, { signal: controller.signal })
      .then((items) => { if (!controller.signal.aborted) setResult({ items }); })
      .catch((error: Error) => { if (!controller.signal.aborted) setResult({ error: error.message }); });
    return () => controller.abort();
  }, [search, kind, visibility, scope]);
  function applySearch() {
    setResult({});
    setSearch({ q: text.trim(), attempt: search.attempt + 1 });
  }
  const searchControl = <div className={styles.actions}>
      <input type="search" className={styles.input} value={text} maxLength={100} placeholder="按文件名查找" aria-label="搜索素材"
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); applySearch(); } }} />
      <button type="button" className={styles.button} onClick={applySearch}>查找素材</button>
    </div>;
  return <fieldset className={styles.field}>
    <legend>{label}</legend>
    {supportsImageUpload && <MediaImageUpload label={label} visibility={scope === "site" ? "public" : visibility}
      onUploaded={(asset) => {
        setUploaded({ id: asset.id, fileName: asset.name, visibility: asset.visibility });
        setSelection(asset.id);
        setText("");
        setSearch((current) => ({ q: "", attempt: current.attempt + 1 }));
        onSelect?.(asset.id);
      }} />}
    {supportsImageUpload ? <details className={styles.mediaSearch}>
      <summary>筛选已有素材</summary>
      {searchControl}
    </details> : searchControl}
    <select className={styles.select} name={fieldName} aria-label={`选择${label}`} value={selection} onChange={(event) => {
      setSelection(event.currentTarget.value);
      onSelect?.(event.currentTarget.value || null);
    }}>
      <option value="">{fieldName === "cover" ? "无封面" : "不选择素材"}</option>
      {selection && !result.items?.some((option) => option.id === selection) &&
        <option value={selection}>{uploaded?.id === selection ? uploaded.fileName : "保留所选素材"}</option>}
      {result.items?.map((option) => <option key={option.id} value={option.id}>{option.fileName} · {option.visibility === "public" ? "公开" : "私有"}</option>)}
    </select>
    <p className={styles.subtle} role={result.error ? "alert" : "status"}>{result.error
      ?? (result.items ? (result.items.length ? (fieldName === "cover" ? "发布时仅允许已就绪的公开封面。" : "仅展示已就绪素材。") : "没有匹配的素材。") : "正在读取素材…")}</p>
  </fieldset>;
}
