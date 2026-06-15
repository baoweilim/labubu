import type { RadarNode } from "./types";

export interface ObjectTypeEntry {
  key: string;
  name: string;
  category: string;
  count: number;
}

export function objectTypeKey(node: RadarNode): string {
  if (node.category === "foundation" && node.shape) {
    return `foundation:${node.shape}`;
  }
  return `${node.category}:${node.name || node.kind}`;
}

export function buildObjectTypes(nodes: RadarNode[]): ObjectTypeEntry[] {
  const map = new Map<string, ObjectTypeEntry>();

  for (const node of nodes) {
    const key = objectTypeKey(node);
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }

    const name =
      node.category === "foundation"
        ? node.shape === "triangle"
          ? "Triangle Foundation"
          : "Square Foundation"
        : node.name || node.kind;

    map.set(key, {
      key,
      name,
      category: node.category,
      count: 1,
    });
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function isNodeEnabled(
  node: RadarNode,
  enabledKeys: Set<string>,
  showNodes: boolean
): boolean {
  if (!showNodes) return false;
  if (enabledKeys.size === 0) return true;
  return enabledKeys.has(objectTypeKey(node));
}

export function filterObjectTypes(
  entries: ObjectTypeEntry[],
  query: string
): ObjectTypeEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter(
    (entry) =>
      entry.name.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q)
  );
}
