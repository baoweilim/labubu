import type { MapDisplayRect } from "./mapMath";
import { foundationHalfSizePx, worldYawToSvgDegrees } from "./mapMath";
import type { RadarNode } from "./types";

interface FoundationMarkerProps {
  node: RadarNode;
  x: number;
  y: number;
  worldSize: number;
  oceanMargin: number;
  mapRect: MapDisplayRect;
  scale?: number;
}

export default function FoundationMarker({
  node,
  x,
  y,
  worldSize,
  oceanMargin,
  mapRect,
  scale = 1,
}: FoundationMarkerProps) {
  const half = foundationHalfSizePx(worldSize, mapRect, oceanMargin) * scale;
  const rotation = worldYawToSvgDegrees(node.rot ?? 0);
  const isSquare = node.shape === "square";
  const fill = isSquare ? "#4d90e8" : "#39ff14";
  const label = isSquare ? "Square Foundation" : "Triangle Foundation";

  const trianglePoints = [
    `${-half},${half}`,
    `${half},${half}`,
    `${half},${-half}`,
  ].join(" ");

  return (
    <g
      className="foundation-marker"
      transform={`translate(${x} ${y}) rotate(${rotation})`}
    >
      {isSquare ? (
        <rect
          x={-half}
          y={-half}
          width={half * 2}
          height={half * 2}
          className="foundation-shape"
          fill={fill}
          stroke="#101010"
          strokeWidth={1.25}
        />
      ) : (
        <polygon
          points={trianglePoints}
          className="foundation-shape"
          fill={fill}
          stroke="#101010"
          strokeWidth={1.25}
        />
      )}
      <title>{label}</title>
    </g>
  );
}
