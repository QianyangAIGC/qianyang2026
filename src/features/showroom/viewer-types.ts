import type { ViewerSettings } from "./contracts";

export type ModelInspection = {
  parts: { id: string; name: string }[];
  materials: { id: string; name: string; metalness?: number; roughness?: number }[];
  clips: { id: string; name: string }[];
};
export type CameraCommand = { action: "reset" | "closer" | "farther" | "left" | "right"; sequence: number };
export type SceneProps = {
  source: string;
  settings: ViewerSettings;
  limited: boolean;
  product: boolean;
  rotating: boolean;
  wireframe: boolean;
  playing: boolean;
  animation: string;
  hidden: string[];
  cameraCommand: CameraCommand | null;
  onLoaded: (model: ModelInspection) => void;
  onError: () => void;
  onLightingError: () => void;
  onHotspot: (index: number) => void;
};
