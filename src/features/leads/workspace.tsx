"use client";

import { useState } from "react";
import { DataTable } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import type { listLeads } from "@/server/studio/leads";
import { leadStatuses, leadStatusLabels } from "./contracts";
import styles from "./leads.module.css";

type Listing = Awaited<ReturnType<typeof listLeads>>;
type Status = (typeof leadStatuses)[number];
const endpoint = "/api/v1/admin/leads";

export function LeadsWorkspace({ initial }: { initial: Listing }) {
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState<Status | "">("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  async function load(nextStatus: Status | "", nextPage: number) {
    setData(await adminRequest<Listing>(`${endpoint}?status=${nextStatus}&page=${nextPage}`)); setStatus(nextStatus); setPage(nextPage);
  }
  async function action(task: () => Promise<void>) {
    setBusy(true); setFeedback("");
    try { await task(); } catch (error) { setFeedback(error instanceof Error ? error.message : "暂时无法处理需求。"); }
    finally { setBusy(false); }
  }
  return <>
    <div className={ui.actions}><label>跟进状态 <select value={status} disabled={busy} className={ui.select}
      onChange={(e) => { const value = e.target.value as Status | ""; void action(() => load(value, 1)); }}>
      <option value="">全部</option>{leadStatuses.map((key) => <option key={key} value={key}>{leadStatusLabels[key]}</option>)}
    </select></label></div>
    {feedback && <p role="alert">{feedback}</p>}
    {!data.rows.length ? <p>此状态暂无商务需求。</p> : <DataTable label="商务需求列表" rows={data.rows} columns={[
      { key: "org", label: "企业与联系人", cell: (row) => <><strong>{row.organization || "未填写企业"}</strong><small>{row.contactName} · {row.email || row.phone}</small></> },
      { key: "project", label: "项目详情", cell: (row) => <details><summary>{row.projectType || "查看详情"}</summary><p className={styles.detail}>{row.requirement}</p>
        {row.summary && <p className={styles.detail}>客户确认摘要：{row.summary}</p>}<small>{row.budget} · {row.deliveryDate || "日期待讨论"}</small></details> },
      { key: "created", label: "提交时间", cell: (row) => <time dateTime={row.createdAt}>{row.createdAt.slice(0, 10)}</time> },
      { key: "progress", label: "跟进状态", cell: (row) => <select aria-label={`${row.organization ?? row.contactName}的跟进状态`} className={ui.select}
        value={row.status} disabled={busy} onChange={(event) => {
          const value = event.target.value;
          void action(async () => { await adminRequest(`${endpoint}/${row.id}`, adminJson("PATCH", { status: value, expectedAt: row.updatedAt })); await load(status, page); });
        }}>{leadStatuses.map((key) => <option key={key} value={key}>{leadStatusLabels[key]}</option>)}</select> },
    ]} />}
    <div className={ui.actions}>
      <button type="button" className={ui.button} disabled={busy || page <= 1} onClick={() => void action(() => load(status, page - 1))}>上一页</button>
      <span>第 {page} 页</span><button type="button" className={ui.button} disabled={busy || !data.hasNext} onClick={() => void action(() => load(status, page + 1))}>下一页</button>
    </div>
  </>;
}
