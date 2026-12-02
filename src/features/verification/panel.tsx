"use client";
import { useRef, useState } from "react";
import styles from "@/components/verification/shell.module.css";

export function VerificationPanel() {
  const token = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [output, setOutput] = useState("尚未执行。未配置服务的失败状态不会被替换为演示成功。");
  const [busy, setBusy] = useState(false);

  async function run(kind: "environment" | "database" | "storage" | "sse") {
    if (!token.current?.value) { setOutput("请先输入验证令牌。"); return; }
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true); setOutput("请求中…\n");
    try {
      const response = await fetch(`/api/verification/${kind}`, {
        method: kind === "database" || kind === "storage" ? "POST" : "GET",
        headers: { Authorization: `Bearer ${token.current.value}` },
        signal: abort.signal,
        cache: "no-store",
      });
      if (kind === "sse" && response.ok && response.body) {
        setOutput("接收流式事件（仅传输测试，不调用 AI）：\n");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          setOutput((current) => current + text);
        }
      } else {
        setOutput(`HTTP ${response.status}\n${JSON.stringify(await response.json(), null, 2)}`);
      }
    } catch { setOutput("请求已取消或网络不可用。请检查服务状态后重试。"); }
    finally { setBusy(false); controller.current = null; }
  }
  return <>
    <label htmlFor="probe-token">验证令牌</label><input ref={token} id="probe-token" type="password" autoComplete="off" spellCheck={false} className={styles.input} />
    <div className={styles.actions}>
      {([['environment','环境读取'],['database','数据库读写'],['storage','存储读写'],['sse','SSE 流式']] as const).map(([kind,label]) => <button key={kind} type="button" className={styles.secondary} disabled={busy} onClick={() => void run(kind)}>{label}</button>)}
      {busy && <button type="button" className={styles.primary} onClick={() => controller.current?.abort()}>取消请求</button>}
    </div>
    <pre className={styles.output} aria-live="polite" aria-busy={busy}>{output}</pre>
  </>;
}
