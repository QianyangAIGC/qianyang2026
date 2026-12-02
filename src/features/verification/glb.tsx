"use client";
import { useEffect, useRef, useState } from "react";
import styles from "@/components/verification/shell.module.css";

export function GlbVerification({ src = "/models/verification.glb", label = "GLB", interactive = false }: { src?: string; label?: string; interactive?: boolean } = {}) {
  const host = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("点击加载，开始验证。");
  useEffect(() => {
    if (!attempt || !host.current) return;
    let disposed = false;
    let cleanup = () => {};
    const abort = new AbortController();
    async function load() {
      const [THREE, { GLTFLoader }, orbit] = await Promise.all([
        import("three"),
        import("three/addons/loaders/GLTFLoader.js"),
        interactive ? import("three/addons/controls/OrbitControls.js") : null,
      ]);
      if (disposed || !host.current) return;
      const element = host.current;
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setClearColor(0xf7f3ef);
      element.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
      camera.position.set(3,2,4); camera.lookAt(0,0,0);
      const controls = orbit ? new orbit.OrbitControls(camera, renderer.domElement) : null;
      scene.add(new THREE.HemisphereLight(0xffffff,0x8b6b46,3));
      const light = new THREE.DirectionalLight(0xffffff,3); light.position.set(3,4,2); scene.add(light);
      const render = () => {
        if (disposed) return;
        renderer.setSize(element.clientWidth,element.clientHeight,false);
        camera.aspect = element.clientWidth / Math.max(element.clientHeight,1);
        camera.updateProjectionMatrix(); renderer.render(scene,camera);
      };
      controls?.addEventListener("change", render);
      const resize = new ResizeObserver(render); resize.observe(element);
      cleanup = () => {
        resize.disconnect();
        controls?.dispose();
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach((material) => material.dispose());
          }
        });
        renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
      };
      const response = await fetch(src,{signal:abort.signal});
      if (!response.ok) throw new Error("GLB_FETCH_FAILED");
      const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
      // Add before cleanup, including a request that completed after unmount.
      scene.add(gltf.scene);
      if (disposed) { cleanup(); return; }
      gltf.scene.rotation.y = Math.PI / 8;
      if (controls) {
        const bounds = new THREE.Box3().setFromObject(gltf.scene);
        if (!bounds.isEmpty()) {
          const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere());
          const extent = Math.max(radius, .01);
          controls.target.copy(center);
          camera.position.copy(center).addScaledVector(new THREE.Vector3(3, 2, 4).normalize(), extent * 3.8);
          camera.near = extent / 100;
          camera.far = extent * 100;
          controls.minDistance = extent * .3;
          controls.maxDistance = extent * 12;
          controls.update();
        }
      }
      render();
      setStatus(interactive ? `${label} 已加载并渲染。拖动旋转，滚轮或双指缩放。` : `${label} 已加载并渲染。静态视角，无自动动画。`);
    }
    void load().catch(() => {
      cleanup();
      if (!disposed) setStatus("模型加载失败或设备不支持 WebGL。可下载测试文件核对，并重试。");
    });
    return () => { disposed = true; abort.abort(); cleanup(); };
  }, [attempt, src, label, interactive]);
  return <>
    <div className={styles.actions}><button type="button" className={styles.primary} onClick={() => { setStatus(`正在加载 ${label}…`); setAttempt((value) => value + 1); }}>加载 / 重试 {label}</button><a href={src} download className={styles.secondary}>下载文件</a></div>
    <div className={styles.viewport} ref={host} role="img" aria-label={`${label} 模型预览`} />
    <p role="status">{status}</p>
  </>;
}
