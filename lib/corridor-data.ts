import type {
  CorridorGraph,
  Depot,
  FloodStage,
  RiverForecast,
  Shelter,
  SosAlert,
} from "./types";
import {
  EDGE_GEOMETRY,
  FLOOD_BUFFER_RADII_KM,
  FLOOD_BUFFER_RINGS,
  SURMA_RIVER_CENTERLINE,
} from "./corridor-geometry.generated";

export { SURMA_RIVER_CENTERLINE, FLOOD_BUFFER_RADII_KM };

export const CORRIDOR_CENTER: [number, number] = [91.635, 24.975];
export const CORRIDOR_ZOOM = 9.7;

export const CORRIDOR_BOUNDS = {
  minLng: 91.15,
  maxLng: 92.25,
  minLat: 24.65,
  maxLat: 25.35,
} as const;

export const ANCHORS = {
  sylhetCenter: [91.8685, 24.8992] as [number, number],
  osmaniHospital: [91.85324, 24.90037] as [number, number],
  keaneBridge: [91.86764, 24.88804] as [number, number],
  sylhetStation: [91.86913, 24.8812] as [number, number],
  mcCollege: [91.90194, 24.89833] as [number, number],
  chhatakTown: [91.66183, 25.03375] as [number, number],
  chhatakBazar: [91.6566, 25.02872] as [number, number],
  sunamganjTown: [91.4038, 25.0309] as [number, number],
  sunamganjSadar: [91.4, 25.067] as [number, number],
};

export const DEPOTS: Depot[] = [
  {
    id: "depot-sylhet",
    name: "Sylhet South Surma Depot",
    area: "South Surma, Sylhet",
    nodeId: "n-syl-station",
    coordinates: [91.86913, 24.8812],
    roadVehicles: 8,
    boats: 5,
    phone: "+880-821-716011",
  },
  {
    id: "depot-chhatak",
    name: "Chhatak River Depot",
    area: "Chhatak Bazar, Sunamganj",
    nodeId: "n-chh-bazar",
    coordinates: [91.6566, 25.02872],
    roadVehicles: 4,
    boats: 9,
    phone: "+880-871-56042",
  },
  {
    id: "depot-sunamganj",
    name: "Sunamganj Sadar Depot",
    area: "Sadar Zone, Sunamganj",
    nodeId: "n-sun-sadar",
    coordinates: [91.4, 25.067],
    roadVehicles: 5,
    boats: 10,
    phone: "+880-871-61209",
  },
];

export const SHELTERS: Shelter[] = [
  {
    id: "shelter-osmani",
    name: "MAG Osmani Medical College Hospital",
    area: "Sylhet",
    nodeId: "n-osmani",
    coordinates: [91.85324, 24.90037],
    type: "hospital",
    capacity: 650,
    elevationM: 12.5,
  },
  {
    id: "shelter-mc-college",
    name: "MC College High Ground Shelter",
    area: "Tilagarh, Sylhet",
    nodeId: "n-mc-college",
    coordinates: [91.90194, 24.89833],
    type: "shelter",
    capacity: 1200,
    elevationM: 15.2,
  },
  {
    id: "shelter-sylhet-rail",
    name: "Sylhet Railway Station Elevated Hub",
    area: "South Surma, Sylhet",
    nodeId: "n-syl-station",
    coordinates: [91.86913, 24.8812],
    type: "hub",
    capacity: 800,
    elevationM: 10.8,
  },
  {
    id: "shelter-chhatak-hs",
    name: "Chhatak High School Shelter",
    area: "Chhatak",
    nodeId: "n-chh-town",
    coordinates: [91.66183, 25.03375],
    type: "shelter",
    capacity: 550,
    elevationM: 9.4,
  },
  {
    id: "shelter-sunamganj-town",
    name: "Sunamganj Town Elevated Shelter",
    area: "Sunamganj",
    nodeId: "n-sun-town",
    coordinates: [91.4038, 25.0309],
    type: "shelter",
    capacity: 900,
    elevationM: 9.8,
  },
];

