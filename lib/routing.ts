import crypto from "node:crypto";
import { distance } from "@turf/turf";
import { CORRIDOR_GRAPH, DEPOTS, SHELTERS } from "./corridor-data";
import type {
  CorridorEdge,
  CorridorNode,
  Depot,
  RescueDispatch,
  Shelter,
  SosAlert,
  VehicleMode,
} from "./types";

export type PreferredDispatchMode = "AUTO" | "ROAD" | "BOAT";

export interface ComputeDispatchInput {
  alert: SosAlert;
  floodLevelM: number;
  preferredMode?: PreferredDispatchMode;
}

interface AdjacencyEntry {
  to: string;
  edge: CorridorEdge;
  lengthKm: number;
}

interface PathResult {
  nodeIds: string[];
  edges: CorridorEdge[];
  distanceKm: number;
  cost: number;
}

const ROAD_SPEED_KMH = 38;
const BOAT_SPEED_KMH = 18;
// Strongly prefer Surma River "water" and "both" edges over flooded road-only edges
const FLOODED_ROAD_BOAT_PENALTY = 6.0;

// Precompute static graph lookup maps once per module load
const NODE_MAP = new Map<string, CorridorNode>(
  CORRIDOR_GRAPH.nodes.map((node) => [node.id, node])
);

const ADJACENCY = new Map<string, AdjacencyEntry[]>();
for (const node of CORRIDOR_GRAPH.nodes) {
  ADJACENCY.set(node.id, []);
}
for (const edge of CORRIDOR_GRAPH.edges) {
  const fromNode = NODE_MAP.get(edge.from);
  const toNode = NODE_MAP.get(edge.to);
  if (!fromNode || !toNode) continue;
  const lengthKm = distance(fromNode.coordinates, toNode.coordinates, {
    units: "kilometers",
  });
  ADJACENCY.get(edge.from)?.push({ to: edge.to, edge, lengthKm });
  ADJACENCY.get(edge.to)?.push({ to: edge.from, edge, lengthKm });
}

export function isEdgeFlooded(edge: CorridorEdge, floodLevelM: number): boolean {
  return edge.mode === "road" && floodLevelM >= edge.floodThresholdM;
}

function coordsEqual(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

function spliceRoute(
  startCoord: [number, number],
  nodeIds: string[],
  endCoord: [number, number]
): [number, number][] {
  const raw: [number, number][] = [startCoord];
  for (const id of nodeIds) {
    const node = NODE_MAP.get(id);
    if (node) raw.push(node.coordinates);
  }
  raw.push(endCoord);

  const cleaned: [number, number][] = [];
  for (const pt of raw) {
    if (cleaned.length === 0 || !coordsEqual(cleaned[cleaned.length - 1], pt)) {
      cleaned.push([Number(pt[0].toFixed(5)), Number(pt[1].toFixed(5))]);
    }
  }
  if (cleaned.length === 1) {
    cleaned.push(cleaned[0]);
  }
  return cleaned;
}

function polylineDistanceKm(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    total += distance(coords[i - 1], coords[i], { units: "kilometers" });
  }
  return total;
}

