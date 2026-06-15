import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { distanceM, formatNodeLabel, nodeIcon, nodeLabelClass } from "./espDisplay";
import FoundationMarker from "./FoundationMarker";
import { computeMapDisplayRect, worldToMap } from "./mapMath";
import { buildObjectTypes, isNodeEnabled } from "./objectFilters";
import PlayerMarker from "./PlayerMarker";
import RadarPanel, { type RadarSettings } from "./RadarPanel";
import { base64ToBlob, loadCachedMap, syncCachedMapToServer } from "./mapStorage";
import type { RadarMessage, RadarNode, RadarPlayer, StatusResponse } from "./types";

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_FACTOR = 1.12;

const DEFAULT_SETTINGS: RadarSettings = {
  showNodes: true,
  showPlayerNames: true,
  showPlayerWeapons: false,
  hideNpcs: false,
  showSleepers: true,
  showCorpses: true,
  showAimLine: true,
  showActiveItem: true,
  aimLineDistance: 50,
  objectDotSize: 2,
  espTextScale: 1,
  playerTextScale: 1,
  playerDotScale: 1,
  lockLabelSizeOnZoom: true,
  localColor: "#a855f7",
  teamColor: "#ffffff",
};

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function formatZoom(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "invalid";
  if (value >= 100) return `${value.toFixed(1)}x`;
  if (value >= 10) return `${value.toFixed(2)}x`;
  if (value >= 1) return `${value.toFixed(3)}x`;
  if (value >= 0.0001) return `${value.toFixed(5)}x`;
  return value.toExponential(3);
}

function playerKey(player: RadarPlayer, index: number) {
  return `${index}-${player.name}-${player.team}`;
}

