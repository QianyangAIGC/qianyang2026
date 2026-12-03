import { ArrowDown, ArrowRight, ArrowUpRight, Box, CircleAlert, Film, Image, Layers3, Menu, MessageCircle, Scan, Search, X, type LucideIcon } from "lucide-react";
import type { StudioIconName } from "./studio-icon-keys";
export { isStudioIconName, resolveStudioIconName, type StudioIconName } from "./studio-icon-keys";

export const studioIcons = {
  arrowDown: ArrowDown, arrowRight: ArrowRight, arrowUpRight: ArrowUpRight,
  box: Box, error: CircleAlert, film: Film, image: Image, layers: Layers3,
  menu: Menu, messageCircle: MessageCircle, scan: Scan, search: Search, close: X,
} as const satisfies Record<StudioIconName, LucideIcon>;
