"use client";
import { useState, type FormEvent } from "react";
import { ConfirmDialog, DataTable, FormDialog, StatusIndicator } from "@/components/admin/controls";
import styles from "@/components/admin/workspace.module.css";
import { EmptyState, StudioIcon } from "@/components/studio/primitives";
import { resolveStudioIconName } from "@/lib/studio-icon-keys";
import { categoryFields, type CategoryIcon, type CategoryRow } from "./contracts";
import { adminJson, adminRequest } from "./http";

const endpoint = "/api/v1/admin/categories";
type Dialog = { mode: "edit"; row?: CategoryRow } | { mode: "delete"; row: CategoryRow };

export function CategoryWorkspace({ initial, icons, canWrite, canDelete }: {
  initial: CategoryRow[]; icons: CategoryIcon[]; canWrite: boolean; canDelete: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function open(next: Dialog | null) {
    setError("");
    setDialog(next);
  }

  async function commit(operation: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      setDialog(null);
      setNotice(success);
      setRows(await adminRequest<CategoryRow[]>(endpoint));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "无法操作此分类。"); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = categoryFields.safeParse({
      name: data.get("name"), slug: data.get("slug"), position: Number(data.get("position")),
      iconId: data.get("icon") || null, enabled: data.get("enabled") === "on",
    });
    if (!payload.success) {
      setError(payload.error.issues[0]?.message ?? "请检查分类字段。");
      return;
    }
    const id = dialog?.row?.id;
    void commit(() => adminRequest(id ? `${endpoint}/${id}` : endpoint,
      adminJson(id ? "PATCH" : "POST", payload.data)), "分类已保存。");
  }

  return <>
    {canWrite && <button className={styles.button} data-kind="primary" type="button" onClick={() => open({ mode: "edit" })}>新建分类</button>}
    <p role="status" className={styles.feedback}>{notice}</p>
    {error && !dialog && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
    {rows.length ? <DataTable rows={rows} label="作品分类列表" columns={[
      { key: "name", label: "分类", cell: (row) => <><strong>{row.name}</strong><small>{row.slug}</small></> },
      { key: "icon", label: "图标", cell: (row) => row.iconKey ? <StudioIcon name={resolveStudioIconName(row.iconKey)} /> : "未设置" },
      { key: "position", label: "排序", cell: (row) => row.position },
      { key: "enabled", label: "状态", cell: (row) => <StatusIndicator state={row.enabled ? "enabled" : "hidden"}>{row.enabled ? "已启用" : "已停用"}</StatusIndicator> },
      { key: "actions", label: "操作", cell: (row) => <div className={styles.actions}>
        {canWrite && <button className={styles.button} onClick={() => open({ mode: "edit", row })}>编辑</button>}
        {canDelete && <button className={styles.button} data-kind="danger" onClick={() => open({ mode: "delete", row })}>删除</button>}
      </div> },
    ]} /> : <EmptyState title="暂无分类" description="新建分类后可在作品表单中使用。" />}
    {dialog?.mode === "edit" && <FormDialog title={dialog.row ? "编辑分类" : "新建分类"}
      description="排序值越小越靠前。停用分类会将其从公开筛选中移除。" busy={busy} onClose={() => open(null)}>
      <form onSubmit={save}>
        <label>分类名称<input className={styles.input} name="name" maxLength={100} required defaultValue={dialog.row?.name} /></label>
        <label>链接标识<input className={styles.input} name="slug" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={120} required defaultValue={dialog.row?.slug} /></label>
        <label>排序<input className={styles.input} name="position" type="number" min={0} max={1_000_000} required defaultValue={dialog.row?.position ?? 0} /></label>
        <label>分类图标<select className={styles.select} name="icon" defaultValue={dialog.row?.iconId ?? ""}>
          <option value="">无图标</option>
          {icons.map((icon) => <option value={icon.id} key={icon.id}>{icon.label}</option>)}
        </select></label>
        <label><input name="enabled" type="checkbox" defaultChecked={dialog.row?.enabled ?? true} /> 公开筛选中显示</label>
        {error && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
        <div className={styles.actions}><button className={styles.button} data-kind="primary" type="submit" disabled={busy}>保存分类</button></div>
      </form>
    </FormDialog>}
    {dialog?.mode === "delete" && <ConfirmDialog title="删除分类" description={`删除「${dialog.row.name}」？有作品关联的分类可先停用。`}
      busy={busy} danger error={error} onClose={() => open(null)}
      onConfirm={() => void commit(() => adminRequest(`${endpoint}/${dialog.row.id}`, { method: "DELETE" }), "分类已删除。")} />}
  </>;
}
