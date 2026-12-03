"use client";

import { useEffect, useRef, useState } from "react";
import { adminJson, adminRequest } from "@/features/admin/http";
import styles from "@/components/admin/workspace.module.css";
import { assetFormats, getAssetFormat, type AssetRow } from "./contracts";
import { uploadAssetFile } from "./upload-client";

const imageAccept = Object.entries(assetFormats).filter(([, [kind]]) => kind === "image")
  .map(([extension]) => `.${extension}`).join(",");

export function MediaImageUpload({ label, visibility, onUploaded }: {
  label: string;
  visibility?: "public" | "private";
  onUploaded: (asset: AssetRow) => void;
}) {
  const [selected, setSelected] = useState<{ file: File; token: string }>();
  const [makePublic, setMakePublic] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const task = useRef<AbortController | null>(null);
  const notify = useRef(onUploaded);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => { notify.current = onUploaded; }, [onUploaded]);
  useEffect(() => () => task.current?.abort(), []);

  async function upload() {
    if (!selected || task.current || (visibility === "public" && !makePublic)) return;
    const controller = new AbortController();
    task.current = controller;
    setError("");
    setProgress(0);
    try {
      let asset = await uploadAssetFile(selected.file, selected.token, controller.signal, setProgress);
      if (makePublic && asset.visibility !== "public") {
        asset = await adminRequest<AssetRow>(`/api/v1/admin/assets/${asset.id}`, {
          ...adminJson("PATCH", { name: asset.name, tags: asset.tags, category: asset.category, visibility: "public" }),
          signal: controller.signal,
        });
      }
      if (controller.signal.aborted) return;
      setSelected(undefined);
      setMakePublic(false);
      setDone(true);
      if (details.current) details.current.open = false;
      notify.current(asset);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "图片上传失败，请重试。");
    } finally {
      task.current = null;
      if (!controller.signal.aborted) setProgress(undefined);
    }
  }

  return <>
    <details ref={details} className={styles.mediaUpload}>
      <summary className={styles.button} data-kind="primary">上传素材图片</summary>
      <div className={styles.field}>
        <label>本地图片文件
          <input className={styles.input} type="file" aria-label={`上传图片文件（${label}）`} accept={imageAccept} disabled={progress !== undefined} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            setDone(false);
            const format = getAssetFormat(file.name);
            if (format?.kind !== "image" || file.size < 1 || file.size > format.maximum) {
              setSelected(undefined);
              setError("请选择不超过 30 MiB 的 JPG、PNG、WebP 或 AVIF 图片。");
              return;
            }
            setError("");
            setSelected({ file, token: crypto.randomUUID() });
            setMakePublic(false);
          }} />
        </label>
        {selected && <p className={styles.subtle}>{selected.file.name}</p>}
        {visibility !== "private" && <label><input type="checkbox" checked={makePublic} disabled={progress !== undefined}
          onChange={(event) => setMakePublic(event.currentTarget.checked)} /> 我确认此图片可公开访问</label>}
        {visibility === "public" && <p className={styles.subtle}>此位置使用公开图片。请确认授权后再上传。</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.button} disabled={!selected || progress !== undefined ||
              (visibility === "public" && !makePublic)} onClick={() => void upload()}>上传并选用</button>
          {progress !== undefined && <progress aria-label="图片上传进度" max={100} value={progress} />}
        </div>
        {error && <p role="alert" className={styles.feedback} data-error="true">{error}</p>}
      </div>
    </details>
    {done && <p role="status" className={styles.subtle}>图片已上传并选用。请保存当前表单。</p>}
  </>;
}
