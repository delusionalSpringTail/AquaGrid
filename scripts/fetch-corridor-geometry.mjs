#!/usr/bin/env node
/*
  One-time geometry bake for AquaGrid (run: node scripts/fetch-corridor-geometry.mjs)

  Fetches REAL geometry and writes lib/corridor-geometry.generated.ts:
  - Road edges: OSRM driving routes (router.project-osrm.org)
  - Surma River centerline: OpenStreetMap Overpass waterway ways
    named "সুরমা নদী" / Surma, stitched end-to-end
  - Boat edges: turf.lineSlice of the stitched centerline + spurs
  - Flood stages: turf.buffer of the centerline at growing radii

  The app itself never calls these APIs at runtime for baked geometry;
  everything renders offline from the generated module.
  Data: © OpenStreetMap contributors (ODbL), routes via OSRM.
*/
import { readFileSync, writeFileSync } from "node:fs";
import * as turf from "@turf/turf";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round5 = (n) => Number(n.toFixed(5));
const clean = (coords) => {
  const out = [];
  for (const [lng, lat] of coords) {
    const p = [round5(lng), round5(lat)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
};
const simplify = (coords, tolerance) => {
  if (coords.length < 3) return clean(coords);
  const line = turf.lineString(coords);
  const simplified = turf.simplify(line, { tolerance, highQuality: true });
  return clean(simplified.geometry.coordinates);
};

// --- Parse exact node/edge definitions from lib/corridor-data.ts ---
const source = readFileSync(new URL("../lib/corridor-data.ts", import.meta.url), "utf8");
const nodes = new Map();
for (const m of source.matchAll(
  /\{\s*id:\s*"(n-[^"]+)",\s*name:\s*"[^"]+",\s*coordinates:\s*\[([\d.]+),\s*([\d.]+)\]/g
)) {
  nodes.set(m[1], [Number(m[2]), Number(m[3])]);
}
const edges = [];
for (const m of source.matchAll(
  /\{\s*id:\s*"(e-[^"]+)",\s*from:\s*"(n-[^"]+)",\s*to:\s*"(n-[^"]+)",\s*name:\s*"[^"]+",\s*floodThresholdM:\s*([\d.]+),\s*mode:\s*"(road|both|water)"/g
)) {
  edges.push({ id: m[1], from: m[2], to: m[3], floodThresholdM: Number(m[4]), mode: m[5] });
}
console.log(`Parsed ${nodes.size} nodes, ${edges.length} edges`);
if (nodes.size < 20 || edges.length < 30) throw new Error("Parse failed — corridor-data format changed?");

// --- Surma River centerline from Overpass ---
async function fetchSurma() {
  const query =
    '[out:json][timeout:80];way["waterway"="river"]["name"~"Surma|সুরমা",i](24.82,91.30,25.12,92.10);out geom;';
  const hosts = ["overpass-api.de", "overpass.kumi.systems"];
  let lastError;
  for (const host of hosts) {
    try {
      const res = await fetch(`https://${host}/api/interpreter`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "AquaGrid/1.0 (flood rescue demo geometry bake)",
        },
        body: new URLSearchParams({ data: query }),
      });
      if (!res.ok) throw new Error(`Overpass ${host} HTTP ${res.status}`);
      const json = await res.json();
      const ways = (json.elements ?? [])
        .filter((e) => Array.isArray(e.geometry) && e.geometry.length >= 2)
        .map((e) => e.geometry.map((p) => [p.lon, p.lat]));
      if (ways.length === 0) throw new Error(`Overpass ${host} returned no ways`);
      console.log(`Overpass ${host}: ${ways.length} Surma ways`);
      return ways;
    } catch (err) {
      lastError = err;
      console.warn(String(err));
    }
  }
  throw lastError;
}

