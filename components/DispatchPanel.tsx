"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  MapPin,
  Phone,
  Radio,
  Route,
  Shield,
  Ship,
  Trash2,
  Truck,
  Users,
  Waves,
  X,
} from "lucide-react";
import type { PreferredDispatchMode } from "@/lib/routing";
import type { FacilitiesState, PriorityLevel, RescueDispatch, SosAlert } from "@/lib/types";

type FilterTab = "ALL" | PriorityLevel;

export interface DispatchPanelProps {
  alerts: SosAlert[];
  selectedAlertId: string | null;
  activeDispatch: RescueDispatch | null;
  onSelectAlert: (alert: SosAlert) => void;
}

export interface DispatchDetailCardProps {
  alert: SosAlert;
  activeDispatch: RescueDispatch | null;
  facilities?: FacilitiesState | null;
  preferredMode: PreferredDispatchMode;
  onChangeMode: (mode: PreferredDispatchMode) => void;
  onDispatch: (alertId: string, mode?: PreferredDispatchMode) => void;
  onMarkRescued: (alertId: string) => void;
  onDelete: (alertId: string) => void;
  onClose: () => void;
  onJumpToActiveDispatch?: (alertId: string) => void;
  dispatching: boolean;
  mutating: boolean;
}

const PRIORITY_COLOR: Record<PriorityLevel, string> = {
  CRITICAL: "#EF5350",
  HIGH: "#F59E0B",
  MONITOR: "#3DD68C",
};

function alertColor(alert: SosAlert): string {
  if (alert.status === "RESCUED") return "#3DD68C";
  return PRIORITY_COLOR[alert.priority];
}

function statusWord(alert: SosAlert, isActiveRoute: boolean): string {
  if (alert.status === "RESCUED") return "Rescued";
  if (isActiveRoute || alert.status === "DISPATCHED") return "Active";
  return "Open";
}

function shortHubName(name: string): string {
  return name
    .replace("MAG Osmani Medical College Hospital", "Osmani Medical")
    .replace("MC College High Ground Shelter", "MC College")
    .replace("Sylhet Railway Station Elevated Hub", "Sylhet Rail Hub")
    .replace("Sylhet South Surma Depot", "Sylhet Depot")
    .replace("Chhatak River Depot", "Chhatak Depot")
    .replace("Chhatak High School Shelter", "Chhatak Shelter")
    .replace("Sunamganj Sadar Depot", "Sunamganj Depot")
    .replace("Sunamganj Town Elevated Shelter", "Sunamganj Shelter");
}

function QueueIcon({ alert }: { alert: SosAlert }) {
  const color = alertColor(alert);
  const Icon =
    alert.status === "RESCUED"
      ? CheckCircle2
      : alert.priority === "CRITICAL"
        ? AlertTriangle
        : alert.priority === "HIGH"
          ? AlertCircle
          : Shield;
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
      style={{ backgroundColor: `${color}26`, color }}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
    </span>
  );
}

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "CRITICAL", label: "Crit" },
  { id: "HIGH", label: "High" },
  { id: "MONITOR", label: "Mon" },
];