function snapToNearestNode(
  target: [number, number],
  candidates: CorridorNode[] = CORRIDOR_GRAPH.nodes
): CorridorNode {
  let best = candidates[0];
  let bestDist = Infinity;
  for (const node of candidates) {
    const d = distance(target, node.coordinates, { units: "kilometers" });
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function edgeWeight(
  edge: CorridorEdge,
  lengthKm: number,
  mode: VehicleMode,
  floodLevelM: number,
  ignoreFlood: boolean
): number | null {
  if (ignoreFlood) {
    if (edge.mode === "water") return null;
    return lengthKm;
  }

  if (mode === "ROAD") {
    // Exclude water-only edges and flooded road-only edges
    if (edge.mode === "water") return null;
    if (isEdgeFlooded(edge, floodLevelM)) return null;
    return lengthKm;
  }

  // BOAT mode: use water & both edges, plus flooded road corridors
  if (edge.mode === "water" || edge.mode === "both") {
    return lengthKm;
  }
  if (isEdgeFlooded(edge, floodLevelM)) {
    return lengthKm * FLOODED_ROAD_BOAT_PENALTY;
  }
  return null;
}

function findPathAStar(
  startId: string,
  goalId: string,
  mode: VehicleMode,
  floodLevelM: number,
  ignoreFlood = false
): PathResult | null {
  const goalNode = NODE_MAP.get(goalId);
  if (!NODE_MAP.has(startId) || !goalNode) return null;

  if (startId === goalId) {
    return { nodeIds: [startId], edges: [], distanceKm: 0, cost: 0 };
  }

  const openSet = new Set<string>([startId]);
  const closedSet = new Set<string>();
  const cameFrom = new Map<string, { prev: string; edge: CorridorEdge; lengthKm: number }>();

  const gScore = new Map<string, number>([[startId, 0]]);
  const fScore = new Map<string, number>([
    [
      startId,
      distance(NODE_MAP.get(startId)!.coordinates, goalNode.coordinates, {
        units: "kilometers",
      }),
    ],
  ]);

  while (openSet.size > 0) {
    let current = "";
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }

    if (current === goalId) {
      const nodeIds: string[] = [current];
      const edges: CorridorEdge[] = [];
      let totalKm = 0;
      let cursor = current;
      while (cameFrom.has(cursor)) {
        const step = cameFrom.get(cursor)!;
        edges.push(step.edge);
        totalKm += step.lengthKm;
        cursor = step.prev;
        nodeIds.push(cursor);
      }
      nodeIds.reverse();
      edges.reverse();
      return {
        nodeIds,
        edges,
        distanceKm: totalKm,
        cost: gScore.get(goalId) ?? totalKm,
      };
    }

    openSet.delete(current);
    closedSet.add(current);

    const neighbors = ADJACENCY.get(current) ?? [];
    for (const entry of neighbors) {
      if (closedSet.has(entry.to)) continue;

      const weight = edgeWeight(entry.edge, entry.lengthKm, mode, floodLevelM, ignoreFlood);
      if (weight === null) continue;

      const tentativeG = (gScore.get(current) ?? Infinity) + weight;
      if (tentativeG < (gScore.get(entry.to) ?? Infinity)) {
        cameFrom.set(entry.to, { prev: current, edge: entry.edge, lengthKm: entry.lengthKm });
        gScore.set(entry.to, tentativeG);
        const h = distance(NODE_MAP.get(entry.to)!.coordinates, goalNode.coordinates, {
          units: "kilometers",
        });
        fScore.set(entry.to, tentativeG + h);
        openSet.add(entry.to);
      }
    }
  }

  return null;
}

function findBestDepotAndShelter(
  alertNodeId: string,
  mode: VehicleMode,
  floodLevelM: number
): {
  depot: Depot;
  inbound: PathResult;
  shelter: Shelter;
  outbound: PathResult;
} | null {
  let bestDepot: Depot | null = null;
  let bestInbound: PathResult | null = null;

  for (const depot of DEPOTS) {
    const path = findPathAStar(depot.nodeId, alertNodeId, mode, floodLevelM, false);
    if (!path) continue;
    if (!bestInbound || path.cost < bestInbound.cost) {
      bestInbound = path;
      bestDepot = depot;
    }
  }

  if (!bestDepot || !bestInbound) return null;

  let bestShelter: Shelter | null = null;
  let bestOutbound: PathResult | null = null;

  for (const shelter of SHELTERS) {
    const path = findPathAStar(alertNodeId, shelter.nodeId, mode, floodLevelM, false);
    if (!path) continue;
    if (!bestOutbound || path.cost < bestOutbound.cost) {
      bestOutbound = path;
      bestShelter = shelter;
    }
  }

  if (!bestShelter || !bestOutbound) return null;

  return {
    depot: bestDepot,
    inbound: bestInbound,
    shelter: bestShelter,
    outbound: bestOutbound,
  };
}

function getReachableNodes(startIds: string[], mode: VehicleMode, floodLevelM: number): CorridorNode[] {
  const visited = new Set<string>(startIds);
  const queue = [...startIds];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = ADJACENCY.get(current) ?? [];
    for (const entry of neighbors) {
      if (visited.has(entry.to)) continue;
      const w = edgeWeight(entry.edge, entry.lengthKm, mode, floodLevelM, false);
      if (w === null) continue;
      visited.add(entry.to);
      queue.push(entry.to);
    }
  }

  const out: CorridorNode[] = [];
  for (const id of visited) {
    const node = NODE_MAP.get(id);
    if (node) out.push(node);
  }
  return out;
}

