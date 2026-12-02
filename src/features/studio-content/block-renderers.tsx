import Image from "next/image";
import type { ReactNode } from "react";
import { SafeEmbed } from "@/components/studio/safe-embed";
import { normalizeEmbedUrl } from "@/features/assets/embed";
import { GlbVerification } from "@/features/verification/glb";
import { blockRegistry, type Block, type BlockKind, type ContentBlock, type RichDocument } from "./blocks";
import styles from "./projects.module.css";

type FileUrl = (assetId: string) => string;
type RendererMap = { [K in BlockKind]: (block: Block<K>, href: FileUrl) => ReactNode };

function Picture({ src, alt }: { src: string; alt: string }) {
  return <Image src={src} alt={alt} width={1200} height={800} unoptimized className={styles.picture} />;
}

function Figure({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  return <figure><Picture src={src} alt={alt} />{caption && <figcaption>{caption}</figcaption>}</figure>;
}

function RichText({ document }: { document: RichDocument }) {
  return <div className={styles.richText}>{document.content.map((paragraph, index) => <p key={index}>
    {paragraph.content?.map((part, position) => {
      if (part.type === "hardBreak") return <br key={position} />;
      const formatted = part.marks?.reduce<ReactNode>((node, mark) => {
        switch (mark.type) {
          case "bold": return <strong>{node}</strong>;
          case "italic": return <em>{node}</em>;
          case "strike": return <s>{node}</s>;
          case "underline": return <u>{node}</u>;
          case "code": return <code>{node}</code>;
        }
      }, part.text) ?? part.text;
      return <span key={position}>{formatted}</span>;
    })}
  </p>)}</div>;
}

const renderers: RendererMap = {
  text: ({ config }) => <p>{config.text}</p>,
  quote: ({ config }) => <blockquote><p>{config.text}</p>{config.attribution && <cite>{config.attribution}</cite>}</blockquote>,
  rich_text: ({ config }) => <RichText document={config.document} />,
  heading: ({ config }) => config.level === 2 ? <h2>{config.text}</h2> : <h3>{config.text}</h3>,
  image: ({ config, mediaAssetId }, file) => <Figure src={file(mediaAssetId)} alt={config.alt} caption={config.caption} />,
  gallery: ({ config, assetIds }, file) => <figure>
    <div className={styles.gallery}>{assetIds.map((id, position) => <Picture key={`${id}-${position}`}
      src={file(id)} alt={`${config.caption || "作品图集"} · ${position + 1}`} />)}</div>
    {config.caption && <figcaption>{config.caption}</figcaption>}
  </figure>,
  video: ({ config, mediaAssetId }, file) => <figure><video className={styles.video} controls playsInline preload="none"
    src={file(mediaAssetId)} aria-label={config.caption || "作品视频"} />{config.caption && <figcaption>{config.caption}</figcaption>}</figure>,
  video_embed: ({ config }) => <SafeEmbed title={config.title} sourceUrl={config.source} mode="iframe" />,
  model: ({ config, mediaAssetId }, file) => <figure><GlbVerification src={file(mediaAssetId)} interactive />
    {config.caption && <figcaption>{config.caption}</figcaption>}</figure>,
  model_3d: ({ config, mediaAssetId }, file) => <figure><GlbVerification src={file(mediaAssetId)} label="3D 模型" interactive />
    {config.caption && <figcaption>{config.caption}</figcaption>}</figure>,
  comparison: ({ config, assetIds }, file) => <div className={styles.comparison}>
    <Figure src={file(assetIds[0])} alt={config.before} caption={config.before} />
    <Figure src={file(assetIds[1])} alt={config.after} caption={config.after} />
  </div>,
  workflow: ({ config }) => <ol className={styles.workflow}>{config.steps.map((step, index) =>
    <li key={index}><strong>{step.title}</strong>{step.detail && <p>{step.detail}</p>}</li>)}</ol>,
  specification: ({ config }) => <dl className={styles.specs}>{config.rows.map((row, index) =>
    <div key={index}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>,
  code: ({ config }) => <figure>{config.language && <figcaption>{config.language}</figcaption>}
    <pre className={styles.code}><code>{config.text}</code></pre></figure>,
  download: ({ config, mediaAssetId }, file) => <a className={styles.action} href={`${file(mediaAssetId)}?download=1`}>{config.label} ↓</a>,
  external_link: ({ config }) => {
    const link = normalizeEmbedUrl(config.url, "link");
    return link && <a className={styles.action} href={link.externalUrl} target="_blank" rel="noopener noreferrer">{config.label} ↗</a>;
  },
  divider: () => <hr className={styles.divider} />,
};

export function ProjectBlocks({ blocks, preview = false }: { blocks: ContentBlock[]; preview?: boolean }) {
  const file: FileUrl = preview ? (id) => `/api/v1/admin/assets/${id}/file` : (id) => `/api/v1/assets/${id}`;
  return <div className={styles.blocks}>{blocks.map((block, index) => {
    const valid = blockRegistry[block.kind].safeParse(block);
    return <section key={`${block.position}-${index}`} className={styles.block} data-block={block.kind}>
      {valid.success ? renderers[block.kind](block as never, file) : <p>请先填写此区块的必填内容。</p>}
    </section>;
  })}</div>;
}
