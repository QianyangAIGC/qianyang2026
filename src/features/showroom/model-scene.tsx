"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, OrbitControls } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  AnimationMixer, Box3, EquirectangularReflectionMapping, Euler, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, SkinnedMesh,
  MathUtils, Sphere, Spherical, Texture, Vector3, type AnimationAction, type Material,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { ModelInspection, SceneProps } from "./viewer-types";
import styles from "./showroom.module.css";

function inspect(gltf: GLTF) {
  const bounds = new Box3().setFromObject(gltf.scene);
  const extent = bounds.getSize(new Vector3()).length();
  if (bounds.isEmpty() || !Number.isFinite(extent) || extent <= 0) throw new Error("Invalid model bounds");
  const parts: Mesh[] = [];
  const materials = new Map<string, Material>();
  gltf.scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    parts.push(node);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.set(material.uuid, material);
  });
  if (!parts.length) throw new Error("Model has no mesh");
  const scale = 3 / extent;
  const center = bounds.getCenter(new Vector3()).multiplyScalar(-scale);
  const radius = bounds.getBoundingSphere(new Sphere()).radius * scale;
  const normalizedBounds = bounds.applyMatrix4(new Matrix4().makeScale(scale, scale, scale)).translate(center);
  const nodes: { name?: string }[] = gltf.parser.json.nodes ?? [];
  const capabilities: ModelInspection = {
    parts: parts.map((part, index) => {
      const node = gltf.parser.associations.get(part)?.nodes;
      const name = node === undefined ? undefined : nodes[node]?.name;
      return { id: part.uuid, name: name || part.name || `网格 ${index + 1}` };
    }),
    materials: [...materials.values()].map((material, index) => ({ id: material.uuid, name: material.name || `材质 ${index + 1}`,
      ...(material instanceof MeshStandardMaterial ? { metalness: material.metalness, roughness: material.roughness } : {}) })),
    clips: gltf.animations.map((clip, index) => ({ id: clip.uuid, name: clip.name || `片段 ${index + 1}` })),
  };
  return { gltf, parts, materials: [...materials.values()], center, radius, scale, normalizedBounds, capabilities };
}

function disposeModel(model: GLTF) {
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const geometries = new Set<Mesh["geometry"]>();
  const skeletons = new Set<SkinnedMesh["skeleton"]>();
  for (const scene of new Set([model.scene, ...model.scenes])) scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  const bitmaps = new Set<ImageBitmap>();
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.source.data instanceof ImageBitmap) bitmaps.add(texture.source.data);
    texture.dispose();
  }
  for (const image of bitmaps) image.close();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

