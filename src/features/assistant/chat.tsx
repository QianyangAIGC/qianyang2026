"use client";

import Link from "next/link";
import Markdown from "react-markdown";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { GatewayReply } from "@/features/ai-gateway/contracts";
import type { KnowledgeCitation } from "@/features/knowledge/contracts";
import type { AdvisorCase, AdvisorMode } from "./contracts";
import styles from "./chat.module.css";

type Answer = { question: string; text: string; sources: KnowledgeCitation[]; cases: AdvisorCase[] };
type ActiveTurn = { controller: AbortController; endpoint: string; requestId?: string };
const emptyAnswer = (question: string): Answer => ({ question, text: "", sources: [], cases: [] });

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const code = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState("");
  return <div className={styles.code}><pre ref={code}>{children}</pre>
    <button type="button" className={styles.outline} onClick={async () => {
      try { await navigator.clipboard.writeText(code.current?.textContent ?? ""); setStatus("代码已复制"); }
      catch { setStatus("复制失败"); }
    }}>{status || "复制代码"}</button>
  </div>;
}

export function AdvisorChat({ modes, pagePath, canTest, compact }: {
  modes: AdvisorMode[]; pagePath?: string; canTest: boolean; compact?: boolean;
}) {
  const [key, setKey] = useState(modes[0]?.key ?? "");
  const [entries, setEntries] = useState<Answer[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [copy, setCopy] = useState("");
  const [busy, setBusy] = useState(false);
  const session = useRef<string | undefined>(undefined);
  const active = useRef<ActiveTurn | null>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const followConversation = useRef(true);
  useEffect(() => () => active.current?.controller.abort(), []);
  useEffect(() => {
    const view = conversation.current;
    if (compact && view && followConversation.current) view.scrollTop = view.scrollHeight;
  }, [compact, entries, error, busy]);
  const mode = modes.find((item) => item.key === key);
  const testing = canTest && key === "";

  function reset() { session.current = undefined; setEntries([]); setQuestion(""); setError(""); setCopy(""); }

  async function ask(message: string, regenerate = false) {
    const text = message.trim();
    if (!text || active.current) return;
    if (!mode && !testing) {
      setError("当前没有已发布的问答模式。您可以通过商务合作联系我们。");
      return;
    }
    const turn: ActiveTurn = { controller: new AbortController(), endpoint: testing ? "/api/v1/ai/chat" : "/api/v1/assistant" };
    let answer = emptyAnswer(text);
    active.current = turn;
    setError(""); setCopy(""); setBusy(true); setQuestion("");
    setEntries((previous) => [...(regenerate ? previous.slice(0, -1) : previous), emptyAnswer(text)]);
    const render = (patch: Partial<Answer>) => {
      const next = { ...answer, ...patch };
      answer = next;
      setEntries((previous) => [...previous.slice(0, -1), next]);
    };
    try {
      const response = await fetch(turn.endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, profileKey: mode?.key, sessionId: session.current,
          pagePath: testing ? undefined : pagePath, regenerate }),
        signal: turn.controller.signal,
      });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/event-stream")) {
        const payload = await response.json() as { data?: GatewayReply & { cases?: AdvisorCase[] }; error?: { message: string } };
        if (!response.ok || !payload.data) {
          if (response.status === 404) session.current = undefined;
          throw new Error(payload.error?.message ?? "问答暂时不可用。");
        }
        const { data } = payload;
        session.current = data.sessionId;
        render({ text: data.text, sources: data.citations ?? [], cases: data.cases ?? [] });
        return;
      }
      const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
      if (!reader) throw new Error("流式连接未建立。");
      let buffer = "", finished = false;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          buffer += part.value;
          for (let boundary = buffer.indexOf("\n\n"); boundary >= 0; boundary = buffer.indexOf("\n\n")) {
            const [event, line] = buffer.slice(0, boundary).split("\n");
            buffer = buffer.slice(boundary + 2);
            if (!line?.startsWith("data: ")) continue;
            const data = JSON.parse(line.slice(6));
            if (event === "event: meta") { turn.requestId = data.requestId; session.current = data.sessionId; }
            if (event === "event: delta") render({ text: answer.text + data.text });
            if (event === "event: citations") render({ sources: data });
            if (event === "event: cases") render({ cases: data });
            if (event === "event: error") throw new Error(data.message);
            if (event === "event: done") finished = true;
          }
        }
      } finally { void reader.cancel().catch(() => undefined); reader.releaseLock(); }
      if (!finished) throw new Error("连接中断，您可以重新生成。");
    } catch (failure) {
      setError(turn.controller.signal.aborted ? "已停止生成。" : failure instanceof Error ? failure.message : "暂时无法生成回答。");
      if (!turn.controller.signal.aborted && !regenerate) setQuestion((draft) => draft || text);
    } finally { active.current = null; setBusy(false); }
  }

  function stop() {
    const turn = active.current;
    if (turn?.requestId) void fetch(`${turn.endpoint}?requestId=${encodeURIComponent(turn.requestId)}`, { method: "DELETE" }).catch(() => undefined);
    turn?.controller.abort();
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void ask(question); }

  return <section className={`${styles.workspace}${compact ? ` ${styles.compact}` : ""}`} aria-label="企业顾问对话">
    <div className={styles.toolbar}>
      <label>顾问模式<select value={key} disabled={busy || !modes.length} onChange={(event) => { setKey(event.target.value); reset(); }}>
        {canTest ? <option value="">管理员试答</option> : !modes.length && <option value="">暂无可用模式</option>}
        {modes.map((item) => <option value={item.key} key={item.key}>{item.name}</option>)}
      </select></label>
      <button type="button" className={styles.outline} disabled={busy || !entries.length} onClick={reset}>新建会话</button>
    </div>
    <div className={styles.conversation} ref={conversation} onScroll={(event) => {
      const view = event.currentTarget;
      followConversation.current = view.scrollHeight - view.scrollTop - view.clientHeight <= 40;
    }}>
    {pagePath && !testing && <p className={styles.context}>页面上下文 <code>{pagePath}</code></p>}
    {testing && <p className={styles.context}>使用后台默认模型测试。<Link href="/admin/api-providers">API 配置</Link></p>}
    {!mode && !testing && <p>顾问模式暂未公开。您仍可直接提交商务需求。</p>}
    {mode && !entries.length && <>
      {mode.welcome && <p className={styles.welcome}>{mode.welcome}</p>}
      {!!mode.questions.length && <div className={styles.actions} aria-label="推荐问题">{mode.questions.map((item, i) =>
        <button type="button" className={styles.outline} key={i} onClick={() => void ask(item)}>{item}</button>)}</div>}
    </>}
    <ol className={styles.thread} aria-label="对话记录">{entries.map((entry, index) => <li key={index}>
      <div className={styles.question}><span>您</span><p>{entry.question}</p></div>
      {entry.text && <div className={styles.answer}>
        <div className={styles.markdown}><Markdown skipHtml disallowedElements={["img", "iframe"]} components={{
          a: ({ children }) => <span>{children}</span>, pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
        }}>{entry.text}</Markdown></div>
        <div className={styles.actions}><button type="button" className={styles.outline} onClick={async () => {
          try { await navigator.clipboard.writeText(entry.text); setCopy(`第 ${index + 1} 条答案已复制。`); }
          catch { setCopy("复制失败。"); }
        }}>复制答案</button></div>
        {!!entry.sources.length && <details><summary>知识来源</summary><ol>{entry.sources.map((source, number) => <li key={number}>
          [{number + 1}] {source.title} · {source.fileName}{source.page ? ` · 第 ${source.page} 页` : ""}<p>{source.excerpt}</p>
        </li>)}</ol></details>}
        {!!entry.cases.length && <div className={styles.cases}><strong>相关商业案例</strong><ul>{entry.cases.map((item) =>
          <li key={item.href}><Link href={item.href}>{item.title} ↗</Link></li>)}</ul></div>}
      </div>}
    </li>)}</ol>
    {busy && <p role="status">正在生成…</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {copy && <p role="status">{copy}</p>}
    </div>
    <form onSubmit={submit} className={styles.composer}>
      <label>您的问题<textarea value={question} rows={compact ? 2 : 3} maxLength={2000}
        onChange={(event) => setQuestion(event.target.value)} placeholder="介绍您的项目目标，或询问服务、技术和案例。" /></label>
      <div className={styles.actions}>
        <button className={styles.primary} type="submit" disabled={busy || !question.trim()}>发送问题</button>
        {busy ? <button className={styles.outline} type="button" onClick={stop}>停止生成</button> :
          !!entries.length && <button className={styles.outline} type="button" onClick={() => void ask(entries.at(-1)?.question ?? "", true)}>重新生成</button>}
        <Link href="/contact" className={styles.outline}>提交商务需求 ↗</Link>
      </div>
    </form>
  </section>;
}
