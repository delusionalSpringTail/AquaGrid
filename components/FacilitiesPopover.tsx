"use client";

import { useEffect } from "react";
import { Ship, Truck, X } from "lucide-react";
import type { FacilitiesState } from "@/lib/types";

export type FacilityPatch =
  | { type: "shelter"; id: string; action: "set_full" | "set_open" }
  | { type: "depot"; id: string; action: "adjust_boats" | "adjust_trucks"; value: number };

function shelterState(capacity: number, occupied: number, reserved: number) {
  const available = Math.max(0, capacity - occupied - reserved);
  if (available === 0) return { label: "Full", color: "#EF5350", available };
  if (capacity > 0 && available / capacity <= 0.2)
    return { label: "Near full", color: "#F59E0B", available };
  return { label: "Open", color: "#38BDF8", available };
}

export default function FacilitiesPopover({
  facilities,
  onPatch,
  onClose,
}: {
  facilities: FacilitiesState | null;
  onPatch: (patch: FacilityPatch) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="aquagrid-scroll max-h-[calc(100vh-140px)] w-[min(310px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-[var(--hairline)] bg-[var(--bg-surface)]/95 p-3.5 shadow-2xl backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium">Fleet &amp; Shelters</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close fleet and shelters"
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {!facilities ? (
        <p className="mt-3 text-[12px] text-[var(--text-muted)]">Loading facilities…</p>
      ) : (
        <>
          <p className="mt-3 text-[11px] font-medium text-[var(--text-muted)]">Shelters</p>
          <div className="mt-1.5 space-y-2.5">
            {facilities.shelters.map((s) => {
              const state = shelterState(s.capacity, s.occupied, s.reserved);
              const pct = Math.min(100, ((s.occupied + s.reserved) / s.capacity) * 100);
              return (
                <div key={s.id}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px]">{s.shortName}</span>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                      {s.occupied}
                      {s.reserved > 0 ? ` (+${s.reserved})` : ""} / {s.capacity} beds
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: state.color }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: state.color }}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: state.color }} />
                      {state.label}
                      <span className="tabular-nums text-[var(--text-muted)]">· {state.available} open</span>
                    </span>
                    <span className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => onPatch({ type: "shelter", id: s.id, action: "set_full" })}
                        className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Fill
                      </button>
                      <button
                        type="button"
                        onClick={() => onPatch({ type: "shelter", id: s.id, action: "set_open" })}
                        className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Open
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-[11px] font-medium text-[var(--text-muted)]">Depots</p>
          <div className="mt-1.5 space-y-2">
            {facilities.depots.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2">
                <span className="truncate text-[12.5px]">{d.shortName}</span>
                <span className="flex shrink-0 items-center gap-2.5 text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Ship className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {d.boatsAvailable}/{d.boatsTotal}
                    <button type="button" aria-label="Remove boat" onClick={() => onPatch({ type: "depot", id: d.id, action: "adjust_boats", value: -1 })} className="rounded bg-[var(--bg-elevated)] px-1">−</button>
                    <button type="button" aria-label="Add boat" onClick={() => onPatch({ type: "depot", id: d.id, action: "adjust_boats", value: 1 })} className="rounded bg-[var(--bg-elevated)] px-1">+</button>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {d.trucksAvailable}/{d.trucksTotal}
                    <button type="button" aria-label="Remove truck" onClick={() => onPatch({ type: "depot", id: d.id, action: "adjust_trucks", value: -1 })} className="rounded bg-[var(--bg-elevated)] px-1">−</button>
                    <button type="button" aria-label="Add truck" onClick={() => onPatch({ type: "depot", id: d.id, action: "adjust_trucks", value: 1 })} className="rounded bg-[var(--bg-elevated)] px-1">+</button>
                  </span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
