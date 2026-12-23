"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Database,
  Droplets,
  QrCode,
  Radio,
  RotateCcw,
  ShieldAlert,
  Waves,
} from "lucide-react";
import RiverChart from "@/components/RiverChart";
import type { CameraPreset } from "@/components/CommandMap";
import type { RiverForecastResponse, SosAlert, StorageMode } from "@/lib/types";

const CommandMap = dynamic(() => import("@/components/CommandMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#050A12]">
      <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
        <span className="h-2 w-2 rounded-full bg-[#22D3EE] animate-pulse" />
        Initializing 3D Surma corridor map…
      </div>
    </div>
  ),
});

const CAMERA_OPTIONS: { id: CameraPreset; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "sylhet", label: "Sylhet" },
  { id: "chhatak", label: "Chhatak" },
  { id: "sunamganj", label: "Sunamganj" },
];

type FloodStageBadge = {
  label: "NORMAL" | "WATCH" | "WARNING" | "SEVERE";
  classes: string;
};

function getFloodStageBadge(levelM: number): FloodStageBadge {
  if (levelM >= 2.1) {
    return {
      label: "SEVERE",
      classes: "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444]",
    };
  }
  if (levelM >= 1.3) {
    return {
      label: "WARNING",
      classes: "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]",
    };
  }
  if (levelM >= 0.7) {
    return {
      label: "WATCH",
      classes: "border-[#22D3EE]/35 bg-[#22D3EE]/12 text-[#22D3EE]",
    };
  }
  return {
    label: "NORMAL",
    classes: "border-[#10B981]/35 bg-[#10B981]/12 text-[#10B981]",
  };
}

function priorityBadgeClasses(priority: SosAlert["priority"], status: SosAlert["status"]): string {
  if (status === "RESCUED") {
    return "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]";
  }
  if (priority === "CRITICAL") {
    return "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444]";
  }
  if (priority === "HIGH") {
    return "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]";
  }
  return "border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]";
}

