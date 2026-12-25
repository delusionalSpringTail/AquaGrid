<div align="center">

# 🌊 AquaGrid

### Real-time flood disaster & rescue command center for the Surma River Basin

**Sylhet · Chhatak · Sunamganj, Bangladesh**

[![Live Demo](https://img.shields.io/badge/▶_Live_Demo-project--aquagrid.vercel.app-38BDF8?style=for-the-badge)](https://project-aquagrid.vercel.app/)
[![Next.js](https://img.shields.io/badge/Next.js-16-111518?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-111518?style=for-the-badge&logo=typescript&logoColor=38BDF8)](https://www.typescriptlang.org/)
[![Gemini](https://img.shields.io/badge/Gemini_AI-Vision_%2B_Triage-111518?style=for-the-badge&logo=googlegemini&logoColor=38BDF8)](https://ai.google.dev/)

<br/>

<img src="docs/dashboard.jpg" alt="AquaGrid command center — satellite view of the Surma corridor with live SOS beacons, flood extent, and rescue routing" width="100%" />

<sub>The command dashboard in satellite mode: live SOS beacons along the Surma corridor, calm-wash flood extent with dotted depth contours, and the flood-level simulator.</sub>

</div>

---

## The problem

When the Surma River floods, Sylhet, Chhatak, and Sunamganj can go underwater in hours. Rescue coordination still happens over scattered phone calls and guesswork: *Who is stranded? Where exactly? Which roads are already submerged? Should we send a boat or a vehicle?*

**AquaGrid answers all four on one screen** — and gives citizens a way to ask for help in their own language, even on a weak connection.

## What it does

### 🗺️ Command dashboard (`/`)
- **Live SOS queue** — every request triaged, scored, and ranked (Critical / High / Monitor), updating in real time
- **Matte Slate map + satellite toggle** — a calm, token-matched basemap with a luminous Surma river, or real Esri imagery one tap away
- **Calm-wash flood simulation** — drag the flood-level slider (0–3.5 m) and watch depth bands spread across the basin; submerged road segments turn amber, then red
- **Flood-aware routing** — weighted A\* over the corridor graph picks **ROAD or BOAT** automatically based on water depth, with animated route lines
- **Dispatch panel** — urgency ring gauges, needs, headcount, one-click *Dispatch Rescue*, *Mark Rescued*
- **River discharge chart** — 30-day Surma forecast for Sylhet & Sunamganj

### 📱 Citizen SOS (`/sos`)
- **Bangla / English**, with **voice input** (Web Speech API, `bn-BD` + `en-US`) — speak your emergency, no typing needed
- **GPS-only location** — real device coordinates with accuracy readout, no fake presets
- **Offline-first** — submissions queue locally and flush automatically when connectivity returns
- **QR onboarding** — scan the code on the dashboard, land straight on the SOS form

### 🤖 AI where it matters
- **Gemini triage** — every SOS message (Bangla, Roman Bangla, or English) is scored for urgency, needs, and priority, with a rule-based fallback that never blocks a rescue
- **Aerial AI Scanner** — analyze a drone frame or flood photo with Gemini Vision: people counted (including those lying flat on rooftops), submerged homes and floodwater boxed, severity and recommended action returned — then **pin the detection straight onto the command map** as a rescue target

## Demo flow (90 seconds)

1. Open the [live dashboard](https://project-aquagrid.vercel.app/) — 6 open SOS, 2 critical, beacons live on the corridor
2. Drag the **flood slider** up — depth bands spread, roads submerge, routes re-plan from road to boat
3. Click **Kamrul Hasan** (Lamagazi Crossing) → *Dispatch Rescue* → watch the route animate
4. Open the **Aerial Scanner**, upload a flood photo → Gemini boxes the stranded people → *Pin Detection to Map*
5. Scan the **QR code** with a phone → send an SOS in Bangla by voice → it appears on the dashboard, triaged, within seconds

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript |
| Styling | Tailwind CSS v4 · Outfit / JetBrains Mono / Hind Siliguri · dark + light themes |
| Map | MapLibre GL · deck.gl · OpenFreeMap tiles · Esri World Imagery |
| AI | Google Gemini (`@google/genai`) — SOS triage + aerial vision, with offline fallbacks |
| Data | MongoDB (native driver, in-memory fallback) · Open-Meteo flood API |
| Geo | Turf.js · custom weighted A\* flood-avoiding router |
| Charts / icons | Recharts · lucide-react |

## Architecture

```
Citizen phone ──QR──▶ /sos ──POST /api/sos──▶ Gemini triage ──▶ MongoDB
                                                              │
Command dashboard ◀── 2s polling ── /api/sos ◀────────────────┘
        │
        ├── MapLibre + deck.gl ── beacons · flood wash · routes
        ├── Aerial Scanner ──POST /api/analyze-frame──▶ Gemini Vision
        └── Dispatch ──POST /api/dispatch──▶ A* ROAD/BOAT routing
```

Everything degrades gracefully: no database → in-memory store; no Gemini key → rule-based triage and calibrated vision fallback; no network on the citizen's phone → offline queue. A rescue tool should never show a spinner when someone is on a rooftop.

## Getting started

```bash
git clone https://github.com/delusionalSpringTail/AquaGrid.git
cd AquaGrid
npm install
```

Create `.env` (all optional — the app runs without them, with fallbacks):

```env
GEMINI_API_KEY=your_key_here        # enables live AI triage + aerial vision
MONGODB_URI=your_connection_string  # enables persistent SOS storage
```

```bash
npm run dev     # http://localhost:3000
npm run build   # production build
```

## Design

AquaGrid uses a **matte charcoal design system** — borderless soft pills, generous breathing room, zero neon box-soup. The map, panels, and citizen app share one token palette across dark and light themes, so the whole product reads as a single calm instrument, even when the situation isn't.

---

<div align="center">

Built for the **RE Innovation Summit 2026** · Domain 8: AI & Smart Technologies

**Made by [friday](https://github.com/delusionalSpringTail)**

[▶ Live demo](https://project-aquagrid.vercel.app/) · [Report an issue](https://github.com/delusionalSpringTail/AquaGrid/issues)

</div>
