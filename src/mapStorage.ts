import type { MapUploadResponse } from "./types";

const CACHE_PREFIX = "radarMapCache:";

export interface CachedMap {
  filename: string;
  worldSize?: number;
  base64: string;
  savedAt: number;
}

function cacheKey(): string {
  return `${CACHE_PREFIX}${window.location.host}`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Failed to read map file"));
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read map file"));
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64: string, type = "image/png"): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

export function loadCachedMap(): CachedMap | null {
  try {
    const raw = localStorage.getItem(cacheKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedMap;
    if (!parsed?.base64 || !parsed.filename) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveCachedMap(file: File, worldSize?: number): Promise<boolean> {
  try {
    const base64 = await fileToBase64(file);
    const entry: CachedMap = {
      filename: file.name,
      worldSize: worldSize && worldSize > 0 ? worldSize : undefined,
      base64,
      savedAt: Date.now(),
    };
    localStorage.setItem(cacheKey(), JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function clearCachedMap(): void {
  try {
    localStorage.removeItem(cacheKey());
  } catch {
    /* ignore */
  }
}

export function cachedMapToFile(cached: CachedMap): File {
  return new File([base64ToBlob(cached.base64)], cached.filename, { type: "image/png" });
}

export async function uploadMapFile(file: File): Promise<MapUploadResponse> {
  const res = await fetch("/api/map", {
    method: "POST",
    headers: {
      "Content-Type": "image/png",
      "X-Map-Filename": file.name,
    },
    body: file,
  });
  const data = (await res.json()) as MapUploadResponse;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Upload failed");
  }
  await saveCachedMap(file, data.worldSize);
  return data;
}

export async function clearUploadedMapOnServer(): Promise<MapUploadResponse> {
  const res = await fetch("/api/map", { method: "DELETE" });
  const data = (await res.json()) as MapUploadResponse;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Failed to clear uploaded map");
  }
  clearCachedMap();
  return data;
}

export async function serverHasMap(): Promise<boolean> {
  try {
    const res = await fetch("/api/status");
    if (!res.ok) return false;
    const status = (await res.json()) as { mapSource?: string };
    return status.mapSource === "upload" || status.mapSource === "directory";
  } catch {
    return false;
  }
}

/** Push a browser-cached map to the game PC so shared links work for everyone. */
export async function syncCachedMapToServer(): Promise<MapUploadResponse | null> {
  const cached = loadCachedMap();
  if (!cached) return null;
  return uploadMapFile(cachedMapToFile(cached));
}