export function computeRescueDispatch({
  alert,
  floodLevelM,
  preferredMode = "AUTO",
}: ComputeDispatchInput): RescueDispatch {
  const safeFloodM = Number.isFinite(floodLevelM) ? Math.max(0, floodLevelM) : 0;
  const alertCoord = alert.location.coordinates;
  const snappedAlertNode = snapToNearestNode(alertCoord);

  let vehicleMode: VehicleMode = preferredMode === "BOAT" ? "BOAT" : "ROAD";
  let effectiveAlertNodeId = snappedAlertNode.id;
  let autoSwitchedToBoat = false;

  let selection =
    vehicleMode === "ROAD"
      ? findBestDepotAndShelter(effectiveAlertNodeId, "ROAD", safeFloodM)
      : null;

  if (!selection) {
    if (preferredMode !== "BOAT") {
      autoSwitchedToBoat = true;
    }
    vehicleMode = "BOAT";
    selection = findBestDepotAndShelter(effectiveAlertNodeId, "BOAT", safeFloodM);

    // Edge case: forced BOAT mode for a high-ground alert at low flood level
    // Snap to the nearest water-accessible corridor node and splice exact alert coord.
    if (!selection) {
      const boatNodes = getReachableNodes(
        DEPOTS.map((d) => d.nodeId),
        "BOAT",
        safeFloodM
      );
      if (boatNodes.length > 0) {
        const nearestBoatNode = snapToNearestNode(alertCoord, boatNodes);
        effectiveAlertNodeId = nearestBoatNode.id;
        selection = findBestDepotAndShelter(effectiveAlertNodeId, "BOAT", safeFloodM);
      }
    }
  }

  if (!selection) {
    // Ultimate safety fallback so dispatch never fails on disconnected nodes
    const nearestDepot = DEPOTS.reduce((best, cur) =>
      distance(alertCoord, cur.coordinates, { units: "kilometers" }) <
      distance(alertCoord, best.coordinates, { units: "kilometers" })
        ? cur
        : best
    );
    const nearestShelter = SHELTERS.reduce((best, cur) =>
      distance(alertCoord, cur.coordinates, { units: "kilometers" }) <
      distance(alertCoord, best.coordinates, { units: "kilometers" })
        ? cur
        : best
    );
    const fallbackInbound = spliceRoute(nearestDepot.coordinates, [], alertCoord);
    const fallbackOutbound = spliceRoute(alertCoord, [], nearestShelter.coordinates);
    const inboundKm = polylineDistanceKm(fallbackInbound);
    const outboundKm = polylineDistanceKm(fallbackOutbound);
    return {
      _id: `disp-${crypto.randomUUID()}`,
      alertId: alert._id,
      depotId: nearestDepot.id,
      depotName: nearestDepot.name,
      shelterId: nearestShelter.id,
      shelterName: nearestShelter.name,
      vehicleMode: "BOAT",
      floodLevelM: Number(safeFloodM.toFixed(1)),
      rerouted: autoSwitchedToBoat,
      floodedSegmentsAvoided: autoSwitchedToBoat ? 1 : 0,
      routeReason: autoSwitchedToBoat
        ? "Highway submerged — switched to Surma River boat route"
        : "Direct boat access corridor",
      distanceKm: Number((inboundKm + outboundKm).toFixed(2)),
      etaMinutes: Math.max(1, Math.round((inboundKm / BOAT_SPEED_KMH) * 60)),
      inboundRoute: fallbackInbound,
      outboundRoute: fallbackOutbound,
      createdAt: new Date().toISOString(),
    };
  }

  const { depot, inbound, shelter, outbound } = selection;

  // Compare against dry-baseline shortest paths (ignoring flood thresholds)
  const baselineInbound = findPathAStar(
    depot.nodeId,
    snappedAlertNode.id,
    "ROAD",
    0,
    true
  );
  const baselineOutbound = findPathAStar(
    snappedAlertNode.id,
    shelter.nodeId,
    "ROAD",
    0,
    true
  );

  const floodedBaselineEdgeIds = new Set<string>();
  for (const edge of baselineInbound?.edges ?? []) {
    if (isEdgeFlooded(edge, safeFloodM)) {
      floodedBaselineEdgeIds.add(edge.id);
    }
  }
  for (const edge of baselineOutbound?.edges ?? []) {
    if (isEdgeFlooded(edge, safeFloodM)) {
      floodedBaselineEdgeIds.add(edge.id);
    }
  }

  let floodedSegmentsAvoided = floodedBaselineEdgeIds.size;
  let rerouted = floodedSegmentsAvoided > 0 || autoSwitchedToBoat;

  if (autoSwitchedToBoat) {
    rerouted = true;
    if (floodedSegmentsAvoided === 0) {
      // Count submerged edges connected to the alert node if the dry path used a ghat link
      const incidentFlooded = (ADJACENCY.get(snappedAlertNode.id) ?? []).filter((e) =>
        isEdgeFlooded(e.edge, safeFloodM)
      ).length;
      floodedSegmentsAvoided = Math.max(1, incidentFlooded);
    }
  }

  const usesWaterEdge = [...inbound.edges, ...outbound.edges].some(
    (edge) => edge.mode === "water"
  );

  let routeReason: string;
  if (vehicleMode === "BOAT") {
    if (autoSwitchedToBoat) {
      routeReason = "Highway submerged — switched to Surma River boat route";
    } else if (floodedSegmentsAvoided > 0) {
      routeReason = usesWaterEdge
        ? `Surma River boat channel — ${floodedSegmentsAvoided} road${floodedSegmentsAvoided === 1 ? "" : "s"} flooded`
        : `Boat mode — ${floodedSegmentsAvoided} flooded road${floodedSegmentsAvoided === 1 ? "" : "s"} impassable`;
    } else {
      routeReason = usesWaterEdge
        ? "Surma River waterway route (boat mode)"
        : "Boat mode dispatch along river access link";
    }
  } else if (rerouted) {
    routeReason = `Elevated bypass — avoided ${floodedSegmentsAvoided} flooded road${floodedSegmentsAvoided === 1 ? "" : "s"}`;
  } else {
    routeReason = "Primary dry corridor road route";
  }

  // Splice exact depot, alert, and shelter coordinates onto polylines
  const inboundRoute = spliceRoute(depot.coordinates, inbound.nodeIds, alertCoord);
  const outboundRoute = spliceRoute(alertCoord, outbound.nodeIds, shelter.coordinates);

  const inboundKm = polylineDistanceKm(inboundRoute);
  const outboundKm = polylineDistanceKm(outboundRoute);
  const totalKm = inboundKm + outboundKm;

  const speedKmh = vehicleMode === "ROAD" ? ROAD_SPEED_KMH : BOAT_SPEED_KMH;
  const etaMinutes = Math.max(1, Math.round((inboundKm / speedKmh) * 60));

  return {
    _id: `disp-${crypto.randomUUID()}`,
    alertId: alert._id,
    depotId: depot.id,
    depotName: depot.name,
    shelterId: shelter.id,
    shelterName: shelter.name,
    vehicleMode,
    floodLevelM: Number(safeFloodM.toFixed(1)),
    rerouted,
    floodedSegmentsAvoided,
    routeReason,
    distanceKm: Number(totalKm.toFixed(2)),
    etaMinutes,
    inboundRoute,
    outboundRoute,
    createdAt: new Date().toISOString(),
  };
}
