"use client";
import { useRef, useState, type FormEvent } from "react";
import { ConfirmDialog, FormDialog } from "@/components/admin/controls";
import { SafeEmbed } from "@/components/studio/safe-embed";
import { EmptyState } from "@/components/studio/primitives";
import controls from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import type { EmbedConfig, SavedEmbed } from "./embed";
import styles from "./workspace.module.css";

const endpoint = "/api/v1/admin/embeds";

export function EmbedWorkspace({ initial }: { initial: SavedEmbed[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [entries, setEntries] = useState(initial);
  const [preview, setPreview] = useState<{ title: string; config: EmbedConfig } | null>(null);
  const [removing, setRemoving] = useState<SavedEmbed | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function render(save: boolean) {
    if (!form.current || busy) return;
    const { title, mode, input } = Object.fromEntries(new FormData(form.current));
    if (!String(input ?? "").trim()) { setError("请提供分享代码或网址。"); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (save) {
        const saved = await adminRequest<SavedEmbed>(endpoint, adminJson("POST", { title, mode, input }));
        setEntries((all) => [saved, ...all]);
        setNotice("嵌入配置已保存。");
        form.current.reset();
      } else {
        const config = await adminRequest<EmbedConfig>(`${endpoint}/parse`, adminJson("POST", { mode, input }));
        setPreview({ title: String(title || config.provider), config });
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : "无法处理此链接。"); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void render(true); }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    setError("");
    try {
      await adminRequest(`${endpoint}/${removing.id}`, { method: "DELETE" });
      setEntries((all) => all.filter((entry) => entry.id !== removing.id));
      setRemoving(null);
      setNotice("嵌入配置已删除。");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "删除失败。"); }
    finally { setBusy(false); }
  }

  return <section>
    <form className={styles.embedForm} ref={form} onSubmit={submit}>
      <label className={controls.field}>配置名称<input className={controls.input} name="title" maxLength={160} required /></label>
      <label className={controls.field}>链接类型<select className={controls.select} name="mode">
        <option value="iframe">第三方嵌入</option><option value="video">独立视频 URL</option><option value="link">外部网页链接</option>
      </select></label>
      <label className={controls.field}>分享代码或网址<textarea className={controls.input} name="input" maxLength={8000} required
        placeholder="粘贴哔哩哔哩、YouTube、Sketchfab、Vimeo 的 iframe 或 HTTPS 链接" /></label>
      <p className={controls.subtle}>受支持的站点使用受限播放器。其他 HTTPS 页面保留为外部链接。</p>
      <div className={controls.actions}>
        <button type="button" className={controls.button} disabled={busy} onClick={() => void render(false)}>解析预览</button>
        <button type="submit" className={controls.button} data-kind="primary" disabled={busy}>保存嵌入</button>
      </div>
    </form>
    {error && !removing && <p role="alert" data-error="true" className={controls.feedback}>{error}</p>}
    {notice && <p role="status" className={controls.feedback}>{notice}</p>}
    <div className={styles.embedList}>
      {entries.length === 0 ? <EmptyState title="暂无嵌入配置" description="解析链接并保存后，可在这里重新打开。" />
        : entries.map((entry) => <article className={controls.panel} key={entry.id}>
          <h3 className={styles.editorTitle}>{entry.title}</h3><p>{entry.provider}</p>
          <div className={controls.actions}>
            <button type="button" className={controls.button} onClick={() => setPreview({ title: entry.title, config: entry })}>预览嵌入</button>
            <a href={entry.externalUrl} className={controls.button} target="_blank" rel="noopener noreferrer">外部打开</a>
            <button type="button" className={controls.button} data-kind="danger" onClick={() => { setError(""); setRemoving(entry); }}>删除配置</button>
          </div>
        </article>)}
    </div>
    {preview && <FormDialog title={preview.title} description="如播放器受服务商或网络限制，可在外部打开。" busy={false} onClose={() => setPreview(null)}>
      <SafeEmbed title={preview.title} sourceUrl={preview.config.sourceUrl} mode={preview.config.mode} />
    </FormDialog>}
    {removing && <ConfirmDialog title="删除嵌入配置" description={`确定删除「${removing.title}」？`} busy={busy} danger
      error={error} onClose={() => { setRemoving(null); setError(""); }} onConfirm={() => void remove()} />}
  </section>;
}
