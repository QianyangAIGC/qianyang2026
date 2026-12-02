"use client";

import { useRef, useState, type FormEvent } from "react";
import { ConfirmDialog, DataTable, FormDialog, StatusIndicator } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { FormField } from "@/components/studio/controls";
import { adminJson, adminRequest } from "@/features/admin/http";
import { protocols, providerInput, type Driver, type GatewayReply, type ProviderConfig, type ProviderRecord } from "./contracts";
import type { KnowledgeCitation } from "@/features/knowledge/contracts";
import styles from "./workspace.module.css";

const providers = "/api/v1/admin/api-providers";
const chat = "/api/v1/ai/chat";
const actions = { enable: "启用", disable: "停用", default: "设为默认" } as const;
type Action = keyof typeof actions;
const defaults = {
  coze_bot: ["https://api.coze.cn", "/v3/chat", "STUDIO_AI_KEY_COZE"],
  coze_workflow: ["https://api.coze.cn", "/v1/workflow/run", "STUDIO_AI_KEY_COZE"],
  openai_compatible: ["https://api.openai.com", "/v1/chat/completions", "STUDIO_AI_KEY_OPENAI"],
  custom_http: ["", "", ""],
} as const;

export function AIProviderWorkspace({ initial }: { initial: ProviderRecord[] }) {
  const [records, setRecords] = useState(initial);
  const [edit, setEdit] = useState<ProviderRecord | "new" | null>(null);
  const [change, setChange] = useState<{ row: ProviderRecord; action: Action }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const selected = records.find((row) => row.isDefault);

  async function refresh(message = "") {
    try { setRecords(await adminRequest<ProviderRecord[]>(providers)); setNotice(message); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "无法读取当前网关配置。"); }
  }
  async function update() {
    if (!change) return;
    const { row, action } = change;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${providers}/${row.id}`, adminJson("PATCH", { version: row.version, action }));
      setChange(undefined);
      await refresh(`已更新「${row.config.title}」。`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "配置更新失败。"); }
    finally { setBusy(false); }
  }
  return <>
    <div className={ui.actions}>
      <button type="button" className={ui.button} data-kind="primary" onClick={() => setEdit("new")}>新增供应商</button>
    </div>
    {notice && <p role="status" className={ui.feedback}>{notice}</p>}
    {error && !change && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    {records.length ? <DataTable label="AI 供应商" rows={records} columns={[
      { key: "name", label: "名称及协议", cell: (row) => <><strong>{row.config.title}</strong><small>{protocols[row.config.driver]}</small></> },
      { key: "model", label: "默认路由及密钥", cell: (row) => <>{row.config.modelKey}{row.isDefault && <small>当前默认</small>}
        <small>{row.keyConfigured ? "服务端 API Key 已配置" : "缺少服务端 API Key"}</small></> },
      { key: "state", label: "状态", cell: (row) => <StatusIndicator state={row.enabled ? "published" : "hidden"}>{row.enabled ? "已启用" : "已停用"}</StatusIndicator> },
      { key: "usage", label: "每日用量（UTC）", cell: (row) => <>{row.today} / {row.config.dailyLimit}
        <small>完成 {row.success} · 未完成 {row.failed} · 已上报 Token {row.measuredTokens.toLocaleString()}</small></> },
      { key: "actions", label: "操作", cell: (row) => <div className={ui.actions}>
        <button type="button" className={ui.button} onClick={() => setEdit(row)}>编辑及测试</button>
        {([row.enabled ? "disable" : "enable", ...(row.enabled && !row.isDefault ? ["default"] : [])] as Action[]).map((action) =>
          <button key={action} type="button" className={ui.button} onClick={() => { setError(""); setChange({ row, action }); }}>{actions[action]}</button>)}
      </div> },
    ]} /> : <p className={ui.feedback}>尚未配置 AI 供应商。请先配置服务端密钥，再进行连接测试。</p>}
    {edit && <ProviderEditor key={edit === "new" ? "new" : edit.id} row={edit === "new" ? undefined : edit}
      close={() => setEdit(null)} onSaved={async () => { setEdit(null); await refresh("供应商配置已保存。"); }} />}
    {change && <ConfirmDialog title={actions[change.action]} description={`更新「${change.row.config.title}」的网关状态。`}
      busy={busy} error={error} onClose={() => setChange(undefined)} onConfirm={() => void update()} />}
    <GatewayConsole selected={selected} onUsage={() => void refresh()} />
  </>;
}

function ProviderEditor({ row, close, onSaved }: { row?: ProviderRecord; close: () => void; onSaved: () => Promise<void> }) {
  const [driver, setDriver] = useState<Driver>(row?.config.driver ?? "openai_compatible");
  const [verified, setVerified] = useState<{ config: ProviderConfig; proof: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const config = row?.config;
  const [origin, endpoint, secret] = defaults[driver];
  const same = config?.driver === driver ? config : undefined;
  const coze = driver === "coze_bot" || driver === "coze_workflow";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const numeric = (name: string) => value(name) === "" ? NaN : Number(value(name));
    const next = providerInput.safeParse({
      driver, title: value("title"), baseUrl: value("baseUrl"), endpoint: value("endpoint"), secretRef: value("secretRef"),
      modelKey: value("modelKey"), botId: value("botId"), workflowId: value("workflowId"),
      inputField: value("inputField") || "input", outputField: value("outputField") || "output",
      temperature: driver === "openai_compatible" ? numeric("temperature") : 0,
      maxTokens: numeric("maxTokens"), timeoutMs: numeric("timeout") * 1000, streaming: fields.has("streaming"),
      dailyLimit: numeric("dailyLimit"), concurrency: numeric("concurrency"),
    });
    if (!next.success) { setError(`请检查接口字段格式（${next.error.issues[0].path.join(".")}）。`); return; }
    setBusy(true);
    setError("");
    try {
      const native = event.nativeEvent as SubmitEvent;
      if ((native.submitter as HTMLButtonElement | null)?.value === "save") {
        if (JSON.stringify(next.data) !== JSON.stringify(verified?.config)) throw new Error("请重新测试当前配置。");
        await adminRequest(row ? `${providers}/${row.id}` : providers, adminJson(row ? "PUT" : "POST", {
          config: next.data, proof: verified?.proof, ...(row && { version: row.version }),
        }));
        await onSaved();
      } else {
        const result = await adminRequest<{ proof: string }>(`${providers}/connect`, adminJson("POST", next.data));
        setVerified({ config: next.data, proof: result.proof });
      }
    } catch (failure) {
      setVerified(undefined);
      setError(failure instanceof Error ? failure.message : "请求失败。");
    } finally { setBusy(false); }
  }

  return <FormDialog title={row ? "编辑 AI 供应商" : "新增 AI 供应商"} description="API Key 由服务端环境变量提供。连接测试会向供应商发送一次短问答。" wide busy={busy} onClose={close}>
    <form onChange={() => { setVerified(undefined); setError(""); }} onSubmit={(event) => void submit(event)}>
      <fieldset className={styles.fields} disabled={busy}>
        <FormField name="title" label="服务商名称" required defaultValue={config?.title} />
        <label className={ui.field}>接口协议<select aria-label="接口协议" className={ui.select} value={driver} onChange={(event) => setDriver(event.target.value as Driver)}>
          {Object.entries(protocols).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </fieldset>
      <fieldset key={driver} className={styles.fields} disabled={busy}>
        <FormField name="baseUrl" label="Base URL" type="url" required defaultValue={same?.baseUrl ?? origin} />
        <FormField name="endpoint" label="API Endpoint" required readOnly={coze} defaultValue={same?.endpoint ?? endpoint} />
        <FormField name="secretRef" label="API Key 环境变量名" required defaultValue={same?.secretRef ?? secret} help="只填写 STUDIO_AI_KEY_* 变量名。" autoComplete="off" />
        <FormField name="modelKey" label={coze ? "网关模型标识" : "Model ID"} required defaultValue={same?.modelKey} />
        {driver === "coze_bot" && <FormField name="botId" label="Bot ID" required defaultValue={same?.botId} />}
        {driver === "coze_workflow" && <FormField name="workflowId" label="Workflow ID" required defaultValue={same?.workflowId} />}
        {driver === "openai_compatible" && <FormField name="temperature" label="Temperature" type="number" min={0} max={2} step="0.1" defaultValue={same?.temperature ?? 1} required />}
        {(driver === "custom_http" || driver === "coze_workflow") && <>
          <FormField name="inputField" label="输入字段名" required defaultValue={same?.inputField ?? "input"} />
          <FormField name="outputField" label="输出字段路径" required defaultValue={same?.outputField ?? "output"} />
        </>}
        <FormField name="maxTokens" label="Max Tokens" type="number" min={32} max={4096} defaultValue={same?.maxTokens ?? 512} required />
        <FormField name="timeout" label="Timeout（秒）" type="number" min={3} max={90} defaultValue={same ? same.timeoutMs / 1000 : 30} required />
        <FormField name="dailyLimit" label="每日额度（次数）" type="number" min={1} max={10000} defaultValue={same?.dailyLimit ?? 20} required />
        <FormField name="concurrency" label="并发限制" type="number" min={1} max={20} defaultValue={same?.concurrency ?? 2} required />
        <label><input type="checkbox" name="streaming" defaultChecked={same?.streaming ?? true} /> Streaming</label>
      </fieldset>
      {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
      {verified && <p role="status" className={ui.feedback}>供应商连接测试通过，已确认返回有效回答。</p>}
      <div className={ui.actions}>
        <button type="button" className={ui.button} onClick={close} disabled={busy}>取消</button>
        <button type="submit" value="test" className={ui.button} disabled={busy}>{busy ? "处理中…" : "执行连接测试"}</button>
        <button type="submit" value="save" className={ui.button} data-kind="primary" disabled={busy || !verified}>保存配置</button>
      </div>
    </form>
  </FormDialog>;
}

function GatewayConsole({ selected, onUsage }: { selected?: ProviderRecord; onUsage: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [profileKey, setProfileKey] = useState("");
  const [citations, setCitations] = useState<KnowledgeCitation[]>([]);
  const [history, setHistory] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const session = useRef<string | undefined>(undefined);
  const request = useRef<string | undefined>(undefined);
  const canSend = !!profileKey.trim() || !!selected?.keyConfigured;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !prompt.trim()) return;
    const question = prompt.trim();
    const profile = profileKey.trim();
    const controller = new AbortController();
    active.current = controller;
    request.current = undefined;
    setBusy(true);
    setError("");
    setPartial("");
    setCitations([]);
    try {
      const response = await fetch(chat, { ...adminJson("POST", {
        message: question, profileKey: profile || undefined, sessionId: session.current,
      }), signal: controller.signal });
      let result = "";
      if (response.ok && response.headers.get("content-type")?.startsWith("text/event-stream")) {
        const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
        if (!reader) throw new Error("缺少流式响应。");
        let buffer = "", done = false;
        try {
          for (;;) {
            const { done: end, value } = await reader.read();
            if (end) break;
            buffer += value;
            for (let boundary = buffer.indexOf("\n\n"); boundary >= 0; boundary = buffer.indexOf("\n\n")) {
              const [label, data] = buffer.slice(0, boundary).split("\n");
              buffer = buffer.slice(boundary + 2);
              if (!data?.startsWith("data: ")) continue;
              const payload = JSON.parse(data.slice(6));
              if (label === "event: meta") { request.current = payload.requestId; session.current = payload.sessionId; }
              if (label === "event: delta") { result += payload.text; setPartial(result); }
              if (label === "event: citations") setCitations(payload);
              if (label === "event: done") done = true;
              if (label === "event: error") throw new Error(payload.message);
            }
          }
        } finally { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
        if (!done) throw new Error("流式连接中断，请重试。");
      } else {
        const payload = await response.json() as { data?: GatewayReply; error?: { message: string } };
        if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? "生成未完成。");
        session.current = payload.data.sessionId;
        setCitations(payload.data.citations ?? []);
        result = payload.data.text;
      }
      setHistory((items) => [...(profile ? [] : items), { role: "user", text: question }, { role: "assistant", text: result }]);
      setPrompt("");
    } catch (failure) { setError(controller.signal.aborted ? "生成已停止。" : failure instanceof Error ? failure.message : "生成失败。"); }
    finally { active.current = null; setBusy(false); setPartial(""); onUsage(); }
  }

  function stop() {
    if (request.current) void fetch(`${chat}?requestId=${encodeURIComponent(request.current)}`, { method: "DELETE" }).catch(() => undefined);
    active.current?.abort();
  }
  return <section className={styles.chat} aria-label="网关问答验证">
    <h2>网关问答验证</h2>
    <p>{profileKey.trim() ? "使用发布范式绑定的模型。" : selected ? `当前模型 ${selected.config.modelKey}` : "请选择发布范式，或启用供应商并设为默认模型。"}</p>
    {!!history.length && <ol>{history.map((item, index) => <li key={index}><small>{item.role === "user" ? "提问" : "回复"}</small><p>{item.text}</p></li>)}</ol>}
    {!!citations.length && <ol aria-label="回答引用">{citations.map((item, index) => <li key={index}>
      <small>[{index + 1}] {item.title} · {item.fileName} · 版本 {item.version}{item.page ? ` · 第 ${item.page} 页` : ""}</small>
      <p>{item.excerpt}</p>
    </li>)}</ol>}
    {partial && <p className={styles.reply} role="status">{partial}</p>}
    {error && <p role="alert" className={ui.feedback} data-error="true">{error}</p>}
    <form onSubmit={(event) => void send(event)}>
      <FormField label="已发布范式标识（可选）" value={profileKey} disabled={busy} maxLength={60}
        onChange={(event) => { setProfileKey(event.target.value); setCitations([]); setHistory([]); session.current = undefined; }} />
      <label className={ui.field}>测试问题<textarea className={ui.input} rows={3} required maxLength={2000} value={prompt}
        onChange={(event) => setPrompt(event.target.value)} disabled={busy || !canSend} /></label>
      <div className={ui.actions}>
        <button type="submit" className={ui.button} data-kind="primary" disabled={busy || !canSend || !prompt.trim()}>发送测试问题</button>
        {busy && <button type="button" className={ui.button} onClick={stop}>停止生成</button>}
        <button type="button" className={ui.button} disabled={busy || !history.length} onClick={() => { session.current = undefined; setHistory([]); setCitations([]); setError(""); }}>新会话</button>
      </div>
    </form>
  </section>;
}
