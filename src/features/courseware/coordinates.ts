import type { CoursewareDocument, SlideElement } from "./types";

export const CANVAS_WIDTH = 1600;
export const CANVAS_HEIGHT = 900;

export type LogicalPosition = SlideElement["position"];

export function screenDeltaToLogical(
  deltaX: number,
  deltaY: number,
  displayedWidth: number,
) {
  const scale = displayedWidth / CANVAS_WIDTH;
  if (!Number.isFinite(scale) || scale <= 0) return { x: 0, y: 0 };
  return { x: deltaX / scale, y: deltaY / scale };
}

export function clampPosition(position: LogicalPosition): LogicalPosition {
  const width = Math.min(CANVAS_WIDTH, Math.max(16, position.width));
  const height = Math.min(CANVAS_HEIGHT, Math.max(16, position.height));
  return {
    x: Math.min(CANVAS_WIDTH - width, Math.max(0, position.x)),
    y: Math.min(CANVAS_HEIGHT - height, Math.max(0, position.y)),
    width,
    height,
  };
}

export function movePosition(
  origin: LogicalPosition,
  logicalDeltaX: number,
  logicalDeltaY: number,
) {
  return clampPosition({
    ...origin,
    x: origin.x + logicalDeltaX,
    y: origin.y + logicalDeltaY,
  });
}

export function snapPosition(position: LogicalPosition, threshold = 8) {
  const candidatesX = [0, (CANVAS_WIDTH - position.width) / 2, CANVAS_WIDTH - position.width];
  const candidatesY = [0, (CANVAS_HEIGHT - position.height) / 2, CANVAS_HEIGHT - position.height];
  const x = candidatesX.find((candidate) => Math.abs(candidate - position.x) <= threshold);
  const y = candidatesY.find((candidate) => Math.abs(candidate - position.y) <= threshold);
  return {
    position: clampPosition({ ...position, x: x ?? position.x, y: y ?? position.y }),
    guides: { vertical: x !== undefined, horizontal: y !== undefined },
  };
}

export function resizePosition(
  origin: LogicalPosition,
  logicalDeltaX: number,
  logicalDeltaY: number,
  preserveAspectRatio = false,
) {
  let width = origin.width + logicalDeltaX;
  let height = origin.height + logicalDeltaY;
  if (preserveAspectRatio) {
    const ratio = origin.width / origin.height;
    if (Math.abs(logicalDeltaX) >= Math.abs(logicalDeltaY)) height = width / ratio;
    else width = height * ratio;
  }
  return clampPosition({ ...origin, width, height });
}

export function normalizeDocumentCoordinates(
  document: CoursewareDocument,
): CoursewareDocument {
  if (
    document.canvas?.coordinateSpace === "logical" ||
    document.theme.canvasCoordinateSpace === "logical"
  ) {
    if (document.canvas?.coordinateSpace === "logical") return document;
    return {
      ...document,
      canvas: {
        width: 1600,
        height: 900,
        coordinateSpace: "logical" as const,
      },
    };
  }
  const normalized = structuredClone(document);
  normalized.canvas = {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    coordinateSpace: "logical",
  };
  normalized.theme.canvasCoordinateSpace = "logical";
  const elements = normalized.slides.flatMap((slide) => slide.elements);
  const isLegacyPercent = elements.some((element) =>
    [
      element.position.x,
      element.position.y,
      element.position.width,
      element.position.height,
    ].every((value) => value <= 100),
  );
  if (!isLegacyPercent) return normalized;
  for (const slide of normalized.slides) {
    for (const element of slide.elements) {
      element.position = clampPosition({
        x: element.position.x * (CANVAS_WIDTH / 100),
        y: element.position.y * (CANVAS_HEIGHT / 100),
        width: element.position.width * (CANVAS_WIDTH / 100),
        height: element.position.height * (CANVAS_HEIGHT / 100),
      });
    }
  }
  return normalized;
}

export function positionToPercent(position: LogicalPosition) {
  return {
    left: `${(position.x / CANVAS_WIDTH) * 100}%`,
    top: `${(position.y / CANVAS_HEIGHT) * 100}%`,
    width: `${(position.width / CANVAS_WIDTH) * 100}%`,
    height: `${(position.height / CANVAS_HEIGHT) * 100}%`,
  };
}
