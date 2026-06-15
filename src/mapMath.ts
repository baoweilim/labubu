export interface MapDisplayRect {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface WorldMapPoint {
  x: number;
  z: number;
}

/** Match CSS object-fit: contain. */
export function computeMapDisplayRect(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number,
  imageHeight: number
): MapDisplayRect {
  if (containerWidth <= 0 || containerHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return { offsetX: 0, offsetY: 0, width: containerWidth, height: containerHeight };
  }

  const imageAspect = imageWidth / imageHeight;
  const containerAspect = containerWidth / containerHeight;

  if (imageAspect > containerAspect) {
    const width = containerWidth;
    const height = containerWidth / imageAspect;
    return { offsetX: 0, offsetY: (containerHeight - height) * 0.5, width, height };
  }

  const height = containerHeight;
  const width = containerHeight * imageAspect;
  return { offsetX: (containerWidth - width) * 0.5, offsetY: 0, width, height };
}

/** Rust rendermap PNGs include ocean padding around the playable island. */
export function worldToMap(
  point: WorldMapPoint,
  worldSize: number,
  rect: MapDisplayRect,
  oceanMargin = 500
): { x: number; y: number; visible: boolean } {
  if (worldSize <= 0 || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0, visible: false };
  }

  const margin = oceanMargin >= 0 ? oceanMargin : 500;
  const extent = worldSize + margin * 2;
  const marginRatio = margin / extent;
  const half = worldSize * 0.5;
  const uTerrain = (point.x + half) / worldSize;
  const vTerrain = (half - point.z) / worldSize;
  const u = marginRatio + uTerrain * (1 - marginRatio * 2);
  const v = marginRatio + vTerrain * (1 - marginRatio * 2);
  const visible = u >= -0.02 && u <= 1.02 && v >= -0.02 && v <= 1.02;

  return {
    x: rect.offsetX + u * rect.width,
    y: rect.offsetY + v * rect.height,
    visible,
  };
}

const FOUNDATION_EDGE_METERS = 3;

export function foundationHalfSizePx(
  worldSize: number,
  rect: MapDisplayRect,
  oceanMargin = 500,
  edgeMeters = FOUNDATION_EDGE_METERS
): number {
  if (worldSize <= 0 || rect.width <= 0) return 6;

  const margin = oceanMargin >= 0 ? oceanMargin : 500;
  const extent = worldSize + margin * 2;
  const half = (edgeMeters * 0.5 / extent) * rect.width;
  return Math.max(half, 3);
}

export function worldYawToSvgDegrees(yawRadians: number): number {
  if (!Number.isFinite(yawRadians)) return 0;
  return -(yawRadians * 180) / Math.PI;
}