export default function DispatchPanel({
  alerts,
  selectedAlertId,
  activeDispatch,
  onSelectAlert,
}: DispatchPanelProps) {
  const [filter, setFilter] = useState<FilterTab>("ALL");

  const counts = useMemo(() => {
    const out: Record<FilterTab, number> = {
      ALL: alerts.length,
      CRITICAL: 0,
      HIGH: 0,
      MONITOR: 0,
    };
    for (const a of alerts) {
      out[a.priority] += 1;
    }
    return out;
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    if (filter === "ALL") return alerts;
    return alerts.filter((a) => a.priority === filter);
  }, [alerts, filter]);

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {/* Quiet section header */}
      <div className="flex items-baseline justify-between px-3.5 pt-3 pb-2 shrink-0">
        <h2 className="text-[15px] font-normal tracking-tight text-[var(--text-primary)]">
          SOS Queue
        </h2>
        <span className="inline-flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#3DD68C]" />
          {alerts.length} live
        </span>
      </div>

      {/* Filter pills, same language as the navbar */}
      <div
        role="tablist"
        aria-label="Filter alerts by priority"
        className="flex gap-1.5 px-3 pb-2.5 shrink-0"
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`flex flex-1 items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[12px] font-medium tabular-nums transition-colors ${
                active
                  ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                  : "bg-[var(--bg-elevated)]/80 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>{tab.label}</span>
              <span className={active ? "opacity-60" : "text-[var(--text-muted)]"}>
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Calm 2-line alert cards; full detail lives in the right drawer */}
      <div className="aquagrid-scroll flex-1 min-h-0 space-y-2 overflow-y-auto px-3 pb-3">
        {filteredAlerts.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12px] text-[var(--text-muted)]">
            No {filter === "ALL" ? "" : filter.toLowerCase() + " "}alerts active.
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const isSelected = alert._id === selectedAlertId;
            const isActiveRoute = activeDispatch?.alertId === alert._id;
            const color = alertColor(alert);

            return (
              <button
                key={alert._id}
                type="button"
                onClick={() => onSelectAlert(alert)}
                className={`flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                  isSelected
                    ? "bg-[var(--bg-elevated)] ring-1 ring-[var(--accent-solid)]/30"
                    : "bg-[var(--bg-elevated)]/72 hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <QueueIcon alert={alert} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                    {alert.name}
                  </span>
                  <span className="block truncate text-[11.5px] leading-snug text-[var(--text-secondary)]">
                    {alert.areaLabel}
                  </span>
                </span>
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px]"
                  style={{ color }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                  {statusWord(alert, isActiveRoute)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

const MODE_OPTIONS: {
  id: PreferredDispatchMode;
  label: string;
  Icon: typeof Compass;
}[] = [
  { id: "AUTO", label: "Auto", Icon: Compass },
  { id: "ROAD", label: "Road", Icon: Truck },
  { id: "BOAT", label: "Boat", Icon: Ship },
];

/** Thin SVG ring gauge with a dotted radial needle, Image 5 style. */
function RingGauge({
  fraction,
  color,
  label,
  value,
  caption,
  captionColor,
}: {
  fraction: number;
  color: string;
  label: string;
  value: React.ReactNode;
  caption: string;
  captionColor: string;
}) {
  const size = 66;
  const stroke = 3.5;
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, fraction));
  const angle = -90 + clamped * 360;
  const rad = (angle * Math.PI) / 180;
  const cx = size / 2;
  const cy = size / 2;

  return (
    <div className="min-w-0">
      <div className="relative mx-auto" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth={stroke}
          />
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${clamped * c} ${c}`}
          />
        </svg>
        <svg width={size} height={size} className="absolute inset-0">
          <line
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(rad) * (r - 4)}
            y2={cy + Math.sin(rad) * (r - 4)}
            stroke="var(--text-muted)"
            strokeWidth={1}
            strokeDasharray="1.5 2.5"
          />
        </svg>
      </div>
      <div className="mt-1 text-center text-[11px] text-[var(--text-secondary)]">{label}</div>
      <div className="mt-1.5 rounded-2xl bg-[var(--bg-elevated)]/70 px-3 py-2">
        <div className="text-[17px] font-light leading-none tabular-nums text-[var(--text-primary)]">
          {value}
        </div>
        <div className="mt-1 inline-flex items-center gap-1.5 text-[11px]" style={{ color: captionColor }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: captionColor }} />
          {caption}
        </div>
      </div>
    </div>
  );
}

function MicroStat({
  Icon,
  value,
  label,
}: {
  Icon: typeof Users;
  value: React.ReactNode;
  label: string;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--bg-elevated)]/70 px-2.5 py-2">
      <div className="flex items-center gap-1 text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
        <span className="truncate">{value}</span>
      </div>
      <div className="mt-0.5 truncate text-[10.5px] text-[var(--text-muted)]">{label}</div>
    </div>
  );
}

export function DispatchDetailCard({
  alert,
  activeDispatch,
  facilities = null,
  preferredMode,
  onChangeMode,
  onDispatch,
  onMarkRescued,
  onDelete,
  onClose,
  onJumpToActiveDispatch,
  dispatching,
  mutating,
}: DispatchDetailCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isDispatchedHere = activeDispatch?.alertId === alert._id;
  const hasOtherActiveDispatch =
    Boolean(activeDispatch) && activeDispatch?.alertId !== alert._id;

  const isBoat = activeDispatch?.vehicleMode === "BOAT";
  const color = alertColor(alert);
  const isGemini = alert.aiSource === "gemini";
  const priorityWord =
    alert.status === "RESCUED"
      ? "Rescued"
      : alert.priority === "CRITICAL"
        ? "Critical"
        : alert.priority === "HIGH"
          ? "High"
          : "Monitor";

  // Second gauge: real water level once dispatched here, otherwise the
  // alert's real response stage (no invented percentage shown).
  const secondGauge =
    isDispatchedHere && activeDispatch
      ? {
          fraction: activeDispatch.floodLevelM / 3.5,
          color: "#38BDF8",
          label: "Water level",
          value: (
            <>
              {activeDispatch.floodLevelM.toFixed(1)}
              <span className="ml-1 text-[11px] text-[var(--text-muted)]">/ 3.5m</span>
            </>
          ),
          caption: activeDispatch.vehicleMode === "BOAT" ? "Boat mode" : "Road mode",
          captionColor: "#38BDF8",
        }
      : {
          fraction: alert.status === "RESCUED" ? 1 : alert.status === "DISPATCHED" ? 0.55 : 0.08,
          color: "#3DD68C",
          label: "Response status",
          value: statusWord(alert, isDispatchedHere),
          caption:
            alert.status === "RESCUED"
              ? "Rescued"
              : alert.status === "DISPATCHED"
                ? "Team dispatched"
                : "Awaiting dispatch",
          captionColor: "#3DD68C",
        };

  return (
    <section
      aria-label="Selected alert dispatch panel"
      className="aquagrid-scroll pointer-events-auto absolute top-3 right-3 z-20 flex w-[min(316px,calc(100vw-24px))] max-h-[calc(100vh-84px)] flex-col overflow-y-auto rounded-2xl bg-[var(--bg-surface)]/95 shadow-[0_18px_50px_rgba(0,0,0,0.35),inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm"
    >
      <div className="space-y-3 p-3.5">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-medium leading-snug tracking-tight text-[var(--text-primary)]">
              {alert.name}
            </h2>
            <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-[var(--text-secondary)]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" strokeWidth={1.75} />
              <span className="truncate">{alert.areaLabel}</span>
            </div>
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11.5px]" style={{ color }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
              {priorityWord} · {statusWord(alert, isDispatchedHere)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              onClose();
            }}
            aria-label="Close alert details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Ring gauges */}
        <div className="grid grid-cols-2 gap-3 px-1">
          <RingGauge
            fraction={alert.urgencyScore / 100}
            color={color}
            label="Urgency"
            value={
              <>
                {alert.urgencyScore}
                <span className="ml-1 text-[11px] text-[var(--text-muted)]">/100</span>
              </>
            }
            caption={`${priorityWord} risk`}
            captionColor={color}
          />
          <RingGauge {...secondGauge} />
        </div>

        {/* Full message + AI summary */}
        <div className="rounded-2xl bg-[var(--bg-elevated)]/70 p-3">
          <p className="text-[12.5px] leading-[1.45] text-[var(--text-primary)] font-[family-name:var(--font-hind-siliguri)]">
            {alert.message}
          </p>
          <p className="mt-1.5 text-[11.5px] leading-[1.4] text-[var(--text-secondary)]">
            {alert.summary}
          </p>
          {alert.needs.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {alert.needs.map((need) => (
                <span
                  key={need}
                  className="rounded-full bg-[var(--bg-canvas)]/60 px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                >
                  {need}
                </span>
              ))}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
            <span>
              {alert.location.coordinates[1].toFixed(4)}°N,{" "}
              {alert.location.coordinates[0].toFixed(4)}°E
            </span>
            {alert.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3 w-3" strokeWidth={1.75} />
                {alert.phone}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              {isGemini ? (
                <Cpu className="h-3 w-3" strokeWidth={1.75} />
              ) : (
                <Cpu className="h-3 w-3" strokeWidth={1.75} />
              )}
              {isGemini ? "Gemini" : "Rule"}
            </span>
          </div>
        </div>

        {/* 3-up micro stats: real telemetry or real alert facts */}
        {isDispatchedHere && activeDispatch ? (
          <div className="grid grid-cols-3 gap-2">
            <MicroStat Icon={Route} value={`${activeDispatch.distanceKm.toFixed(1)} km`} label="Distance" />
            <MicroStat Icon={Clock} value={`${activeDispatch.etaMinutes} min`} label="ETA" />
            <MicroStat Icon={Waves} value={`${activeDispatch.floodLevelM.toFixed(1)} m`} label="Water" />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <MicroStat Icon={Users} value={alert.headcount} label="People" />
            <MicroStat Icon={Activity} value={alert.urgencyScore} label="Score" />
            <MicroStat Icon={Radio} value={isGemini ? "Gemini" : "Rule"} label="Source" />
          </div>
        )}

        {/* Routing mode */}
        <div>
          <div className="flex items-baseline justify-between px-0.5">
            <span className="text-[12px] text-[var(--text-secondary)]">Routing mode</span>
            <span className="text-[11px] text-[var(--text-muted)]">A* Flood-Aware</span>
          </div>
          <div role="group" aria-label="Dispatch vehicle mode" className="mt-2 flex gap-1.5">
            {MODE_OPTIONS.map(({ id, label, Icon }) => {
              const active = preferredMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeMode(id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[12px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                      : "bg-[var(--bg-elevated)]/80 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <button
          type="button"
          onClick={() => onDispatch(alert._id, preferredMode)}
          disabled={dispatching}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] text-[13px] font-medium text-[var(--accent-solid-ink)] transition-opacity hover:opacity-90 disabled:opacity-55"
        >
          <Route className={`h-4 w-4 ${dispatching ? "animate-pulse" : ""}`} strokeWidth={1.75} />
          <span>
            {dispatching
              ? "Computing A* Route…"
              : isDispatchedHere
                ? "Recalculate Route"
                : "Dispatch Rescue"}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onMarkRescued(alert._id)}
            disabled={mutating || alert.status === "RESCUED"}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#3DD68C]/12 px-2 py-2 text-[12px] font-medium text-[#3DD68C] transition-colors hover:bg-[#3DD68C]/20 disabled:opacity-40"
          >
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>{alert.status === "RESCUED" ? "Rescued" : "Mark Rescued"}</span>
          </button>

          {confirmDelete ? (
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(alert._id);
              }}
              disabled={mutating}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#EF5350]/20 px-2 py-2 text-[12px] font-semibold text-[#EF5350] transition-colors hover:bg-[#EF5350]/30 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Confirm</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={mutating}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#EF5350]/10 px-2 py-2 text-[12px] font-medium text-[#EF5350] transition-colors hover:bg-[#EF5350]/20 disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Delete</span>
            </button>
          )}
        </div>

        {/* Active dispatch route card */}
        {isDispatchedHere && activeDispatch && (
          <div className="space-y-2.5 rounded-2xl bg-[var(--bg-elevated)]/75 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-[var(--text-secondary)]">Active dispatch</span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
                style={{
                  color: isBoat ? "#38BDF8" : "#F59E0B",
                  backgroundColor: isBoat ? "#38BDF81f" : "#F59E0B1f",
                }}
              >
                {isBoat ? (
                  <Ship className="h-3 w-3" strokeWidth={1.75} />
                ) : (
                  <Truck className="h-3 w-3" strokeWidth={1.75} />
                )}
                {isBoat ? "Boat" : "Road"}
              </span>
            </div>


            {(() => {
              const depotF = facilities?.depots.find((d) => d.id === activeDispatch.depotId);
              const shelterF = facilities?.shelters.find((sh) => sh.id === activeDispatch.shelterId);
              const bedsUsed = shelterF ? shelterF.occupied + shelterF.reserved : 0;
              const bedsPct = shelterF ? Math.min(100, (bedsUsed / shelterF.capacity) * 100) : 0;
              const bedsColor = !shelterF ? "#38BDF8" : bedsUsed >= shelterF.capacity ? "#EF5350" : bedsPct >= 80 ? "#F59E0B" : "#38BDF8";
              return (
                <div className="space-y-1.5 text-[11.5px] tabular-nums text-[var(--text-secondary)]">
                  {depotF && (
                    <p>
                      {depotF.shortName} · {isBoat ? `${depotF.boatsAvailable} boats left` : `${depotF.trucksAvailable} trucks left`}
                    </p>
                  )}
                  {shelterF && (
                    <div>
                      <p>{shelterF.shortName} · {bedsUsed} / {shelterF.capacity} beds</p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                        <div className="h-full rounded-full" style={{ width: `${bedsPct}%`, backgroundColor: bedsColor }} />
                      </div>
                    </div>
                  )}
                  {activeDispatch.shelterRerouted && (
                    <p className="rounded-xl bg-[#F59E0B]/10 px-2.5 py-2 text-[#F59E0B]">
                      {activeDispatch.routeReason ?? "Rerouted to open shelter with available beds"}
                    </p>
                  )}
                  {(activeDispatch.allSheltersFull || activeDispatch.fleetExhausted) && (
                    <p className="rounded-xl bg-[#EF5350]/12 px-2.5 py-2 text-[#EF5350]">
                      {activeDispatch.allSheltersFull
                        ? "All shelters at full capacity — overflow coordination required"
                        : "No vehicles available at any depot — fleet exhausted"}
                    </p>
                  )}
                </div>
              );
            })()}

            {isBoat
              ? (activeDispatch.rerouted || activeDispatch.routeReason) && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#38BDF8]/12 px-2.5 py-2 text-[11.5px] leading-snug text-[#38BDF8]">
                    <Ship className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <div className="font-medium">
                        {activeDispatch.rerouted && activeDispatch.floodedSegmentsAvoided > 0 ? (
                          <>
                            Boat mode —{" "}
                            <span className="tabular-nums">
                              {activeDispatch.floodedSegmentsAvoided}
                            </span>{" "}
                            flooded road{activeDispatch.floodedSegmentsAvoided === 1 ? "" : "s"}{" "}
                            impassable
                          </>
                        ) : (
                          activeDispatch.routeReason ?? "Surma River boat dispatch active"
                        )}
                      </div>
                      {activeDispatch.rerouted &&
                        activeDispatch.floodedSegmentsAvoided > 0 &&
                        activeDispatch.routeReason && (
                          <div className="mt-0.5 text-[10.5px] opacity-80">
                            {activeDispatch.routeReason}
                          </div>
                        )}
                    </div>
                  </div>
                )
              : activeDispatch.rerouted && (
                  <div className="flex items-start gap-2 rounded-xl bg-[#F59E0B]/12 px-2.5 py-2 text-[11.5px] leading-snug text-[#F59E0B]">
                    <AlertTriangle className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="font-medium">
                      {activeDispatch.routeReason ?? (
                        <>
                          Rerouted — avoided{" "}
                          <span className="tabular-nums">
                            {activeDispatch.floodedSegmentsAvoided}
                          </span>{" "}
                          flooded road{activeDispatch.floodedSegmentsAvoided === 1 ? "" : "s"}
                        </>
                      )}
                    </span>
                  </div>
                )}

            {/* Depot -> Alert -> Shelter flow */}
            <div className="space-y-1.5 text-[12px]">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <span className="h-2 w-2 shrink-0 rounded-full border-2 border-[#3DD68C]" />
                <span className="truncate font-medium">{shortHubName(activeDispatch.depotName)}</span>
              </div>
              <div className="flex items-center gap-2 pl-0.5 text-[var(--text-secondary)]">
                <ArrowRight className="h-3 w-3 shrink-0 text-[#38BDF8]" strokeWidth={1.75} />
                <span className="truncate">SOS: {alert.areaLabel}</span>
              </div>
              <div className="flex items-center gap-2 pl-0.5 text-[#3DD68C]">
                <ArrowRight className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span className="truncate font-medium">{shortHubName(activeDispatch.shelterName)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Shortcut if another alert owns the active route */}
        {hasOtherActiveDispatch && activeDispatch && onJumpToActiveDispatch && (
          <button
            type="button"
            onClick={() => onJumpToActiveDispatch(activeDispatch.alertId)}
            className="flex w-full items-center justify-between gap-2 rounded-xl bg-[#38BDF8]/10 px-3 py-2 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <span className="truncate tabular-nums">
              Active {activeDispatch.vehicleMode === "BOAT" ? "Boat" : "Road"} ·{" "}
              {activeDispatch.etaMinutes}m ETA
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" strokeWidth={1.75} />
          </button>
        )}
      </div>
    </section>
  );
}
