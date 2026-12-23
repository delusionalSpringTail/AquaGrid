"use client";

import { useMemo, useState } from "react";
import {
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
  ShieldAlert,
  Ship,
  Sparkles,
  Trash2,
  Truck,
  Users,
  X,
} from "lucide-react";
import type { PreferredDispatchMode } from "@/lib/routing";
import type { PriorityLevel, RescueDispatch, SosAlert } from "@/lib/types";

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

function priorityDotClass(alert: SosAlert): string {
  if (alert.status === "RESCUED") return "bg-[#10B981]";
  if (alert.priority === "CRITICAL") return "bg-[#EF4444]";
  if (alert.priority === "HIGH") return "bg-[#F59E0B]";
  return "bg-[#10B981]";
}

function priorityBadgeClasses(priority: PriorityLevel, status: SosAlert["status"]): string {
  if (status === "RESCUED") {
    return "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]";
  }
  if (priority === "CRITICAL") {
    return "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444]";
  }
  if (priority === "HIGH") {
    return "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]";
  }
  return "border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]";
}

function statusBadgeClasses(status: SosAlert["status"]): string {
  if (status === "DISPATCHED") {
    return "border-[#22D3EE]/35 bg-[#22D3EE]/12 text-[#22D3EE]";
  }
  if (status === "RESCUED") {
    return "border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]";
  }
  return "border-slate-400/20 bg-slate-400/10 text-slate-300";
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

function AiSourceBadge({ source }: { source: SosAlert["aiSource"] }) {
  const isGemini = source === "gemini";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-[1px] text-[9px] font-mono uppercase tracking-wider shrink-0 ${
        isGemini
          ? "border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]"
          : "border-slate-400/20 bg-slate-400/5 text-slate-400"
      }`}
    >
      {isGemini ? (
        <Sparkles className="h-2.5 w-2.5" strokeWidth={1.75} />
      ) : (
        <Cpu className="h-2.5 w-2.5" strokeWidth={1.75} />
      )}
      {isGemini ? "Gemini" : "Rule"}
    </span>
  );
}

const FILTER_TABS: { id: FilterTab; label: string; activeClass: string }[] = [
  { id: "ALL", label: "ALL", activeClass: "border-[#22D3EE] text-[#F1F5F9] bg-[#101A2B]" },
  { id: "CRITICAL", label: "CRIT", activeClass: "border-[#EF4444] text-[#EF4444] bg-[#EF4444]/10" },
  { id: "HIGH", label: "HIGH", activeClass: "border-[#F59E0B] text-[#F59E0B] bg-[#F59E0B]/10" },
  { id: "MONITOR", label: "MON", activeClass: "border-[#10B981] text-[#10B981] bg-[#10B981]/10" },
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
      {/* Compact Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-400/10 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444] shrink-0" strokeWidth={1.75} />
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400 truncate">
            SOS Queue
          </span>
        </div>
        <div className="inline-flex items-center gap-1 text-[9px] font-mono text-slate-400 tabular-nums shrink-0">
          <Radio className="h-3 w-3 text-[#10B981]" strokeWidth={1.75} />
          <span>2s live · {alerts.length}</span>
        </div>
      </div>

      {/* Priority Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter alerts by priority"
        className="grid grid-cols-4 border-b border-slate-400/10 shrink-0"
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
              className={`flex items-center justify-center gap-1 py-1.5 text-[9px] font-mono font-semibold tracking-wider border-b-2 transition-colors ${
                active
                  ? tab.activeClass
                  : "border-transparent text-slate-500 hover:text-slate-300 hover:bg-[#101A2B]/40"
              }`}
            >
              <span>{tab.label}</span>
              <span className="tabular-nums opacity-80">{counts[tab.id]}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Alert List (hairline divide-y, zero box soup) */}
      <div className="aquagrid-scroll flex-1 min-h-0 overflow-y-auto divide-y divide-slate-400/10">
        {filteredAlerts.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-slate-500">
            No {filter === "ALL" ? "" : filter.toLowerCase() + " "}alerts active.
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const isSelected = alert._id === selectedAlertId;
            const isActiveRoute = activeDispatch?.alertId === alert._id;

            return (
              <button
                key={alert._id}
                type="button"
                onClick={() => onSelectAlert(alert)}
                className={`relative w-full text-left px-3 py-2.5 transition-colors ${
                  isSelected
                    ? "bg-[#101A2B]"
                    : "hover:bg-[#101A2B]/55"
                }`}
              >
                {isSelected && (
                  <span
                    className={`absolute left-0 top-0 bottom-0 w-[2px] ${
                      alert.status === "RESCUED"
                        ? "bg-[#10B981]"
                        : alert.priority === "CRITICAL"
                          ? "bg-[#EF4444]"
                          : alert.priority === "HIGH"
                            ? "bg-[#F59E0B]"
                            : "bg-[#10B981]"
                    }`}
                  />
                )}

                {/* Row 1: Priority dot + Name + Headcount / Score */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${priorityDotClass(alert)}`}
                    />
                    <span className="text-[11px] font-medium text-[#F1F5F9] truncate">
                      {alert.name}
                    </span>
                    {isActiveRoute && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#22D3EE] shrink-0"
                        title="Active dispatch route"
                      />
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                    <span className="inline-flex items-center gap-0.5 text-slate-300">
                      <Users className="h-2.5 w-2.5 text-slate-500" strokeWidth={1.75} />
                      {alert.headcount}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>{alert.urgencyScore}</span>
                  </div>
                </div>

                {/* Row 2: Original Bangla/English message snippet */}
                <p className="mt-1 text-[11px] leading-[1.35] text-slate-200 font-[family-name:var(--font-hind-siliguri)] line-clamp-2">
                  {alert.message}
                </p>

                {/* Row 3: Concise English AI summary */}
                <p className="mt-1 text-[10px] leading-[1.3] text-slate-400 line-clamp-2">
                  {alert.summary}
                </p>

                {/* Row 4: Area label + AI source badge + status badge (needs chips live in detail drawer) */}
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-[9px] text-slate-500 truncate min-w-0">
                    {alert.areaLabel}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <AiSourceBadge source={alert.aiSource} />
                    <span
                      className={`rounded border px-1 py-[1px] text-[8px] font-mono font-semibold uppercase tracking-wider ${statusBadgeClasses(
                        alert.status
                      )}`}
                    >
                      {alert.status}
                    </span>
                  </div>
                </div>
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
  { id: "AUTO", label: "AUTO", Icon: Compass },
  { id: "ROAD", label: "ROAD", Icon: Truck },
  { id: "BOAT", label: "BOAT", Icon: Ship },
];

export function DispatchDetailCard({
  alert,
  activeDispatch,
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

  return (
    <section
      aria-label="Selected alert dispatch panel"
      className="aquagrid-scroll pointer-events-auto absolute top-3 right-12 z-20 flex w-[276px] max-h-[calc(100%-74px)] flex-col overflow-y-auto rounded-md border border-slate-400/15 bg-[#0A111D]/92 backdrop-blur-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-400/10 px-3 py-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`rounded border px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider shrink-0 ${priorityBadgeClasses(
              alert.priority,
              alert.status
            )}`}
          >
            {alert.status === "RESCUED" ? "RESCUED" : alert.priority}
          </span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
            Score {alert.urgencyScore}
          </span>
          <AiSourceBadge source={alert.aiSource} />
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmDelete(false);
            onClose();
          }}
          aria-label="Close alert details"
          className="rounded p-0.5 text-slate-500 hover:bg-[#101A2B] hover:text-slate-200 transition-colors shrink-0"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Alert Body */}
      <div className="px-3 py-2.5 space-y-2 border-b border-slate-400/10">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[#F1F5F9] truncate">
              {alert.name}
            </h2>
            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
              <MapPin className="h-3 w-3 text-[#22D3EE] shrink-0" strokeWidth={1.75} />
              <span className="truncate">{alert.areaLabel}</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#F1F5F9] tabular-nums">
              <Users className="h-3 w-3 text-slate-400" strokeWidth={1.75} />
              {alert.headcount}
            </div>
            <div className="mt-0.5">
              <span
                className={`inline-block rounded border px-1 py-[1px] text-[8px] font-mono font-semibold uppercase tracking-wider ${statusBadgeClasses(
                  alert.status
                )}`}
              >
                {alert.status}
              </span>
            </div>
          </div>
        </div>

        {/* Bangla / English Original Message */}
        <p className="text-[11px] leading-[1.4] text-[#F1F5F9] font-[family-name:var(--font-hind-siliguri)]">
          {alert.message}
        </p>

        {/* AI Summary */}
        <p className="text-[10px] leading-[1.35] text-slate-400">
          {alert.summary}
        </p>

        {/* Needs Chips + Phone/Coords */}
        <div className="flex flex-wrap items-center gap-1">
          {alert.needs.map((need) => (
            <span
              key={need}
              className="rounded border border-slate-400/15 bg-[#101A2B]/80 px-1.5 py-[1px] text-[9px] text-slate-300"
            >
              {need}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-slate-500 tabular-nums pt-0.5">
          <span>
            {alert.location.coordinates[1].toFixed(4)}°N,{" "}
            {alert.location.coordinates[0].toFixed(4)}°E
          </span>
          {alert.phone && (
            <span className="inline-flex items-center gap-1 text-slate-400 truncate">
              <Phone className="h-2.5 w-2.5" strokeWidth={1.75} />
              {alert.phone}
            </span>
          )}
        </div>
      </div>

      {/* Dispatch Controls */}
      <div className="px-3 py-2.5 space-y-2 border-b border-slate-400/10">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-slate-400">
            Routing Mode
          </span>
          <span className="text-[9px] font-mono text-slate-500">
            A* Flood-Aware
          </span>
        </div>

        {/* Mode Toggle: AUTO / ROAD / BOAT */}
        <div
          role="group"
          aria-label="Dispatch vehicle mode"
          className="grid grid-cols-3 gap-1 rounded bg-[#050A12]/80 p-0.5 border border-slate-400/15"
        >
          {MODE_OPTIONS.map(({ id, label, Icon }) => {
            const active = preferredMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeMode(id)}
                className={`flex items-center justify-center gap-1 rounded py-1 text-[10px] font-mono font-semibold tracking-wider transition-colors ${
                  active
                    ? id === "BOAT"
                      ? "bg-[#22D3EE]/15 text-[#22D3EE] border border-[#22D3EE]/40"
                      : id === "ROAD"
                        ? "bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/40"
                        : "bg-[#101A2B] text-[#F1F5F9] border border-slate-400/30"
                    : "border border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                <Icon className="h-3 w-3" strokeWidth={1.75} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Primary Glowing Dispatch CTA */}
        <button
          type="button"
          onClick={() => onDispatch(alert._id, preferredMode)}
          disabled={dispatching}
          className="flex w-full items-center justify-center gap-1.5 rounded border border-[#22D3EE]/60 bg-[#22D3EE]/18 px-3 py-2 text-[11px] font-semibold tracking-wide text-[#F1F5F9] shadow-[0_0_16px_rgba(34,211,238,0.25)] hover:bg-[#22D3EE]/28 hover:border-[#22D3EE] disabled:opacity-55 transition-colors"
        >
          <Route className={`h-3.5 w-3.5 text-[#22D3EE] ${dispatching ? "animate-pulse" : ""}`} strokeWidth={1.75} />
          <span>
            {dispatching
              ? "Computing A* Route…"
              : isDispatchedHere
                ? "Recalculate Route"
                : "Dispatch Rescue"}
          </span>
        </button>

        {/* Secondary Actions: Mark Rescued + Delete */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onMarkRescued(alert._id)}
            disabled={mutating || alert.status === "RESCUED"}
            className="flex items-center justify-center gap-1 rounded border border-[#10B981]/35 bg-[#10B981]/10 px-2 py-1.5 text-[10px] font-medium text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-40 transition-colors"
          >
            <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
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
              className="flex items-center justify-center gap-1 rounded border border-[#EF4444] bg-[#EF4444]/20 px-2 py-1.5 text-[10px] font-semibold text-[#EF4444] hover:bg-[#EF4444]/30 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
              <span>Confirm</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={mutating}
              className="flex items-center justify-center gap-1 rounded border border-[#EF4444]/30 bg-[#EF4444]/8 px-2 py-1.5 text-[10px] font-medium text-[#EF4444] hover:bg-[#EF4444]/16 disabled:opacity-45 transition-colors"
            >
              <Trash2 className="h-3 w-3" strokeWidth={1.75} />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Dispatch Telemetry Card */}
      {isDispatchedHere && activeDispatch && (
        <div className="px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-medium uppercase tracking-[0.12em] text-slate-400">
              Active Dispatch
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider ${
                isBoat
                  ? "border-[#38BDF8]/45 bg-[#38BDF8]/15 text-[#38BDF8]"
                  : "border-[#F59E0B]/40 bg-[#F59E0B]/12 text-[#F59E0B]"
              }`}
            >
              {isBoat ? (
                <Ship className="h-2.5 w-2.5" strokeWidth={1.75} />
              ) : (
                <Truck className="h-2.5 w-2.5" strokeWidth={1.75} />
              )}
              {activeDispatch.vehicleMode}
            </span>
          </div>

          {/* Boat-mode or Road Reroute Status Banner */}
          {isBoat ? (
            (activeDispatch.rerouted || activeDispatch.routeReason) && (
              <div className="flex items-start gap-1.5 rounded border border-[#38BDF8]/40 bg-[#38BDF8]/12 px-2 py-1.5 text-[10px] text-[#38BDF8]">
                <Ship className="h-3.5 w-3.5 shrink-0 mt-[1px]" strokeWidth={1.75} />
                <div className="leading-snug min-w-0">
                  <div className="font-medium">
                    {activeDispatch.rerouted && activeDispatch.floodedSegmentsAvoided > 0 ? (
                      <>
                        BOAT MODE —{" "}
                        <span className="font-mono font-semibold tabular-nums">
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
                      <div className="text-[9px] text-[#38BDF8]/80 mt-0.5">
                        {activeDispatch.routeReason}
                      </div>
                    )}
                </div>
              </div>
            )
          ) : (
            activeDispatch.rerouted && (
              <div className="flex items-start gap-1.5 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-2 py-1.5 text-[10px] text-[#F59E0B]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px]" strokeWidth={1.75} />
                <span className="leading-snug font-medium">
                  {activeDispatch.routeReason ?? (
                    <>
                      REROUTED — Avoided{" "}
                      <span className="font-mono font-semibold tabular-nums">
                        {activeDispatch.floodedSegmentsAvoided}
                      </span>{" "}
                      flooded road{activeDispatch.floodedSegmentsAvoided === 1 ? "" : "s"}
                    </>
                  )}
                </span>
              </div>
            )
          )}

          {/* Depot -> Alert -> Shelter Chain */}
          <div className="rounded border border-slate-400/12 bg-[#050A12]/65 px-2 py-1.5 space-y-1 text-[10px]">
            <div className="flex items-center gap-1.5 text-slate-200 min-w-0">
              <span className="h-2 w-2 rounded-full border-[1.5px] border-[#10B981] bg-[#050A12] shrink-0" />
              <span className="truncate font-medium">
                {shortHubName(activeDispatch.depotName)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 pl-0.5 text-slate-400 min-w-0">
              <ArrowRight className="h-2.5 w-2.5 text-[#22D3EE] shrink-0" strokeWidth={1.75} />
              <span className="truncate">SOS: {alert.areaLabel}</span>
            </div>
            <div className="flex items-center gap-1.5 pl-0.5 text-[#10B981] min-w-0">
              <ArrowRight className="h-2.5 w-2.5 text-[#10B981] shrink-0" strokeWidth={1.75} />
              <span className="truncate font-medium">
                {shortHubName(activeDispatch.shelterName)}
              </span>
            </div>
          </div>

          {/* Numeric Telemetry: Distance + ETA + Flood Ref */}
          <div className="grid grid-cols-3 divide-x divide-slate-400/12 rounded border border-slate-400/12 bg-[#101A2B]/65">
            <div className="px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.1em] text-slate-500">
                Dist
              </div>
              <div className="font-mono text-xs font-semibold text-[#F1F5F9] tabular-nums">
                {activeDispatch.distanceKm.toFixed(1)}
                <span className="ml-0.5 text-[9px] font-normal text-slate-400">km</span>
              </div>
            </div>
            <div className="px-2 py-1.5">
              <div className="flex items-center gap-0.5 text-[8px] uppercase tracking-[0.1em] text-slate-500">
                <Clock className="h-2.5 w-2.5" strokeWidth={1.75} />
                ETA
              </div>
              <div className="font-mono text-xs font-semibold text-[#22D3EE] tabular-nums">
                {activeDispatch.etaMinutes}
                <span className="ml-0.5 text-[9px] font-normal text-slate-400">min</span>
              </div>
            </div>
            <div className="px-2 py-1.5">
              <div className="text-[8px] uppercase tracking-[0.1em] text-slate-500">
                Water
              </div>
              <div className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
                {activeDispatch.floodLevelM.toFixed(1)}
                <span className="ml-0.5 text-[9px] font-normal text-slate-400">m</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle shortcut if another alert currently owns the active route */}
      {hasOtherActiveDispatch && activeDispatch && onJumpToActiveDispatch && (
        <div className="px-3 py-2">
          <button
            type="button"
            onClick={() => onJumpToActiveDispatch(activeDispatch.alertId)}
            className="flex w-full items-center justify-between gap-2 rounded border border-[#22D3EE]/25 bg-[#22D3EE]/8 px-2 py-1.5 text-[10px] text-slate-300 hover:border-[#22D3EE]/45 hover:text-[#F1F5F9] transition-colors"
          >
            <span className="truncate font-mono">
              Active {activeDispatch.vehicleMode} · {activeDispatch.etaMinutes}m ETA
            </span>
            <ArrowRight className="h-3 w-3 text-[#22D3EE] shrink-0" strokeWidth={1.75} />
          </button>
        </div>
      )}
    </section>
  );
}