export default function DashboardPage() {
  const [alerts, setAlerts] = useState<SosAlert[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [floodData, setFloodData] = useState<RiverForecastResponse | null>(null);
  const [floodLoading, setFloodLoading] = useState(true);
  const [floodError, setFloodError] = useState<string | null>(null);

  const [floodLevelM, setFloodLevelM] = useState(1.2);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("overview");
  const [cameraPresetSeq, setCameraPresetSeq] = useState(0);
  const [focusCoord, setFocusCoord] = useState<[number, number] | null>(null);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(true);

  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const fetchAlerts = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/sos", {
        cache: "no-store",
        signal,
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        alerts?: SosAlert[];
        storageMode?: StorageMode;
      };
      if (Array.isArray(json.alerts)) {
        setAlerts(json.alerts);
      }
      if (json.storageMode === "mongodb" || json.storageMode === "memory") {
        setStorageMode(json.storageMode);
      }
    } catch {
      // ignore transient abort/network errors during polling
    }
  }, []);

  // 2-second polling paused when tab is hidden
  useEffect(() => {
    const controller = new AbortController();
    void fetchAlerts(controller.signal);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchAlerts();
      }
    }, 2000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchAlerts();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchAlerts]);

  // Fetch Surma River discharge forecast once on mount
  useEffect(() => {
    const controller = new AbortController();
    async function loadFlood() {
      setFloodLoading(true);
      setFloodError(null);
      try {
        const res = await fetch("/api/flood", { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as RiverForecastResponse;
        setFloodData(json);
      } catch (err) {
        if (controller.signal.aborted) return;
        setFloodError(err instanceof Error ? err.message : "Forecast unavailable");
      } finally {
        if (!controller.signal.aborted) {
          setFloodLoading(false);
        }
      }
    }
    void loadFlood();
    return () => controller.abort();
  }, []);

  const counts = useMemo(() => {
    let critical = 0;
    let open = 0;
    let rescued = 0;
    for (const a of alerts) {
      if (a.status === "RESCUED") {
        rescued += 1;
      } else {
        open += 1;
        if (a.priority === "CRITICAL") critical += 1;
      }
    }
    return { critical, open, rescued };
  }, [alerts]);

  const selectedAlert = useMemo(
    () => alerts.find((a) => a._id === selectedAlertId) ?? null,
    [alerts, selectedAlertId]
  );

  const stageBadge = getFloodStageBadge(floodLevelM);
  const sliderPct = Math.round((floodLevelM / 3.5) * 100);

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraPresetSeq((n) => n + 1);
  }, []);

  const handleSelectAlert = useCallback((alert: SosAlert) => {
    setSelectedAlertId(alert._id);
    setFocusCoord(alert.location.coordinates);
    setRailOpen(true);
  }, []);

  const handleResetDemo = useCallback(async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      if (!res.ok) {
        showNotice("Reset failed — try again");
        return;
      }
      const json = (await res.json()) as {
        alerts?: SosAlert[];
        storageMode?: StorageMode;
        seededCount?: number;
      };
      if (Array.isArray(json.alerts)) {
        setAlerts(json.alerts);
      } else {
        await fetchAlerts();
      }
      if (json.storageMode === "mongodb" || json.storageMode === "memory") {
        setStorageMode(json.storageMode);
      }
      setSelectedAlertId(null);
      setFocusCoord(null);
      handleSelectPreset("overview");
      showNotice(`Demo reset (${json.seededCount ?? 6} alerts seeded)`);
    } catch {
      showNotice("Reset failed — network error");
    } finally {
      setResetting(false);
    }
  }, [resetting, fetchAlerts, handleSelectPreset, showNotice]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#050A12] text-[#F1F5F9]">
      {/* Slim Top Command Bar (h-11) */}
      <header className="z-30 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-400/15 bg-[#0A111D]/92 px-3 backdrop-blur-sm">
        {/* Left: Brand + storage mode + live counters */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-6 w-6 items-center justify-center rounded border border-[#22D3EE]/35 bg-[#22D3EE]/10">
              <Waves className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
            </div>
            <div className="leading-none">
              <div className="text-sm font-semibold tracking-tight text-[#F1F5F9]">
                AquaGrid
              </div>
              <div className="text-[9px] font-mono uppercase tracking-[0.12em] text-slate-400">
                Surma Basin
              </div>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-400/15 shrink-0" />

          {/* Storage mode pill */}
          <div className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B]/80 px-2 py-0.5 text-[10px] font-mono text-slate-300 shrink-0">
            <Database className="h-3 w-3 text-[#22D3EE]" strokeWidth={1.75} />
            <span>
              {storageMode === "mongodb"
                ? "MongoDB"
                : storageMode === "memory"
                  ? "Memory"
                  : "Syncing"}
            </span>
          </div>

          {/* Live counts */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded border border-[#EF4444]/30 bg-[#EF4444]/10 px-2 py-0.5 text-[10px] font-mono tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
              <span className="text-slate-400 uppercase tracking-wider">Crit</span>
              <span className="font-semibold text-[#EF4444]">{counts.critical}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B]/70 px-2 py-0.5 text-[10px] font-mono tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
              <span className="text-slate-400 uppercase tracking-wider">Open</span>
              <span className="font-semibold text-[#F1F5F9]">{counts.open}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded border border-[#10B981]/25 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-mono tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              <span className="text-slate-400 uppercase tracking-wider">Rescued</span>
              <span className="font-semibold text-[#10B981]">{counts.rescued}</span>
            </div>
          </div>
        </div>

        {/* Center: Camera preset pills */}
        <nav
          aria-label="Camera presets"
          className="flex items-center gap-1 rounded border border-slate-400/15 bg-[#050A12]/70 p-0.5 shrink-0"
        >
          {CAMERA_OPTIONS.map((opt) => {
            const active = cameraPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectPreset(opt.id)}
                className={`rounded px-2 py-1 text-[10px] font-medium tracking-wide transition-colors ${
                  active
                    ? "bg-[#101A2B] text-[#22D3EE] border border-[#22D3EE]/35"
                    : "text-slate-400 hover:text-[#F1F5F9] border border-transparent"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => showNotice("QR SOS modal connects in Phase 4")}
            className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B]/70 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-[#22D3EE]/35 hover:text-[#F1F5F9] transition-colors"
            title="Citizen QR SOS link (Phase 4)"
          >
            <QrCode className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
            <span className="hidden xl:inline">QR SOS</span>
          </button>

          <button
            type="button"
            onClick={() => showNotice("Aerial AI drawer connects in Phase 5")}
            className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B]/70 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-[#22D3EE]/35 hover:text-[#F1F5F9] transition-colors"
            title="Aerial AI Scanner (Phase 5)"
          >
            <Camera className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
            <span className="hidden xl:inline">Aerial AI</span>
          </button>

          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B] px-2.5 py-1 text-[10px] font-medium text-slate-200 hover:border-[#F59E0B]/40 hover:text-[#F59E0B] disabled:opacity-50 transition-colors"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            <span>Reset Demo</span>
          </button>
        </div>
      </header>

      {/* Main full-bleed map area */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <CommandMap
          alerts={alerts}
          floodLevelM={floodLevelM}
          cameraPreset={cameraPreset}
          cameraPresetSeq={cameraPresetSeq}
          focusCoord={focusCoord}
          selectedAlertId={selectedAlertId}
          onSelectAlert={handleSelectAlert}
          activeDispatch={null}
          legendOffsetPx={railOpen ? 292 : 12}
        />

        {/* Collapsible slim left rail (w-[280px]) */}
        <aside
          className={`absolute top-0 left-0 z-20 flex h-full transition-transform duration-200 ${
            railOpen ? "translate-x-0" : "-translate-x-[280px]"
          }`}
        >
          <div className="flex h-full w-[280px] flex-col border-r border-slate-400/15 bg-[#0A111D]/92 backdrop-blur-sm">
            {/* River Discharge Chart */}
            <div className="shrink-0 border-b border-slate-400/10">
              <RiverChart
                data={floodData}
                loading={floodLoading}
                error={floodError}
              />
            </div>

            {/* Dispatch Panel slot (Phase 3 drops right in here) */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-400/10 shrink-0">
              <div className="flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" strokeWidth={1.75} />
                <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                  SOS Queue
                </span>
              </div>
              <div className="inline-flex items-center gap-1 text-[9px] font-mono text-slate-400 tabular-nums">
                <Radio className="h-3 w-3 text-[#10B981]" strokeWidth={1.75} />
                <span>2s live · {alerts.length}</span>
              </div>
            </div>

            <div className="aquagrid-scroll flex-1 min-h-0 overflow-y-auto divide-y divide-slate-400/10">
              {selectedAlert && (
                <div className="bg-[#101A2B] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider ${priorityBadgeClasses(
                        selectedAlert.priority,
                        selectedAlert.status
                      )}`}
                    >
                      {selectedAlert.status === "RESCUED" ? "RESCUED" : selectedAlert.priority}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      Score {selectedAlert.urgencyScore}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-[#F1F5F9]">
                    {selectedAlert.name}
                    <span className="ml-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      ({selectedAlert.headcount}p)
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-300 font-[family-name:var(--font-hind-siliguri)]">
                    {selectedAlert.message}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[9px] font-mono text-slate-500">
                    <span className="truncate">{selectedAlert.areaLabel}</span>
                    <span className="shrink-0 text-[#22D3EE]">Dispatch: Phase 3</span>
                  </div>
                </div>
              )}

              {alerts.length === 0 ? (
                <div className="px-3 py-6 text-center text-[11px] text-slate-500">
                  No SOS alerts active.
                </div>
              ) : (
                alerts.map((alert) => {
                  const isSelected = alert._id === selectedAlertId;
                  return (
                    <button
                      key={alert._id}
                      type="button"
                      onClick={() => handleSelectAlert(alert)}
                      className={`w-full text-left px-3 py-2 transition-colors ${
                        isSelected
                          ? "bg-[#101A2B]"
                          : "hover:bg-[#101A2B]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              alert.status === "RESCUED"
                                ? "bg-[#10B981]"
                                : alert.priority === "CRITICAL"
                                  ? "bg-[#EF4444]"
                                  : alert.priority === "HIGH"
                                    ? "bg-[#F59E0B]"
                                    : "bg-[#10B981]"
                            }`}
                          />
                          <span className="text-xs font-medium text-[#F1F5F9] truncate">
                            {alert.name}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                          {alert.headcount}p · {alert.urgencyScore}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400 truncate">
                          {alert.areaLabel}
                        </span>
                        <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500 shrink-0">
                          {alert.status}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Compact footer note inside rail */}
            <div className="shrink-0 border-t border-slate-400/10 px-3 py-1.5 flex items-center justify-between text-[9px] font-mono text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Crosshair className="h-3 w-3" strokeWidth={1.75} />
                Click pillar to inspect
              </span>
              <span>DispatchSlot v1</span>
            </div>
          </div>

          {/* Collapse/Expand Handle */}
          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            aria-label={railOpen ? "Collapse side panel" : "Expand side panel"}
            className="mt-3 h-7 w-5 flex items-center justify-center rounded-r border border-l-0 border-slate-400/15 bg-[#0A111D]/92 text-slate-400 hover:text-[#22D3EE] backdrop-blur-sm transition-colors"
          >
            {railOpen ? (
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
        </aside>

        {/* Subtle inline status toast (no alert()/confirm()) */}
        {notice && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded border border-[#22D3EE]/30 bg-[#0A111D]/94 px-3 py-1.5 text-[11px] font-mono text-[#F1F5F9] backdrop-blur-sm">
            {notice}
          </div>
        )}

        {/* Compact floating bottom Flood Water Level Slider bar */}
        <div
          className={`absolute bottom-3 z-20 transition-all duration-200 ${
            railOpen
              ? "left-[296px] right-4 flex justify-center"
              : "left-4 right-4 flex justify-center"
          }`}
        >
          <div className="pointer-events-auto flex w-full max-w-[470px] items-center gap-3 rounded-md border border-slate-400/15 bg-[#0A111D]/92 px-3 py-2 backdrop-blur-sm">
            <div className="flex items-center gap-1.5 shrink-0">
              <Droplets className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
              <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                Flood Level
              </span>
            </div>

            <div className="flex-1 min-w-[120px]">
              <input
                type="range"
                min={0}
                max={3.5}
                step={0.1}
                value={floodLevelM}
                onChange={(e) => setFloodLevelM(parseFloat(e.target.value))}
                aria-label="Flood water level in meters"
                className="flood-slider w-full"
                style={{
                  background: `linear-gradient(to right, #22D3EE 0%, #22D3EE ${sliderPct}%, rgba(148,163,184,0.22) ${sliderPct}%, rgba(148,163,184,0.22) 100%)`,
                }}
              />
            </div>

            <span className="w-11 text-right font-mono text-xs font-semibold text-[#F1F5F9] tabular-nums shrink-0">
              {floodLevelM.toFixed(1)}m
            </span>

            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-mono font-semibold uppercase tracking-wider shrink-0 ${stageBadge.classes}`}
            >
              {stageBadge.label}
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
