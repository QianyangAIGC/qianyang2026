import { normalizeEmbedUrl, type EmbedMode } from "@/features/assets/embed";
import styles from "./embed.module.css";

export function SafeEmbed({ title, sourceUrl, mode }: { title: string; sourceUrl: string; mode: EmbedMode }) {
  const config = normalizeEmbedUrl(sourceUrl, mode);
  if (!config) return <p role="status">此嵌入地址不可用。</p>;
  return <figure className={styles.embed}>
    {config.mode === "iframe" && <iframe title={title} src={config.sourceUrl} loading="lazy"
      sandbox="allow-scripts allow-same-origin allow-presentation"
      allow="fullscreen; picture-in-picture; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
    {config.mode === "video" && <video src={config.sourceUrl} controls playsInline preload="metadata" aria-label={title} />}
    <figcaption>
      <a href={config.externalUrl} target="_blank" rel="noopener noreferrer">在外部打开 {config.mode === "link" ? "链接" : config.provider} ↗</a>
    </figcaption>
  </figure>;
}
