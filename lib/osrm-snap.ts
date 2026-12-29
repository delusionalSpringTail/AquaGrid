import { distance, length, lineString } from "@turf/turf";

/*
  Optional live OSRM snapping for short dynamic connector legs
  (off-highway citizen/aerial pin <-> nearest graph node), ROAD only.
  Flood-avoidance, shelter capacity, and fleet selection stay entirely
  in the baked A* engine; this only shapes the final connector curve.
  Any failure silently falls back to the straight local connector.
*/
const cache = new Map<string, [number, number][] | null>();
const MAX_CACHE = 200;

function key(a: [number, number], b: [number, number]): string {
  const r = (n: number) => n.toFixed(4);
  return `${r(a[0])},${r(a[1])};${r(b[0])},${r(b[1])}`;
}

export async function snapConnectorOsrm(
  from: [number, number],
  to: [number, number]
): Promise<[number, number][] | null> {
  const straightKm = distance(from, to, { units: "kilometers" });
  if (straightKm <= 0.08 || straightKm > 25) return null;

  const cacheKey = key(from, to);
  if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null;

  let result: [number, number][] | null = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "AquaGrid/1.0 (flood rescue dispatch)" },
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        routes?: { geometry?: { coordinates?: [number, number][] } }[];
      };
      const coords = json.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        const routeKm = length(lineString(coords), { units: "kilometers" });
        if (routeKm / straightKm < 3.5) {
          result = [from, ...coords, to].filter(
            (p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1]
          ) as [number, number][];
        }
      }
    }
  } catch {
    result = null; // offline / timeout / invalid: local fallback
  }

  if (cache.size >= MAX_CACHE) cache.clear();
  cache.set(cacheKey, result);
  return result;
}