// 6 nested/expandable GeoJSON flood-zone Polygons along the Surma River corridor
// As flood water level rises from 0.4m to 2.5m+, progressively wider basins activate.
const FLOOD_STAGE_DEFS: FloodStage[] = [
  {
    id: "flood-stage-1",
    name: "Surma River Inner Channel",
    thresholdM: 0.4,
    maxHeightM: 1.2,
    coordinates: [
      [
        [91.36, 25.022],
        [91.44, 25.028],
        [91.53, 25.034],
        [91.63, 25.032],
        [91.72, 24.992],
        [91.8, 24.936],
        [91.862, 24.892],
        [91.915, 24.886],
        [91.915, 24.877],
        [91.86, 24.881],
        [91.792, 24.922],
        [91.708, 24.978],
        [91.622, 25.016],
        [91.525, 25.018],
        [91.432, 25.014],
        [91.355, 25.008],
        [91.36, 25.022],
      ],
    ],
  },
  {
    id: "flood-stage-2",
    name: "Surma Low Banks & Chhatak Ghat",
    thresholdM: 0.8,
    maxHeightM: 1.8,
    coordinates: [
      [
        [91.34, 25.042],
        [91.45, 25.05],
        [91.55, 25.054],
        [91.665, 25.048],
        [91.742, 25.002],
        [91.82, 24.948],
        [91.88, 24.906],
        [91.925, 24.898],
        [91.922, 24.864],
        [91.855, 24.867],
        [91.778, 24.906],
        [91.69, 24.96],
        [91.608, 24.996],
        [91.505, 24.998],
        [91.41, 24.992],
        [91.335, 24.994],
        [91.34, 25.042],
      ],
    ],
  },
  {
    id: "flood-stage-3",
    name: "Central Surma Highway Floodplain",
    thresholdM: 1.2,
    maxHeightM: 2.5,
    coordinates: [
      [
        [91.32, 25.068],
        [91.44, 25.076],
        [91.57, 25.076],
        [91.688, 25.065],
        [91.765, 25.018],
        [91.842, 24.962],
        [91.902, 24.918],
        [91.938, 24.908],
        [91.935, 24.848],
        [91.848, 24.848],
        [91.758, 24.888],
        [91.668, 24.938],
        [91.585, 24.972],
        [91.475, 24.97],
        [91.38, 24.968],
        [91.318, 24.974],
        [91.32, 25.068],
      ],
    ],
  },
  {
    id: "flood-stage-4",
    name: "Sunamganj Haor & South Surma Basin",
    thresholdM: 1.6,
    maxHeightM: 3.3,
    coordinates: [
      [
        [91.295, 25.098],
        [91.425, 25.106],
        [91.58, 25.102],
        [91.71, 25.086],
        [91.79, 25.035],
        [91.862, 24.978],
        [91.922, 24.935],
        [91.955, 24.92],
        [91.95, 24.832],
        [91.84, 24.828],
        [91.735, 24.868],
        [91.64, 24.915],
        [91.55, 24.944],
        [91.44, 24.942],
        [91.345, 24.944],
        [91.29, 24.955],
        [91.295, 25.098],
      ],
    ],
  },
  {
    id: "flood-stage-5",
    name: "Upper Sylhet–Chhatak Inundation Belt",
    thresholdM: 2.0,
    maxHeightM: 4.1,
    coordinates: [
      [
        [91.27, 25.125],
        [91.41, 25.135],
        [91.59, 25.128],
        [91.732, 25.108],
        [91.815, 25.055],
        [91.885, 24.998],
        [91.94, 24.955],
        [91.97, 24.934],
        [91.964, 24.815],
        [91.828, 24.808],
        [91.712, 24.848],
        [91.615, 24.892],
        [91.515, 24.915],
        [91.405, 24.915],
        [91.315, 24.922],
        [91.265, 24.936],
        [91.27, 25.125],
      ],
    ],
  },
  {
    id: "flood-stage-6",
    name: "Extreme Basin Flash-Flood Extent",
    thresholdM: 2.5,
    maxHeightM: 5.0,
    coordinates: [
      [
        [91.245, 25.158],
        [91.395, 25.168],
        [91.605, 25.156],
        [91.758, 25.13],
        [91.842, 25.075],
        [91.908, 25.018],
        [91.96, 24.972],
        [91.988, 24.948],
        [91.982, 24.796],
        [91.812, 24.788],
        [91.688, 24.825],
        [91.588, 24.868],
        [91.48, 24.888],
        [91.372, 24.89],
        [91.285, 24.898],
        [91.24, 24.915],
        [91.245, 25.158],
      ],
    ],
  },
];

