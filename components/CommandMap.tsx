"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import {
  IconLayer,
  PathLayer,
  PolygonLayer,
  ScatterplotLayer,
  TextLayer,
} from "@deck.gl/layers";
import { Compass, Layers, Minus, Plus } from "lucide-react";
import {
  ANCHORS,
  CORRIDOR_CENTER,
  CORRIDOR_GRAPH,
  CORRIDOR_ZOOM,
  DEPOTS,
  FLOOD_STAGES,
  SHELTERS,
} from "@/lib/corridor-data";
import type {
  CorridorEdge,
  Depot,
  FloodStage,
  RescueDispatch,
  Shelter,
  FacilitiesState,
  SosAlert,
} from "@/lib/types";

export type CameraPreset = "overview" | "sylhet" | "chhatak" | "sunamganj";

export interface CommandMapProps {
  alerts: SosAlert[];
  floodLevelM: number;
  cameraPreset: CameraPreset;
  cameraPresetSeq?: number;
  focusCoord?: [number, number] | null;
  selectedAlertId?: string | null;
  onSelectAlert: (alert: SosAlert) => void;
  activeDispatch?: RescueDispatch | null;
  facilities?: FacilitiesState | null;
  legendOffsetPx?: number;
  legendHidden?: boolean;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { center: [number, number]; zoom: number; pitch: number; bearing: number }
> = {
  // Flat 2D top-down: beacons, dot-grid zones and labels read at a glance.
  overview: { center: CORRIDOR_CENTER, zoom: CORRIDOR_ZOOM, pitch: 0, bearing: 0 },
  sylhet: { center: ANCHORS.sylhetCenter, zoom: 12.6, pitch: 0, bearing: 0 },
  chhatak: { center: ANCHORS.chhatakTown, zoom: 12.5, pitch: 0, bearing: 0 },
  sunamganj: { center: ANCHORS.sunamganjTown, zoom: 12.5, pitch: 0, bearing: 0 },
};

const BASEMAP_STYLES = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  light: "https://tiles.openfreemap.org/styles/positron",
} as const;

type MapTheme = keyof typeof BASEMAP_STYLES;

function currentTheme(): MapTheme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}


/*
  Matte Slate basemap treatment: recolor the OpenFreeMap style to the
  app's theme tokens on every style load, and give waterways a soft
  luminous glow so the Surma reads as the hero of the map. Visual only:
  sources, geometry, picking, and deck.gl layers are untouched.
*/
function applyMatteSlate(map: maplibregl.Map, theme: MapTheme) {
  const dark = theme === "dark";
  const palette = dark
    ? {
        background: "#111518",
        water: "#17384A",
        river: "#38BDF8",
        land: "#161B1E",
        building: "#1C2226",
        buildingOutline: "#2A3136",
        roadMinor: "#232A2F",
        roadMajor: "#2E363C",
        roadCasing: "#1A2024",
        boundary: "#2A3136",
        label: "#9AA3A8",
        labelHalo: "#111518",
        waterLabel: "#7DD3FC",
      }
    : {
        background: "#F4F6F7",
        water: "#BFE3F2",
        river: "#0284C7",
        land: "#E8ECEF",
        building: "#E2E8EC",
        buildingOutline: "#CBD5DB",
        roadMinor: "#FFFFFF",
        roadMajor: "#FFFFFF",
        roadCasing: "#D5DDE2",
        boundary: "#B9C4CB",
        label: "#4B555B",
        labelHalo: "#F4F6F7",
        waterLabel: "#0369A1",
      };

  const set = (id: string, prop: string, value: unknown) => {
    if (map.getLayer(id)) {
      try {
        map.setPaintProperty(id, prop as never, value as never);
      } catch {
        /* layer variant without this paint property */
      }
    }
  };

  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id;
    if (layer.type === "background") set(id, "background-color", palette.background);
    else if (id === "water") set(id, "fill-color", palette.water);
    else if (id.startsWith("landcover") || id.startsWith("landuse"))
      set(id, "fill-color", palette.land);
    else if (id === "building") {
      set(id, "fill-color", palette.building);
      set(id, "fill-outline-color", palette.buildingOutline);
    } else if (id.includes("casing")) set(id, "line-color", palette.roadCasing);
    else if (id.includes("motorway") || id.includes("major"))
      set(id, "line-color", palette.roadMajor);
    else if (id.startsWith("highway") || id.startsWith("road") || id.startsWith("aeroway"))
      set(id, "line-color", palette.roadMinor);
    else if (id.startsWith("boundary")) {
      set(id, "line-color", palette.boundary);
      set(id, "line-opacity", 0.55);
    } else if (id === "water_name") {
      set(id, "text-color", palette.waterLabel);
      set(id, "text-halo-color", palette.labelHalo);
    } else if (id.startsWith("place") || id.startsWith("highway_name")) {
      set(id, "text-color", palette.label);
      set(id, "text-halo-color", palette.labelHalo);
    }
  }

  // Luminous river: wide blurred glow under a crisp waterway line.
  if (map.getLayer("waterway") && !map.getLayer("aquagrid-river-glow")) {
    map.addLayer(
      {
        id: "aquagrid-river-glow",
        type: "line",
        source: "openmaptiles",
        "source-layer": "waterway",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": palette.river,
          "line-blur": 6,
          "line-opacity": dark ? 0.35 : 0.22,
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            8, 3, 12, 8, 16, 16,
          ],
        },
      },
      "waterway"
    );
  }
  set("waterway", "line-color", palette.river);
  set("waterway", "line-opacity", dark ? 0.85 : 0.9);
  set("waterway", "line-width", [
    "interpolate", ["linear"], ["zoom"],
    8, 1, 12, 2.5, 16, 5,
  ]);
}

