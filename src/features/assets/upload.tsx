"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adminJson, adminRequest } from "@/features/admin/http";
import controls from "@/components/admin/workspace.module.css";
import styles from "./workspace.module.css";
import { assetAccept, getAssetFormat, type AssetRow, type UploadTicket } from "./contracts";
import { knowledgeMaximumBytes } from "@/features/knowledge/contracts";

type Item = { file: File; token: string; progress: number; state: "queued" | "uploading" | "done" | "error"; error?: string };
const path = "/api/v1/admin/assets";
const subscribeToReadiness = () => () => {};
const browserReady = () => true;
const serverReady = () => false;

function sendPart(url: string, body: Blob, signal: AbortSignal, progress: (bytes: number) => void) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(new Error("上传已取消。")); return; }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open("PUT", url);
    xhr.timeout = 80_000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (event) => progress(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else {
        let message = "分片上传失败，请重试。";
        try { message = JSON.parse(xhr.responseText).error?.message ?? message; } catch { /* Generic upstream error. */ }
        reject(new Error(message));
      }
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("网络中断，已提交的分片可继续使用。"));
    xhr.onabort = () => reject(new Error("上传已取消。"));
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    xhr.send(body);
  });
}

export function AssetUploads({ onUploaded, documentsOnly = false }: { onUploaded: () => void; documentsOnly?: boolean }) {
  // Native file selection must wait until React can receive its change event.
  const ready = useSyncExternalStore(subscribeToReadiness, browserReady, serverReady);
  const [items, setItems] = useState<Item[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [running, setRunning] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);

  function update(token: string, patch: Partial<Item>) {
    setItems((current) => current.map((item) => item.token === token ? { ...item, ...patch } : item));
  }

  async function upload(selected: Item[]) {
    if (!selected.length || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setRunning(true);
    let success = false;
    try {
      for (const item of selected) {
        if (controller.signal.aborted) break;
        update(item.token, { state: "uploading", error: undefined, progress: 0 });
        try {
          const format = getAssetFormat(item.file.name);
          if (!format || item.file.size < 1 || item.file.size > format.maximum) {
            throw new Error("文件格式或大小超限。");
          }
          if (documentsOnly && (format.kind !== "document" || item.file.size > knowledgeMaximumBytes)) {
            throw new Error("请选择 16 MiB 以内的 PDF、DOCX、TXT 或 Markdown 文档。");
          }
          if (format.kind === "archive" && !authorized) throw new Error("请先确认已获工程附件授权。");
          const ticket = await adminRequest<UploadTicket>(path, {
            ...adminJson("POST", { fileName: item.file.name, size: item.file.size, uploadToken: item.token, authorizedArchive: authorized }),
            signal: controller.signal,
          });
          if (!ticket.ready) {
            let acknowledged = 0;
            for (let start = 0, number = 1; start < item.file.size; start += ticket.partBytes, number++) {
              const chunk = item.file.slice(start, start + ticket.partBytes);
              if (!ticket.uploadedParts.includes(number)) {
                await sendPart(`${path}/${ticket.id}/parts/${number}`, chunk, controller.signal, (bytes) => {
                  update(item.token, { progress: Math.min(99, Math.floor((acknowledged + bytes) / item.file.size * 100)) });
                });
              }
              acknowledged += chunk.size;
              update(item.token, { progress: Math.min(99, Math.floor(acknowledged / item.file.size * 100)) });
            }
            await adminRequest<AssetRow>(`${path}/${ticket.id}/complete`, { method: "POST", signal: controller.signal });
          }
          update(item.token, { state: "done", progress: 100 });
          success = true;
        } catch (error) {
          if (!controller.signal.aborted) update(item.token, { state: "error", error: error instanceof Error ? error.message : "上传失败。" });
        }
      }
    } finally {
      task.current = null;
      if (!controller.signal.aborted) {
        setRunning(false);
        if (success) onUploaded();
      }
    }
  }

  return <section className={styles.uploadBox} aria-labelledby="asset-upload-title">
    <div>
      <h2 id="asset-upload-title">{documentsOnly ? "上传知识文档" : "上传素材"}</h2>
      <p className={controls.subtle}>{documentsOnly ? "PDF、DOCX、TXT 或 Markdown，单文件最高 16 MiB。上传后保持私有。" :
        "可多选，上传后默认私有。视频、模型和工程附件单文件最高 190 MiB。"}</p>
    </div>
    <div className={controls.actions}>
      <label className={styles.fileChooser}>
        <input type="file" accept={documentsOnly ? ".pdf,.docx,.txt,.md,.markdown" : assetAccept} multiple
          aria-label={documentsOnly ? "选择待上传文档" : "选择待上传素材"} disabled={running || !ready}
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []).slice(0, 25);
            setItems((previous) => [...previous.filter((item) => item.state === "queued" || item.state === "error"), ...files.map((file) => ({
              file, token: crypto.randomUUID(), state: "queued" as const, progress: 0,
            }))].slice(0, 25));
            event.currentTarget.value = "";
          }} />
      </label>
      <button className={controls.button} data-kind="primary" type="button"
        disabled={running || !items.some((item) => item.state === "queued")}
        onClick={() => void upload(items.filter((item) => item.state === "queued"))}>开始上传</button>
    </div>
    {!documentsOnly && <label className={styles.check}><input type="checkbox" checked={authorized} disabled={running}
      onChange={(event) => setAuthorized(event.currentTarget.checked)} /> 我已获准上传选择的工程附件</label>}
    {items.length > 0 && <ul className={styles.queue} aria-label="上传队列">
      {items.map((item) => <li key={item.token}>
        <div><strong>{item.file.name}</strong><span className={controls.subtle}>
          {item.error ?? (item.state === "queued" ? "等待上传" : item.state === "done" ? "上传完成 · 私有" : item.progress === 99 ? "正在核验文件…" : `${item.progress}%`)}
        </span></div>
        <progress aria-label={`${item.file.name} 的上传进度`} max={100} value={item.progress} />
        {item.state === "error" && <button className={controls.button} type="button" disabled={running} onClick={() => void upload([item])}>重试</button>}
        {item.state !== "uploading" && !running && <button className={controls.button} type="button" onClick={() => setItems((current) => current.filter((entry) => entry.token !== item.token))}>移出队列</button>}
      </li>)}
    </ul>}
  </section>;
}
