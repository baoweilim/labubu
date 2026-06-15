import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Globe, Map, Monitor, Search, Sliders, Users, X } from "lucide-react";
import "./RadarPanel.css";
import {
  buildObjectTypes,
  filterObjectTypes,
  type ObjectTypeEntry,
} from "./objectFilters";
import type { RadarNode, RadarPlayer } from "./types";
import { clearUploadedMapOnServer, uploadMapFile } from "./mapStorage";

export type PanelId = "general" | "display" | "map" | "world" | "players";

export interface RadarSettings {
  showNodes: boolean;
  showPlayerNames: boolean;
  showPlayerWeapons: boolean;
  hideNpcs: boolean;
  showSleepers: boolean;
  showCorpses: boolean;
  showAimLine: boolean;
  showActiveItem: boolean;
  aimLineDistance: number;
  objectDotSize: number;
  espTextScale: number;
  playerTextScale: number;
  playerDotScale: number;
  lockLabelSizeOnZoom: boolean;
  localColor: string;
  teamColor: string;
}

interface RadarPanelProps {
  connected: boolean;
  players: RadarPlayer[];
  nodes: RadarNode[];
  settings: RadarSettings;
  enabledObjectKeys: Set<string>;
  followPlayerId: string | null;
  onSettingsChange: (patch: Partial<RadarSettings>) => void;
  onToggleObject: (key: string, enabled: boolean) => void;
  onToggleAllObjects: (keys: string[], enabled: boolean) => void;
  onToggleShowNodes: () => void;
  onFollowPlayer: (key: string) => void;
  onResetView?: () => void;
  lanUrl?: string | null;
  mapFile?: string;
  mapSource?: "upload" | "directory" | "none";
  onMapChanged?: (worldSize?: number) => void;
}

const panels: {
  id: PanelId;
  label: string;
  icon: typeof Sliders;
  hint: string;
}[] = [
  { id: "general", label: "General", icon: Sliders, hint: "Player ESP and world overlay toggles." },
  { id: "display", label: "Display", icon: Monitor, hint: "Label scale and map marker sizing." },
  { id: "map", label: "Map", icon: Map, hint: "Upload a map image or use map_*.png next to the exe." },
  { id: "world", label: "World", icon: Globe, hint: "Filter world objects on the radar." },
  { id: "players", label: "Players", icon: Users, hint: "Track players on the map." },
];

function playerRowKey(player: RadarPlayer, index: number) {
  return `${index}-${player.name}-${player.team}`;
}

function initials(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return p.length === 1 ? p[0].slice(0, 2) : `${p[0][0]}${p[1][0]}`;
}

function fmtNum(v: number, step: number) {
  return step < 1 ? v.toFixed(1) : String(v);
}

