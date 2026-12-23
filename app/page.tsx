"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Camera,
  ChevronLeft,
  ChevronRight,
  Database,
  Droplets,
  QrCode,
  RefreshCw,
  RotateCcw,
  Waves,
} from "lucide-react";
import RiverChart from "@/components/RiverChart";
import DispatchPanel, { DispatchDetailCard } from "@/components/DispatchPanel";
import QrModal from "@/components/QrModal";
import AerialScanner from "@/components/AerialScanner";
import type { CameraPreset } from "@/components/CommandMap";
import type { PreferredDispatchMode } from "@/lib/routing";
import type {
  RescueDispatch,
  RiverForecastResponse,
  SosAlert,
  StorageMode,
} from "@/lib/types";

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
  const [activeDispatch, setActiveDispatch] = useState<RescueDispatch | null>(null);
  const [preferredMode, setPreferredMode] = useState<PreferredDispatchMode>("AUTO");
  const [dispatching, setDispatching] = useState(false);
  const [mutatingAlertId, setMutatingAlertId] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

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
    setScannerOpen(false);
  }, []);

  const handleAerialPinned = useCallback(
    (alert: SosAlert, mode?: StorageMode) => {
      setAlerts((prev) => {
        if (prev.some((a) => a._id === alert._id)) return prev;
        return [alert, ...prev];
      });
      if (mode === "mongodb" || mode === "memory") {
        setStorageMode(mode);
      }
      setSelectedAlertId(alert._id);
      setFocusCoord(alert.location.coordinates);
      setRailOpen(true);
      showNotice("Aerial detection pinned to map");
      void fetchAlerts();
    },
    [fetchAlerts, showNotice]
  );

  const handleJumpToAlertId = useCallback(
    (alertId: string) => {
      const target = alerts.find((a) => a._id === alertId);
      if (target) {
        handleSelectAlert(target);
      }
    },
    [alerts, handleSelectAlert]
  );

  const handleDispatch = useCallback(
    async (alertId: string, modeOverride?: PreferredDispatchMode) => {
      if (dispatching) return;
      const modeToUse = modeOverride ?? preferredMode;
      setDispatching(true);
      try {
        const res = await fetch("/api/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            alertId,
            floodLevelM,
            preferredMode: modeToUse,
          }),
        });
        const json = (await res.json()) as {
          dispatch?: RescueDispatch;
          alert?: SosAlert;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok || !json.dispatch) {
          showNotice(json.error ?? "Dispatch failed");
          return;
        }
        setActiveDispatch(json.dispatch);
        if (json.alert) {
          const updated = json.alert;
          setAlerts((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
        }
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        setSelectedAlertId(alertId);

        const d = json.dispatch;
        if (d.rerouted) {
          showNotice(
            `Rerouted (${d.vehicleMode}) — avoided ${d.floodedSegmentsAvoided} flooded road${
              d.floodedSegmentsAvoided === 1 ? "" : "s"
            }`
          );
        } else {
          showNotice(`${d.vehicleMode} dispatched · ETA ${d.etaMinutes} min`);
        }
      } catch {
        showNotice("Dispatch failed — network error");
      } finally {
        setDispatching(false);
      }
    },
    [dispatching, preferredMode, floodLevelM, showNotice]
  );

  const handleMarkRescued = useCallback(
    async (alertId: string) => {
      if (mutatingAlertId) return;
      setMutatingAlertId(alertId);
      try {
        const res = await fetch(`/api/sos/${encodeURIComponent(alertId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "RESCUED" }),
        });
        const json = (await res.json()) as {
          alert?: SosAlert;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok || !json.alert) {
          showNotice(json.error ?? "Status update failed");
          return;
        }
        const updated = json.alert;
        setAlerts((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        if (activeDispatch?.alertId === alertId) {
          setActiveDispatch(null);
        }
        showNotice(`Marked rescued — ${updated.name}`);
      } catch {
        showNotice("Update failed — network error");
      } finally {
        setMutatingAlertId(null);
      }
    },
    [mutatingAlertId, activeDispatch, showNotice]
  );

  const handleDeleteAlert = useCallback(
    async (alertId: string) => {
      if (mutatingAlertId) return;
      setMutatingAlertId(alertId);
      try {
        const res = await fetch(`/api/sos/${encodeURIComponent(alertId)}`, {
          method: "DELETE",
        });
        const json = (await res.json()) as {
          ok?: boolean;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok) {
          showNotice(json.error ?? "Delete failed");
          return;
        }
        setAlerts((prev) => prev.filter((a) => a._id !== alertId));
        if (selectedAlertId === alertId) {
          setSelectedAlertId(null);
        }
        if (activeDispatch?.alertId === alertId) {
          setActiveDispatch(null);
        }
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        showNotice("SOS alert removed");
      } catch {
        showNotice("Delete failed — network error");
      } finally {
        setMutatingAlertId(null);
      }
    },
    [mutatingAlertId, selectedAlertId, activeDispatch, showNotice]
  );

  const waterChangedForDispatch =
    Boolean(activeDispatch) &&
    Math.abs(floodLevelM - (activeDispatch?.floodLevelM ?? floodLevelM)) >= 0.05;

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
      setActiveDispatch(null);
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
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B]/70 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-[#22D3EE]/35 hover:text-[#F1F5F9] transition-colors"
            title="Open citizen QR SOS link"
          >
            <QrCode className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
            <span className="hidden xl:inline">QR SOS</span>
          </button>

          <button
            type="button"
            onClick={() => setScannerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
              scannerOpen
                ? "border-[#22D3EE]/50 bg-[#22D3EE]/15 text-[#22D3EE]"
                : "border-slate-400/15 bg-[#101A2B]/70 text-slate-300 hover:border-[#22D3EE]/35 hover:text-[#F1F5F9]"
            }`}
            title="Toggle Aerial AI Scanner"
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
          activeDispatch={activeDispatch}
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

            {/* Live Dispatch Queue (Phase 3) */}
            <DispatchPanel
              alerts={alerts}
              selectedAlertId={selectedAlertId}
              activeDispatch={activeDispatch}
              onSelectAlert={handleSelectAlert}
            />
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

        {/* Compact floating right Alert Inspector + Active Dispatch Telemetry Card */}
        {selectedAlert && !scannerOpen && (
          <DispatchDetailCard
            key={selectedAlert._id}
            alert={selectedAlert}
            activeDispatch={activeDispatch}
            preferredMode={preferredMode}
            onChangeMode={setPreferredMode}
            onDispatch={handleDispatch}
            onMarkRescued={handleMarkRescued}
            onDelete={handleDeleteAlert}
            onClose={() => setSelectedAlertId(null)}
            onJumpToActiveDispatch={handleJumpToAlertId}
            dispatching={dispatching}
            mutating={mutatingAlertId === selectedAlert._id}
          />
        )}

        {/* Phase 5 Aerial AI Drone / Photo Scanner Drawer */}
        <AerialScanner
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onPinned={handleAerialPinned}
        />

        {/* Subtle inline status toast (no alert()/confirm()) */}
        {notice && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded border border-[#22D3EE]/30 bg-[#0A111D]/94 px-3 py-1.5 text-[11px] font-mono text-[#F1F5F9] backdrop-blur-sm">
            {notice}
          </div>
        )}

        {/* Compact floating bottom Flood Water Level Slider bar */}
        <div
          className={`pointer-events-none absolute bottom-3 z-20 flex flex-col items-center gap-1.5 transition-all duration-200 ${
            railOpen ? "left-[296px] right-4" : "left-4 right-4"
          }`}
        >
          {waterChangedForDispatch && activeDispatch && (
            <button
              type="button"
              onClick={() => void handleDispatch(activeDispatch.alertId)}
              disabled={dispatching}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded border border-[#F59E0B]/50 bg-[#0A111D]/94 px-2.5 py-1 text-[10px] font-mono font-medium text-[#F59E0B] hover:bg-[#F59E0B]/15 disabled:opacity-60 backdrop-blur-sm transition-colors"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>Water changed — Recalculate Dispatch</span>
              <RefreshCw
                className={`h-3 w-3 shrink-0 ${dispatching ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
            </button>
          )}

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

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
