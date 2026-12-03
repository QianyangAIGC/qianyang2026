"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Box, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import { backgrounds, environments, type ViewerSettings } from "./contracts";
import type { CameraCommand, ModelInspection } from "./viewer-types";
import styles from "./showroom.module.css";

const Scene = dynamic(() => import("./model-scene"), { ssr: false });
const mobileLimit = 45 * 1024 * 1024;

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function ShowroomViewer({ source, poster, settings, product = false }: {
  source: { url: string; bytes: number } | null; poster: string | null; settings: ViewerSettings; product?: boolean;
}) {
  const frame = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "failed" | "unsupported" | "heavy">("idle");
  const [attempt, setAttempt] = useState(0);
  const [limited, setLimited] = useState(false);
  const [custom, setCustom] = useState(settings);
  const [inspection, setInspection] = useState<ModelInspection>();
  const [rotating, setRotating] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [animation, setAnimation] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [command, setCommand] = useState<CameraCommand | null>(null);
  const [enlarged, setEnlarged] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [lightingError, setLightingError] = useState(false);
  const [hotspot, setHotspot] = useState<number | null>(null);
  const active = status === "loading" || status === "ready";
  const expanded = enlarged || nativeFullscreen;
  const onError = useCallback(() => setStatus("failed"), []);
  const onLightingError = useCallback(() => setLightingError(true), []);
  const onLoaded = useCallback((model: ModelInspection) => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clip = model.clips.find((item) => item.name === settings.defaultAnimation);
    setInspection(model);
    setAnimation(clip?.id ?? model.clips[0]?.id ?? "");
    setPlaying(!!clip && !reduced);
    setRotating(settings.autoRotate && !reduced);
    setStatus("ready");
  }, [settings.autoRotate, settings.defaultAnimation]);

  useEffect(() => {
    function syncFullscreen() { setNativeFullscreen(document.fullscreenElement === frame.current); }
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape") setEnlarged(false); }
    document.addEventListener("fullscreenchange", syncFullscreen);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  function load() {
    if (!source) return;
    const lowPower = matchMedia("(max-width: 720px), (pointer: coarse)").matches;
    if (lowPower && source.bytes > mobileLimit) { setStatus("heavy"); return; }
    let supported = false;
    try {
      const probe = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: false });
      supported = !!probe;
      probe?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch { /* The static preview remains available. */ }
    if (!supported) { setStatus("unsupported"); return; }
    setLimited(lowPower);
    setAttempt((prior) => prior + 1);
    setInspection(undefined);
    setHidden([]);
    setLightingError(false);
    setHotspot(null);
    setStatus("loading");
  }

  async function toggleFullscreen() {
    if (nativeFullscreen) { await document.exitFullscreen(); return; }
    if (enlarged) { setEnlarged(false); return; }
    try { await frame.current?.requestFullscreen(); } catch { setEnlarged(true); }
  }

  function camera(action: CameraCommand["action"]) {
    setCommand((previous) => ({ action, sequence: (previous?.sequence ?? 0) + 1 }));
  }

  return <section aria-label="3D 模型查看器" ref={frame} className={styles.viewer} data-expanded={enlarged || undefined}>
    <div className={styles.stage} data-background={custom.background}>
      {poster && status !== "ready" && <Image className={styles.poster} src={poster} alt="展品静态预览" fill unoptimized />}
      {active && source && <div className={styles.canvas} data-ready={status === "ready" || undefined}>
        <SceneBoundary key={attempt} onError={onError}>
          <Scene source={source.url} settings={custom} {...{ limited, product, rotating, wireframe, playing, animation, hidden }}
            cameraCommand={command} onLoaded={onLoaded} onError={onError} onLightingError={onLightingError} onHotspot={setHotspot} />
        </SceneBoundary>
      </div>}
      {status === "idle" && source && <button type="button" className={styles.load} onClick={load}><Box size={19} /> 加载实时 3D</button>}
    </div>
    <div className={styles.viewStatus} role="status">
      {status === "idle" && (source ? "静态预览" : "实时模型当前不可用。")}
      {status === "loading" && "正在加载实时 3D…"}
      {status === "ready" && (limited ? "实时 3D 已加载 · 移动渲染模式" : "实时 3D 已加载")}
      {status === "failed" && <>模型加载失败，已恢复静态预览。 <button type="button" onClick={load}>重试</button></>}
      {status === "unsupported" && "此设备无法使用 WebGL 2，当前显示静态预览。"}
      {status === "heavy" && "此模型超过移动端实时加载上限，可使用静态或视频预览。"}
    </div>
    {status === "ready" && <>
      <div className={styles.toolbar} aria-label="交互工具">
        <button type="button" aria-label="向左旋转" title="向左旋转" onClick={() => camera("left")}><ArrowLeft size={17} /></button>
        <button type="button" aria-label="向右旋转" title="向右旋转" onClick={() => camera("right")}><ArrowRight size={17} /></button>
        <button type="button" aria-label="放大" title="放大" onClick={() => camera("closer")}><Plus size={18} /></button>
        <button type="button" aria-label="缩小" title="缩小" onClick={() => camera("farther")}><Minus size={18} /></button>
        <button type="button" aria-label="相机复位" title="相机复位" onClick={() => camera("reset")}><RotateCcw size={17} /></button>
        <button type="button" aria-pressed={rotating} onClick={() => setRotating(!rotating)}>自动旋转</button>
        <button type="button" aria-pressed={wireframe} onClick={() => setWireframe(!wireframe)}>线框</button>
        <button type="button" aria-label={expanded ? "退出全屏" : "全屏查看"} onClick={() => void toggleFullscreen()}><Maximize size={18} />{expanded ? "退出全屏" : "全屏查看"}</button>
        <label>背景<select value={custom.background} onChange={(e) => setCustom({ ...custom, background: e.target.value as ViewerSettings["background"] })}>
          {Object.entries(backgrounds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>环境光<select value={custom.environment} onChange={(e) => { setLightingError(false); setCustom({ ...custom, environment: e.target.value as ViewerSettings["environment"] }); }}>
          {Object.entries(environments).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      {lightingError && <p className={styles.viewStatus} role="status">环境贴图加载失败，已启用场景辅助照明。</p>}
      {!!inspection?.clips.length && <div className={styles.toolbar}>
        <label>动画片段<select value={animation} onChange={(e) => setAnimation(e.target.value)}>
          {inspection.clips.map((clip) => <option key={clip.id} value={clip.id}>{clip.name}</option>)}
        </select></label>
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "暂停动画" : "播放动画"}</button>
      </div>}
      {inspection && <div className={styles.inspect}>
        <details><summary>查看材质</summary><ul>{inspection.materials.map((material) => <li key={material.id}>
          {material.name}{material.metalness !== undefined && ` · 金属度 ${material.metalness.toFixed(2)} · 粗糙度 ${material.roughness?.toFixed(2)}`}
        </li>)}</ul></details>
        <details><summary>部件显隐</summary><div className={styles.parts}>{inspection.parts.map((part) =>
          <label key={part.id}><input type="checkbox" checked={!hidden.includes(part.id)}
            onChange={(e) => { const visible = e.target.checked; setHidden((items) => visible ? items.filter((id) => id !== part.id) : [...items, part.id]); }} />{part.name}</label>,
        )}</div></details>
        {!!settings.hotspots.length && <details open={hotspot !== null || undefined}><summary>热点说明</summary>
          <div className={styles.parts}>{settings.hotspots.map((item, index) =>
            <button type="button" key={index} aria-pressed={hotspot === index} onClick={() => setHotspot(index)}>{item.label}</button>,
          )}</div>
          {hotspot !== null && <p>{settings.hotspots[hotspot]?.detail}</p>}
        </details>}
      </div>}
    </>}
  </section>;
}
