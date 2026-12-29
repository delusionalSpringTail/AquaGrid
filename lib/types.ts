export type PriorityLevel = "CRITICAL" | "HIGH" | "MONITOR";

export type AlertStatus = "OPEN" | "DISPATCHED" | "RESCUED";

export type VehicleMode = "ROAD" | "BOAT";

export type StorageMode = "mongodb" | "memory";

export type AiSource = "gemini" | "fallback";

export type AlertSource = "citizen" | "aerial" | "seed" | "sms" | "mesh";

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number]; // [lng, lat]
}

export interface SosAlert {
  _id: string;
  name: string;
  phone?: string;
  message: string;
  headcount: number;
  location: GeoPoint;
  areaLabel: string;
  priority: PriorityLevel;
  urgencyScore: number; // 1-100
  needs: string[];
  summary: string;
  aiSource: AiSource;
  source: AlertSource;
  clientRequestId?: string;
  status: AlertStatus;
  createdAt: string; // ISO string
}

export interface RescueDispatch {
  _id: string;
  alertId: string;
  depotId: string;
  depotName: string;
  shelterId: string;
  shelterName: string;
  vehicleMode: VehicleMode;
  floodLevelM: number;
  rerouted: boolean;
  floodedSegmentsAvoided: number;
  routeReason?: string;
  distanceKm: number;
  etaMinutes: number;
  inboundRoute: [number, number][]; // depot -> SOS
  outboundRoute: [number, number][]; // SOS -> nearest dry shelter
  createdAt: string;
  // Facility reservation bookkeeping (idempotency)
  vehicleType?: VehicleMode;
  reservedHeadcount?: number;
  vehicleReserved?: boolean;
  shelterArrived?: boolean;
  shelterRerouted?: boolean;
  skippedShelterName?: string;
  allSheltersFull?: boolean;
  fleetExhausted?: boolean;
  geometrySource?: "osm-baked" | "osrm-live" | "local-fallback";
  arrivalEtaMinutes?: number;
  totalEtaMinutes?: number;
  leg1DistanceKm?: number;
  leg2DistanceKm?: number;
  unsafeRoadWarning?: boolean;
  updatedAt?: string;
}

export type OccupancyState = "OPEN" | "NEAR_FULL" | "FULL";

export interface ShelterFacility {
  id: string;
  name: string;
  shortName: string;
  coords: [number, number];
  capacity: number;
  occupied: number;
  reserved: number;
}

export interface DepotFacility {
  id: string;
  name: string;
  shortName: string;
  coords: [number, number];
  boatsTotal: number;
  boatsAvailable: number;
  trucksTotal: number;
  trucksAvailable: number;
}

export interface FacilitiesState {
  shelters: ShelterFacility[];
  depots: DepotFacility[];
  updatedAt: string;
}

export interface FrameDetection {
  id: string;
  label: "person" | "boat" | "rooftop_group" | "flooded_road" | "vehicle";
  confidence: number; // 0-1
  count: number;
  box: [number, number, number, number]; // normalized [ymin, xmin, ymax, xmax] in 0..1000
}

export interface FrameAnalysisResult {
  detections: FrameDetection[];
  summary: string;
  estimatedPeople: number;
  severity: PriorityLevel;
  recommendedAction: string;
  aiSource: AiSource;
  analyzedAt: string;
}

export type CorridorEdgeMode = "road" | "both" | "water";

export interface CorridorNode {
  id: string;
  name: string;
  coordinates: [number, number]; // [lng, lat]
  kind: "hub" | "depot" | "shelter" | "hospital" | "junction" | "river";
  elevationM?: number;
}

export interface CorridorEdge {
  id: string;
  from: string;
  to: string;
  name?: string;
  floodThresholdM: number;
  mode: CorridorEdgeMode;
  /** Baked real OSM/OSRM polyline [lng, lat][], from -> to. */
  geometry?: [number, number][];
}

export interface CorridorGraph {
  nodes: CorridorNode[];
  edges: CorridorEdge[];
}

export interface Depot {
  id: string;
  name: string;
  area: string;
  nodeId: string;
  coordinates: [number, number]; // [lng, lat]
  roadVehicles: number;
  boats: number;
  phone: string;
}

export interface Shelter {
  id: string;
  name: string;
  area: string;
  nodeId: string;
  coordinates: [number, number]; // [lng, lat]
  type: "hospital" | "shelter" | "hub";
  capacity: number;
  elevationM: number;
}

export interface FloodStage {
  id: string;
  name: string;
  thresholdM: number;
  maxHeightM: number;
  coordinates: [number, number][][]; // GeoJSON Polygon rings [[[lng, lat], ...]]
}

export interface RiverForecast {
  date: string; // YYYY-MM-DD
  sylhetDischarge: number; // m3/s
  sunamganjDischarge: number; // m3/s
}

export interface RiverForecastResponse {
  sylhet: { date: string; discharge: number }[];
  sunamganj: { date: string; discharge: number }[];
  peakDischarge: number;
  source: "live" | "fallback";
  fetchedAt: string;
}

export interface TriageResult {
  priority: PriorityLevel;
  urgencyScore: number;
  needs: string[];
  summary: string;
  aiSource: AiSource;
}