function stitchWays(ways) {
  // Start from the easternmost way endpoint, chain by matching endpoints.
  const remaining = ways.map((w) => [...w]);
  let startIdx = 0;
  let eastMost = -Infinity;
  remaining.forEach((w, i) => {
    const e = Math.max(w[0][0], w[w.length - 1][0]);
    if (e > eastMost) {
      eastMost = e;
      startIdx = i;
    }
  });
  let chain = remaining.splice(startIdx, 1)[0];
  if (chain[0][0] < chain[chain.length - 1][0]) chain.reverse(); // east -> west
  let guard = 0;
  while (remaining.length > 0 && guard++ < 100) {
    const tail = chain[chain.length - 1];
    let best = -1;
    let bestDist = Infinity;
    let flip = false;
    remaining.forEach((w, i) => {
      const dStart = Math.hypot(w[0][0] - tail[0], w[0][1] - tail[1]);
      const dEnd = Math.hypot(w[w.length - 1][0] - tail[0], w[w.length - 1][1] - tail[1]);
      if (dStart < bestDist) {
        bestDist = dStart;
        best = i;
        flip = false;
      }
      if (dEnd < bestDist) {
        bestDist = dEnd;
        best = i;
        flip = true;
      }
    });
    if (best === -1 || bestDist > 0.02) break; // gap too large: stop, no jump chords
    const next = remaining.splice(best, 1)[0];
    if (flip) next.reverse();
    chain = chain.concat(next.slice(1));
  }
  return chain;
}

const surmaWays = await fetchSurma();
let centerline = stitchWays(surmaWays);
// Clip to corridor window (Sunamganj west edge -> east of Sylhet).
centerline = centerline.filter(([lng]) => lng >= 91.34 && lng <= 91.96);
centerline = simplify(centerline, 0.00035);
const centerlineLengthKm = turf.length(turf.lineString(centerline), { units: "kilometers" });
console.log(
  `SURMA_RIVER_CENTERLINE: ${centerline.length} vertices, ${centerlineLengthKm.toFixed(1)} km, ` +
    `${centerline[0]} -> ${centerline[centerline.length - 1]}`
);
const riverLine = turf.lineString(centerline);

function riverSliceGeometry(fromCoord, toCoord) {
  const a = turf.nearestPointOnLine(riverLine, turf.point(fromCoord), { units: "kilometers" });
  const b = turf.nearestPointOnLine(riverLine, turf.point(toCoord), { units: "kilometers" });
  let slice;
  try {
    slice = turf.lineSlice(a, b, riverLine).geometry.coordinates;
  } catch {
    slice = [a.geometry.coordinates, b.geometry.coordinates];
  }
  // lineSlice follows centerline direction (east->west); orient from->to.
  const dStart = Math.hypot(slice[0][0] - fromCoord[0], slice[0][1] - fromCoord[1]);
  const dEnd = Math.hypot(
    slice[slice.length - 1][0] - fromCoord[0],
    slice[slice.length - 1][1] - fromCoord[1]
  );
  if (dEnd < dStart) slice = [...slice].reverse();
  return clean([fromCoord, ...slice, toCoord]);
}

