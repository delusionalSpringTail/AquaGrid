"use client";

import { useMemo } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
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

  return (
    <div className="px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" strokeWidth={1.75} />
          <span className="text-[10px] font-medium tracking-[0.12em] uppercase text-slate-400 truncate">
            Surma Discharge
          </span>
        </div>

        {data ? (
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono uppercase tracking-wider border ${
              isLive
                ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                : "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#F59E0B]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLive ? "bg-[#10B981]" : "bg-[#F59E0B]"
              }`}
            />
            {isLive ? "Live" : "Fallback"}
          </span>
        ) : (
          <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">
            30D
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between mb-1.5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-sm font-semibold text-[#F1F5F9] tabular-nums">
            {data ? data.peakDischarge.toLocaleString() : "—"}
          </span>
          <span className="text-[10px] font-mono text-slate-500">m³/s peak</span>
        </div>
        <div className="flex items-center gap-2.5 text-[9px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-[2px] bg-[#22D3EE] rounded-full" />
            Sylhet
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-[2px] bg-[#F59E0B] rounded-full" />
            Sunamganj
          </span>
        </div>
      </div>

      {loading && !data ? (
        <div className="h-[110px] rounded bg-[#101A2B]/60 border border-slate-400/10 animate-pulse flex items-center justify-center">
          <span className="text-[10px] font-mono text-slate-500">Loading forecast…</span>
        </div>
      ) : error && !data ? (
        <div className="h-[110px] rounded bg-[#101A2B]/60 border border-slate-400/10 flex items-center justify-center px-3 text-center">
          <span className="text-[10px] text-slate-400">{error}</span>
        </div>
      ) : (
        <div className="h-[110px] w-full">
          <ResponsiveContainer width="100%" height={110}>
            <AreaChart data={chartData} margin={{ top: 4, right: 2, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="aquagridSylhetGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="aquagridSunamganjGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="label"
                tick={{ fill: "#64748B", fontSize: 9, fontFamily: "var(--font-jetbrains-mono)" }}
                tickLine={false}
                axisLine={{ stroke: "rgba(148,163,184,0.12)" }}
                interval={8}
              />
              <YAxis
                tick={{ fill: "#64748B", fontSize: 9, fontFamily: "var(--font-jetbrains-mono)" }}
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(10, 17, 29, 0.94)",
                  border: "1px solid rgba(148, 163, 184, 0.18)",
                  borderRadius: "6px",
                  padding: "6px 8px",
                  fontSize: "10px",
                  fontFamily: "var(--font-jetbrains-mono)",
                  color: "#F1F5F9",
                }}
                labelStyle={{ color: "#94A3B8", marginBottom: "3px", fontSize: "9px" }}
                formatter={(value, name) => [
                  `${Number(value ?? 0).toLocaleString()} m³/s`,
                  name === "sylhet" ? "Sylhet" : "Sunamganj",
                ]}
              />
              <Area
                type="monotone"
                dataKey="sunamganj"
                stroke="#F59E0B"
                strokeWidth={1.5}
                fill="url(#aquagridSunamganjGrad)"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="sylhet"
                stroke="#22D3EE"
                strokeWidth={1.5}
                fill="url(#aquagridSylhetGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
