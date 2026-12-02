"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { GlbVerification } from "@/features/verification/glb";
import type { AssetRow } from "./contracts";
import styles from "./workspace.module.css";

export const assetFile = (id: string) => `/api/v1/admin/assets/${id}/file`;

function PlainText({ src }: { src: string }) {
  const [state, setState] = useState<{ text?: string; error?: boolean }>({});
  useEffect(() => {
    const controller = new AbortController();
    void fetch(src, { signal: controller.signal, headers: { Range: "bytes=0-8191" } })
      .then((response) => { if (!response.ok) throw new Error(); return response.text(); })
      .then((text) => setState({ text })).catch(() => { if (!controller.signal.aborted) setState({ error: true }); });
    return () => controller.abort();
  }, [src]);
  if (state.error) return <p role="alert">无法读取文本预览，请下载文件。</p>;
  if (state.text === undefined) return <p role="status">正在读取文本预览…</p>;
  return <pre>{state.text}</pre>;
}

export function AssetPreview({ asset }: { asset: AssetRow }) {
  const src = assetFile(asset.id);
  return <div className={styles.preview}>
    {asset.kind === "image" ? <Image src={src} alt={asset.name} width={640} height={400} unoptimized />
      : asset.kind === "video" ? <video src={src} controls playsInline preload="metadata" aria-label={asset.name} />
      : asset.kind === "audio" ? <audio src={src} controls preload="metadata" aria-label={asset.name} />
      : asset.kind === "model" ? <GlbVerification src={src} label={asset.mime.endsWith("+json") ? "glTF" : "GLB"} />
      : asset.mime === "application/pdf" ? <iframe src={src} title={asset.name} sandbox="" />
      : asset.mime.startsWith("text/") ? <PlainText src={src} />
      : <p>此格式提供下载。</p>}
  </div>;
}
