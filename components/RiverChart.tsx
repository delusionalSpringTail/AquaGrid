"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RiverForecastResponse } from "@/lib/types";

interface RiverChartProps {
  data: RiverForecastResponse | null;
  loading?: boolean;
  error?: string | null;
}

interface ChartPoint {
  date: string;
  label: string;
  sylhet: number;
  sunamganj: number;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = months[monthIdx] ?? parts[1];
  return `${day} ${m}`;
}

const SYLHET_COLOR = "#38BDF8";
const SUNAMGANJ_COLOR = "#F59E0B";

interface RiverTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{ payload?: ChartPoint }>;
}

/*
  Custom tooltip: Recharts' default renders row text in its own dark
  item color, which is nearly invisible on the dark surface (and the
  reverse in light mode). Every color here comes from the theme
  tokens, so both themes stay high-contrast.
*/
function RiverTooltip({ active, label, payload }: RiverTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  const rows = [
    { name: "Sylhet", value: point.sylhet, color: SYLHET_COLOR },
    { name: "Sunamganj", value: point.sunamganj, color: SUNAMGANJ_COLOR },
  ] as const;

  return (
    <div className="rounded-xl border border-[var(--hairline)] bg-[var(--bg-surface)] px-3 py-2 shadow-xl">
      <div className="mb-1 text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
        {label ?? point.label}
      </div>
      <div className="space-y-0.5">
        {rows.map((row) => (
          <div key={row.name} className="flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span className="text-[11.5px] text-[var(--text-secondary)]">
              {row.name}
            </span>
            <span className="ml-auto pl-3 text-[11.5px] font-medium tabular-nums text-[var(--text-primary)]">
              {row.value.toLocaleString()} m³/s
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RiverChart({ data, loading = false, error = null }: RiverChartProps) {
  const chartData = useMemo<ChartPoint[]>(() => {
    if (!data) return [];
    const byDate = new Map<string, ChartPoint>();

    for (const pt of data.sylhet) {
      byDate.set(pt.date, {
        date: pt.date,
        label: formatShortDate(pt.date),
        sylhet: pt.discharge,
        sunamganj: 0,
      });
    }

    for (const pt of data.sunamganj) {
      const existing = byDate.get(pt.date);
      if (existing) {
        existing.sunamganj = pt.discharge;
      } else {
        byDate.set(pt.date, {
          date: pt.date,
          label: formatShortDate(pt.date),
          sylhet: 0,
          sunamganj: pt.discharge,
        });
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [data]);

  const isLive = data?.source === "live";
  const latest = chartData.length > 0 ? chartData[chartData.length - 1] : null;
  const peak = data?.peakDischarge ?? 0;
  // Bars near the peak read as surge; the rest stay quiet neutral.
  const surgeThreshold = peak > 0 ? peak * 0.72 : Number.POSITIVE_INFINITY;
  const footerMax = latest ? Math.max(latest.sylhet, latest.sunamganj, 1) : 1;

  return (
    <div className="px-3 pt-3 pb-2.5">
      {/* Quiet two-tone header, no boxy badge */}
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <h2 className="text-[15px] leading-none tracking-tight">
          <span className="font-normal text-[var(--text-primary)]">Surma </span>
          <span className="font-light text-[var(--text-secondary)]">Discharge</span>
        </h2>
        {data ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: isLive ? "#3DD68C" : "#F59E0B" }}
            />
            {isLive ? "Live" : "Fallback"}
          </span>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">30 days</span>
        )}
      </div>

      {/* Single matte card */}
      <div className="mt-2.5 rounded-2xl bg-[var(--bg-elevated)]/70 p-3.5">
        <div className="flex items-end justify-between gap-2">
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Peak flow</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[28px] font-light leading-none tabular-nums text-[var(--text-primary)]">
                {data ? peak.toLocaleString() : "—"}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">m³/s</span>
            </div>
          </div>
        </div>

        {loading && !data ? (
          <div className="mt-3 flex h-[64px] items-center justify-center rounded-xl bg-[var(--bg-canvas)]/40">
            <span className="text-[11px] text-[var(--text-muted)]">Loading forecast…</span>
          </div>
        ) : error && !data ? (
          <div className="mt-3 flex h-[64px] items-center justify-center rounded-xl bg-[var(--bg-canvas)]/40 px-3 text-center">
            <span className="text-[11px] text-[var(--text-secondary)]">{error}</span>
          </div>
        ) : (
          <div className="mt-2 h-[64px] w-full">
            <ResponsiveContainer width="100%" height={64}>
              <BarChart data={chartData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }} barCategoryGap="28%">
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--text-muted)", fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={180}
                />
                <YAxis hide domain={[0, "dataMax"]} />
                <Tooltip
                  cursor={{ fill: "var(--hairline)", stroke: "none", radius: 4 }}
                  content={<RiverTooltip />}
                  wrapperStyle={{ zIndex: 30, pointerEvents: "none" }}
                  isAnimationActive={false}
                />
                <Bar dataKey="sylhet" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {chartData.map((pt) => (
                    <Cell
                      key={`syl-${pt.date}`}
                      fill={pt.sylhet >= surgeThreshold ? SYLHET_COLOR : "var(--text-muted)"}
                      fillOpacity={pt.sylhet >= surgeThreshold ? 0.95 : 0.32}
                    />
                  ))}
                </Bar>
                <Bar dataKey="sunamganj" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {chartData.map((pt) => (
                    <Cell
                      key={`sun-${pt.date}`}
                      fill={pt.sunamganj >= surgeThreshold ? SUNAMGANJ_COLOR : "var(--text-muted)"}
                      fillOpacity={pt.sunamganj >= surgeThreshold ? 0.95 : 0.32}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Latest values replace the old legend row */}
        {latest && (
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            {(
              [
                { label: "Sylhet", value: latest.sylhet, color: SYLHET_COLOR },
                { label: "Sunamganj", value: latest.sunamganj, color: SUNAMGANJ_COLOR },
              ] as const
            ).map((row) => (
              <div key={row.label} className="min-w-0">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: row.color }} />
                    {row.label}
                  </span>
                  <span className="tabular-nums text-[var(--text-primary)]">
                    {row.value.toLocaleString()}
                    <span className="ml-0.5 text-[9px] text-[var(--text-muted)]">m³/s</span>
                  </span>
                </div>
                <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-[var(--bg-canvas)]/60">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, Math.round((row.value / footerMax) * 100))}%`,
                      backgroundColor: row.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
