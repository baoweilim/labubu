import type { RadarPlayer } from "./types";

interface PlayerMarkerProps {
  player: RadarPlayer;
  distanceM: number | null;
  onSelect: () => void;
  showAimLine?: boolean;
  aimLineDistance?: number;
  localColor?: string;
  teamColor?: string;
  dotScale?: number;
}

export default function PlayerMarker({
  player,
  distanceM,
  onSelect,
  showAimLine = true,
  aimLineDistance = 50,
  localColor = "#a855f7",
  teamColor = "#ffffff",
  dotScale = 1,
}: PlayerMarkerProps) {
  const radius = (player.local ? 6 : 5) * dotScale;
  const fill = player.local ? localColor : teamColor;

  const speed = Math.hypot(player.vx ?? 0, player.vz ?? 0);
  const yaw =
    speed > 0.35
      ? Math.atan2(player.vx ?? 0, player.vz ?? 0)
      : player.local
        ? 0
        : null;

  const lineLen = aimLineDistance * 0.15;
  const lineX = yaw !== null ? Math.sin(yaw) * lineLen : 0;
  const lineY = yaw !== null ? -Math.cos(yaw) * lineLen : 0;

  return (
    <g
      className={`player-marker${player.local ? " local" : ""}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <circle cx={0} cy={0} r={radius} fill={fill} stroke="#000" strokeWidth={1} />
      {showAimLine && player.local && yaw !== null && (
        <line
          x1={0}
          y1={0}
          x2={lineX}
          y2={lineY}
          stroke={localColor}
          strokeWidth={2}
          strokeLinecap="round"
          opacity={0.85}
        />
      )}
      <title>{`${player.name || "Player"}${distanceM !== null ? ` · ${distanceM}m` : ""}`}</title>
    </g>
  );
}
