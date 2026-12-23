"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import {
  ColumnLayer,
  PathLayer,
  PolygonLayer,
  ScatterplotLayer,
  TextLayer,
} from "@deck.gl/layers";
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
  legendOffsetPx?: number;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { center: [number, number]; zoom: number; pitch: number; bearing: number }
> = {
  overview: { center: CORRIDOR_CENTER, zoom: CORRIDOR_ZOOM, pitch: 50, bearing: 0 },
  sylhet: { center: ANCHORS.sylhetCenter, zoom: 12.6, pitch: 54, bearing: -12 },
  chhatak: { center: ANCHORS.chhatakTown, zoom: 12.5, pitch: 52, bearing: 8 },
  sunamganj: { center: ANCHORS.sunamganjTown, zoom: 12.5, pitch: 52, bearing: -6 },
};

const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/dark";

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
  path: [[number, number], [number, number]];
}

interface HubMarker {
  id: string;
  name: string;
  shortLabel: string;
  kind: "depot" | "hospital" | "shelter";
  coordinates: [number, number];
  detail: string;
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

function floodStageElevationM(stage: FloodStage, floodLevelM: number): number {
  const excess = Math.max(0, floodLevelM - stage.thresholdM);
  return Math.min(stage.maxHeightM, 0.2 + excess * 0.65) * 55;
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

function alertColor(alert: SosAlert, isSelected: boolean): [number, number, number, number] {
  if (alert.status === "RESCUED") {
    return [16, 185, 129, 85];
  }
  const alpha = isSelected ? 255 : 225;
  if (alert.priority === "CRITICAL") return [239, 68, 68, alpha];
  if (alert.priority === "HIGH") return [245, 158, 11, alpha];
  return [16, 185, 129, isSelected ? 245 : 200];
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
  legendOffsetPx = 12,
}: CommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapLibreOverlay | null>(null);
  const onSelectAlertRef = useRef(onSelectAlert);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [animProgress, setAnimProgress] = useState(0);
  const [currentZoom, setCurrentZoom] = useState(CORRIDOR_ZOOM);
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
        path: [a, b],
      });
    }
    return out;
  }, []);

  // Memoize static depots & shelters markers
  const hubMarkers = useMemo<HubMarker[]>(() => {
    const depotItems: HubMarker[] = DEPOTS.map((d: Depot) => ({
      id: d.id,
      name: d.name,
      shortLabel: shortHubLabel(d.name, "depot"),
      kind: "depot",
      coordinates: d.coordinates,
      detail: `${d.roadVehicles} trucks · ${d.boats} boats`,
    }));

    const shelterItems: HubMarker[] = SHELTERS.map((s: Shelter) => ({
      id: s.id,
      name: s.name,
      shortLabel: shortHubLabel(s.name, s.type === "hospital" ? "hospital" : "shelter"),
      kind: s.type === "hospital" ? "hospital" : "shelter",
      coordinates: s.coordinates,
      detail: `Cap ${s.capacity} · Elev ${s.elevationM.toFixed(1)}m`,
    }));

    return [...shelterItems, ...depotItems];
  }, []);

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

    const map = new maplibregl.Map({
      container,
      style: BASEMAP_STYLE,
      center: CORRIDOR_CENTER,
      zoom: CORRIDOR_ZOOM,
      pitch: 50,
      maxPitch: 62,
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

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(overlay);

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

  // Build & push deck.gl layers
  const layers = useMemo(() => {
    const activeFloodStages = FLOOD_STAGES.filter((z) => floodLevelM >= z.thresholdM);

    const floodLayer = new PolygonLayer<FloodStage>({
      id: "flood-zones",
      data: activeFloodStages,
      visible: activeFloodStages.length > 0,
      extruded: true,
      wireframe: false,
      filled: true,
      stroked: true,
      lineWidthMinPixels: 1,
      getPolygon: (d) => d.coordinates,
      getElevation: (d) => floodStageElevationM(d, floodLevelM),
      getFillColor: (d) => {
        const intensity = Math.min(1, (floodLevelM - d.thresholdM) / 1.4);
        const alpha = Math.round(28 + intensity * 44);
        return [14, 148, 214, alpha];
      },
      getLineColor: [34, 211, 238, 105],
      updateTriggers: {
        getElevation: [floodLevelM],
        getFillColor: [floodLevelM],
      },
      pickable: false,
    });

    const roadsLayer = new PathLayer<EdgeSegment>({
      id: "corridor-roads",
      data: edgeSegments,
      widthUnits: "pixels",
      widthMinPixels: 1.5,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getWidth: (d) => {
        if (d.mode === "water") return 1.6;
        if (floodLevelM >= d.floodThresholdM) {
          return floodLevelM - d.floodThresholdM >= 0.4 ? 4.2 : 3.4;
        }
        return 1.8;
      },
      getColor: (d) => {
        if (d.mode === "water") return [34, 211, 238, 110];
        if (floodLevelM >= d.floodThresholdM) {
          return floodLevelM - d.floodThresholdM >= 0.4
            ? [239, 68, 68, 240]
            : [245, 158, 11, 235];
        }
        return [148, 163, 184, 120];
      },
      updateTriggers: {
        getColor: [floodLevelM],
        getWidth: [floodLevelM],
      },
      pickable: false,
    });

    const hubsLayer = new ScatterplotLayer<HubMarker>({
      id: "corridor-hubs",
      data: hubMarkers,
      pickable: true,
      radiusUnits: "pixels",
      parameters: { depthCompare: "always" },
      getPosition: (d) => d.coordinates,
      getRadius: (d) => (d.kind === "depot" ? 6.5 : 5),
      getFillColor: (d) => {
        // Hollow emerald ring for depots so they stand apart from SOS pillars
        if (d.kind === "depot") return [5, 10, 18, 245];
        if (d.kind === "hospital") return [224, 242, 254, 245];
        return [34, 211, 238, 225];
      },
      getLineColor: (d) => {
        if (d.kind === "depot") return [16, 185, 129, 255];
        return [5, 10, 18, 240];
      },
      stroked: true,
      getLineWidth: (d) => (d.kind === "depot" ? 2.5 : 1.5),
      lineWidthUnits: "pixels",
      onHover: (info) => {
        if (info.object) {
          const obj = info.object as HubMarker;
          setHoverInfo({
            x: info.x,
            y: info.y,
            title: obj.name,
            subtitle: obj.detail,
            accent: obj.kind === "depot" ? "#10B981" : "#22D3EE",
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
      getSize: 9.5,
      getColor: [203, 213, 225, 230],
      getPixelOffset: [0, 13],
      getTextAnchor: "middle",
      getAlignmentBaseline: "top",
      background: true,
      getBackgroundColor: [5, 10, 18, 195],
      backgroundPadding: [3, 1, 3, 1],
      fontFamily: "Inter, system-ui, sans-serif",
      fontWeight: 600,
      pickable: false,
    });

    const sosColumnsLayer = new ColumnLayer<SosAlert>({
      id: "sos-pillars",
      data: alerts,
      diskResolution: 12,
      extruded: true,
      radius: 420,
      elevationScale: 1,
      pickable: true,
      getPosition: (d) => d.location.coordinates,
      getElevation: (d) => {
        if (d.status === "RESCUED") return 180;
        const base = 600 + d.urgencyScore * 38;
        return d._id === selectedAlertId ? base * 1.18 : base;
      },
      getFillColor: (d) => alertColor(d, d._id === selectedAlertId),
      getLineColor: (d) =>
        d._id === selectedAlertId ? [241, 245, 249, 255] : [5, 10, 18, 140],
      lineWidthMinPixels: 1,
      updateTriggers: {
        getElevation: [selectedAlertId],
        getFillColor: [selectedAlertId],
      },
      onClick: (info) => {
        if (info.object) {
          onSelectAlertRef.current(info.object as SosAlert);
        }
      },
      onHover: (info) => {
        if (info.object) {
          const a = info.object as SosAlert;
          const accent =
            a.status === "RESCUED"
              ? "#10B981"
              : a.priority === "CRITICAL"
                ? "#EF4444"
                : a.priority === "HIGH"
                  ? "#F59E0B"
                  : "#10B981";
          setHoverInfo({
            x: info.x,
            y: info.y,
            title: `${a.priority} · ${a.name} (${a.headcount})`,
            subtitle: `${a.areaLabel} — ${a.status}`,
            accent,
          });
        } else {
          setHoverInfo(null);
        }
      },
    });

    // Flat constant elevation slightly above the active flood slab (no slope / zero peaks)
    const maxFloodElevationM = activeFloodStages.reduce(
      (max, stage) => Math.max(max, floodStageElevationM(stage, floodLevelM)),
      0
    );
    const routeElevationM = activeFloodStages.length > 0 ? maxFloodElevationM + 14 : 6;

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
    if (cleanInbound.length >= 2 && !isBoatMode) {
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

    // ROAD: solid amber (#F59E0B) | BOAT: bright sky-blue (#38BDF8) dashed over wider water-channel halo
    const inboundGlowColor: [number, number, number, number] = isBoatMode
      ? [14, 165, 233, 95]
      : [245, 158, 11, 80];

    const dispatchRouteGlowLayer = new PathLayer<{
      path: RouteCoord[];
      kind: "inbound" | "outbound";
    }>({
      id: "active-dispatch-route-glow",
      data: glowRoutes,
      visible: glowRoutes.length > 0,
      widthUnits: "pixels",
      widthMinPixels: isBoatMode ? 11 : 9,
      billboard: true,
      miterLimit: 2,
      capRounded: true,
      jointRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getWidth: (d) => (d.kind === "inbound" && isBoatMode ? 11 : 9),
      getColor: (d) => (d.kind === "inbound" ? inboundGlowColor : [16, 185, 129, 75]),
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
      widthMinPixels: 3.8,
      billboard: true,
      miterLimit: 2,
      capRounded: true,
      jointRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getColor: (d) =>
        d.kind === "inbound" ? [245, 158, 11, 255] : [16, 185, 129, 250],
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
      widthMinPixels: 4.5,
      billboard: true,
      capRounded: true,
      parameters: { depthCompare: "always" },
      getPath: (d) => d.path,
      getColor: [56, 189, 248, 255],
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
        d.mode === "BOAT" ? [56, 189, 248, 85] : [245, 158, 11, 70],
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
      getLineColor: [241, 245, 249, 255],
      stroked: true,
      lineWidthMinPixels: 2,
      pickable: false,
    });

    return [
      floodLayer,
      roadsLayer,
      dispatchRouteGlowLayer,
      dispatchRouteLayer,
      boatDashLayer,
      hubsLayer,
      sosColumnsLayer,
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
      pitch: 54,
      duration: 900,
      essential: true,
    });
  }, [focusCoord]);

  return (
    <div className="relative h-full w-full bg-[#050A12] overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {/* Compact hover tooltip */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-20 max-w-[240px] rounded border border-slate-400/20 bg-[#0A111D]/92 px-2.5 py-1.5 backdrop-blur-sm"
          style={{
            left: Math.min(hoverInfo.x + 12, 900),
            top: Math.max(hoverInfo.y - 44, 8),
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: hoverInfo.accent }}
            />
            <span className="text-[11px] font-medium text-[#F1F5F9] truncate">
              {hoverInfo.title}
            </span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
            {hoverInfo.subtitle}
          </div>
        </div>
      )}

      {/* Compact floating legend in bottom-left of map canvas */}
      <div
        className="pointer-events-auto absolute bottom-3 z-10 rounded-md border border-slate-400/15 bg-[#0A111D]/90 px-2.5 py-2 backdrop-blur-sm transition-all duration-200"
        style={{ left: `${legendOffsetPx}px` }}
      >
        <div className="text-[9px] font-medium uppercase tracking-[0.12em] text-slate-400 mb-1.5">
          Corridor Legend
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-slate-300">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-1.5 rounded-[1px] bg-[#EF4444]" />
            <span>Critical SOS</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-1.5 rounded-[1px] bg-[#F59E0B]" />
            <span>High SOS</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-1.5 rounded-[1px] bg-[#10B981]" />
            <span>Monitor SOS</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-[1.75px] border-[#10B981] bg-[#050A12]" />
            <span>Rescue Depot</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
            <span>High Shelter</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-[2.5px] w-3 bg-[#EF4444]" />
            <span>Submerged Rd</span>
          </div>
          <div className="flex items-center gap-1.5 col-span-2">
            <span className="h-2 w-3 rounded-[1px] bg-[#0E94D6]/45 border border-[#22D3EE]/45" />
            <span>Flood Extent</span>
          </div>
        </div>
      </div>
    </div>
  );
}
