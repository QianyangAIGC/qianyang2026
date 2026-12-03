import type { CSSProperties, ReactNode } from "react";

type GooeyNavItem = { label: string; href?: string; icon?: ReactNode };

type GooeyNavProps = {
  items?: readonly GooeyNavItem[];
  initialActiveIndex?: number;
  activeIndex?: number;
  onChange?: (index: number, item: GooeyNavItem) => void;
  theme?: "dark" | "light";
  color?: string;
  activeTextColor?: string;
  colors?: readonly string[];
  size?: "sm" | "md" | "lg";
  frame?: boolean;
  animationTime?: number;
  particleCount?: number;
  timeVariance?: number;
  spread?: number;
  gooeyness?: number;
  wobble?: number;
  hoverEffect?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
};

export default function GooeyNav(props: GooeyNavProps): ReactNode;
