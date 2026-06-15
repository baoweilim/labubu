export interface RadarPlayer {
  x: number;
  z: number;
  y: number;
  team: number;
  name: string;
  local: boolean;
  vx?: number;
  vz?: number;
}

export type RadarNodeKind = "stone" | "sulfur" | "metal" | "ore" | "hemp" | "loot" | "foundation";

export type RadarNodeShape = "square" | "triangle";

export type RadarNodeCategory =
  | "ore"
  | "collectable"
  | "barrel"
  | "crate"
  | "hemp"
  | "deployable"
  | "foundation"
  | "other";

export interface RadarNode {
  x: number;
  z: number;
  kind: RadarNodeKind;
  category: RadarNodeCategory;
  name: string;
  shape?: RadarNodeShape;
  rot?: number;
  prefabId?: number;
}

export interface RadarMessage {
  type: "radar";
  worldSize: number;
  oceanMargin?: number;
  showNodes?: boolean;
  players: RadarPlayer[];
  nodes?: RadarNode[];
}

export interface StatusResponse {
  lanUrl: string;
  publicUrl: string;
  tunnel: boolean;
  worldSize?: number;
  oceanMargin?: number;
  showNodes?: boolean;
  mapFile?: string;
  mapSource?: "upload" | "directory" | "none";
}

export interface MapUploadResponse {
  ok: boolean;
  mapFile?: string;
  mapSource?: "upload" | "directory" | "none";
  worldSize?: number;
  error?: string;
}
