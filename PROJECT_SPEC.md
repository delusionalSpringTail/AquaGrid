# AquaGrid — PROJECT_SPEC.md

## 1. Mission

AquaGrid is a real-time 3D flood disaster command center and citizen SOS dispatch web app for the **Sylhet – Chhatak – Sunamganj (Surma River Basin)** corridor in Bangladesh. Built for the **RE Innovation Summit 2026** (Domain 8: AI & Smart Technologies).

## 2. Hard Stack & Constraints

- **Framework:** Next.js (App Router, `cacheComponents: false`), TypeScript, Tailwind CSS v4 (no `src/` directory, alias `@/*`).
- **Map:** `maplibre-gl` + `@deck.gl/core`, `@deck.gl/layers`, `@deck.gl/maplibre` (v9.4).
  - Basemap style (no API key): `https://tiles.openfreemap.org/styles/dark`
  - **Intel HD 620 GPU rules:**
    - Initialize MapLibre with `antialias: false`, `pixelRatio: 1` (if supported by types), `pitch: 50`, `maxPitch: 62`, flat Mercator (NO MapLibre 3D terrain).
    - Use `MapLibreOverlay({ interleaved: false, useDevicePixels: false })` (adjust only if TypeScript requires `1` instead of `false`).
    - Memoize static GeoJSON/arrays; update dynamic layers using `updateTriggers`. Toggle layer `visible` instead of recreating layers.
- **Database:** Native `mongodb` Node.js driver ONLY (NO Mongoose, NO Atlas Data API).
  - Cache `MongoClient` promise on `globalThis` in `lib/mongodb.ts`. Connect lazily inside route handlers only.
  - DB name: `process.env.MONGODB_DB || "aquagrid"`.
  - Collections: `sos_alerts`, `rescue_dispatches`.
  - Graceful fallback: if `MONGODB_URI` is missing or unreachable, fall back to an in-memory store (`globalThis.__aquagridMem`) and include `"storageMode": "memory" | "mongodb"` in API JSON so the app NEVER crashes.
- **Live Sync:** 2-second polling (`GET /api/sos` with `cache: "no-store"`). Pause polling when `document.visibilityState !== "visible"`. Clean up timers on unmount.
- **AI SDK:** `@google/genai` with `process.env.GEMINI_API_KEY` (server-side ONLY).
  - Model: `"gemini-4-hydrogen"` via `ai.models.generateContent`.
  - **CRITICAL:** Do NOT pass `thinkingBudget` (returns HTTP 400 on Gemini 4). Omit `thinkingConfig`.
  - Use `config: { responseMimeType: "application/json", responseSchema: ... }`.
  - Wrap every Gemini call in an 8-second timeout `try/catch` with automatic deterministic rule-based fallback (`aiSource: "gemini" | "fallback"`).
- **Routing:** `@turf/turf` + weighted A* pathfinding over a curated Sylhet–Chhatak–Sunamganj corridor road/waterway graph.
- **External Flood Data:** `https://flood-api.open-meteo.com/v1/flood?latitude=24.8992,25.0309&longitude=91.8685,91.4038&daily=river_discharge&forecast_days=30&timezone=GMT` with static fallback dataset if offline/failed.
- **Video Asset:** `/public/demo/flood.mp4`. Never stream external videos. Never run continuous frame-by-frame ML loops on the browser CPU; analyze a single captured frame on button click via `/api/analyze-frame`.
- **Target Viewport:** Optimize command dashboard (`/`) for **1366x768** first — zero overflow scroll, compact dark-mode HUD (`bg-slate-950`, cyan/emerald/amber/red tactical accents), map dominates ≥65% of screen. Optimize `/sos` for **mobile (360–430px)**.

## 3. Verified Corridor Coordinates (`[lng, lat]`)

- **Map Default Center:** `[91.635, 24.975]`, zoom `9.7`
- **Sylhet City Center:** `[91.8685, 24.8992]`
- **MAG Osmani Medical College Hospital (Sylhet):** `[91.85324, 24.90037]`
- **Keane Bridge / Surma Crossing (Sylhet):** `[91.86764, 24.88804]`
- **Sylhet Railway Station (South Surma):** `[91.86913, 24.8812]`
- **MC College Campus (Tilagarh High Ground, Sylhet):** `[91.90194, 24.89833]`
- **Chhatak Town (Surma Corridor, Sunamganj):** `[91.66183, 25.03375]`
- **Chhatak Bazar Station (Sunamganj):** `[91.6566, 25.02872]`
- **Sunamganj District HQ / Town:** `[91.4038, 25.0309]`
- **Sunamganj Sadar Zone:** `[91.400, 25.067]`

