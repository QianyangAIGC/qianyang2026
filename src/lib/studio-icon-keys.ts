export const studioIconKeys = [
  "arrowDown", "arrowRight", "arrowUpRight", "box", "error", "film",
  "image", "layers", "menu", "messageCircle", "scan", "search", "close",
] as const;

export type StudioIconName = (typeof studioIconKeys)[number];

export function isStudioIconName(name: string): name is StudioIconName {
  return studioIconKeys.some((key) => key === name);
}

export function resolveStudioIconName(name: string): StudioIconName {
  return isStudioIconName(name) ? name : "box";
}
