"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrendPoint } from "@/lib/dashboard";

type MetricKey = keyof Pick<
  TrendPoint,
  "recovery" | "hrv" | "restingHr" | "sleepPerformance" | "dayStrain" | "workoutStrain"
>;

export function TrendChart({
  title,
  unit,
  data,
  metric,
  baseline,
  color,
}: {
  title: string;
  unit: string;
  data: TrendPoint[];
  metric: MetricKey;
  baseline: number | null;
  color: string;
}) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium tracking-wide text-[var(--muted)] uppercase">
          {title}
        </h3>
        <p className="text-xs text-[var(--muted)]">
          Baseline {baseline == null ? "—" : `${baseline.toFixed(metric === "hrv" ? 1 : 0)}${unit}`}
        </p>
      </div>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke="#24303a" strokeDasharray="3 3" />
            <XAxis dataKey="date" tick={{ fill: "#9aa3ad", fontSize: 11 }} minTickGap={24} />
            <YAxis tick={{ fill: "#9aa3ad", fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                background: "#11161c",
                border: "1px solid #24303a",
                borderRadius: 12,
                color: "#f4f1ea",
              }}
            />
            {baseline != null ? (
              <ReferenceLine y={baseline} stroke="#9aa3ad" strokeDasharray="4 4" />
            ) : null}
            <Line
              type="monotone"
              dataKey={metric}
              stroke={color}
              strokeWidth={2}
              dot={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
