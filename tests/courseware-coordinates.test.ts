import { describe, expect, it } from "vitest";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  movePosition,
  normalizeDocumentCoordinates,
  resizePosition,
  screenDeltaToLogical,
  snapPosition,
} from "@/features/courseware/coordinates";
import { makeDefaultDocument } from "@/server/teacher/courseware";

describe("courseware logical coordinates", () => {
  it.each([
    [1600, 160],
    [1200, 120],
    [800, 80],
  ])("converts drag delta at displayed width %d", (displayedWidth, screenDelta) => {
    const logical = screenDeltaToLogical(screenDelta, screenDelta / 2, displayedWidth);
    expect(logical.x).toBeCloseTo(160);
    expect(logical.y).toBeCloseTo(80);
  });

  it("clamps moved elements inside the 1600x900 canvas", () => {
    expect(
      movePosition({ x: 1400, y: 800, width: 300, height: 200 }, 500, 500),
    ).toEqual({ x: 1300, y: 700, width: 300, height: 200 });
  });

  it("preserves image aspect ratio while resizing", () => {
    const resized = resizePosition(
      { x: 0, y: 0, width: 800, height: 450 },
      160,
      10,
      true,
    );
    expect(resized.width / resized.height).toBeCloseTo(16 / 9);
  });

  it("snaps a dragged element to canvas center using logical coordinates", () => {
    const snapped = snapPosition({ x: 397, y: 223, width: 800, height: 450 });
    expect(snapped.position).toEqual({ x: 400, y: 225, width: 800, height: 450 });
    expect(snapped.guides).toEqual({ vertical: true, horizontal: true });
  });

  it("migrates legacy percentage coordinates once", () => {
    const document = makeDefaultDocument("逻辑坐标");
    delete document.canvas;
    delete document.theme.canvasCoordinateSpace;
    document.slides[0].elements[0].position = { x: 10, y: 20, width: 50, height: 25 };
    const migrated = normalizeDocumentCoordinates(document);
    expect(migrated.canvas).toEqual({
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      coordinateSpace: "logical",
    });
    expect(migrated.slides[0].elements[0].position).toEqual({
      x: 160,
      y: 180,
      width: 800,
      height: 225,
    });
    expect(normalizeDocumentCoordinates(migrated)).toBe(migrated);
  });
});