/*
  Dark Satellite Hybrid: Esri World Imagery (desaturated + darkened)
  under the same matte labels, roads, and river glow. Built from the
  dark vector style at runtime; attribution rides the source.
*/
async function buildSatelliteStyle(): Promise<maplibregl.StyleSpecification> {
  const res = await fetch(BASEMAP_STYLES.dark);
  const style = (await res.json()) as maplibregl.StyleSpecification;
  style.sources = {
    ...style.sources,
    satellite: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution: "Esri World Imagery",
    },
  };
  const kept = (style.layers ?? []).filter(
    (layer) => layer.type !== "fill" || layer.id === "water"
  );
  style.layers = [
    kept[0],
    {
      id: "satellite",
      type: "raster",
      source: "satellite",
      paint: {
        "raster-saturation": -0.55,
        "raster-brightness-max": 0.62,
        "raster-contrast": 0.08,
      },
    },
    ...kept.slice(1),
  ] as maplibregl.StyleSpecification["layers"];
  return style;
}

let workerConfigured = false;
function ensureMapLibreWorker() {
  if (workerConfigured || typeof window === "undefined") return;
  try {
    if (typeof maplibregl.setWorkerUrl === "function") {
      maplibregl.setWorkerUrl(
        new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString()
      );
    }
    workerConfigured = true;
  } catch {
    workerConfigured = true;
  }
}

interface EdgeSegment {
  id: string;
  name?: string;
  mode: CorridorEdge["mode"];
  floodThresholdM: number;
  path: [number, number][];
}

interface HubMarker {
  id: string;
  name: string;
  shortLabel: string;
  kind: "depot" | "hospital" | "shelter";
  coordinates: [number, number];
  detail: string;
  accent?: string;
}

interface HoverInfo {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  accent: string;
}

interface PathMetrics {
  points: [number, number][];
  cumDist: number[];
  totalDist: number;
}

type RouteCoord = [number, number] | [number, number, number];

function sanitizeRouteCoords(coords: [number, number][]): [number, number][] {
  const cleaned: [number, number][] = [];
  for (const pt of coords) {
    if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    const prev = cleaned[cleaned.length - 1];
    if (
      !prev ||
      Math.abs(prev[0] - pt[0]) > 1e-6 ||
      Math.abs(prev[1] - pt[1]) > 1e-6
    ) {
      cleaned.push([pt[0], pt[1]]);
    }
  }
  return cleaned;
}

function liftPath(coords: [number, number][], elevationM: number): [number, number, number][] {
  return coords.map(([lng, lat]) => [lng, lat, elevationM]);
}

function buildDashedSegments(
  coords: [number, number][],
  elevationM: number
): [number, number, number][][] {
  const metrics = buildPathMetrics(coords);
  if (metrics.points.length < 2 || metrics.totalDist <= 1e-6) return [];

  // Keep dashes clearly visible on both long corridor hops and short urban approaches
  const period = Math.max(
    Math.min(metrics.totalDist / 10, 0.022),
    Math.min(metrics.totalDist / 4, 0.0025)
  );
  const dashLen = period * 0.6;
  const gapLen = period * 0.4;

  const segments: [number, number, number][][] = [];
  let cursor = 0;
  while (cursor < metrics.totalDist) {
    const end = Math.min(cursor + dashLen, metrics.totalDist);
    const p0 = interpolateAlongMetrics(metrics, cursor / metrics.totalDist);
    const p1 = interpolateAlongMetrics(metrics, end / metrics.totalDist);
    if (p0 && p1 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1e-6) {
      segments.push([
        [p0[0], p0[1], elevationM],
        [p1[0], p1[1], elevationM],
      ]);
    }
    cursor += dashLen + gapLen;
  }
  return segments;
}

function buildPathMetrics(path: [number, number][]): PathMetrics {
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    const dx = path[i][0] - path[i - 1][0];
    const dy = path[i][1] - path[i - 1][1];
    total += Math.hypot(dx, dy);
    cumDist.push(total);
  }
  return { points: path, cumDist, totalDist: total };
}

function interpolateAlongMetrics(
  metrics: PathMetrics | null,
  t: number
): [number, number] | null {
  if (!metrics || metrics.points.length === 0) return null;
  if (metrics.points.length === 1 || metrics.totalDist <= 1e-9) return metrics.points[0];
  const target = Math.max(0, Math.min(1, t)) * metrics.totalDist;
  const { points, cumDist } = metrics;
  for (let i = 1; i < cumDist.length; i += 1) {
    if (target <= cumDist[i]) {
      const segLen = cumDist[i] - cumDist[i - 1];
      const frac = segLen > 1e-9 ? (target - cumDist[i - 1]) / segLen : 0;
      const [lng0, lat0] = points[i - 1];
      const [lng1, lat1] = points[i];
      return [lng0 + (lng1 - lng0) * frac, lat0 + (lat1 - lat0) * frac];
    }
  }
  return points[points.length - 1];
}

