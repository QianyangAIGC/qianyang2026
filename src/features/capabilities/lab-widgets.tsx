"use client";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { OutlineButton, PrimaryButton } from "@/components/studio/primitives";
import { adminJson, adminRequest } from "@/features/admin/http";
import styles from "./capabilities.module.css";

function asset(id: string) { return `/api/v1/assets/${id}`; }

export function ComparisonDemo({ before, after, first, second }: { before: string; after: string; first: string; second: string }) {
  const [percentage, setPercentage] = useState(50);
  return <figure className={styles.widget}>
    <div className={styles.pair}>
      <Image src={asset(second)} alt={after} fill sizes="(max-width: 640px) 90vw, 980px" unoptimized />
      <Image src={asset(first)} alt={before} fill sizes="(max-width: 640px) 90vw, 980px" unoptimized
        style={{ clipPath: `inset(0 ${100 - percentage}% 0 0)` }} />
      <div className={styles.needle} style={{ left: `${percentage}%` }} aria-hidden="true" />
      <span>{before}</span><span>{after}</span>
    </div>
    <label>前后对比位置<input type="range" min={0} max={100} value={percentage} aria-valuetext={`${percentage}%`}
      onChange={(event) => setPercentage(Number(event.target.value))} /></label>
  </figure>;
}

export function ExposureDemo({ image, initial }: { image: string; initial: number }) {
  const [value, setValue] = useState(initial);
  return <div className={styles.widget}>
    <div className={styles.pair}><Image src={asset(image)} alt="曝光调整预览" fill sizes="(max-width: 640px) 90vw, 980px"
      unoptimized style={{ filter: `brightness(${2 ** value})` }} /></div>
    <label>曝光补偿（EV） <output>{value.toFixed(1)}</output>
      <input aria-label="曝光补偿（EV）" type="range" min={-2} max={2} step={0.1} value={value} onChange={(event) => setValue(Number(event.target.value))} />
    </label>
    <div><OutlineButton onClick={() => setValue(initial)}>重置参数</OutlineButton></div>
  </div>;
}

export function WorkflowDemo({ items }: { items: { title: string; detail: string }[] }) {
  const [active, setActive] = useState(0);
  const item = items[active];
  return <div className={styles.widget}>
    <div aria-live="polite" className={styles.stage}><h3>{item.title}</h3><p>{item.detail}</p></div>
    <div className={styles.controls}>
      <OutlineButton disabled={active === 0} onClick={() => setActive(active - 1)}>上一步</OutlineButton>
      <span>第 {active + 1} / {items.length} 步</span>
      <OutlineButton disabled={active === items.length - 1} onClick={() => setActive(active + 1)}>下一步</OutlineButton>
    </div>
  </div>;
}

export function LiveConcept({ slug, configured }: { slug: string; configured: boolean }) {
  const [brief, setBrief] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult("");
    setBusy(true);
    try {
      const response = await adminRequest<{ text: string }>(`/api/v1/lab/${slug}/generate`, adminJson("POST", { brief }));
      setResult(response.text);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "生成暂不可用。"); }
    finally { setBusy(false); }
  }
  if (!configured) return <p className={styles.copy}>实时 AI 生成暂未开放。</p>;
  return <form className={styles.widget} onSubmit={(event) => void generate(event)}>
    <label>公开项目简报<textarea rows={4} value={brief} required minLength={12} maxLength={500} onChange={(event) => setBrief(event.target.value)} /></label>
    <p className={styles.copy}>请填写可共享的简报。此体验生成镜头构思文字，受每日额度限制。</p>
    <div><PrimaryButton type="submit" disabled={busy || brief.trim().length < 12}>{busy ? "正在生成…" : "生成镜头构思"}</PrimaryButton></div>
    {error && <p role="alert">{error}</p>}
    {result && <div role="status" className={styles.stage}><p>{result}</p></div>}
  </form>;
}