export default function RadarPanel({
  connected,
  players,
  nodes,
  settings,
  enabledObjectKeys,
  followPlayerId,
  onSettingsChange,
  onToggleObject,
  onToggleAllObjects,
  onToggleShowNodes,
  onFollowPlayer,
  onResetView,
  lanUrl,
  mapFile,
  mapSource,
  onMapChanged,
}: RadarPanelProps) {
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null);

  const objectTypes = useMemo(() => buildObjectTypes(nodes), [nodes]);
  const enabledCount = objectTypes.filter((o) => enabledObjectKeys.has(o.key)).length;

  const activeMeta = panels.find((p) => p.id === openPanel);

  useEffect(() => {
    if (!openPanel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPanel]);

  const togglePanel = (id: PanelId) => {
    setOpenPanel((current) => (current === id ? null : id));
  };

  return (
    <>
      <header className="rp-nav">
        <div className="rp-nav-brand">
          <h1 className="rp-nav-title">
            <span className="rp-nav-title-accent">Rust</span>
            <span className="rp-nav-title-muted">DMA</span>
          </h1>
          <span className={`rp-nav-status${connected ? " online" : ""}`}>
            <span className={`rp-status-dot${connected ? " online" : ""}`} />
            {connected ? "Live" : "Offline"}
          </span>
        </div>

        <nav className="rp-nav-links" aria-label="Radar settings">
          {panels.map(({ id, label, icon: Icon }) => {
            const badge = id === "players" ? players.length : id === "world" ? objectTypes.length : 0;
            return (
              <button
                key={id}
                type="button"
                className={`rp-nav-btn${openPanel === id ? " active" : ""}`}
                onClick={() => togglePanel(id)}
              >
                <Icon className="rp-icon" />
                {label}
                {badge > 0 && id !== "general" && id !== "display" && (
                  <span className="rp-nav-btn-badge">{badge > 99 ? "99+" : badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="rp-nav-actions">
          <span className="rp-nav-meta">{players.length} players</span>
          {onResetView && (
            <button type="button" className="rp-nav-action-btn" onClick={onResetView}>
              Reset View
            </button>
          )}
          {lanUrl && (
            <button
              type="button"
              className="rp-nav-action-btn"
              onClick={() => navigator.clipboard.writeText(lanUrl)}
            >
              Copy URL
            </button>
          )}
        </div>
      </header>

      {openPanel && activeMeta && (
        <div
          className="rp-overlay"
          role="presentation"
          onClick={() => setOpenPanel(null)}
        >
          <div
            className="rp-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rp-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rp-modal-head">
              <div>
                <h2 id="rp-modal-title" className="rp-modal-title">
                  {activeMeta.label}
                </h2>
                <p className="rp-modal-hint">{activeMeta.hint}</p>
              </div>
              <button
                type="button"
                className="rp-modal-close"
                aria-label="Close"
                onClick={() => setOpenPanel(null)}
              >
                <X className="rp-icon" />
              </button>
            </div>
            <div className="rp-modal-body">
              {openPanel === "general" && (
                <GeneralPage
                  settings={settings}
                  onSettingsChange={onSettingsChange}
                  onToggleShowNodes={onToggleShowNodes}
                />
              )}
              {openPanel === "display" && (
                <DisplayPage settings={settings} onSettingsChange={onSettingsChange} />
              )}
              {openPanel === "map" && (
                <MapPage
                  mapFile={mapFile}
                  mapSource={mapSource}
                  onMapChanged={onMapChanged}
                />
              )}
              {openPanel === "world" && (
                <WorldPage
                  connected={connected}
                  objectTypes={objectTypes}
                  enabledObjectKeys={enabledObjectKeys}
                  enabledCount={enabledCount}
                  onToggleObject={onToggleObject}
                  onToggleAllObjects={onToggleAllObjects}
                  showNodes={settings.showNodes}
                  onToggleShowNodes={onToggleShowNodes}
                />
              )}
              {openPanel === "players" && (
                <PlayersPage
                  connected={connected}
                  players={players}
                  followPlayerId={followPlayerId}
                  onFollowPlayer={onFollowPlayer}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="rp-row">{children}</div>;
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Row>
      <label className="rp-toggle-row">
        <span className="rp-toggle-label">{label}</span>
        <span className={`rp-toggle-track${checked ? " on" : ""}`}>
          <span className="rp-toggle-knob" />
        </span>
        <input
          type="checkbox"
          className="rp-toggle-input"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    </Row>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <Row>
      <div className="rp-slider-block">
        <div className="rp-slider-head">
          <span className="rp-slider-label">{label}</span>
          <span className="rp-slider-value">
            {fmtNum(value, step)}
            {unit}
          </span>
        </div>
        <input
          type="range"
          className="rp-range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
    </Row>
  );
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Row>
      <div className="rp-color-row">
        <span className="rp-toggle-label">{label}</span>
        <label className="rp-color-picker-wrap">
          <span className="rp-color-swatch" style={{ backgroundColor: value }} />
          <span className="rp-color-hex">{value.toUpperCase()}</span>
          <input
            type="color"
            className="rp-color-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      </div>
    </Row>
  );
}

function GeneralPage({
  settings,
  onSettingsChange,
  onToggleShowNodes,
}: {
  settings: RadarSettings;
  onSettingsChange: (patch: Partial<RadarSettings>) => void;
  onToggleShowNodes: () => void;
}) {
  return (
    <>
      <ToggleRow label="Show World ESP" checked={settings.showNodes} onChange={() => onToggleShowNodes()} />
      <ToggleRow
        label="Show Player Names"
        checked={settings.showPlayerNames}
        onChange={(v) => onSettingsChange({ showPlayerNames: v })}
      />
      <ToggleRow
        label="Show Player Weapons"
        checked={settings.showPlayerWeapons}
        onChange={(v) => onSettingsChange({ showPlayerWeapons: v })}
      />
      <ToggleRow
        label="Show Aim Line"
        checked={settings.showAimLine}
        onChange={(v) => onSettingsChange({ showAimLine: v })}
      />
      <ToggleRow
        label="Show Active Item"
        checked={settings.showActiveItem}
        onChange={(v) => onSettingsChange({ showActiveItem: v })}
      />
      <ToggleRow
        label="Hide NPCs"
        checked={settings.hideNpcs}
        onChange={(v) => onSettingsChange({ hideNpcs: v })}
      />
      <ToggleRow
        label="Show Sleepers"
        checked={settings.showSleepers}
        onChange={(v) => onSettingsChange({ showSleepers: v })}
      />
      <ToggleRow
        label="Show Corpses"
        checked={settings.showCorpses}
        onChange={(v) => onSettingsChange({ showCorpses: v })}
      />
      <SliderRow
        label="Aim Line Distance"
        value={settings.aimLineDistance}
        min={10}
        max={300}
        step={5}
        unit="m"
        onChange={(v) => onSettingsChange({ aimLineDistance: v })}
      />
    </>
  );
}

function MapPage({
  mapFile,
  mapSource,
  onMapChanged,
}: {
  mapFile?: string;
  mapSource?: "upload" | "directory" | "none";
  onMapChanged?: (worldSize?: number) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sourceLabel =
    mapSource === "upload"
      ? "Uploaded via web radar"
      : mapSource === "directory"
        ? "Loaded from exe folder"
        : "No map loaded";

  const uploadFile = async (file: File) => {
    setUploading(true);
    setMessage(null);
    setError(null);
    try {
      const data = await uploadMapFile(file);
      setMessage(
        `Map uploaded and saved${data.worldSize ? ` · world size ${data.worldSize}` : ""}. Shared links will use this map.`
      );
      onMapChanged?.(data.worldSize);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const clearUploadedMap = async () => {
    setUploading(true);
    setMessage(null);
    setError(null);
    try {
      await clearUploadedMapOnServer();
      setMessage("Uploaded map removed. Using exe folder map if available.");
      onMapChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear map");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <p className="rp-page-hint" style={{ marginTop: 0, marginBottom: 12 }}>
        Upload a PNG from <code>world.rendermap</code>, or place <code>map_*.png</code> next to the
        exe. Uploads are saved on the game PC and in this browser, so shared links and reopening the
        page keep the same map.
      </p>

      <div className="rp-map-status">
        <span className="rp-map-status-label">Current map</span>
        <span className="rp-map-status-value">{mapFile || "None"}</span>
        <span className="rp-map-status-sub">{sourceLabel}</span>
      </div>

      <div className="rp-map-actions">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,.png"
          className="rp-map-file-input"
          disabled={uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadFile(file);
          }}
        />
        <button
          type="button"
          className="rp-map-btn primary"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? "Uploading…" : "Upload PNG"}
        </button>
        {mapSource === "upload" && (
          <button
            type="button"
            className="rp-map-btn"
            disabled={uploading}
            onClick={() => void clearUploadedMap()}
          >
            Remove Upload
          </button>
        )}
      </div>

      {message && <p className="rp-map-message">{message}</p>}
      {error && <p className="rp-map-error">{error}</p>}
    </>
  );
}

function DisplayPage({
  settings,
  onSettingsChange,
}: {
  settings: RadarSettings;
  onSettingsChange: (patch: Partial<RadarSettings>) => void;
}) {
  return (
    <>
      <ToggleRow
        label="Lock Label Size When Zooming"
        checked={settings.lockLabelSizeOnZoom}
        onChange={(v) => onSettingsChange({ lockLabelSizeOnZoom: v })}
      />
      <SliderRow
        label="Foundation Dot Size"
        value={settings.objectDotSize}
        min={1}
        max={8}
        step={1}
        unit="px"
        onChange={(v) => onSettingsChange({ objectDotSize: v })}
      />
      <SliderRow
        label="World ESP Text"
        value={settings.espTextScale}
        min={0.5}
        max={2.5}
        step={0.1}
        unit="×"
        onChange={(v) => onSettingsChange({ espTextScale: v })}
      />
      <SliderRow
        label="Player Label Text"
        value={settings.playerTextScale}
        min={0.5}
        max={2.5}
        step={0.1}
        unit="×"
        onChange={(v) => onSettingsChange({ playerTextScale: v })}
      />
      <SliderRow
        label="Player Dot Size"
        value={settings.playerDotScale}
        min={0.5}
        max={2.5}
        step={0.1}
        unit="×"
        onChange={(v) => onSettingsChange({ playerDotScale: v })}
      />
      <ColorRow
        label="Local Player Color"
        value={settings.localColor}
        onChange={(v) => onSettingsChange({ localColor: v })}
      />
      <ColorRow
        label="Team / Other Color"
        value={settings.teamColor}
        onChange={(v) => onSettingsChange({ teamColor: v })}
      />
    </>
  );
}

function groupByCategory(entries: ObjectTypeEntry[]) {
  const m = new Map<string, ObjectTypeEntry[]>();
  for (const e of entries) {
    const c = e.category || "misc";
    const list = m.get(c) ?? [];
    list.push(e);
    m.set(c, list);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function WorldPage({
  connected,
  objectTypes,
  enabledObjectKeys,
  enabledCount,
  onToggleObject,
  onToggleAllObjects,
  showNodes,
  onToggleShowNodes,
}: {
  connected: boolean;
  objectTypes: ObjectTypeEntry[];
  enabledObjectKeys: Set<string>;
  enabledCount: number;
  onToggleObject: (key: string, enabled: boolean) => void;
  onToggleAllObjects: (keys: string[], enabled: boolean) => void;
  showNodes: boolean;
  onToggleShowNodes: () => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const categories = useMemo(() => {
    const c = new Map<string, number>();
    for (const o of objectTypes) c.set(o.category || "misc", (c.get(o.category || "misc") ?? 0) + 1);
    return [...c.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [objectTypes]);

  const filtered = useMemo(() => {
    let list = filterObjectTypes(objectTypes, search);
    if (category !== "all") list = list.filter((o) => (o.category || "misc") === category);
    return list;
  }, [objectTypes, search, category]);

  const keys = filtered.map((o) => o.key);

  return (
    <>
      <p className="rp-page-hint" style={{ marginTop: 0, marginBottom: 12 }}>
        {enabledCount} of {objectTypes.length} object types enabled.
      </p>
      <ToggleRow label="Show World ESP" checked={showNodes} onChange={() => onToggleShowNodes()} />

      <div className="rp-search">
        <Search className="rp-icon" />
        <input
          type="text"
          placeholder="Filter objects..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {categories.length > 1 && (
        <div className="rp-tags">
          <button
            type="button"
            className={`rp-tag${category === "all" ? " active" : ""}`}
            onClick={() => setCategory("all")}
          >
            All
          </button>
          {categories.map(([cat, n]) => (
            <button
              key={cat}
              type="button"
              className={`rp-tag${category === cat ? " active" : ""}`}
              onClick={() => setCategory(cat)}
            >
              {cat} ({n})
            </button>
          ))}
        </div>
      )}

      {filtered.length > 0 && (
        <div className="rp-bulk">
          <button type="button" onClick={() => onToggleAllObjects(keys, true)}>
            Enable
          </button>
          <button type="button" onClick={() => onToggleAllObjects(keys, false)}>
            Disable
          </button>
        </div>
      )}

      {!connected && objectTypes.length === 0 ? (
        <p className="rp-empty">Waiting for connection...</p>
      ) : filtered.length === 0 ? (
        <p className="rp-empty">
          {objectTypes.length === 0 ? "No world objects yet." : "No matches found."}
        </p>
      ) : (
        <div className="rp-list">
          {groupByCategory(filtered).map(([cat, entries]) => (
            <div key={cat}>
              {category === "all" && categories.length > 1 && (
                <p className="rp-cat-label">{cat}</p>
              )}
              {entries.map((entry) => (
                <label key={entry.key} className="rp-check-row">
                  <input
                    type="checkbox"
                    checked={enabledObjectKeys.has(entry.key)}
                    onChange={(e) => onToggleObject(entry.key, e.target.checked)}
                  />
                  <span className="rp-check-name">{entry.name}</span>
                  <span className="rp-check-count">{entry.count}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function PlayersPage({
  connected,
  players,
  followPlayerId,
  onFollowPlayer,
}: {
  connected: boolean;
  players: RadarPlayer[];
  followPlayerId: string | null;
  onFollowPlayer: (key: string) => void;
}) {
  const [search, setSearch] = useState("");
  const rows = useMemo(
    () => players.map((player, i) => ({ player, key: playerRowKey(player, i) })),
    [players]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(({ player }) => (player.name || "").toLowerCase().includes(q));
  }, [rows, search]);

  return (
    <>
      <div className="rp-search">
        <Search className="rp-icon" />
        <input
          type="text"
          placeholder="Find player..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rp-empty">
          {connected ? (search ? "No matches." : "No players on radar.") : "Waiting for connection..."}
        </p>
      ) : (
        <div className="rp-list">
          {filtered.map(({ player, key }) => {
            const tracking = followPlayerId === key;
            return (
              <div key={key} className={`rp-player-row${tracking ? " tracking" : ""}`}>
                <div className={`rp-avatar${player.local ? " local" : ""}`}>
                  {initials(player.name || "?")}
                </div>
                <div className="rp-player-info">
                  <p className="rp-player-name">{player.name || "Unknown"}</p>
                  <p className="rp-player-sub">
                    {player.local ? "You" : `Team ${player.team || 0}`}
                  </p>
                </div>
                <button
                  type="button"
                  className={`rp-track-btn${tracking ? " active" : ""}`}
                  onClick={() => onFollowPlayer(key)}
                >
                  {tracking ? "Tracking" : "Track"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