// --- Road edges from OSRM ---
async function fetchRoadGeometry(fromCoord, toCoord) {
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${fromCoord[0]},${fromCoord[1]};${toCoord[0]},${toCoord[1]}` +
    `?overview=full&geometries=geojson`;
  const res = await fetch(url, {
    headers: { "User-Agent": "AquaGrid/1.0 (flood rescue demo geometry bake)" },
  });
  if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
  const json = await res.json();
  const coords = json.routes?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) throw new Error("OSRM empty geometry");
  return coords;
}

const edgeGeometry = {};
let roadCount = 0;
let boatCount = 0;
for (const edge of edges) {
  const fromCoord = nodes.get(edge.from);
  const toCoord = nodes.get(edge.to);
  const isBoat = edge.mode === "water" || (edge.mode === "both" && edge.floodThresholdM >= 99);
  if (isBoat) {
    const slice = riverSliceGeometry(fromCoord, toCoord);
    const sliceKm = turf.length(turf.lineString(slice), { units: "kilometers" });
    const straightKm = turf.distance(fromCoord, toCoord, { units: "kilometers" });
    // Short ghat/access links: a full centerline slice between two far
    // projections would loop tens of km; keep the direct access spur.
    edgeGeometry[edge.id] =
      straightKm < 6 && sliceKm > 2.2 * straightKm
        ? [fromCoord, toCoord]
        : simplify(slice, 0.0003);
    boatCount += 1;
    console.log(`${edge.id} boat slice ${edgeGeometry[edge.id].length} pts`);
    continue;
  }
  try {
    const raw = await fetchRoadGeometry(fromCoord, toCoord);
    const straightKm = turf.distance(fromCoord, toCoord, { units: "kilometers" });
    const routeKm = turf.length(turf.lineString(raw), { units: "kilometers" });
    if (straightKm > 0.2 && routeKm / straightKm > 3.5) {
      throw new Error(`route ratio ${(routeKm / straightKm).toFixed(2)}x too large`);
    }
    edgeGeometry[edge.id] = simplify([fromCoord, ...raw, toCoord], 0.0003);
    // Guarantee exact endpoints after simplification.
    edgeGeometry[edge.id][0] = fromCoord;
    edgeGeometry[edge.id][edgeGeometry[edge.id].length - 1] = toCoord;
    roadCount += 1;
    console.log(`${edge.id} road ${edgeGeometry[edge.id].length} pts ${routeKm.toFixed(2)}km`);
  } catch (err) {
    console.warn(`${edge.id} OSRM failed (${err.message}); using sampled Surma centerline curve`);
    // Sample the real centerline every ~4 km between node projections:
    // a curved floodplain channel without the full meander loop length.
    const a = turf.nearestPointOnLine(riverLine, turf.point(fromCoord), { units: "kilometers" });
    const b = turf.nearestPointOnLine(riverLine, turf.point(toCoord), { units: "kilometers" });
    const step = a.properties.location <= b.properties.location ? 6 : -6;
    const pts = [fromCoord];
    for (
      let d = a.properties.location;
      step > 0 ? d <= b.properties.location : d >= b.properties.location;
      d += step
    ) {
      pts.push(turf.along(riverLine, d, { units: "kilometers" }).geometry.coordinates);
    }
    pts.push(toCoord);
    edgeGeometry[edge.id] = clean(pts);
  }
  await sleep(400);
}

// --- Buffered flood stages hugging the centerline ---
const FLOOD_RADII_KM = [0.35, 0.8, 1.6, 2.6, 3.8, 5.2];
const floodPolygons = FLOOD_RADII_KM.map((radiusKm, i) => {
  const buffered = turf.buffer(riverLine, radiusKm, { units: "kilometers", steps: 10 });
  const geom = buffered.geometry;
  const rings = geom.type === "Polygon" ? geom.coordinates : geom.coordinates.flat();
  // Keep the largest outer ring only (single calm corridor polygon).
  const outer = rings.sort((a, b) => b.length - a.length)[0];
  const simplified = simplify(outer, 0.0005);
  if (simplified[0][0] !== simplified[simplified.length - 1][0] ||
      simplified[0][1] !== simplified[simplified.length - 1][1]) {
    simplified.push(simplified[0]);
  }
  console.log(`flood-stage-${i + 1} buffer ${radiusKm}km ring ${simplified.length} pts`);
  return simplified;
});

const date = new Date().toISOString().slice(0, 10);
const fmt = (coords) => JSON.stringify(coords);
const out = `/*
  GENERATED by scripts/fetch-corridor-geometry.mjs on ${date} — do not hand-edit.
  Real geometry: Surma River centerline + flood buffers from OpenStreetMap
  (Overpass, ODbL © OpenStreetMap contributors); road polylines from OSRM
  driving routes over OpenStreetMap data. Baked locally so the app renders
  curved roads/river/flood zones fully offline.
*/

export const SURMA_RIVER_CENTERLINE: [number, number][] = ${fmt(centerline)};

export const EDGE_GEOMETRY: Record<string, [number, number][]> = {
${Object.entries(edgeGeometry)
  .map(([id, coords]) => `  "${id}": ${fmt(coords)},`)
  .join("\n")}
};

/** Buffered flood rings (stage 1..6), radii km: ${FLOOD_RADII_KM.join(", ")} */
export const FLOOD_BUFFER_RINGS: [number, number][][] = [
${floodPolygons.map((ring) => `  ${fmt(ring)},`).join("\n")}
];

export const FLOOD_BUFFER_RADII_KM = ${JSON.stringify(FLOOD_RADII_KM)};
`;
writeFileSync(new URL("../lib/corridor-geometry.generated.ts", import.meta.url), out);
const kb = (Buffer.byteLength(out) / 1024).toFixed(1);
const edgePts = Object.values(edgeGeometry).reduce((n, c) => n + c.length, 0);
console.log(
  `Done: ${roadCount} road + ${boatCount} boat edges, ${edgePts} edge vertices, ` +
    `centerline ${centerline.length} vertices, generated file ${kb} KB`
);
