import type { SlideElement } from "./types";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "./coordinates";

export type SlideTemplate = "blank" | "title" | "content" | "two-column";

export function createSlideFromTemplate(
  template: SlideTemplate,
  sortOrder: number,
) {
  const base = {
    id: crypto.randomUUID(),
    sortOrder,
    background: {},
    notes: "",
  };
  if (template === "blank") return { ...base, elements: [] };
  const text = (
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fontSize: number,
  ): SlideElement => ({
    id: crypto.randomUUID(),
    type: "text",
    content: { text: value },
    style: { fontSize, fontWeight: fontSize >= 36 ? 700 : 400 },
    position: {
      x: (x / 100) * CANVAS_WIDTH,
      y: (y / 100) * CANVAS_HEIGHT,
      width: (width / 100) * CANVAS_WIDTH,
      height: (height / 100) * CANVAS_HEIGHT,
    },
    zIndex: 1,
  });
  if (template === "title")
    return {
      ...base,
      elements: [text("页面标题", 10, 34, 80, 20, 48)],
    };
  if (template === "two-column")
    return {
      ...base,
      elements: [
        text("页面标题", 8, 8, 84, 14, 36),
        text("左栏内容", 8, 28, 39, 58, 22),
        text("右栏内容", 53, 28, 39, 58, 22),
      ],
    };
  return {
    ...base,
    elements: [
      text("页面标题", 8, 8, 84, 14, 36),
      text("正文内容", 8, 28, 84, 58, 22),
    ],
  };
}
