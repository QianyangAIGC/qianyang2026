"use client";
import { useState } from "react";
import { MediaSelector } from "@/components/admin/controls";
import ui from "@/components/admin/workspace.module.css";
import { adminJson, adminRequest } from "@/features/admin/http";
import type { EmbedConfig } from "@/features/assets/embed";
import { RichEditor } from "./rich-editor";
import type { Block, BlockKind, ContentBlock } from "./blocks";
import styles from "./block-editor.module.css";

type Props<K extends BlockKind> = { block: Block<K>; onChange: (block: Block<K>) => void };
type EditorMap = { [K in BlockKind]: (props: Props<K>) => React.ReactNode };

export const blockLabels = {
  rich_text: "富文本", heading: "章节标题", image: "单张图片", gallery: "图集", video: "原生视频", video_embed: "第三方视频",
  model_3d: "交互式 3D 模型", comparison: "前后对比", workflow: "制作流程", specification: "工程参数",
  code: "代码展示", download: "工程附件", external_link: "外部链接", divider: "分割线", text: "文本", quote: "引用", model: "3D 模型",
} satisfies Record<BlockKind, string>;

export const newBlockKinds = [
  "rich_text", "heading", "image", "gallery", "video", "video_embed", "model_3d", "comparison",
  "workflow", "specification", "code", "download", "external_link", "divider",
] as const satisfies BlockKind[];

const blockDefaults = {
  rich_text: { kind: "rich_text", config: { document: { type: "doc", content: [{ type: "paragraph" }] } } },
  heading: { kind: "heading", config: { text: "", level: 2 } },
  image: { kind: "image", mediaAssetId: "", config: { alt: "", caption: "" } },
  gallery: { kind: "gallery", assetIds: [""], config: { caption: "" } },
  video: { kind: "video", mediaAssetId: "", config: { caption: "" } },
  video_embed: { kind: "video_embed", config: { title: "", source: "" } },
  model_3d: { kind: "model_3d", mediaAssetId: "", config: { caption: "" } },
  comparison: { kind: "comparison", assetIds: ["", ""], config: { before: "制作前", after: "制作后" } },
  workflow: { kind: "workflow", config: { steps: [{ title: "", detail: "" }] } },
  specification: { kind: "specification", config: { rows: [{ label: "", value: "" }] } },
  code: { kind: "code", config: { language: "", text: "" } },
  download: { kind: "download", mediaAssetId: "", config: { label: "" } },
  external_link: { kind: "external_link", config: { label: "", url: "" } },
  divider: { kind: "divider", config: {} },
} satisfies { [K in typeof newBlockKinds[number]]: Omit<Block<K>, "position" | "schemaVersion"> };

export const newBlock = (kind: typeof newBlockKinds[number]): ContentBlock => ({
  ...structuredClone(blockDefaults[kind]), position: 0, schemaVersion: 1,
});

function Field({ label, value, onChange, multiline, maximum = 240 }: {
  label: string; value: string; onChange: (value: string) => void; multiline?: boolean; maximum?: number;
}) {
  return <label className={ui.field}>{label}
    {multiline ? <textarea className={ui.input} rows={4} value={value} maxLength={maximum} onChange={(event) => onChange(event.target.value)} />
      : <input className={ui.input} value={value} maxLength={maximum} onChange={(event) => onChange(event.target.value)} />}
  </label>;
}

