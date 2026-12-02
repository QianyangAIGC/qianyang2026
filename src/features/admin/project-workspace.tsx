"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingSkeleton, StudioIcon } from "@/components/studio/primitives";
import { ConfirmDialog, DataTable, Pagination, SearchFilter, StatusIndicator } from "@/components/admin/controls";
import styles from "@/components/admin/workspace.module.css";
import type { CategoryRow, ProjectPage, ProjectQuery, ProjectRow } from "./contracts";
import { adminJson, adminRequest } from "./http";
import { ProjectEditor } from "./project-editor";

type Action = "publish" | "hide" | "withdraw" | "delete";
const actionLabel = { publish: "发布", hide: "隐藏", withdraw: "撤回", delete: "删除" };
const path = "/api/v1/admin/projects";
type Editor = { existing?: ProjectRow };

export function ProjectWorkspace({ initial, categories, canWrite, canPublish, canDelete }: {
  initial: ProjectPage; categories: CategoryRow[]; canWrite: boolean; canPublish: boolean; canDelete: boolean;
}) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState<ProjectQuery>({ status: "all", q: "", page: 1 });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmation, setConfirmation] = useState<{ row: ProjectRow; action: Action } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef<AbortController | null>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  async function reload(filter = query) {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setQuery(filter);
    setLoading(true);
    setListError("");
    const params = new URLSearchParams({ q: filter.q, status: filter.status, page: String(filter.page) });
    try {
      const result = await adminRequest<ProjectPage>(`${path}?${params}`, { signal: controller.signal });
      if (!controller.signal.aborted) setData(result);
    } catch (error) {
      if (!controller.signal.aborted) setListError(error instanceof Error ? error.message : "加载作品失败。");
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }

  function resetDialog() {
    setEditor(null);
    setConfirmation(null);
    setErrors({});
    requestAnimationFrame(() => {
      if (restoreFocus.current?.isConnected) restoreFocus.current.focus();
      else addButton.current?.focus();
    });
  }

  function beginEdit(existing?: ProjectRow) {
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setErrors({});
    setEditor({ existing });
  }

  function confirm(row: ProjectRow, action: Action) {
    restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setErrors({});
    setConfirmation({ row, action });
  }

  async function applyAction() {
    if (!confirmation) return;
    const { row, action } = confirmation;
    setBusy(true);
    setErrors({});
    try {
      const base = `${path}/${row.id}`;
      await adminRequest(action === "delete" ? base : `${base}/status`, adminJson(action === "delete" ? "DELETE" : "POST",
        action === "delete" ? { expectedVersion: row.version } : { action, expectedVersion: row.version }));
      setNotice(`已${actionLabel[action]}「${row.title}」。`);
      resetDialog();
      void reload({ ...query, page: data.page });
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "操作失败。" });
    } finally { setBusy(false); }
  }

  return <>
    <div className={styles.pagination}>
      <SearchFilter onSearch={(filter) => void reload(filter)} />
      {canWrite && <button ref={addButton} type="button" className={styles.button} data-kind="primary" onClick={() => beginEdit()}>
        新建作品 <StudioIcon name="arrowUpRight" size={16} />
      </button>}
    </div>
    <p role="status" className={styles.feedback}>{notice}</p>
    {listError ? <ErrorState title="无法读取作品" description={listError} action={<button className={styles.button} onClick={() => void reload()}>重试</button>} />
      : loading ? <LoadingSkeleton label="正在读取作品" />
        : data.rows.length === 0 ? <EmptyState title="暂无符合条件的作品" description={query.q || query.status !== "all" ? "尝试调整筛选条件。" : "先创建一条作品草稿。"} />
          : <DataTable rows={data.rows} label="作品列表" columns={[
            { key: "title", label: "作品", cell: (row) => <><strong>{row.title}</strong><small>{row.slug}</small></> },
            { key: "status", label: "状态", cell: (row) => <><StatusIndicator state={row.status} />
              {row.status === "published" && !row.publicAuthorized && <small>待确认公开授权</small>}</> },
            { key: "sort", label: "排序", cell: (row) => row.position },
            { key: "actions", label: "操作", cell: (row) => <div className={styles.actions}>
              {canWrite && row.status !== "published" && <button className={styles.button} onClick={() => beginEdit(row)}>编辑</button>}
              {canPublish && <button className={styles.button} onClick={() => confirm(row, row.status === "published" ? "hide" : "publish")}>{row.status === "published" ? "隐藏" : "发布"}</button>}
              {canPublish && row.status !== "draft" && <button className={styles.button} onClick={() => confirm(row, "withdraw")}>撤回为草稿</button>}
              {row.status === "published" && row.publicAuthorized && <Link className={styles.button} href={`/projects/${row.slug}`} target="_blank" rel="noopener noreferrer" prefetch={false}>查看公开页</Link>}
              {canDelete && row.status !== "published" && <button className={styles.button} data-kind="danger" onClick={() => confirm(row, "delete")}>删除</button>}
            </div> },
          ]} />}
    {!listError && !loading && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(page) => void reload({ ...query, page })} />}
    {editor && <ProjectEditor existing={editor.existing} categories={categories} onClose={resetDialog} onSaved={(message) => {
      setNotice(message);
      resetDialog();
      void reload();
    }} />}
    {confirmation && <ConfirmDialog title={`${actionLabel[confirmation.action]}作品`}
      description={confirmation.action === "delete" ? `确认删除「${confirmation.row.title}」？作品将从后台列表移除，素材保留。` : `将对「${confirmation.row.title}」执行${actionLabel[confirmation.action]}。`}
      danger={confirmation.action === "delete"} busy={busy} error={errors.form ?? ""} onClose={resetDialog} onConfirm={() => void applyAction()} />}
  </>;
}
