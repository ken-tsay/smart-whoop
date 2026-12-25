"use client";

import { useEffect, useMemo, useState } from "react";
import type { CoachingPayload } from "@/lib/coaching";
import type { DashboardPayload } from "@/lib/dashboard";
import type { StressPayload } from "@/lib/stress";
import { CoachingCard } from "./CoachingCard";
import { StressDrivers } from "./StressDrivers";
import { TrendChart } from "./TrendChart";

type RangeKey = "7" | "30" | "90";
type ViewKey = "recovery" | "stress";

function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

function formatMinutes(value: number | null | undefined): string {
  if (value == null) return "—";
  const hours = Math.floor(value / 60);
  const minutes = Math.round(value % 60);
  return `${hours}h ${minutes}m`;
}

function recoveryTone(score: number | null): string {
  if (score == null) return "text-[var(--muted)]";
  if (score >= 67) return "text-[var(--accent)]";
  if (score >= 34) return "text-[var(--warn)]";
  return "text-[var(--bad)]";
}

function deltaLabel(value: number | null, baseline: number | null, digits = 0, invert = false): string {
  if (value == null || baseline == null) return "vs baseline —";
  const delta = value - baseline;
  const better = invert ? delta < 0 : delta > 0;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(digits)} vs baseline${better ? "" : ""}`;
}

export function Dashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [stress, setStress] = useState<StressPayload | null>(null);
  const [coaching, setCoaching] = useState<CoachingPayload | null>(null);
  const [range, setRange] = useState<RangeKey>("30");
  const [view, setView] = useState<ViewKey>("recovery");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [dashboardResponse, stressResponse, coachingResponse] = await Promise.all([
      fetch("/api/dashboard", { cache: "no-store" }),
      fetch("/api/stress", { cache: "no-store" }),
      fetch("/api/coaching", { cache: "no-store" }),
    ]);
    const payload = (await dashboardResponse.json()) as DashboardPayload;
    const stressPayload = (await stressResponse.json()) as StressPayload;
    const coachingPayload = (await coachingResponse.json()) as CoachingPayload;
    setData(payload);
    setStress(stressPayload);
    setCoaching(coachingPayload);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("authError");
    if (authError) setError(authError);
    if (params.get("connected") === "1") setNotice("WHOOP connected and synced.");
    if (params.get("calendarConnected") === "1") setNotice("Google Calendar connected and synced.");
    if (params.get("view") === "stress") setView("stress");
    void load();
  }, []);

  const trend = data?.trends[range];
  const latest = data?.latest;

  const rangeLabel = useMemo(() => `${range}-day`, [range]);

  async function syncNow() {
    setBusy("sync");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/sync", { method: "POST" });
      const payload = (await response.json()) as { error?: string; summary?: { cycles: number } };
      if (!response.ok) throw new Error(payload.error || "Sync failed");
      setNotice(`Synced ${payload.summary?.cycles ?? 0} cycles from WHOOP.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(null);
    }
  }

  async function syncCalendar() {
    setBusy("calendar");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/calendar/sync", { method: "POST" });
      const payload = (await response.json()) as { error?: string; summary?: { events: number } };
      if (!response.ok) throw new Error(payload.error || "Calendar sync failed");
      setNotice(`Synced ${payload.summary?.events ?? 0} calendar events.`);
      setView("stress");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Calendar sync failed");
    } finally {
      setBusy(null);
    }
  }

  async function importZip(file: File) {
    setBusy("import");
    setError(null);
    setNotice(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/import", { method: "POST", body });
      const payload = (await response.json()) as {
        error?: string;
        summary?: { cycles: number; sleeps: number; workouts: number };
      };
      if (!response.ok) throw new Error(payload.error || "Import failed");
      setNotice(
        `Imported ${payload.summary?.cycles ?? 0} cycles, ${payload.summary?.sleeps ?? 0} sleeps, ${payload.summary?.workouts ?? 0} workouts.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.24em] text-[var(--accent)] uppercase">Smart Whoop</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            {view === "stress" ? "Top Stress Drivers" : "Recovery dashboard"}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-[var(--muted)]">
            {view === "stress"
              ? "Calendar meeting types and schedule density compared with WHOOP strain, sleep, HRV, and Recovery."
              : "Today's coaching, recovery, sleep, and strain, plus personal baselines from your WHOOP history."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/auth/whoop"
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[#06281e]"
          >
            Connect WHOOP
          </a>
          <a
            href="/api/auth/google"
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium"
          >
            Connect Calendar
          </a>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={busy !== null}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {busy === "sync" ? "Syncing…" : "Sync Now"}
          </button>
          <button
            type="button"
            onClick={() => void syncCalendar()}
            disabled={busy !== null}
            className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {busy === "calendar" ? "Syncing calendar…" : "Sync Calendar"}
          </button>
          <label className="cursor-pointer rounded-full border border-[var(--line)] px-4 py-2 text-sm font-medium">
            {busy === "import" ? "Importing…" : "Import ZIP"}
            <input
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              disabled={busy !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importZip(file);
                event.target.value = "";
              }}
            />
          </label>
        </div>
      </header>

      <div className="flex rounded-full border border-[var(--line)] p-1 self-start">
        {(
          [
            ["recovery", "Recovery"],
            ["stress", "Top Stress Drivers"],
          ] as [ViewKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={`rounded-full px-3 py-1 text-sm ${
              view === key ? "bg-[var(--accent)] text-[#06281e]" : "text-[var(--muted)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data && !data.credentialsConfigured ? (
        <p className="card border-[var(--warn)]/40 px-4 py-3 text-sm text-[var(--warn)]">
          {data.credentialsMessage}
        </p>
      ) : null}
      {stress && !stress.googleCredentialsConfigured ? (
        <p className="card border-[var(--warn)]/40 px-4 py-3 text-sm text-[var(--warn)]">
          {stress.googleCredentialsMessage}
        </p>
      ) : null}
      {error ? <p className="card border-[var(--bad)]/40 px-4 py-3 text-sm text-[var(--bad)]">{error}</p> : null}
      {notice ? <p className="card px-4 py-3 text-sm text-[var(--accent)]">{notice}</p> : null}

      {view === "stress" ? <StressDrivers data={stress} /> : null}

      {view === "recovery" ? (
      <>
      <CoachingCard data={coaching} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">
            {latest?.isToday ? "Today" : "Latest"} recovery
          </p>
          <p className={`mt-2 text-4xl font-semibold ${recoveryTone(latest?.recovery ?? null)}`}>
            {formatNumber(latest?.recovery)}
            <span className="ml-1 text-lg">%</span>
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            {deltaLabel(latest?.recovery ?? null, latest?.vsBaseline.recovery ?? null)}
          </p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">HRV</p>
          <p className="mt-2 text-4xl font-semibold">
            {formatNumber(latest?.hrv, 1)}
            <span className="ml-1 text-lg text-[var(--muted)]">ms</span>
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            {deltaLabel(latest?.hrv ?? null, latest?.vsBaseline.hrv ?? null, 1)}
          </p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Resting HR</p>
          <p className="mt-2 text-4xl font-semibold">
            {formatNumber(latest?.restingHr)}
            <span className="ml-1 text-lg text-[var(--muted)]">bpm</span>
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            {deltaLabel(latest?.restingHr ?? null, latest?.vsBaseline.restingHr ?? null, 0, true)}
          </p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Sleep performance</p>
          <p className="mt-2 text-4xl font-semibold">
            {formatNumber(latest?.sleepPerformance)}
            <span className="ml-1 text-lg text-[var(--muted)]">%</span>
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Need {formatMinutes(latest?.sleepNeedMin)} · Debt {formatMinutes(latest?.sleepDebtMin)}
          </p>
        </article>
      </section>

      <section className="grid gap-3 lg:grid-cols-[1.2fr_0.8fr]">
        <article className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Day Strain vs Workout Strain</h2>
            <p className="text-xs text-[var(--muted)]">{latest?.date ?? "No data yet"}</p>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Day Strain</p>
              <p className="mt-1 text-3xl font-semibold">{formatNumber(latest?.dayStrain, 1)}</p>
            </div>
            <div>
              <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Workout Strain</p>
              <p className="mt-1 text-3xl font-semibold">{formatNumber(latest?.workoutStrain, 1)}</p>
            </div>
          </div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-[#1b242c]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${Math.min(((latest?.dayStrain ?? 0) / 21) * 100, 100)}%` }}
            />
          </div>
          <ul className="mt-4 space-y-2 text-sm text-[var(--muted)]">
            {(latest?.workouts.length ?? 0) === 0 ? (
              <li>No workouts logged for this cycle.</li>
            ) : (
              latest?.workouts.map((workout) => (
                <li key={`${workout.name}-${workout.strain}`} className="flex justify-between gap-3">
                  <span>{workout.name}</span>
                  <span>
                    {formatNumber(workout.strain, 1)} strain
                    {workout.durationMin != null ? ` · ${Math.round(workout.durationMin)} min` : ""}
                  </span>
                </li>
              ))
            )}
          </ul>
        </article>
        <article className="card p-5">
          <h2 className="text-lg font-medium">Data source</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">WHOOP OAuth</dt>
              <dd>{data?.connected ? "Connected" : "Not connected"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Google Calendar</dt>
              <dd>{stress?.calendarConnected ? "Connected" : "Not connected"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Profile</dt>
              <dd>{data?.profileName ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Last import/sync</dt>
              <dd className="text-right">
                {data?.lastSync
                  ? `${data.lastSync.source} · ${new Date(data.lastSync.at).toLocaleString()}`
                  : "—"}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-5 text-[var(--muted)]">
            Import a WHOOP Data Export ZIP to load history before OAuth is connected. Sync Now pulls
            API v2 cycles, recoveries, sleeps, and workouts after login. Connect Calendar uses
            read-only Google access and stores tokens encrypted.
          </p>
        </article>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Trends and personal baselines</h2>
          <div className="flex rounded-full border border-[var(--line)] p-1">
            {(["7", "30", "90"] as RangeKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`rounded-full px-3 py-1 text-sm ${
                  range === key ? "bg-[var(--accent)] text-[#06281e]" : "text-[var(--muted)]"
                }`}
              >
                {key}d
              </button>
            ))}
          </div>
        </div>
        <p className="text-sm text-[var(--muted)]">
          Dashed lines are your {rangeLabel} personal baseline, the average of the selected window.
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          <TrendChart
            title="HRV"
            unit=" ms"
            data={trend?.points ?? []}
            metric="hrv"
            baseline={trend?.baselines.hrv ?? null}
            color="#3ee0b0"
          />
          <TrendChart
            title="Resting HR"
            unit=" bpm"
            data={trend?.points ?? []}
            metric="restingHr"
            baseline={trend?.baselines.restingHr ?? null}
            color="#7aa2ff"
          />
          <TrendChart
            title="Recovery"
            unit="%"
            data={trend?.points ?? []}
            metric="recovery"
            baseline={trend?.baselines.recovery ?? null}
            color="#f5c451"
          />
          <TrendChart
            title="Day Strain"
            unit=""
            data={trend?.points ?? []}
            metric="dayStrain"
            baseline={trend?.baselines.dayStrain ?? null}
            color="#ff8a65"
          />
        </div>
      </section>
      </>
      ) : null}
    </main>
  );
}