function EmbedEditor({ block, onChange }: Props<"video_embed">) {
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  async function validate() {
    setNotice("");
    setWorking(true);
    try {
      const safe = await adminRequest<EmbedConfig>("/api/v1/admin/projects/validate-embed",
        adminJson("POST", { mode: "iframe", input: block.config.source }));
      onChange({ ...block, config: { ...block.config, source: safe.sourceUrl } });
      setNotice(safe.mode === "link" ? "已转换为外部链接。" : "嵌入已校验。");
    } catch (error) { setNotice(error instanceof Error ? error.message : "链接未通过验证。"); }
    finally { setWorking(false); }
  }
  return <>
    <Field label="视频标题" value={block.config.title} onChange={(title) => onChange({ ...block, config: { ...block.config, title } })} />
    <Field label="视频链接或 iframe" value={block.config.source} multiline maximum={8000}
      onChange={(source) => onChange({ ...block, config: { ...block.config, source } })} />
    <button type="button" className={ui.button} disabled={working || !block.config.source.trim()} onClick={() => void validate()}>校验并预览嵌入</button>
    {notice && <p role="status">{notice}</p>}
  </>;
}

function Rows({ items, labels, maximum, onChange }: {
  items: [string, string][]; labels: [string, string]; maximum: number; onChange: (items: [string, string][]) => void;
}) {
  function change(index: number, column: number, text: string) {
    onChange(items.map((item, position) => position !== index ? item : column === 0 ? [text, item[1]] : [item[0], text]));
  }
  return <div className={styles.rows}>
    {items.map((item, index) => <div className={styles.row} key={index}>
      <Field label={`${labels[0]} ${index + 1}`} value={item[0]} onChange={(text) => change(index, 0, text)} maximum={120} />
      <Field label={`${labels[1]} ${index + 1}`} value={item[1]} onChange={(text) => change(index, 1, text)} maximum={800} />
      <button className={ui.button} type="button" disabled={items.length < 2}
        onClick={() => onChange(items.filter((_, position) => index !== position))}>移除此行</button>
    </div>)}
    <button className={ui.button} type="button" disabled={items.length >= maximum} onClick={() => onChange([...items, ["", ""]])}>添加一行</button>
  </div>;
}

function CaptionedMedia<T extends { mediaAssetId: string; config: { caption?: string } }>({ block, onChange, kind, label }: {
  block: T; onChange: (block: T) => void; kind: "image" | "video" | "model"; label: string;
}) {
  return <>
    <MediaSelector initialId={block.mediaAssetId || null} fieldName="block-media" label={label} kind={kind}
      onSelect={(id) => onChange({ ...block, mediaAssetId: id ?? "" })} />
    <Field label="媒体说明" value={block.config.caption ?? ""}
      onChange={(caption) => onChange({ ...block, config: { ...block.config, caption } })} />
  </>;
}

