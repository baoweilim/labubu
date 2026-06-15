import type { RadarNode } from "./types";

export function distanceM(x1: number, z1: number, x2: number, z2: number) {
  return Math.round(Math.hypot(x1 - x2, z1 - z2));
}

export function formatNodeLabel(name: string) {
  if (name.startsWith("Collectable ")) {
    return `${name.slice("Collectable ".length)} Collectable`;
  }
  if (name.endsWith(" Foundation")) {
    return name;
  }
  return name;
}

export function nodeLabelClass(category: string) {
  switch (category) {
    case "collectable":
    case "ore":
    case "hemp":
      return "esp-label resource";
    case "foundation":
      return "esp-label foundation";
    default:
      return "esp-label loot";
  }
}

export function nodeIcon(category: string, kind: string) {
  if (category === "hemp") return "🌿";
  if (category === "collectable") {
    if (kind === "stone") return "🪨";
    if (kind === "sulfur") return "🟡";
    if (kind === "metal") return "🔩";
    return "📦";
  }
  if (category === "ore") {
    if (kind === "stone") return "⛰";
    if (kind === "sulfur") return "🟨";
    if (kind === "metal") return "🔧";
    return "⛏";
  }
  if (category === "barrel") return "🛢";
  if (category === "crate") return "📦";
  if (category === "foundation") return "🧱";
  if (category === "deployable") return "⚙";
  return "•";
}

export function nodeSortKey(node: RadarNode) {
  return `${node.category}-${node.kind}-${node.name}`;
}