function loadSettings(): RadarSettings {
  try {
    const raw = sessionStorage.getItem("radarSettings");
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function mapToScreen(mapX: number, mapY: number, panX: number, panY: number, zoom: number) {
  return { x: panX + mapX * zoom, y: panY + mapY * zoom };
}

/** Screen-space label scale — rendered outside the CSS-zoomed map stage for sharp text. */
function screenLabelScale(userScale: number, zoom: number, lockSize: boolean): number {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return lockSize ? userScale : userScale * safeZoom;
}

/** Map-space scale for dots/shapes inside the CSS-zoomed stage. */
function mapElementScale(userScale: number, zoom: number, lockSize: boolean): number {
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return lockSize ? userScale / safeZoom : userScale;
}

function EspLabel({
  node,
  x,
  y,
  dist,
  fontScale,
}: {
  node: RadarNode;
  x: number;
  y: number;
  dist: number;
  fontScale: number;
}) {
  const label = formatNodeLabel(node.name);
  const icon = nodeIcon(node.category, node.kind);
  const cls = nodeLabelClass(node.category);
  const fontSize = 11 * fontScale;
  const strokeWidth = 2.5 * fontScale;

  return (
    <g className="esp-item" transform={`translate(${x} ${y})`}>
      <text
        x={-4 * fontScale}
        y={4 * fontScale}
        className="esp-icon"
        textAnchor="end"
        style={{ fontSize }}
      >
        {icon}
      </text>
      <text x={2 * fontScale} y={4 * fontScale} className={cls} style={{ fontSize, strokeWidth }}>
        {label} [{dist}m]
      </text>
      <title>{`${label} · ${dist}m`}</title>
    </g>
  );
}

function PlayerLabel({
  player,
  x,
  y,
  distanceM,
  fontScale,
  dotScreenRadius,
  showName,
}: {
  player: RadarPlayer;
  x: number;
  y: number;
  distanceM: number | null;
  fontScale: number;
  dotScreenRadius: number;
  showName: boolean;
}) {
  const nameSize = 10 * fontScale;
  const distSize = 11 * fontScale;
  const strokeWidth = 2 * fontScale;
  const labelClass = player.local ? "player-dist local" : "player-dist";

  return (
    <g className="esp-item" transform={`translate(${x} ${y})`}>
      {showName && player.name && (
        <text
          y={-(dotScreenRadius + 4 * fontScale)}
          textAnchor="middle"
          className="player-name"
          style={{ fontSize: nameSize, strokeWidth }}
        >
          {player.name}
        </text>
      )}
      {distanceM !== null && (
        <text
          y={dotScreenRadius + 10 * fontScale}
          textAnchor="middle"
          className={labelClass}
          style={{ fontSize: distSize, strokeWidth }}
        >
          [{distanceM}m]
        </text>
      )}
    </g>
  );
}

export default function App() {
  const [players, setPlayers] = useState<RadarPlayer[]>([]);
  const [nodes, setNodes] = useState<RadarNode[]>([]);
  const [settings, setSettings] = useState<RadarSettings>(() => loadSettings());
  const [enabledObjectKeys, setEnabledObjectKeys] = useState<Set<string>>(() => new Set());
  const [worldSize, setWorldSize] = useState(4500);
  const [oceanMargin, setOceanMargin] = useState(500);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [mapVersion, setMapVersion] = useState(() => Date.now());
  const [localMapUrl, setLocalMapUrl] = useState<string | null>(() => {
    const cached = loadCachedMap();
    if (!cached) return null;
    return URL.createObjectURL(base64ToBlob(cached.base64));
  });
  const [serverMapAvailable, setServerMapAvailable] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const [mapSize, setMapSize] = useState({ width: 800, height: 800 });
  const [mapImageSize, setMapImageSize] = useState({ width: 0, height: 0 });

  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [followPlayerId, setFollowPlayerId] = useState<string | null>(null);

  const draggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });

  const objectTypes = useMemo(() => buildObjectTypes(nodes), [nodes]);

  useEffect(() => {
    setEnabledObjectKeys((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const entry of objectTypes) {
        if (!next.has(entry.key)) {
          next.add(entry.key);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [objectTypes]);

  useEffect(() => {
    try {
      sessionStorage.setItem("radarSettings", JSON.stringify(settings));
      sessionStorage.setItem("showNodes", settings.showNodes ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [settings]);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status");
      if (res.ok) {
        const next = (await res.json()) as StatusResponse;
        setStatus(next);
        if (next.worldSize && next.worldSize > 0) setWorldSize(next.worldSize);
        if (next.oceanMargin !== undefined && next.oceanMargin >= 0) setOceanMargin(next.oceanMargin);
        setServerMapAvailable(next.mapSource === "upload" || next.mapSource === "directory");
      }
    } catch {
      /* server may not be ready */
    }
  }, []);

  const handleMapChanged = useCallback(
    (nextWorldSize?: number) => {
      setMapVersion(Date.now());
      setMapImageSize({ width: 0, height: 0 });
      if (nextWorldSize && nextWorldSize > 0) setWorldSize(nextWorldSize);

      const cached = loadCachedMap();
      setLocalMapUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        if (!cached) return null;
        return URL.createObjectURL(base64ToBlob(cached.base64));
      });

      void refreshStatus();
    },
    [refreshStatus]
  );

  const mapImageSrc =
    serverMapAvailable || !localMapUrl
      ? `/map.png?v=${mapVersion}`
      : localMapUrl;

  useEffect(() => {
    refreshStatus();
    const timer = window.setInterval(refreshStatus, 3000);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  useEffect(() => {
    let cancelled = false;

    async function restoreCachedMapToServer() {
      try {
        const res = await fetch("/api/status");
        if (!res.ok) return;
        const next = (await res.json()) as StatusResponse;
        if (cancelled) return;

        const hasServerMap = next.mapSource === "upload" || next.mapSource === "directory";
        setServerMapAvailable(hasServerMap);
        setStatus(next);
        if (next.worldSize && next.worldSize > 0) setWorldSize(next.worldSize);

        if (hasServerMap) return;

        const cached = loadCachedMap();
        if (!cached) return;

        if (cached.worldSize && cached.worldSize > 0) setWorldSize(cached.worldSize);

        const synced = await syncCachedMapToServer();
        if (cancelled || !synced?.ok) return;

        setServerMapAvailable(true);
        setMapVersion(Date.now());
        if (synced.worldSize && synced.worldSize > 0) setWorldSize(synced.worldSize);
        void refreshStatus();
      } catch {
        /* server may not be ready yet */
      }
    }

    void restoreCachedMapToServer();
    return () => {
      cancelled = true;
    };
  }, [refreshStatus]);

  useEffect(() => {
    return () => {
      if (localMapUrl) URL.revokeObjectURL(localMapUrl);
    };
  }, [localMapUrl]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retryTimer = 0;
    let closed = false;

    const connect = () => {
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${protocol}://${window.location.host}/ws`);

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retryTimer = window.setTimeout(connect, 2000);
      };
      ws.onerror = () => setConnected(false);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as RadarMessage;
          if (msg.type === "radar") {
            setPlayers(msg.players ?? []);
            setNodes(msg.nodes ?? []);
            if (msg.worldSize > 0) setWorldSize(msg.worldSize);
            if (msg.oceanMargin !== undefined && msg.oceanMargin >= 0) setOceanMargin(msg.oceanMargin);
          }
        } catch {
          /* ignore malformed */
        }
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    const node = mapRef.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setMapSize({ width: rect.width, height: rect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const mapRect = useMemo(
    () => computeMapDisplayRect(mapSize.width, mapSize.height, mapImageSize.width, mapImageSize.height),
    [mapSize, mapImageSize]
  );

  const localPlayer = useMemo(() => players.find((p) => p.local), [players]);

  const nodeMarkers = useMemo(() => {
    const foundations: Array<{
      node: RadarNode;
      pos: ReturnType<typeof worldToMap>;
      key: string;
    }> = [];
    const labels: Array<{
      node: RadarNode;
      pos: ReturnType<typeof worldToMap>;
      dist: number;
      key: string;
    }> = [];

    nodes.forEach((node, index) => {
      if (!isNodeEnabled(node, enabledObjectKeys, settings.showNodes)) return;

      const mapped = worldToMap(node, worldSize, mapRect, oceanMargin);
      if (!mapped.visible) return;

      const key = `${node.category}-${node.prefabId ?? 0}-${index}-${node.x}-${node.z}`;

      if (node.category === "foundation" && node.shape) {
        foundations.push({ node, pos: mapped, key });
        return;
      }

      if (!localPlayer) return;
      const dist = distanceM(node.x, node.z, localPlayer.x, localPlayer.z);
      labels.push({ node, pos: mapped, dist, key });
    });

    return { foundations, labels };
  }, [nodes, worldSize, oceanMargin, mapRect, localPlayer, enabledObjectKeys, settings.showNodes]);

  const dots = useMemo(
    () =>
      players.map((player, index) => {
        const mapped = worldToMap(player, worldSize, mapRect, oceanMargin);
        const dist =
          localPlayer && !player.local
            ? distanceM(player.x, player.z, localPlayer.x, localPlayer.z)
            : player.local
              ? 0
              : null;
        return { player, pos: mapped, dist, key: playerKey(player, index) };
      }),
    [players, worldSize, oceanMargin, mapRect, localPlayer]
  );

  const centerOnPlayer = useCallback(
    (key: string, scale: number) => {
      const entry = dots.find((dot) => dot.key === key);
      if (!entry || !entry.pos.visible) return;
      const cx = mapSize.width * 0.5;
      const cy = mapSize.height * 0.5;
      setPanX(cx - entry.pos.x * scale);
      setPanY(cy - entry.pos.y * scale);
    },
    [dots, mapSize.height, mapSize.width]
  );

  const stopFollow = useCallback(() => setFollowPlayerId(null), []);

  const resetView = useCallback(() => {
    stopFollow();
    setZoom(1);
    setPanX(0);
    setPanY(0);
  }, [stopFollow]);

  const toggleFollow = useCallback(
    (key: string) => {
      if (followPlayerId === key) {
        stopFollow();
        return;
      }
      setFollowPlayerId(key);
      centerOnPlayer(key, zoom);
    },
    [followPlayerId, stopFollow, centerOnPlayer, zoom]
  );

  useEffect(() => {
    if (!followPlayerId) return;
    const stillPresent = dots.some((dot) => dot.key === followPlayerId && dot.pos.visible);
    if (!stillPresent) {
      setFollowPlayerId(null);
      return;
    }
    centerOnPlayer(followPlayerId, zoom);
  }, [followPlayerId, dots, zoom, centerOnPlayer]);

  useEffect(() => {
    const node = mapRef.current;
    if (!node) return;
    const blockSelect = (event: Event) => {
      if (draggingRef.current) event.preventDefault();
    };
    node.addEventListener("selectstart", blockSelect);
    node.addEventListener("dragstart", blockSelect);
    return () => {
      node.removeEventListener("selectstart", blockSelect);
      node.removeEventListener("dragstart", blockSelect);
      document.body.classList.remove("map-dragging");
    };
  }, []);

  useEffect(() => {
    const node = mapRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      stopFollow();
      const rect = node.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const direction = event.deltaY < 0 ? 1 : -1;
      setZoom((currentZoom) => {
        const rawNext =
          direction > 0 ? currentZoom * ZOOM_FACTOR : currentZoom / ZOOM_FACTOR;
        if (!Number.isFinite(rawNext)) return currentZoom;
        const nextZoom = clampZoom(rawNext);
        if (nextZoom === currentZoom) return currentZoom;
        const ratio = nextZoom / currentZoom;
        setPanX((currentPanX) => mouseX - (mouseX - currentPanX) * ratio);
        setPanY((currentPanY) => mouseY - (mouseY - currentPanY) * ratio);
        return nextZoom;
      });
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [stopFollow]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    draggingRef.current = true;
    document.body.classList.add("map-dragging");
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    stopFollow();
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    event.preventDefault();
    const dx = event.clientX - lastPointerRef.current.x;
    const dy = event.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: event.clientX, y: event.clientY };
    setPanX((value) => value + dx);
    setPanY((value) => value + dy);
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    document.body.classList.remove("map-dragging");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const patchSettings = useCallback((patch: Partial<RadarSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const toggleShowNodes = useCallback(() => {
    setSettings((current) => ({ ...current, showNodes: !current.showNodes }));
  }, []);

  const toggleObject = useCallback((key: string, enabled: boolean) => {
    setEnabledObjectKeys((prev) => {
      const next = new Set(prev);
      if (enabled) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const toggleAllObjects = useCallback((keys: string[], enabled: boolean) => {
    setEnabledObjectKeys((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (enabled) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);

  const foundationScale = (0.75 + settings.objectDotSize * 0.25) * settings.espTextScale;

  const espFontScale = screenLabelScale(
    settings.espTextScale,
    zoom,
    settings.lockLabelSizeOnZoom
  );
  const playerFontScale = screenLabelScale(
    settings.playerTextScale,
    zoom,
    settings.lockLabelSizeOnZoom
  );
  const playerDotMapScale = mapElementScale(
    settings.playerDotScale,
    zoom,
    settings.lockLabelSizeOnZoom
  );

  return (
    <div className="app">
      <RadarPanel
        connected={connected}
        players={players}
        nodes={nodes}
        settings={settings}
        enabledObjectKeys={enabledObjectKeys}
        followPlayerId={followPlayerId}
        onSettingsChange={patchSettings}
        onToggleObject={toggleObject}
        onToggleAllObjects={toggleAllObjects}
        onToggleShowNodes={toggleShowNodes}
        onFollowPlayer={toggleFollow}
        onResetView={resetView}
        lanUrl={status?.lanUrl ?? null}
        mapFile={status?.mapFile}
        mapSource={status?.mapSource}
        onMapChanged={handleMapChanged}
      />
      <main
        className="map-shell"
        ref={mapRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className="zoom-debug" aria-live="polite">
            <div>
              Zoom: {formatZoom(zoom)} ({Math.round(zoom * 100)}%)
            </div>
            <div>
              Pan: {Math.round(panX)}, {Math.round(panY)}
            </div>
          </div>

          <div
            className="map-stage"
            style={{
              width: mapSize.width,
              height: mapSize.height,
              transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
            }}
          >
            <img
              className="map-image"
              src={mapImageSrc}
              alt="Map"
              draggable={false}
              style={{
                left: mapRect.offsetX,
                top: mapRect.offsetY,
                width: mapRect.width,
                height: mapRect.height,
              }}
              onLoad={(e) => {
                const img = e.currentTarget;
                img.style.display = "";
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setMapImageSize({ width: img.naturalWidth, height: img.naturalHeight });
                }
                if (mapImageSrc.startsWith("/map.png")) {
                  setServerMapAvailable(true);
                }
              }}
              onError={(e) => {
                const img = e.target as HTMLImageElement;
                if (localMapUrl && img.src !== localMapUrl) {
                  img.src = localMapUrl;
                  return;
                }
                img.style.display = "none";
              }}
            />
            <svg
              className="overlay"
              width={mapSize.width}
              height={mapSize.height}
              viewBox={`0 0 ${mapSize.width} ${mapSize.height}`}
            >
              {settings.showNodes &&
                nodeMarkers.foundations.map(({ node, pos, key }) => (
                  <FoundationMarker
                    key={key}
                    node={node}
                    x={pos.x}
                    y={pos.y}
                    worldSize={worldSize}
                    oceanMargin={oceanMargin}
                    mapRect={mapRect}
                    scale={foundationScale}
                  />
                ))}
              {dots.map(({ player, pos, key, dist }) => {
                if (!pos.visible) return null;
                return (
                  <g key={key} className="dot-group" transform={`translate(${pos.x} ${pos.y})`}>
                    <PlayerMarker
                      player={player}
                      distanceM={player.local ? null : dist}
                      onSelect={() => toggleFollow(key)}
                      showAimLine={settings.showAimLine}
                      aimLineDistance={settings.aimLineDistance}
                      localColor={settings.localColor}
                      teamColor={settings.teamColor}
                      dotScale={playerDotMapScale}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <svg
            className="label-overlay"
            width={mapSize.width}
            height={mapSize.height}
            viewBox={`0 0 ${mapSize.width} ${mapSize.height}`}
          >
            {settings.showNodes &&
              nodeMarkers.labels.map(({ node, pos, dist, key }) => {
                const screen = mapToScreen(pos.x, pos.y, panX, panY, zoom);
                return (
                  <EspLabel
                    key={key}
                    node={node}
                    x={screen.x}
                    y={screen.y}
                    dist={dist}
                    fontScale={espFontScale}
                  />
                );
              })}
            {dots.map(({ player, pos, key, dist }) => {
              if (!pos.visible) return null;
              const screen = mapToScreen(pos.x, pos.y, panX, panY, zoom);
              const dotScreenRadius = (player.local ? 6 : 5) * playerDotMapScale * zoom;
              return (
                <PlayerLabel
                  key={`label-${key}`}
                  player={player}
                  x={screen.x}
                  y={screen.y}
                  distanceM={player.local ? null : dist}
                  fontScale={playerFontScale}
                  dotScreenRadius={dotScreenRadius}
                  showName={settings.showPlayerNames}
                />
              );
            })}
          </svg>
      </main>
    </div>
  );
}
