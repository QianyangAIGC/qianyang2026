"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ElementContent } from "./slide-renderer";
import type { CoursewareDocument, Slide, SlideElement } from "@/features/courseware/types";
import {
  movePosition,
  positionToPercent,
  resizePosition,
  screenDeltaToLogical,
  snapPosition,
  type LogicalPosition,
} from "@/features/courseware/coordinates";

type Gesture = {
  mode: "move" | "resize";
  pointerId: number;
  startX: number;
  startY: number;
  displayedWidth: number;
  elementIds: string[];
  origins: Record<string, LogicalPosition>;
};

export function EditableSlideCanvas({
  slide,
  theme,
  selectedIds,
  onSelectionChange,
  onGestureStart,
  onPositionsChange,
  onGestureEnd,
  onDeleteRequest,
}: {
  slide: Slide;
  theme: CoursewareDocument["theme"];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onGestureStart: () => void;
  onPositionsChange: (updates: Record<string, LogicalPosition>) => void;
  onGestureEnd: () => void;
  onDeleteRequest: (ids: string[]) => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const [guides, setGuides] = useState({ vertical: false, horizontal: false });

  function startGesture(
    event: ReactPointerEvent<HTMLDivElement>,
    element: SlideElement,
    mode: Gesture["mode"],
  ) {
    event.preventDefault();
    event.stopPropagation();
    setMenu(null);
    const addToSelection = event.ctrlKey || event.metaKey || event.shiftKey;
    const nextSelection = addToSelection
      ? selectedIds.includes(element.id)
        ? selectedIds.filter((id) => id !== element.id)
        : [...selectedIds, element.id]
      : selectedIds.includes(element.id)
        ? selectedIds
        : [element.id];
    onSelectionChange(nextSelection.length ? nextSelection : [element.id]);
    if (element.style.locked === true) return;
    const movableIds = (nextSelection.length ? nextSelection : [element.id]).filter(
      (id) => slide.elements.find((item) => item.id === id)?.style.locked !== true,
    );
    if (!movableIds.length) return;
    const displayedWidth = canvasRef.current?.getBoundingClientRect().width ?? 0;
    gesture.current = {
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      displayedWidth,
      elementIds: mode === "resize" ? [element.id] : movableIds,
      origins: Object.fromEntries(
        slide.elements
          .filter((item) => (mode === "resize" ? item.id === element.id : movableIds.includes(item.id)))
          .map((item) => [item.id, { ...item.position }]),
      ),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    onGestureStart();
  }

  function updateGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const delta = screenDeltaToLogical(
      event.clientX - current.startX,
      event.clientY - current.startY,
      current.displayedWidth,
    );
    const updates = Object.fromEntries(
      current.elementIds.map((id) => {
        const origin = current.origins[id];
        const element = slide.elements.find((item) => item.id === id);
        const next = current.mode === "move"
          ? movePosition(origin, delta.x, delta.y)
          : resizePosition(origin, delta.x, delta.y, element?.type === "image");
        const snapped = current.mode === "move" && current.elementIds.length === 1
          ? snapPosition(next)
          : { position: next, guides: { vertical: false, horizontal: false } };
        if (current.elementIds.length === 1) setGuides(snapped.guides);
        return [
          id,
          snapped.position,
        ];
      }),
    );
    onPositionsChange(updates);
  }

  function finishGesture(event: ReactPointerEvent<HTMLDivElement>) {
    if (!gesture.current || gesture.current.pointerId !== event.pointerId) return;
    gesture.current = null;
    setGuides({ vertical: false, horizontal: false });
    onGestureEnd();
  }

  return (
    <div
      ref={canvasRef}
      data-testid="courseware-canvas"
      className="relative aspect-video w-full overflow-hidden rounded-lg bg-white text-slate-900 shadow-xl"
      style={{
        backgroundColor: String(slide.background.color ?? theme.backgroundColor ?? "#fff"),
        fontFamily: theme.fontFamily,
        containerType: "inline-size",
        ["--courseware-primary" as string]: theme.primaryColor,
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onSelectionChange([]);
        setMenu(null);
      }}
      onContextMenu={(event) => {
        if (event.target === event.currentTarget) event.preventDefault();
      }}
    >
      {guides.vertical && <i aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 z-[90] w-px bg-[#d99a5e]" />}
      {guides.horizontal && <i aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 z-[90] h-px bg-[#d99a5e]" />}
      {slide.elements.map((element) => {
        const isSelected = selectedIds.includes(element.id);
        const locked = element.style.locked === true;
        return (
          <div
            key={element.id}
            data-element-id={element.id}
            data-selected={isSelected ? "true" : "false"}
            className={`absolute break-words ${locked ? "cursor-not-allowed" : "cursor-move touch-none"} ${isSelected ? "outline-2 outline-offset-2 outline-blue-500" : ""}`}
            style={{
              ...positionToPercent(element.position),
              zIndex: element.zIndex,
              color: String(element.style.color ?? "inherit"),
              fontSize: `${Number(element.style.fontSize ?? 20) / 16}cqw`,
              fontWeight: String(element.style.fontWeight ?? 400) as React.CSSProperties["fontWeight"],
            }}
            onPointerDown={(event) => startGesture(event, element, "move")}
            onPointerMove={updateGesture}
            onPointerUp={finishGesture}
            onPointerCancel={finishGesture}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const ids = selectedIds.includes(element.id) ? selectedIds : [element.id];
              onSelectionChange(ids);
              setMenu({ x: event.clientX, y: event.clientY, ids });
            }}
          >
            <div className="pointer-events-none h-full overflow-hidden">
              <ElementContent
                element={element}
                interactive={false}
                copiedId={null}
                onCopy={() => undefined}
              />
            </div>
            {locked && isSelected && (
              <span className="absolute left-1 top-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] text-white">
                已锁定
              </span>
            )}
            {isSelected && !locked && selectedIds.length === 1 && (
              <div
                role="button"
                aria-label="调整元素大小"
                className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize touch-none rounded-sm border-2 border-white bg-blue-600 shadow"
                onPointerDown={(event) => startGesture(event, element, "resize")}
                onPointerMove={updateGesture}
                onPointerUp={finishGesture}
                onPointerCancel={finishGesture}
              />
            )}
          </div>
        );
      })}
      {menu && (
        <div
          role="menu"
          className="fixed z-[100] min-w-36 rounded-lg border border-slate-200 bg-white p-1 text-sm text-slate-900 shadow-xl"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            disabled={menu.ids.some((id) => slide.elements.find((e) => e.id === id)?.style.locked === true)}
            onClick={() => {
              onDeleteRequest(menu.ids);
              setMenu(null);
            }}
            className="w-full rounded px-3 py-2 text-left text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:text-slate-400"
          >
            删除所选组件
          </button>
        </div>
      )}
    </div>
  );
}