_Note: Seeded synthetic shelters/depots/road nodes placed around these anchors must be clearly realistic corridor hubs along the Surma River between Sylhet, Chhatak, and Sunamganj._

## 4. Target File Tree

```text
AquaGrid/
├── PROJECT_SPEC.md
├── next.config.ts
├── public/demo/flood.mp4
├── lib/
│   ├── types.ts             # Shared TS interfaces & GeoJSON types
│   ├── mongodb.ts           # Cached native MongoClient + memory fallback helper
│   ├── corridor-data.ts     # Verified anchors, shelters, depots, flood zones, road graph, river fallback
│   ├── triage.ts            # Gemini + Bangla/Banglish/English rule-based SOS triage
│   └── routing.ts           # @turf/turf flood-avoidance A* pathfinder (road vs boat)
├── app/
│   ├── globals.css
│   ├── layout.tsx
│   ├── page.tsx             # 1366x768 3D Command Center
│   ├── sos/page.tsx         # Mobile Citizen SOS App (offline queue + GPS + Bangla/EN)
│   └── api/
│       ├── seed/route.ts          # POST: reset/seed demo SOS alerts (idempotent)
│       ├── sos/route.ts           # GET: list alerts | POST: create + AI triage
│       ├── sos/[id]/route.ts      # PATCH: update status | DELETE: remove
│       ├── dispatch/route.ts      # POST: compute A* route & save dispatch | GET: list
│       ├── flood/route.ts         # GET: proxy Open-Meteo Flood API w/ cached fallback
│       └── analyze-frame/route.ts # POST: Gemini Vision frame analysis w/ fallback
└── components/
    ├── CommandMap.tsx       # MapLibre + deck.gl overlay (dynamically imported, ssr: false)
    ├── RiverChart.tsx       # Recharts compact Surma River discharge chart
    ├── DispatchPanel.tsx    # Alert queue, priority badges, A* Dispatch controls
    ├── AerialScanner.tsx    # flood.mp4 + fallback canvas + Analyze Frame + Pin to Map
    └── QrSosModal.tsx       # Live QR code modal pointing to /sos
```

## 5. Core Data Contracts (`lib/types.ts`)

- `PriorityLevel`: `"CRITICAL" | "HIGH" | "MONITOR"`
- `AlertStatus`: `"OPEN" | "DISPATCHED" | "RESCUED"`
- `VehicleMode`: `"ROAD" | "BOAT"`
- `SosAlert`:
  - `_id: string`
  - `name: string` (default `"Anonymous Citizen"`)
  - `phone?: string`
  - `message: string`
  - `headcount: number`
  - `location: { type: "Point"; coordinates: [number, number] }` (`[lng, lat]`)
  - `areaLabel: string`
  - `priority: PriorityLevel`
  - `urgencyScore: number` (1–100)
  - `needs: string[]` (e.g. `["medical", "boat", "water"]`)
  - `summary: string` (concise English dispatch summary)
  - `aiSource: "gemini" | "fallback"`
  - `source: "citizen" | "aerial" | "seed"`
  - `status: AlertStatus`
  - `createdAt: string` (ISO string)
- `RescueDispatch`:
  - `_id: string`
  - `alertId: string`
  - `depotId: string`
  - `depotName: string`
  - `shelterId: string`
  - `shelterName: string`
  - `vehicleMode: VehicleMode`
  - `floodLevelM: number`
  - `rerouted: boolean`
  - `floodedSegmentsAvoided: number`
  - `distanceKm: number`
  - `etaMinutes: number`
  - `inboundRoute: [number, number][]` (depot → SOS)
  - `outboundRoute: [number, number][]` (SOS → nearest dry shelter)
  - `createdAt: string`
- `FrameDetection`:
  - `id: string`
  - `label: "person" | "boat" | "rooftop_group" | "flooded_road" | "vehicle"`
  - `confidence: number` (0–1)
  - `count: number`
  - `box: [number, number, number, number]` (normalized `[ymin, xmin, ymax, xmax]` in `0..1000`)

## 6. Agent Efficiency Rules (MANDATORY)

- NEVER read `node_modules/`, `package-lock.json`, `.next/`, or `public/demo/flood.mp4`.
- Do NOT install extra npm packages unless explicitly requested.
- Write clean, minimal, strict TypeScript. No mock TODO stubs.
- Never run `npm run dev` in a loop; validate your phase cleanly with `npx tsc --noEmit`.