// Connected Sylhet <-> Chhatak <-> Sunamganj road + waterway graph
// 24 nodes, 44 bidirectional edges:
// - Main low-lying Surma highway edges flood first (0.8m - 1.3m)
// - Elevated northern/southern bypass roads hold up longer (2.1m - 2.9m)
// - Surma River waterway edges remain passable by boat at all flood stages (99m)
const CORRIDOR_GRAPH_DEFS: CorridorGraph = {
  nodes: [
    // Sylhet Urban & High Ground (6)
    { id: "n-syl-center", name: "Sylhet City Center", coordinates: [91.8685, 24.8992], kind: "hub", elevationM: 10.5 },
    { id: "n-osmani", name: "MAG Osmani Medical College", coordinates: [91.85324, 24.90037], kind: "hospital", elevationM: 12.5 },
    { id: "n-keane", name: "Keane Bridge Crossing", coordinates: [91.86764, 24.88804], kind: "junction", elevationM: 8.2 },
    { id: "n-syl-station", name: "Sylhet Railway Station", coordinates: [91.86913, 24.8812], kind: "depot", elevationM: 10.8 },
    { id: "n-mc-college", name: "MC College High Ground", coordinates: [91.90194, 24.89833], kind: "shelter", elevationM: 15.2 },
    { id: "n-syl-airport-bypass", name: "Ambarkhana–Airport Bypass", coordinates: [91.864, 24.938], kind: "junction", elevationM: 13.8 },

    // Sylhet <-> Chhatak Corridor (7)
    { id: "n-tukerbazar", name: "Tukerbazar Junction", coordinates: [91.816, 24.922], kind: "junction", elevationM: 7.4 },
    { id: "n-lamagazi", name: "Lamagazi Low Crossing", coordinates: [91.772, 24.956], kind: "junction", elevationM: 6.2 },
    { id: "n-gobindaganj", name: "Gobindaganj Highway Hub", coordinates: [91.725, 24.992], kind: "junction", elevationM: 7.0 },
    { id: "n-compani-bypass", name: "Companiganj North Bypass", coordinates: [91.778, 25.048], kind: "junction", elevationM: 13.2 },
    { id: "n-bishwanath-bypass", name: "Bishwanath South Ridge", coordinates: [91.735, 24.868], kind: "junction", elevationM: 11.4 },
    { id: "n-riv-syl-west", name: "Surma River (Sylhet West Ghat)", coordinates: [91.825, 24.91], kind: "river" },
    { id: "n-riv-lamagazi", name: "Surma River (Lamagazi Channel)", coordinates: [91.755, 24.958], kind: "river" },

    // Chhatak Sector (4)
    { id: "n-chh-town", name: "Chhatak Town Shelter", coordinates: [91.66183, 25.03375], kind: "shelter", elevationM: 9.4 },
    { id: "n-chh-bazar", name: "Chhatak Bazar Depot", coordinates: [91.6566, 25.02872], kind: "depot", elevationM: 8.6 },
    { id: "n-chh-north", name: "Chhatak Cement High Ridge", coordinates: [91.678, 25.072], kind: "junction", elevationM: 12.6 },
    { id: "n-riv-chhatak", name: "Surma River (Chhatak Ghat)", coordinates: [91.652, 25.022], kind: "river" },

    // Chhatak <-> Sunamganj Corridor (4)
    { id: "n-dowara-bypass", name: "Dowarabazar North Ridge", coordinates: [91.558, 25.098], kind: "junction", elevationM: 12.1 },
    { id: "n-jawabazar", name: "Jawabazar Highway", coordinates: [91.555, 25.03], kind: "junction", elevationM: 6.4 },
    { id: "n-pagla-bypass", name: "Pagla South Bypass", coordinates: [91.522, 24.948], kind: "junction", elevationM: 10.9 },
    { id: "n-riv-sun-east", name: "Surma River (Mid Basin)", coordinates: [91.528, 25.026], kind: "river" },

    // Sunamganj Sector (3)
    { id: "n-sun-town", name: "Sunamganj Town Elevated Shelter", coordinates: [91.4038, 25.0309], kind: "shelter", elevationM: 9.8 },
    { id: "n-sun-sadar", name: "Sunamganj Sadar Depot", coordinates: [91.4, 25.067], kind: "depot", elevationM: 10.4 },
    { id: "n-riv-sun-ghat", name: "Surma River (Sunamganj Ghat)", coordinates: [91.408, 25.018], kind: "river" },
  ],
  edges: [
    // Sylhet internal road network
    { id: "e-syl-1", from: "n-mc-college", to: "n-syl-center", name: "Tilagarh–Zindabazar Rd", floodThresholdM: 2.6, mode: "road" },
    { id: "e-syl-2", from: "n-mc-college", to: "n-syl-airport-bypass", name: "MC College North Link", floodThresholdM: 2.8, mode: "road" },
    { id: "e-syl-3", from: "n-syl-center", to: "n-osmani", name: "Hospital Link Rd", floodThresholdM: 2.2, mode: "road" },
    { id: "e-syl-4", from: "n-syl-center", to: "n-keane", name: "Zindabazar–Keane Bridge", floodThresholdM: 1.0, mode: "road" },
    { id: "e-syl-5", from: "n-keane", to: "n-syl-station", name: "South Surma Station Rd", floodThresholdM: 1.2, mode: "road" },
    { id: "e-syl-6", from: "n-syl-center", to: "n-syl-airport-bypass", name: "Ambarkhana Rd", floodThresholdM: 2.4, mode: "road" },
    { id: "e-syl-7", from: "n-osmani", to: "n-syl-airport-bypass", name: "Medical North Bypass", floodThresholdM: 2.5, mode: "road" },
    { id: "e-syl-8", from: "n-osmani", to: "n-tukerbazar", name: "Osmani–Tukerbazar Rd", floodThresholdM: 1.4, mode: "road" },
    { id: "e-syl-9", from: "n-syl-station", to: "n-bishwanath-bypass", name: "South Surma Elevated Hwy", floodThresholdM: 2.3, mode: "road" },
    { id: "e-syl-10", from: "n-syl-station", to: "n-mc-college", name: "Sylhet Outer Ring", floodThresholdM: 2.7, mode: "road" },

    // Main Sylhet <-> Chhatak low highway (floods first!)
    { id: "e-hwy-1", from: "n-tukerbazar", to: "n-lamagazi", name: "Sylhet–Sunamganj Hwy (Low)", floodThresholdM: 0.9, mode: "road" },
    { id: "e-hwy-2", from: "n-lamagazi", to: "n-gobindaganj", name: "Lamagazi Causeway", floodThresholdM: 0.8, mode: "road" },
    { id: "e-hwy-3", from: "n-gobindaganj", to: "n-chh-bazar", name: "Gobindaganj–Chhatak Rd", floodThresholdM: 1.1, mode: "road" },

    // Elevated north bypass (Sylhet <-> Chhatak)
    { id: "e-nbyp-1", from: "n-syl-airport-bypass", to: "n-compani-bypass", name: "North Elevated Bypass", floodThresholdM: 2.6, mode: "road" },
    { id: "e-nbyp-2", from: "n-compani-bypass", to: "n-chh-north", name: "Companiganj Ridge Rd", floodThresholdM: 2.5, mode: "road" },
    { id: "e-nbyp-3", from: "n-chh-north", to: "n-chh-town", name: "Chhatak High Approach", floodThresholdM: 2.2, mode: "road" },

    // Elevated south bypass (Sylhet <-> Sunamganj)
    { id: "e-sbyp-1", from: "n-bishwanath-bypass", to: "n-gobindaganj", name: "Bishwanath Connector", floodThresholdM: 1.8, mode: "road" },
    { id: "e-sbyp-2", from: "n-bishwanath-bypass", to: "n-pagla-bypass", name: "South Ridge Bypass", floodThresholdM: 2.4, mode: "road" },
    { id: "e-sbyp-3", from: "n-pagla-bypass", to: "n-sun-town", name: "Pagla–Sunamganj Elevated Rd", floodThresholdM: 2.2, mode: "road" },
    { id: "e-sbyp-4", from: "n-pagla-bypass", to: "n-jawabazar", name: "Pagla–Jawa Link", floodThresholdM: 1.3, mode: "road" },

    // Chhatak internal
    { id: "e-chh-1", from: "n-chh-town", to: "n-chh-bazar", name: "Chhatak Bazar Rd", floodThresholdM: 1.5, mode: "both" },
    { id: "e-chh-2", from: "n-chh-north", to: "n-dowara-bypass", name: "Dowarabazar High Rd", floodThresholdM: 2.4, mode: "road" },

    // Main Chhatak <-> Sunamganj low highway (floods first!)
    { id: "e-hwy-4", from: "n-chh-bazar", to: "n-jawabazar", name: "Chhatak–Jawa Low Hwy", floodThresholdM: 0.9, mode: "road" },
    { id: "e-hwy-5", from: "n-gobindaganj", to: "n-jawabazar", name: "Surma Trunk Hwy", floodThresholdM: 1.0, mode: "road" },
    { id: "e-hwy-6", from: "n-jawabazar", to: "n-sun-town", name: "Jawabazar–Sunamganj Hwy", floodThresholdM: 1.0, mode: "road" },

    // Elevated north bypass (Chhatak <-> Sunamganj)
    { id: "e-nbyp-4", from: "n-dowara-bypass", to: "n-sun-sadar", name: "Dowara–Sadar Ridge Rd", floodThresholdM: 2.5, mode: "road" },

    // Sunamganj internal
    { id: "e-sun-1", from: "n-sun-town", to: "n-sun-sadar", name: "Sunamganj Sadar Rd", floodThresholdM: 2.0, mode: "both" },
    { id: "e-sun-2", from: "n-sun-town", to: "n-riv-sun-ghat", name: "Sunamganj Ghat Access", floodThresholdM: 1.6, mode: "both" },

    // Boat / Surma River waterway network (always navigable at high flood levels)
    { id: "e-riv-1", from: "n-syl-station", to: "n-keane", name: "South Surma Boat Launch", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-2", from: "n-keane", to: "n-riv-syl-west", name: "Surma Channel — Keane", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-3", from: "n-riv-syl-west", to: "n-tukerbazar", name: "Tukerbazar Ghat Link", floodThresholdM: 99, mode: "both" },
    { id: "e-riv-4", from: "n-riv-syl-west", to: "n-riv-lamagazi", name: "Surma River — West Sylhet", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-5", from: "n-riv-lamagazi", to: "n-lamagazi", name: "Lamagazi Ghat Link", floodThresholdM: 99, mode: "both" },
    { id: "e-riv-6", from: "n-riv-lamagazi", to: "n-riv-chhatak", name: "Surma River — Chhatak Reach", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-7", from: "n-riv-chhatak", to: "n-chh-bazar", name: "Chhatak Depot Boat Slip", floodThresholdM: 99, mode: "both" },
    { id: "e-riv-8", from: "n-riv-chhatak", to: "n-chh-town", name: "Chhatak High Ghat", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-9", from: "n-riv-chhatak", to: "n-riv-sun-east", name: "Surma River — Mid Basin", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-10", from: "n-riv-sun-east", to: "n-jawabazar", name: "Jawabazar Ghat Link", floodThresholdM: 99, mode: "both" },
    { id: "e-riv-11", from: "n-riv-sun-east", to: "n-riv-sun-ghat", name: "Surma River — Sunamganj", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-12", from: "n-riv-sun-ghat", to: "n-sun-sadar", name: "Sadar Boat Slip", floodThresholdM: 99, mode: "water" },
    { id: "e-riv-13", from: "n-osmani", to: "n-keane", name: "Osmani Emergency Boat Approach", floodThresholdM: 99, mode: "both" },
    { id: "e-riv-14", from: "n-riv-syl-west", to: "n-gobindaganj", name: "Gobindaganj Flood Channel", floodThresholdM: 99, mode: "water" },
  ],
};

/*
  Flood stages keep their original ids/names/thresholds, but their
  polygons are now buffered corridors hugging the real winding Surma
  centerline (see lib/corridor-geometry.generated.ts).
*/
export const FLOOD_STAGES: FloodStage[] = FLOOD_STAGE_DEFS.map((stage, i) => ({
  ...stage,
  coordinates: [FLOOD_BUFFER_RINGS[i] ?? stage.coordinates[0]],
}));

/** Graph edges carry baked real OSM/OSRM curved geometry. */
export const CORRIDOR_GRAPH: CorridorGraph = {
  nodes: CORRIDOR_GRAPH_DEFS.nodes,
  edges: CORRIDOR_GRAPH_DEFS.edges.map((edge) => ({
    ...edge,
    geometry: EDGE_GEOMETRY[edge.id],
  })),
};

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function createSeedAlerts(): SosAlert[] {
  return [
    {
      _id: "seed-sos-001",
      name: "Rahim Uddin",
      phone: "+8801711-230411",
      message: "আমাদের বাড়িতে পানি ঢুকে গেছে, গর্ভবতী মা ও ২টি বাচ্চা নিয়ে ছাদে আটকে আছি। জরুরি নৌকা দরকার!",
      headcount: 6,
      location: { type: "Point", coordinates: [91.8712, 24.8902] },
      areaLabel: "Keane Bridge North, Sylhet",
      priority: "CRITICAL",
      urgencyScore: 96,
      needs: ["boat", "medical", "shelter"],
      summary: "Pregnant woman and 2 children trapped on rooftop near Keane Bridge; urgent boat evacuation needed.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(6),
    },
    {
      _id: "seed-sos-002",
      name: "Farhana Akter",
      phone: "+8801819-440298",
      message: "Amader chade 9 jon atke asi, ekjon briddho oshustho, pani barche khub taratari. Please rescue boat pathan.",
      headcount: 9,
      location: { type: "Point", coordinates: [91.6594, 25.0318] },
      areaLabel: "Chhatak Bazar, Sunamganj",
      priority: "CRITICAL",
      urgencyScore: 91,
      needs: ["boat", "medical", "water"],
      summary: "9 people stranded on rooftop in Chhatak Bazar including an unwell elderly resident as water rises.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(14),
    },
    {
      _id: "seed-sos-003",
      name: "Kamrul Hasan",
      phone: "+8801912-887120",
      message: "Floodwater reached waist level on the main highway near Lamagazi. 12 travelers stranded inside a stalled bus, running low on drinking water.",
      headcount: 12,
      location: { type: "Point", coordinates: [91.7695, 24.9578] },
      areaLabel: "Lamagazi Crossing, Sylhet–Chhatak Hwy",
      priority: "HIGH",
      urgencyScore: 78,
      needs: ["evacuation", "water", "boat"],
      summary: "12 passengers stranded in a stalled bus on flooded Lamagazi highway; water and evacuation needed.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(23),
    },
    {
      _id: "seed-sos-004",
      name: "Nasrin Begum",
      phone: "+8801715-663201",
      message: "সুনামগঞ্জ সদরের কাছে বিদ্যুৎ নেই, বাচ্চাদের খাবার ও বিশুদ্ধ পানি শেষ হয়ে গেছে। ৪টি পরিবার আশ্রয়কেন্দ্রে যেতে চায়।",
      headcount: 15,
      location: { type: "Point", coordinates: [91.4092, 25.0415] },
      areaLabel: "Sunamganj Town East",
      priority: "HIGH",
      urgencyScore: 74,
      needs: ["food", "water", "shelter"],
      summary: "4 families (15 people) near Sunamganj town without power, baby food, or clean water; requesting shelter transport.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(35),
    },
    {
      _id: "seed-sos-005",
      name: "Sajjad Mahmud",
      phone: "+8801670-991045",
      message: "Gobindaganj er pash-e kacha rasta dube gese. Amader barite ekhono komor pani hoyni, kintu dry food ar torch dorkar.",
      headcount: 5,
      location: { type: "Point", coordinates: [91.7275, 24.9942] },
      areaLabel: "Gobindaganj, Surma Corridor",
      priority: "MONITOR",
      urgencyScore: 46,
      needs: ["food", "supplies"],
      summary: "Rural access road submerged near Gobindaganj; household currently dry but requesting dry food and flashlights.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(52),
    },
    {
      _id: "seed-sos-006",
      name: "Tania Islam",
      phone: "+8801722-305190",
      message: "Staying on the 2nd floor near MAG Osmani road. Street below is flooded about 1 foot. No immediate danger, requesting river forecast update.",
      headcount: 4,
      location: { type: "Point", coordinates: [91.8576, 24.8965] },
      areaLabel: "Osmani Medical Road, Sylhet",
      priority: "MONITOR",
      urgencyScore: 28,
      needs: ["monitoring"],
      summary: "4 residents safe on 2nd floor near Osmani Medical Road; minor street flooding, monitoring river levels.",
      aiSource: "fallback",
      source: "seed",
      status: "OPEN",
      createdAt: isoMinutesAgo(71),
    },
  ];
}

// 30-day realistic static fallback forecast for Surma River discharge (m3/s)
// Models an active monsoon peak around days 4-9 tapering gradually afterward.
export function getFallbackRiverForecast(): RiverForecast[] {
  const baseDate = new Date();
  const points: RiverForecast[] = [];

  for (let i = 0; i < 30; i++) {
    const d = new Date(baseDate.getTime() + i * 86_400_000);
    const date = d.toISOString().slice(0, 10);

    // Smooth monsoon surge curve peaking ~day 5-7
    const surge = Math.exp(-Math.pow((i - 6) / 6.5, 2));
    const secondaryWave = 0.25 * Math.exp(-Math.pow((i - 18) / 4.5, 2));
    const sylhet = Math.round(1150 + surge * 1480 + secondaryWave * 620 + Math.sin(i * 0.9) * 85);
    const sunamganj = Math.round(1680 + surge * 1920 + secondaryWave * 780 + Math.cos(i * 0.7) * 110);

    points.push({
      date,
      sylhetDischarge: sylhet,
      sunamganjDischarge: sunamganj,
    });
  }

  return points;
}