type Rgba = [number, number, number, number];

const BEACON_COLORS = {
  critical: "#F05252",
  high: "#F59E0B",
  monitor: "#3DD68C",
  rescued: "#5E7A6E",
  depot: "#4ADE80",
  shelter: "#38BDF8",
  hospital: "#38BDF8",
} as const;

function alertBeaconColor(alert: SosAlert): string {
  if (alert.status === "RESCUED") return BEACON_COLORS.rescued;
  if (alert.priority === "CRITICAL") return BEACON_COLORS.critical;
  if (alert.priority === "HIGH") return BEACON_COLORS.high;
  return BEACON_COLORS.monitor;
}

function hexToRgba(hex: string, alpha: number): Rgba {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

/**
 * Flat circular beacon icons as crisp SVG data-URLs: solid semantic disc,
 * dark centered glyph (triangle-alert / shield / check), thin dark rim so
 * the disc separates from both dark and light basemaps.
 */
const GLYPHS = {
  alert:
    '<path d="M24 13.5 35.5 33.5H12.5Z" fill="none" stroke="#14181B" stroke-width="3" stroke-linejoin="round"/><path d="M24 21v6" stroke="#14181B" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="30.4" r="1.7" fill="#14181B"/>',
  shield:
    '<path d="M24 11.5 34 15.4v8.1c0 6.4-4.2 10.6-10 13-5.8-2.4-10-6.6-10-13v-8.1Z" fill="none" stroke="#14181B" stroke-width="3" stroke-linejoin="round"/>',
  check:
    '<path d="M15.5 24.5 21.5 30.5 33 17.5" fill="none" stroke="#F3F5F6" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
} as const;

const iconCache = new Map<string, string>();
function beaconIcon(color: string, glyph: keyof typeof GLYPHS): string {
  const key = `${color}:${glyph}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">` +
    `<circle cx="24" cy="24" r="21.5" fill="${color}" stroke="rgba(17,21,24,0.55)" stroke-width="2"/>` +
    GLYPHS[glyph] +
    `</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  iconCache.set(key, url);
  return url;
}

interface FloodDot {
  position: [number, number];
  color: Rgba;
}

function pointInRing(pt: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Dot-matrix flood extent: staggered grid clipped to each active flood
 * polygon. Dots warm from cyan/green at the shallow edge to amber, then
 * coral-red where water stands deepest above a zone's threshold.
 * Spacing is fixed in degrees; total is capped for the HD 620.
 */
const MAX_FLOOD_DOTS = 1400;
function buildFloodDots(activeStages: FloodStage[], floodLevelM: number): FloodDot[] {
  const dots: FloodDot[] = [];
  const stepLng = 0.013;
  const stepLat = 0.0115;
  for (const stage of activeStages) {
    const ring = stage.coordinates[0];
    if (!ring || ring.length < 3) continue;
    let minLng = Infinity,
      maxLng = -Infinity,
      minLat = Infinity,
      maxLat = -Infinity;
    for (const [lng, lat] of ring) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const excess = floodLevelM - stage.thresholdM;
    const color: Rgba =
      excess >= 1.1
        ? [240, 82, 82, 215]
        : excess >= 0.55
          ? [245, 158, 11, 205]
          : excess >= 0.2
            ? [56, 189, 248, 195]
            : [61, 214, 140, 185];
    let row = 0;
    for (let lat = minLat; lat <= maxLat; lat += stepLat, row += 1) {
      const offset = row % 2 === 0 ? 0 : stepLng / 2;
      for (let lng = minLng + offset; lng <= maxLng; lng += stepLng) {
        if (dots.length >= MAX_FLOOD_DOTS) return dots;
        if (pointInRing([lng, lat], ring)) {
          dots.push({ position: [lng, lat], color });
        }
      }
    }
  }
  return dots;
}

function shortHubLabel(name: string, kind: "depot" | "hospital" | "shelter"): string {
  if (name.includes("Osmani")) return "OSMANI MED";
  if (name.includes("MC College")) return "MC COLLEGE";
  if (name.includes("Railway")) return "SYLHET DPT";
  if (name.includes("Chhatak River")) return "CHHATAK DPT";
  if (name.includes("Chhatak High")) return "CHHATAK SHL";
  if (name.includes("Sunamganj Sadar")) return "SUNAMGANJ DPT";
  if (name.includes("Sunamganj Town")) return "SUNAMGANJ SHL";
  return `${kind.toUpperCase()}`;
}

export default function CommandMap({
  alerts,
  floodLevelM,
  cameraPreset,
  cameraPresetSeq = 0,
  focusCoord = null,
  selectedAlertId = null,
  onSelectAlert,
  activeDispatch = null,
  facilities = null,
  legendOffsetPx = 12,
  legendHidden = false,
}: CommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapLibreOverlay | null>(null);
  const onSelectAlertRef = useRef(onSelectAlert);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [animProgress, setAnimProgress] = useState(0);
  const [currentZoom, setCurrentZoom] = useState(CORRIDOR_ZOOM);
  const [mapTheme, setMapTheme] = useState<MapTheme>("dark");
  const [satellite, setSatellite] = useState(true);
  const satelliteRef = useRef(true);
  const hasMountedPresetRef = useRef(false);

  useEffect(() => {
    onSelectAlertRef.current = onSelectAlert;
  }, [onSelectAlert]);

  // Memoize static corridor road/waterway geometry
  const edgeSegments = useMemo<EdgeSegment[]>(() => {
    const nodeMap = new Map(CORRIDOR_GRAPH.nodes.map((n) => [n.id, n.coordinates]));
    const out: EdgeSegment[] = [];
    for (const edge of CORRIDOR_GRAPH.edges) {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) continue;
      out.push({
        id: edge.id,
        name: edge.name,
        mode: edge.mode,
        floodThresholdM: edge.floodThresholdM,
        path: edge.geometry && edge.geometry.length >= 2 ? edge.geometry : [a, b],
      });
    }
    return out;
  }, []);

  // Memoize static depots & shelters markers
  const hubMarkers = useMemo<HubMarker[]>(() => {
    const depotItems: HubMarker[] = DEPOTS.map((d: Depot) => {
      const f = facilities?.depots.find((x) => x.id === d.id);
      return {
        id: d.id,
        name: d.name,
        shortLabel: shortHubLabel(d.name, "depot"),
        kind: "depot" as const,
        coordinates: d.coordinates,
        detail: f
          ? `${f.shortName} · ${f.boatsAvailable}/${f.boatsTotal} boats · ${f.trucksAvailable}/${f.trucksTotal} trucks`
          : `${d.roadVehicles} trucks · ${d.boats} boats`,
      };
    });

    const shelterItems: HubMarker[] = SHELTERS.map((s: Shelter) => {
      const f = facilities?.shelters.find((x) => x.id === s.id);
      const available = f ? Math.max(0, f.capacity - f.occupied - f.reserved) : null;
      const accent =
        available === null
          ? undefined
          : available === 0
            ? "#EF5350"
            : f && available / f.capacity <= 0.2
              ? "#F59E0B"
              : "#38BDF8";
      return {
        id: s.id,
        name: s.name,
        shortLabel: shortHubLabel(s.name, s.type === "hospital" ? "hospital" : "shelter"),
        kind: s.type === "hospital" ? ("hospital" as const) : ("shelter" as const),
        coordinates: s.coordinates,
        detail: f
          ? available === 0
            ? `${f.shortName} · FULL`
            : `${f.shortName} · ${f.occupied + f.reserved}/${f.capacity} beds`
          : `Cap ${s.capacity} · Elev ${s.elevationM.toFixed(1)}m`,
        accent,
      };
    });

    return [...shelterItems, ...depotItems];
  }, [facilities]);

  // Memoize unique labels (avoid overlapping depot + shelter at Sylhet Station)
  const labelMarkers = useMemo<HubMarker[]>(() => {
    const seen = new Set<string>();
    const out: HubMarker[] = [];
    for (const m of hubMarkers) {
      const key = `${m.coordinates[0].toFixed(3)},${m.coordinates[1].toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(m);
    }
    return out;
  }, [hubMarkers]);

  // Dot-matrix flood extent, rebuilt only when the water level moves
  const floodDots = useMemo<FloodDot[]>(() => {
    const active = FLOOD_STAGES.filter((z) => floodLevelM >= z.thresholdM);
    return buildFloodDots(active, floodLevelM);
  }, [floodLevelM]);

  // Precompute combined active dispatch polyline metrics for constant-speed animation
  const activeRouteMetrics = useMemo<PathMetrics | null>(() => {
    if (!activeDispatch) return null;
    const inbound = sanitizeRouteCoords(activeDispatch.inboundRoute);
    const outbound = sanitizeRouteCoords(activeDispatch.outboundRoute);
    const combined: [number, number][] = [...inbound, ...outbound.slice(1)];
    return buildPathMetrics(sanitizeRouteCoords(combined));
  }, [activeDispatch]);

  // Animate moving rescue dot ONLY when an active dispatch exists (~18fps cap for Intel HD 620)
  useEffect(() => {
    if (!activeDispatch || !activeRouteMetrics) {
      setAnimProgress(0);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    let lastUpdate = 0;
    const durationMs = 7500;
    const frameIntervalMs = 55; // ~18fps

    const tick = (now: number) => {
      if (now - lastUpdate >= frameIntervalMs) {
        lastUpdate = now;
        const progress = ((now - start) % durationMs) / durationMs;
        setAnimProgress(progress);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [activeDispatch, activeRouteMetrics]);

  // Build active dispatch moving marker position
  const activeUnitPoint = useMemo(() => {
    if (!activeDispatch || !activeRouteMetrics) return [];
    const pos = interpolateAlongMetrics(activeRouteMetrics, animProgress);
    if (!pos) return [];
    return [{ position: pos, mode: activeDispatch.vehicleMode }];
  }, [activeDispatch, activeRouteMetrics, animProgress]);

  // Initialize MapLibre + deck.gl overlay once
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    ensureMapLibreWorker();

    const initialTheme = currentTheme();
    setMapTheme(initialTheme);
    const map = new maplibregl.Map({
      container,
      style: BASEMAP_STYLES[initialTheme],
      center: CORRIDOR_CENTER,
      zoom: CORRIDOR_ZOOM,
      pitch: 0,
      maxPitch: 0,
      bearing: 0,
      canvasContextAttributes: { antialias: false },
      pixelRatio: 1,
      attributionControl: { compact: true },
    });

    const overlay = new MapLibreOverlay({
      interleaved: false,
      useDevicePixels: false,
      layers: [],
    });

    map.addControl(overlay);
    map.on("style.load", () =>
      applyMatteSlate(map, satelliteRef.current ? "dark" : currentTheme())
    );

    const handleZoom = () => {
      setCurrentZoom(map.getZoom());
    };
    map.on("zoom", handleZoom);
    map.on("zoomend", handleZoom);

    mapRef.current = map;
    overlayRef.current = overlay;

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      map.off("zoom", handleZoom);
      map.off("zoomend", handleZoom);
      setHoverInfo(null);
      try {
        map.removeControl(overlay);
      } catch {
        // control may already be detached during teardown
      }
      overlay.finalize();
      map.remove();
      overlayRef.current = null;
      mapRef.current = null;
    };
  }, []);

  // Follow the navbar theme toggle: swap basemap, keep overlay + camera.
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const next = currentTheme();
      setMapTheme((prev) => {
        if (prev !== next && !satelliteRef.current) {
          mapRef.current?.setStyle(BASEMAP_STYLES[next]);
        }
        return next;
      });
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  // Satellite toggle: swap basemap only; overlay, camera, data untouched.
  useEffect(() => {
    satelliteRef.current = satellite;
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;
    if (satellite) {
      buildSatelliteStyle()
        .then((style) => {
          if (!cancelled) map.setStyle(style);
        })
        .catch(() => {
          /* keep current basemap if imagery style fails to load */
        });
    } else {
      map.setStyle(BASEMAP_STYLES[currentTheme()]);
    }
    return () => {
      cancelled = true;
    };
  }, [satellite]);

  // Build & push deck.gl layers
  const layers = useMemo(() => {
    const activeFloodStages = FLOOD_STAGES.filter((z) => floodLevelM >= z.thresholdM);

    // Faint flat fill under the dot matrix; town names stay readable.
    const floodFillLayer = new PolygonLayer<FloodStage>({
      id: "flood-zones",
      data: activeFloodStages,
      visible: activeFloodStages.length > 0,
      extruded: false,
      filled: true,
      stroked: false,
      getPolygon: (d) => d.coordinates,
      getFillColor: (d) => {
        const depth = Math.max(0, floodLevelM - d.thresholdM);
        return [56, 189, 248, Math.min(88, 30 + depth * 42)];
      },
      updateTriggers: { getFillColor: [floodLevelM] },
      pickable: false,
    });

    // Dotted perimeter: soft round dots sampled along each stage edge.
    const floodPerimeterDots = activeFloodStages.flatMap((stage) => {
      const metrics = buildPathMetrics(stage.coordinates[0] ?? []);
      if (metrics.totalDist <= 1e-6) return [];
      const spacing = 0.011;
      const dots: { position: [number, number] }[] = [];
      for (let d = 0; d < metrics.totalDist; d += spacing) {
        const p = interpolateAlongMetrics(metrics, d / metrics.totalDist);
        if (p) dots.push({ position: [p[0], p[1]] });
      }
      return dots;
    });
    const floodPerimeterLayer = new ScatterplotLayer<{ position: [number, number] }>({
      id: "flood-perimeter",
      data: floodPerimeterDots,
      visible: floodPerimeterDots.length > 0,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.position,
      getRadius: 1.7,
      getFillColor: [125, 211, 252, 200],
      pickable: false,
    });

    const floodDotLayer = new ScatterplotLayer<FloodDot>({
      id: "flood-dot-grid",
      data: floodDots,
      visible: false,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.position,
      getRadius: 2.6,
      getFillColor: (d) => d.color,
      pickable: false,
    });

    const roadsLayer = new PathLayer<EdgeSegment>({
      id: "corridor-roads",
      data: edgeSegments,
      widthUnits: "pixels",
      widthMinPixels: 1.2,
      capRounded: true,
      jointRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getWidth: (d) => {
        if (d.mode === "water") return 1.4;
        if (floodLevelM >= d.floodThresholdM) return 3;
        return 1.5;
      },
      getColor: (d) => {
        if (d.mode === "water") return [56, 189, 248, 105];
        if (floodLevelM >= d.floodThresholdM) {
          return floodLevelM - d.floodThresholdM >= 0.4
            ? [239, 83, 80, 235]
            : [245, 158, 11, 230];
        }
        return mapTheme === "dark" ? [154, 163, 168, 95] : [75, 85, 91, 110];
      },
      updateTriggers: {
        getColor: [floodLevelM, mapTheme],
        getWidth: [floodLevelM],
      },
      pickable: false,
    });

    // Depots & shelters: shield beacons with a soft concentric halo.
    const hubHaloLayer = new ScatterplotLayer<HubMarker>({
      id: "hub-halos",
      data: hubMarkers,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.coordinates,
      getRadius: 21,
      getFillColor: (d) =>
        hexToRgba(d.accent ?? (d.kind === "depot" ? BEACON_COLORS.depot : BEACON_COLORS.shelter), 34),
      stroked: true,
      getLineColor: (d) =>
        hexToRgba(d.accent ?? (d.kind === "depot" ? BEACON_COLORS.depot : BEACON_COLORS.shelter), 140),
      getLineWidth: 1.2,
      lineWidthUnits: "pixels",
      pickable: false,
    });

    const hubsLayer = new IconLayer<HubMarker>({
      id: "corridor-hubs",
      data: hubMarkers,
      pickable: true,
      sizeUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.coordinates,
      getIcon: (d) => ({
        url: beaconIcon(
          d.accent ?? (d.kind === "depot" ? BEACON_COLORS.depot : BEACON_COLORS.shelter),
          "shield"
        ),
        width: 96,
        height: 96,
        anchorY: 48,
      }),
      getSize: 27,
      onHover: (info) => {
        if (info.object) {
          const obj = info.object as HubMarker;
          setHoverInfo({
            x: info.x,
            y: info.y,
            title: obj.name,
            subtitle: obj.detail,
            accent: obj.accent ?? (obj.kind === "depot" ? BEACON_COLORS.depot : BEACON_COLORS.shelter),
          });
        } else {
          setHoverInfo(null);
        }
      },
    });

    const labelsLayer = new TextLayer<HubMarker>({
      id: "corridor-labels",
      data: labelMarkers,
      visible: currentZoom >= 10.3,
      getPosition: (d) => d.coordinates,
      getText: (d) => d.shortLabel,
      getSize: 10,
      getColor: mapTheme === "dark" ? [243, 245, 246, 235] : [17, 21, 24, 235],
      getPixelOffset: [0, 16],
      getTextAnchor: "middle",
      getAlignmentBaseline: "top",
      background: true,
      getBackgroundColor:
        mapTheme === "dark" ? [24, 28, 31, 205] : [255, 255, 255, 215],
      backgroundPadding: [5, 2, 5, 2],
      fontFamily: "Outfit, system-ui, sans-serif",
      fontWeight: 500,
      pickable: false,
      updateTriggers: {
        getColor: [mapTheme],
        getBackgroundColor: [mapTheme],
      },
    });

    // SOS beacons: static concentric halos + flat icon disc. No animation,
    // no extrusion — calm at rest, color carries the urgency.
    const sosHaloLayer = new ScatterplotLayer<SosAlert>({
      id: "sos-halos",
      data: alerts,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.location.coordinates,
      getRadius: (d) =>
        d._id === selectedAlertId ? 31 : d.priority === "CRITICAL" ? 27 : 23,
      getFillColor: (d) =>
        hexToRgba(alertBeaconColor(d), d.status === "RESCUED" ? 18 : 36),
      stroked: true,
      getLineColor: (d) =>
        d._id === selectedAlertId
          ? mapTheme === "dark"
            ? [245, 247, 248, 230]
            : [17, 21, 24, 220]
          : hexToRgba(alertBeaconColor(d), d.status === "RESCUED" ? 55 : 115),
      getLineWidth: (d) => (d._id === selectedAlertId ? 1.8 : 1.2),
      lineWidthUnits: "pixels",
      updateTriggers: {
        getRadius: [selectedAlertId],
        getLineColor: [selectedAlertId, mapTheme],
        getLineWidth: [selectedAlertId],
      },
      pickable: false,
    });

    const sosBeaconLayer = new IconLayer<SosAlert>({
      id: "sos-beacons",
      data: alerts,
      pickable: true,
      sizeUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.location.coordinates,
      getIcon: (d) => ({
        url: beaconIcon(
          alertBeaconColor(d),
          d.status === "RESCUED" ? "check" : "alert"
        ),
        width: 96,
        height: 96,
        anchorY: 48,
      }),
      getSize: (d) =>
        d.status === "RESCUED" ? 23 : d._id === selectedAlertId ? 35 : 30,
      getColor: (d) => [255, 255, 255, d.status === "RESCUED" ? 150 : 255],
      updateTriggers: {
        getSize: [selectedAlertId],
      },
      onClick: (info) => {
        if (info.object) {
          onSelectAlertRef.current(info.object as SosAlert);
        }
      },
      onHover: (info) => {
        if (info.object) {
          const a = info.object as SosAlert;
          setHoverInfo({
            x: info.x,
            y: info.y,
            title: `${a.name} · ${a.headcount} people`,
            subtitle: `${a.priority} — ${a.areaLabel} · ${a.status}`,
            accent: alertBeaconColor(a),
          });
        } else {
          setHoverInfo(null);
        }
      },
    });

    // Routes lie flat on the 2D map, above dots and roads by draw order.
    const routeElevationM = 0;

    const cleanInbound = activeDispatch
      ? sanitizeRouteCoords(activeDispatch.inboundRoute)
      : [];
    const cleanOutbound = activeDispatch
      ? sanitizeRouteCoords(activeDispatch.outboundRoute)
      : [];
    const isBoatMode = activeDispatch?.vehicleMode === "BOAT";

    const solidDispatchRoutes: {
      path: RouteCoord[];
      kind: "inbound" | "outbound";
    }[] = [];
    if (cleanOutbound.length >= 2) {
      solidDispatchRoutes.push({
        path: liftPath(cleanOutbound, routeElevationM),
        kind: "outbound",
      });
    }
    if (cleanInbound.length >= 2) {
      solidDispatchRoutes.push({
        path: liftPath(cleanInbound, routeElevationM),
        kind: "inbound",
      });
    }

    const boatChannelRoutes: { path: RouteCoord[]; kind: "inbound" }[] =
      isBoatMode && cleanInbound.length >= 2
        ? [{ path: liftPath(cleanInbound, routeElevationM), kind: "inbound" }]
        : [];

    const boatDashRoutes: { path: RouteCoord[]; kind: "inbound" }[] =
      isBoatMode && cleanInbound.length >= 2
        ? buildDashedSegments(cleanInbound, routeElevationM).map((seg) => ({
            path: seg,
            kind: "inbound" as const,
          }))
        : [];

    const glowRoutes: { path: RouteCoord[]; kind: "inbound" | "outbound" }[] = [
      ...solidDispatchRoutes,
      ...boatChannelRoutes,
    ];

    // High-contrast dark casing under every active route so it never
    // washes out against cyan flood polygons or satellite imagery.
    const inboundGlowColor: [number, number, number, number] = [11, 18, 23, 220];

    const dispatchRouteGlowLayer = new PathLayer<{
      path: RouteCoord[];
      kind: "inbound" | "outbound";
    }>({
      id: "active-dispatch-route-glow",
      data: glowRoutes,
      visible: glowRoutes.length > 0,
      widthUnits: "pixels",
      widthMinPixels: 9.5,
      billboard: true,
      miterLimit: 2,
      capRounded: true,
      jointRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getWidth: () => 9.5,
      getColor: () => inboundGlowColor,
      updateTriggers: {
        getColor: [activeDispatch?.vehicleMode],
        getWidth: [activeDispatch?.vehicleMode],
      },
      pickable: false,
    });

    const dispatchRouteLayer = new PathLayer<{
      path: RouteCoord[];
      kind: "inbound" | "outbound";
    }>({
      id: "active-dispatch-route",
      data: solidDispatchRoutes,
      visible: solidDispatchRoutes.length > 0,
      widthUnits: "pixels",
      widthMinPixels: 4.5,
      billboard: true,
      miterLimit: 2,
      capRounded: true,
      jointRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getColor: (d) =>
        isBoatMode
          ? d.kind === "inbound"
            ? [240, 249, 255, 255]
            : [125, 211, 252, 255]
          : d.kind === "inbound"
            ? [245, 158, 11, 255]
            : [252, 211, 77, 255],
      updateTriggers: {
        getColor: [activeDispatch?.vehicleMode],
      },
      pickable: false,
    });

    const boatDashLayer = new PathLayer<{
      path: RouteCoord[];
      kind: "inbound";
    }>({
      id: "active-dispatch-boat-dash",
      data: boatDashRoutes,
      visible: boatDashRoutes.length > 0,
      widthUnits: "pixels",
      widthMinPixels: 3.6,
      billboard: true,
      capRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getColor: [61, 214, 140, 255],
      pickable: false,
    });

    const liftedUnitPoint = activeUnitPoint.map((pt) => ({
      ...pt,
      position: [pt.position[0], pt.position[1], routeElevationM] as [
        number,
        number,
        number,
      ],
    }));

    const dispatchUnitHaloLayer = new ScatterplotLayer<{
      position: [number, number, number];
      mode: "ROAD" | "BOAT";
    }>({
      id: "active-dispatch-unit-halo",
      data: liftedUnitPoint,
      visible: liftedUnitPoint.length > 0,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.position,
      getRadius: 12,
      getFillColor: (d) =>
        d.mode === "BOAT" ? [56, 189, 248, 70] : [245, 158, 11, 60],
      pickable: false,
    });

    const dispatchUnitLayer = new ScatterplotLayer<{
      position: [number, number, number];
      mode: "ROAD" | "BOAT";
    }>({
      id: "active-dispatch-unit",
      data: liftedUnitPoint,
      visible: liftedUnitPoint.length > 0,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.position,
      getRadius: 6,
      getFillColor: (d) =>
        d.mode === "BOAT" ? [56, 189, 248, 255] : [245, 158, 11, 255],
      getLineColor: [245, 247, 248, 255],
      stroked: true,
      lineWidthMinPixels: 2,
      pickable: false,
    });

    return [
      floodFillLayer,
      floodDotLayer,
      floodPerimeterLayer,
      roadsLayer,
      dispatchRouteGlowLayer,
      dispatchRouteLayer,
      boatDashLayer,
      hubHaloLayer,
      hubsLayer,
      sosHaloLayer,
      sosBeaconLayer,
      labelsLayer,
      dispatchUnitHaloLayer,
      dispatchUnitLayer,
    ];
  }, [
    alerts,
    floodLevelM,
    edgeSegments,
    hubMarkers,
    labelMarkers,
    selectedAlertId,
    activeDispatch,
    activeUnitPoint,
    currentZoom,
    floodDots,
    mapTheme,
  ]);

  useEffect(() => {
    overlayRef.current?.setProps({ layers });
  }, [layers]);

  // Fly to camera preset when preset changes (or re-triggered)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasMountedPresetRef.current) {
      hasMountedPresetRef.current = true;
      return;
    }
    const target = CAMERA_PRESETS[cameraPreset];
    if (!target) return;
    map.flyTo({
      center: target.center,
      zoom: target.zoom,
      pitch: target.pitch,
      bearing: target.bearing,
      duration: 1100,
      essential: true,
    });
  }, [cameraPreset, cameraPresetSeq]);

  // Fly to specific coordinate when focusCoord changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoord) return;
    map.flyTo({
      center: focusCoord,
      zoom: Math.max(map.getZoom(), 12.2),
      pitch: 0,
      duration: 900,
      essential: true,
    });
  }, [focusCoord]);

  const zoomButtonClass =
    "flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface)]/92 text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-colors hover:text-[var(--text-primary)]";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--bg-canvas)]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Zoom / compass — docked bottom-right so the right drawer never covers it */}
      <div className="absolute right-3 bottom-28 z-20 flex flex-col gap-1.5 md:right-4 md:bottom-6">
        <button
          type="button"
          aria-label={satellite ? "Switch to map view" : "Switch to satellite view"}
          aria-pressed={satellite}
          title={satellite ? "Map" : "Satellite"}
          onClick={() => setSatellite((v) => !v)}
          className={
            satellite
              ? "flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-solid)] text-[var(--accent-solid-ink)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-colors"
              : zoomButtonClass
          }
        >
          <Layers className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => mapRef.current?.zoomIn({ duration: 300 })}
          className={zoomButtonClass}
        >
          <Plus className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => mapRef.current?.zoomOut({ duration: 300 })}
          className={zoomButtonClass}
        >
          <Minus className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          aria-label="Reset map north"
          title="North"
          onClick={() => mapRef.current?.resetNorth({ duration: 300 })}
          className={zoomButtonClass}
        >
          <Compass className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
      </div>

      {/* Compact dark pill label, like a place tag on the map */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-20 flex max-w-[280px] items-center gap-2 rounded-full bg-[#1F2428]/92 py-1.5 pl-3 pr-3.5 backdrop-blur-sm"
          style={{
            left: Math.min(hoverInfo.x + 14, 980),
            top: Math.max(hoverInfo.y - 40, 8),
          }}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: hoverInfo.accent }}
          />
          <span className="min-w-0">
            <span className="block truncate text-[12px] font-medium leading-tight text-[#F3F5F6]">
              {hoverInfo.title}
            </span>
            <span className="block truncate text-[11px] leading-tight text-[#9AA3A8]">
              {hoverInfo.subtitle}
            </span>
          </span>
        </div>
      )}

      {/* Quiet corridor legend, bottom-left of the map canvas */}
      <div
        className={`pointer-events-auto absolute bottom-3 z-10 hidden rounded-xl bg-[var(--bg-surface)]/92 px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-all duration-300 md:block ${
          legendHidden ? "pointer-events-none translate-y-2 opacity-0" : "opacity-100"
        }`}
        style={{ left: `${legendOffsetPx}px` }}
      >
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-[var(--text-secondary)]">
          <span className="flex items-center gap-2">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#F05252] text-[8px] font-bold text-[#14181B]">!</span>
            Critical SOS
          </span>
          <span className="flex items-center gap-2">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#F59E0B] text-[8px] font-bold text-[#14181B]">!</span>
            High SOS
          </span>
          <span className="flex items-center gap-2">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#3DD68C] text-[8px] font-bold text-[#14181B]">!</span>
            Monitor SOS
          </span>
          <span className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 rounded-full bg-[#4ADE80] shadow-[inset_0_0_0_2px_rgba(74,222,128,0.35)]" />
            Rescue depot
          </span>
          <span className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 rounded-full bg-[#38BDF8]" />
            Shelter
          </span>
          <span className="flex items-center gap-2">
            <span className="h-[3px] w-4 rounded-full bg-[#EF5350]" />
            Submerged road
          </span>
          <span className="col-span-2 flex items-center gap-2">
            <span
              className="h-1.5 w-9 rounded-full bg-gradient-to-r from-[#38BDF8]/25 via-[#38BDF8]/60 to-[#38BDF8]"
              aria-hidden="true"
            />
            Flood extent, shallow to deep
          </span>
        </div>
      </div>
    </div>
  );
}
