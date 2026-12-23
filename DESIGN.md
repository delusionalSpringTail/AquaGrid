
design.md file
# AquaGrid — DESIGN.md (Tactical Command-Center Spec)

## 1. Visual Identity
Aesthetic: **Calm, high-precision emergency operations console** (think aerospace / flood-control room, NOT crypto dashboard or generic SaaS).
- **Canvas / Base:** `#050A12` (deep oceanic obsidian, matches dark map tiles seamlessly)
- **Panel Surface:** `#0A111D` at `90–94%` opacity (`bg-[#0A111D]/92`)
- **Elevated Item:** `#101A2B` (active/selected row only)
- **Hairline Borders:** `1px solid rgba(148, 163, 184, 0.14)` (`border-slate-400/15`) — NO thick neon borders around panels.
- **Blur Performance Rule (Intel HD 620):** Use `backdrop-blur-sm` MAX (never `backdrop-blur-xl` / `2xl` over the WebGL map).

## 2. Strict Semantic Color Discipline
Reserve bright colors ONLY for real operational meaning:
- **Telemetry / Water / Active Route / Info:** Cyan `#22D3EE`
- **CRITICAL / Submerged Road / SOS Trigger:** Signal Red `#EF4444`
- **HIGH Priority / Warning / Rerouted Detour:** Amber `#F59E0B`
- **Safe / Depot / Rescued / Outbound Shelter Path:** Emerald `#10B981`
- **Neutral Text:** Primary `#F1F5F9`, Secondary `#94A3B8`, Muted labels `#64748B`
- **BANNED:** Purple, violet, pink, indigo-to-fuchsia gradients, rainbow badges, decorative glowing box-shadows everywhere. Glow ONLY on the `CRITICAL` SOS button, `Dispatch Rescue` primary CTA, and active map beacons.

## 3. Typography (Loaded in `app/layout.tsx` via `next/font/google`)
- **UI Sans:** `Inter` or `Space_Grotesk` (headings/brand wordmark crisp & tight `tracking-tight`)
- **Numeric / Telemetry:** `JetBrains_Mono` with **`tabular-nums`** on ALL numbers (water level `m`, coordinates, headcount, distance `km`, ETA `min`, counts, clock) so live 2s polling never causes jitter.
- **Bangla Support:** `Hind_Siliguri` chained into the font stack (`subsets: ["bengali", "latin"]`, **`weight: ["400", "500", "600", "700"]`** — required because it is a static font). Use `Hind Siliguri` for Bangla/mixed SOS messages and chips; keep all numbers/metrics on `JetBrains_Mono`.
- **Hierarchy:** Uppercase micro-labels (`text-[10px] tracking-[0.12em] uppercase text-slate-400`) above crisp `text-xs`/`text-sm` data values.

## 4. Layout & Geometry (`1366×768` Primary Target)
- Sharp tactical corners: `rounded-md` / `rounded-lg` on panels, `rounded` on pills/buttons (NO bubbly `rounded-3xl` cards).
- **Avoid card-soup:** Separate list items with subtle bottom hairlines (`divide-y divide-slate-400/10`) instead of wrapping every alert inside 3 nested bordered boxes.
- **Map Dominance:** ≥65% of the viewport shows unobstructed 3D map. Keep top bar `h-11`, side rail `w-[280px]`, bottom water slider bar floating & compact.
- **Icons:** Strictly `lucide-react` (`strokeWidth={1.75}`, `w-3.5 h-3.5` / `w-4 h-4`). NO emoji icons inside dashboard buttons, headers, or alert badges.

## 5. Mobile `/sos` Design
- Daylight-readable high contrast dark UI, `min-h-[44px]` touch targets on every button/chip.
- One unmissable tactile circular/pill **`SEND SOS`** button in Signal Red (`#EF4444`), clear visual confirmation state, zero clutter.

## 6. Anti-Slop Checklist
- Every panel must align cleanly to consistent `8px`/`12px` spacing.
- Empty/loading states must use subtle skeleton bars or concise muted text (no giant blank gaps, no browser `alert()`/`confirm()`).
- Crisp custom thin dark scrollbars (`4px–6px` wide) inside side rails only.