function StudioLighting({ mode, intensity, onError }: {
  mode: SceneProps["settings"]["environment"]; intensity: number; onError: () => void;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const [texture, setTexture] = useState<Texture>();
  useEffect(() => {
    let disposed = false;
    let loaded: Texture | undefined;
    void new HDRLoader().loadAsync("/studio/studio-small-03-1k.hdr").then((asset) => {
      if (disposed) { asset.dispose(); return; }
      asset.mapping = EquirectangularReflectionMapping;
      loaded = asset;
      setTexture(asset);
      invalidate();
    }).catch(() => { if (!disposed) onError(); });
    return () => { disposed = true; loaded?.dispose(); };
  }, [invalidate, onError]);
  return texture ? <Environment map={texture} background={false} environmentIntensity={intensity * (mode === "soft" ? 0.55 : 1)} /> : null;
}

type RuntimeModel = ReturnType<typeof inspect>;

function Runtime({ source, settings, limited, product, rotating, wireframe, playing, animation, hidden, cameraCommand,
  onLoaded, onError, onLightingError, onHotspot }: SceneProps) {
  const { camera, gl, size, invalidate } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const commandId = useRef(0);
  const [loaded, setLoaded] = useState<RuntimeModel>();
  const action = useRef<AnimationAction | null>(null);
  const mixer = useMemo(() => loaded ? new AnimationMixer(loaded.gltf.scene) : null, [loaded]);
  const orientation = useMemo(() => settings.rotation.map(MathUtils.degToRad) as [number, number, number], [settings.rotation]);
  const shadowBounds = useMemo(() => product && !limited && loaded
    ? loaded.normalizedBounds.clone().applyMatrix4(new Matrix4().makeRotationFromEuler(new Euler(...orientation)))
    : null, [loaded, limited, orientation, product]);

  useEffect(() => {
    const abort = new AbortController();
    const maxWorkers = limited ? 1 : 2;
    const draco = new DRACOLoader().setDecoderPath("/showroom/decoders/draco/").setWorkerLimit(maxWorkers);
    const textures = new KTX2Loader().setTranscoderPath("/showroom/decoders/basis/").setWorkerLimit(maxWorkers).detectSupport(gl);
    const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder);
    let model: GLTF | undefined;
    const contextLost = (event: Event) => { event.preventDefault(); onError(); };
    gl.domElement.addEventListener("webglcontextlost", contextLost);
    void fetch(source, { signal: abort.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Model fetch failed");
      const bytes = await response.arrayBuffer();
      if (abort.signal.aborted) return;
      const decoded = await loader.parseAsync(bytes, "");
      if (abort.signal.aborted) { disposeModel(decoded); return; }
      model = decoded;
      const ready = inspect(decoded);
      setLoaded(ready);
      onLoaded(ready.capabilities);
      invalidate();
    }).catch(() => { if (!abort.signal.aborted) onError(); });
    return () => {
      abort.abort();
      gl.domElement.removeEventListener("webglcontextlost", contextLost);
      draco.dispose();
      textures.dispose();
      if (model) disposeModel(model);
    };
  }, [source, limited, gl, invalidate, onLoaded, onError]);

  const frame = useMemo(() => {
    if (!loaded || !(camera instanceof PerspectiveCamera)) return null;
    const radians = MathUtils.degToRad(camera.fov / 2);
    const ratio = size.width / Math.max(1, size.height);
    const halfFov = Math.min(radians, Math.atan(Math.tan(radians) * ratio));
    const distance = loaded.radius / Math.sin(halfFov) * settings.distance;
    const direction = new Vector3().setFromSpherical(new Spherical(distance,
      MathUtils.degToRad(90 - settings.pitch), MathUtils.degToRad(settings.yaw)));
    return { position: direction, distance };
  }, [camera, loaded, settings.distance, settings.pitch, settings.yaw, size.height, size.width]);

  useLayoutEffect(() => {
    if (!frame || !controls.current || !(camera instanceof PerspectiveCamera)) return;
    controls.current.target.set(0, 0, 0);
    camera.position.copy(frame.position);
    camera.near = Math.max(0.01, frame.distance / 100);
    camera.far = Math.max(120, frame.distance * 12);
    camera.updateProjectionMatrix();
    controls.current.update();
    controls.current.saveState();
    invalidate();
  }, [camera, frame, invalidate]);

  useEffect(() => {
    const orbit = controls.current;
    if (!cameraCommand || !orbit || !frame || commandId.current === cameraCommand.sequence) return;
    commandId.current = cameraCommand.sequence;
    if (cameraCommand.action === "reset") orbit.reset();
    else {
      const offset = camera.position.clone().sub(orbit.target);
      if (cameraCommand.action === "left" || cameraCommand.action === "right") {
        offset.applyAxisAngle(new Vector3(0, 1, 0), cameraCommand.action === "left" ? -0.25 : 0.25);
      } else {
        const factor = cameraCommand.action === "closer" ? 0.82 : 1.22;
        offset.setLength(MathUtils.clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
      }
      camera.position.copy(orbit.target).add(offset);
      orbit.update();
    }
    invalidate();
  }, [camera, cameraCommand, frame, invalidate]);

  useEffect(() => {
    if (!loaded) return;
    for (const material of loaded.materials) {
      if ("wireframe" in material) {
        material.wireframe = wireframe;
        material.needsUpdate = true;
      }
    }
    const excluded = new Set(hidden);
    for (const part of loaded.parts) part.visible = !excluded.has(part.uuid);
    invalidate();
  }, [loaded, hidden, wireframe, invalidate]);

  useEffect(() => {
    if (!mixer || !loaded) return;
    const clip = loaded.gltf.animations.find((entry) => entry.uuid === animation);
    if (!clip) return;
    const next = mixer.clipAction(clip);
    action.current = next.reset().play();
    return () => { next.stop(); mixer.uncacheAction(clip); action.current = null; };
  }, [animation, mixer, loaded]);
  useEffect(() => {
    if (action.current) action.current.paused = !playing;
    invalidate();
  }, [animation, playing, invalidate]);
  useFrame((_state, delta) => {
    if (playing && action.current) mixer?.update(Math.min(delta, 0.05));
  });

  return <>
    <ambientLight intensity={settings.environment === "neutral" ? 1.65 : 0.85} />
    <directionalLight intensity={settings.environment === "soft" ? 1.1 : 1.65} position={[3, 5, 3]} />
    {settings.environment !== "neutral" && <StudioLighting mode={settings.environment} intensity={settings.intensity} onError={onLightingError} />}
    {shadowBounds && <group visible={!wireframe && !playing && !hidden.length && settings.background !== "ink"}>
      <ContactShadows position={[0, shadowBounds.min.y - 0.015, 0]} scale={4.8} far={1.5}
        color="#1a1a1a" opacity={0.38} blur={2.5} resolution={128} frames={1} smooth={false} />
    </group>}
    <OrbitControls ref={controls} enableDamping={false} autoRotate={rotating && !!loaded} autoRotateSpeed={0.65}
      minDistance={(frame?.distance ?? 4) * 0.23} maxDistance={(frame?.distance ?? 4) * 4} />
    {loaded && <group rotation={orientation}>
      <group position={loaded.center} scale={loaded.scale}><primitive object={loaded.gltf.scene} dispose={null} /></group>
      {settings.hotspots.map((item, index) => <Html key={index} position={item.location} center zIndexRange={[10, 1]}>
        <button type="button" className={styles.hotspot} aria-label={`热点 ${item.label}`} onClick={() => onHotspot(index)}>{index + 1}</button>
      </Html>)}
    </group>}
  </>;
}

export default function ModelScene(props: SceneProps) {
  return <Canvas camera={{ fov: 40, position: [3, 2, 5] }} dpr={[1, props.limited ? 1.25 : 1.65]}
    gl={{ antialias: !props.limited, powerPreference: props.limited ? "low-power" : "default" }}
    frameloop={props.playing || props.rotating ? "always" : "demand"}>
    <Runtime {...props} />
  </Canvas>;
}