const editors: EditorMap = {
  rich_text: ({ block, onChange }) => <RichEditor value={block.config.document} onChange={(document) => onChange({ ...block, config: { document } })} />,
  heading: ({ block, onChange }) => <>
    <Field label="标题文字" value={block.config.text} maximum={120} onChange={(text) => onChange({ ...block, config: { ...block.config, text } })} />
    <label>标题级别 <select className={ui.select} value={block.config.level}
      onChange={(event) => onChange({ ...block, config: { ...block.config, level: event.target.value === "3" ? 3 : 2 } })}>
      <option value="2">H2</option><option value="3">H3</option>
    </select></label>
  </>,
  image: (props) => <>
    <CaptionedMedia {...props} kind="image" label="单图素材" />
    <Field label="图片替代文字" value={props.block.config.alt}
      onChange={(alt) => props.onChange({ ...props.block, config: { ...props.block.config, alt } })} />
  </>,
  gallery: ({ block, onChange }) => <>
    {block.assetIds.map((id, index) => <div key={index}>
      <MediaSelector key={`${index}-${id}`} initialId={id || null} fieldName="gallery-media" label={`图集图片 ${index + 1}`}
        onSelect={(id) => onChange({ ...block, assetIds: block.assetIds.map((current, position) => position === index ? id ?? "" : current) })} />
      {block.assetIds.length > 1 && <button className={ui.button} type="button"
        onClick={() => onChange({ ...block, assetIds: block.assetIds.filter((_, position) => position !== index) })}>移除此图片</button>}
    </div>)}
    <button className={ui.button} type="button" disabled={block.assetIds.length >= 12}
      onClick={() => onChange({ ...block, assetIds: [...block.assetIds, ""] })}>添加图集图片</button>
    <Field label="图集说明" value={block.config.caption ?? ""} onChange={(caption) => onChange({ ...block, config: { caption } })} />
  </>,
  video: (props) => <CaptionedMedia {...props} kind="video" label="视频素材" />,
  video_embed: (props) => <EmbedEditor {...props} />,
  model_3d: (props) => <CaptionedMedia {...props} kind="model" label="模型素材" />,
  model: (props) => <CaptionedMedia {...props} kind="model" label="模型素材" />,
  comparison: ({ block, onChange }) => <>
    <MediaSelector initialId={block.assetIds[0] || null} fieldName="before" label="对比前图片"
      onSelect={(id) => onChange({ ...block, assetIds: [id ?? "", block.assetIds[1]] })} />
    <Field label="前图说明" value={block.config.before} onChange={(before) => onChange({ ...block, config: { ...block.config, before } })} />
    <MediaSelector initialId={block.assetIds[1] || null} fieldName="after" label="对比后图片"
      onSelect={(id) => onChange({ ...block, assetIds: [block.assetIds[0], id ?? ""] })} />
    <Field label="后图说明" value={block.config.after} onChange={(after) => onChange({ ...block, config: { ...block.config, after } })} />
  </>,
  workflow: ({ block, onChange }) => <Rows labels={["步骤名称", "步骤说明"]} maximum={16}
    items={block.config.steps.map((step) => [step.title, step.detail])}
    onChange={(items) => onChange({ ...block, config: { steps: items.map(([title, detail]) => ({ title, detail })) } })} />,
  specification: ({ block, onChange }) => <Rows labels={["参数名称", "参数值"]} maximum={24}
    items={block.config.rows.map((row) => [row.label, row.value])}
    onChange={(items) => onChange({ ...block, config: { rows: items.map(([label, value]) => ({ label, value })) } })} />,
  code: ({ block, onChange }) => <>
    <Field label="代码语言" value={block.config.language} maximum={48} onChange={(language) => onChange({ ...block, config: { ...block.config, language } })} />
    <Field label="代码内容" value={block.config.text} multiline maximum={12000} onChange={(text) => onChange({ ...block, config: { ...block.config, text } })} />
  </>,
  download: ({ block, onChange }) => <>
    <MediaSelector initialId={block.mediaAssetId || null} fieldName="attachment" label="工程附件" kind="attachment"
      onSelect={(id) => onChange({ ...block, mediaAssetId: id ?? "" })} />
    <Field label="下载按钮文字" value={block.config.label} maximum={120} onChange={(label) => onChange({ ...block, config: { label } })} />
    <p className={ui.subtle}>私有附件只在授权后台预览中提供下载。</p>
  </>,
  external_link: ({ block, onChange }) => <>
    <Field label="链接文字" value={block.config.label} maximum={120} onChange={(label) => onChange({ ...block, config: { ...block.config, label } })} />
    <Field label="HTTPS 链接" value={block.config.url} maximum={1800} onChange={(url) => onChange({ ...block, config: { ...block.config, url } })} />
  </>,
  divider: () => null,
  text: ({ block, onChange }) => <Field label="正文" value={block.config.text} multiline maximum={10000}
    onChange={(text) => onChange({ ...block, config: { text } })} />,
  quote: ({ block, onChange }) => <>
    <Field label="引用" value={block.config.text} multiline maximum={10000} onChange={(text) => onChange({ ...block, config: { ...block.config, text } })} />
    <Field label="出处" value={block.config.attribution ?? ""} maximum={160} onChange={(attribution) => onChange({ ...block, config: { ...block.config, attribution } })} />
  </>,
};

export function BlockEditor({ block, onChange }: { block: ContentBlock; onChange: (block: ContentBlock) => void }) {
  return editors[block.kind]({ block: block as never, onChange });
}
