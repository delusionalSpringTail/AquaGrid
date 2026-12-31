import { NextResponse } from "next/server";
import { getFallbackRiverForecast } from "@/lib/corridor-data";
import type { RiverForecastResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

// GloFAS v4 snaps to a 0.05° (~5 km) grid, so raw city-center coordinates land
// on minor tributary/haor cells (Sylhet 3 m³/s, Sunamganj 1 m³/s — inverted).
// These coordinates are the verified main Surma channel grid cells, found by
// grid-searching ±0.10° around each city on 2026-12-31 and selecting the
// dominant channel cell on the Surma stem (discharge grows downstream:
// Sylhet ~62 → Chhatak ~124 → Sunamganj ~134 m³/s). The API returns these
// same snapped coordinates: Sylhet 24.975/91.775, Sunamganj 25.075/91.425.
const SYLHET_RIVER_CELL = { latitude: 24.975, longitude: 91.775 };
const SUNAMGANJ_RIVER_CELL = { latitude: 25.075, longitude: 91.425 };

// A single boundary coordinate can snap to a neighbouring tributary cell
// depending on which Open-Meteo backend answers (observed live 2026-12-31:
// Sylhet returned 2 m³/s from Vercel, 62 m³/s elsewhere, same coordinates).
// So query the 3x3 grid around each verified channel cell and select the
// dominant channel series (highest mean discharge) per city at runtime.
function gridAround(cell: { latitude: number; longitude: number }) {
  const points: { latitude: number; longitude: number }[] = [];
  for (const dLat of [-0.05, 0, 0.05]) {
    for (const dLng of [-0.05, 0, 0.05]) {
      points.push({
        latitude: Number((cell.latitude + dLat).toFixed(4)),
        longitude: Number((cell.longitude + dLng).toFixed(4)),
      });
    }
  }
  return points;
}

const SYLHET_GRID = gridAround(SYLHET_RIVER_CELL);
const SUNAMGANJ_GRID = gridAround(SUNAMGANJ_RIVER_CELL);
const ALL_GRID_POINTS = [...SYLHET_GRID, ...SUNAMGANJ_GRID];

const OPEN_METEO_FLOOD_URL =
  `https://flood-api.open-meteo.com/v1/flood?latitude=${ALL_GRID_POINTS.map((pt) => pt.latitude).join(",")}` +
  `&longitude=${ALL_GRID_POINTS.map((pt) => pt.longitude).join(",")}` +
  "&daily=river_discharge&forecast_days=30&timezone=GMT";

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const FETCH_TIMEOUT_MS = 5000;

declare global {
  var __aquagridFloodCache:
    | { data: RiverForecastResponse; expiresAt: number }
    | undefined;
}

interface OpenMeteoLocationPayload {
  daily?: {
    time?: string[];
    river_discharge?: (number | null)[];
  };
}

function buildFallbackResponse(): RiverForecastResponse {
  const rows = getFallbackRiverForecast();
  const sylhet = rows.map((r) => ({ date: r.date, discharge: r.sylhetDischarge }));
  const sunamganj = rows.map((r) => ({ date: r.date, discharge: r.sunamganjDischarge }));
  const peakDischarge = Math.max(
    ...sylhet.map((p) => p.discharge),
    ...sunamganj.map((p) => p.discharge),
    0
  );

  return {
    sylhet,
    sunamganj,
    peakDischarge,
    source: "fallback",
    fetchedAt: new Date().toISOString(),
  };
}

function normalizeSeries(payload?: OpenMeteoLocationPayload): { date: string; discharge: number }[] {
  const times = payload?.daily?.time;
  const values = payload?.daily?.river_discharge;
  if (!Array.isArray(times) || !Array.isArray(values) || times.length === 0) {
    return [];
  }

  const out: { date: string; discharge: number }[] = [];
  for (let i = 0; i < Math.min(times.length, values.length); i++) {
    const val = values[i];
    if (typeof val === "number" && Number.isFinite(val)) {
      out.push({
        date: times[i],
        discharge: Math.round(val),
      });
    }
  }
  return out;
}

export async function GET() {
  const cached = globalThis.__aquagridFloodCache;
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(OPEN_METEO_FLOOD_URL, {
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`Open-Meteo returned HTTP ${res.status}`);
    }

    const raw = (await res.json()) as OpenMeteoLocationPayload | OpenMeteoLocationPayload[];
    const locations = Array.isArray(raw) ? raw : [raw];
    const dominantSeries = (offset: number, count: number) => {
      let best: { date: string; discharge: number }[] = [];
      let bestMean = -1;
      for (let i = offset; i < offset + count; i++) {
        const series = normalizeSeries(locations[i]);
        if (series.length === 0) continue;
        const mean = series.reduce((sum, pt) => sum + pt.discharge, 0) / series.length;
        if (mean > bestMean) {
          bestMean = mean;
          best = series;
        }
      }
      return best;
    };
    const sylhet = dominantSeries(0, SYLHET_GRID.length);
    const sunamganj = dominantSeries(SYLHET_GRID.length, SUNAMGANJ_GRID.length);

    if (sylhet.length === 0 || sunamganj.length === 0) {
      throw new Error("Open-Meteo response missing daily river_discharge series");
    }

    const peakDischarge = Math.max(
      ...sylhet.map((p) => p.discharge),
      ...sunamganj.map((p) => p.discharge),
      0
    );

    const payload: RiverForecastResponse = {
      sylhet,
      sunamganj,
      peakDischarge,
      source: "live",
      fetchedAt: new Date().toISOString(),
    };

    globalThis.__aquagridFloodCache = {
      data: payload,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };

    return NextResponse.json(payload, {
      headers: {
        "x-aquagrid-flood-cells": `${SYLHET_RIVER_CELL.latitude},${SYLHET_RIVER_CELL.longitude};${SUNAMGANJ_RIVER_CELL.latitude},${SUNAMGANJ_RIVER_CELL.longitude}`,
      },
    });
  } catch (err) {
    console.warn(
      "[aquagrid] Open-Meteo Flood API unavailable, using static fallback:",
      err instanceof Error ? err.message : err
    );
    const fallback = buildFallbackResponse();
    globalThis.__aquagridFloodCache = {
      data: fallback,
      expiresAt: Date.now() + 5 * 60 * 1000, // retry live sooner after fallback
    };
    return NextResponse.json(fallback);
  } finally {
    clearTimeout(timeout);
  }
}
