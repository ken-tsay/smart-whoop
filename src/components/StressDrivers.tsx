"use client";

import { DENSITY_LABELS, EVENT_TYPE_LABELS } from "@/lib/calendar-tags";
import type { ComparedDay, StressDriver, StressPayload } from "@/lib/stress";

function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

function formatRate(value: number | null): string {
  if (value == null) return "—";
  return `${Math.round(value * 100)}%`;
}

function formatHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${hours}h ${mins}m`;
}

function typeLabel(type: string): string {
  return EVENT_TYPE_LABELS[type as keyof typeof EVENT_TYPE_LABELS] ?? type;
}

function densityLabel(tag: string): string {
  return DENSITY_LABELS[tag as keyof typeof DENSITY_LABELS] ?? tag;
}

function DriverCard({ driver, rank }: { driver: StressDriver; rank: number }) {
  return (
    <article className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">
            {driver.kind === "density" ? "Schedule pattern" : "Meeting type"}
          </p>
          <h3 className="mt-1 text-lg font-medium">{driver.label}</h3>
        </div>
        <p className="text-sm text-[var(--muted)]">#{rank}</p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-[var(--muted)]">Days seen</dt>
          <dd className="mt-1 text-xl font-semibold">{driver.days}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">HRV drop next morning</dt>
          <dd className="mt-1 text-xl font-semibold">{formatRate(driver.hrvDropRate)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Poor sleep that night</dt>
          <dd className="mt-1 text-xl font-semibold">{formatRate(driver.poorSleepRate)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Avg next-morning HRV</dt>
          <dd className="mt-1 text-xl font-semibold">
            {formatNumber(driver.avgNextHrv, 1)}
            <span className="ml-1 text-sm text-[var(--muted)]">ms</span>
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
        Next-morning Recovery {formatNumber(driver.avgNextRecovery)}% · Sleep{" "}
        {formatNumber(driver.avgSleep)}% · Non-workout strain {formatNumber(driver.avgNonWorkoutStrain, 1)}
      </p>
    </article>
  );
}

function DayRow({ day }: { day: ComparedDay }) {
  const tags = [
    ...day.eventTypes.filter((type) => type !== "personal").map(typeLabel),
    ...day.densityTags.map(densityLabel),
  ];

  return (
    <article className="card p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-medium">{day.date}</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {day.meetingCount} meetings · {formatHours(day.meetingMinutes)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {day.hrvDrop ? (
            <span className="rounded-full bg-[var(--bad)]/15 px-2 py-1 text-xs text-[var(--bad)]">
              HRV drop
            </span>
          ) : null}
          {day.poorSleep ? (
            <span className="rounded-full bg-[var(--warn)]/15 px-2 py-1 text-xs text-[var(--warn)]">
              Poor sleep
            </span>
          ) : null}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
        <div>
          <dt className="text-[var(--muted)]">Non-workout strain</dt>
          <dd className="mt-1 font-medium">{formatNumber(day.nonWorkoutStrain, 1)}</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">That night&apos;s sleep</dt>
          <dd className="mt-1 font-medium">{formatNumber(day.sleepPerformance)}%</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Next-morning HRV</dt>
          <dd className="mt-1 font-medium">{formatNumber(day.nextHrv, 1)} ms</dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Next-morning Recovery</dt>
          <dd className="mt-1 font-medium">{formatNumber(day.nextRecovery)}%</dd>
        </div>
      </dl>
      {tags.length > 0 ? (
        <p className="mt-3 text-xs leading-5 text-[var(--muted)]">{tags.join(" · ")}</p>
      ) : (
        <p className="mt-3 text-xs text-[var(--muted)]">No tagged meetings this day.</p>
      )}
    </article>
  );
}

export function StressDrivers({ data }: { data: StressPayload | null }) {
  if (!data) {
    return <p className="text-sm text-[var(--muted)]">Loading calendar stress signals…</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Calendar events</p>
          <p className="mt-2 text-3xl font-semibold">{data.calendarEventCount}</p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            {data.calendarConnected ? "Google Calendar connected" : "Calendar not connected"}
          </p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">WHOOP days</p>
          <p className="mt-2 text-3xl font-semibold">{data.whoopDays}</p>
          <p className="mt-2 text-xs text-[var(--muted)]">From API sync or CSV import</p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Overlap days</p>
          <p className="mt-2 text-3xl font-semibold">{data.overlapDays}</p>
          <p className="mt-2 text-xs text-[var(--muted)]">Calendar days with WHOOP follow-up</p>
        </article>
        <article className="card p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Baselines</p>
          <p className="mt-2 text-lg font-semibold">
            HRV {formatNumber(data.hrvBaseline, 1)} ms
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Sleep {formatNumber(data.sleepBaseline)}%
          </p>
        </article>
      </section>

      {data.calendarEventCount === 0 ? (
        <p className="card px-4 py-3 text-sm text-[var(--muted)]">
          Connect Google Calendar and sync events to tag meetings and rank stress drivers. WHOOP CSV
          import still fills recovery, sleep, and strain.
        </p>
      ) : null}

      {data.calendarEventCount > 0 && data.whoopDays === 0 ? (
        <p className="card px-4 py-3 text-sm text-[var(--muted)]">
          Calendar events are tagged. Import a WHOOP Data Export ZIP or sync WHOOP to compare those
          days with non-workout strain, sleep, HRV, and Recovery.
        </p>
      ) : null}

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-medium">Top Stress Drivers</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Meeting types and schedule patterns ranked by how often they precede a next-morning HRV
            drop or poor sleep that night. Uses official WHOOP Day Strain, workouts, sleep, HRV, and
            Recovery only.
          </p>
        </div>
        {data.drivers.length === 0 ? (
          <p className="card px-4 py-3 text-sm text-[var(--muted)]">
            No ranked drivers yet. Sync calendar events and load WHOOP history that overlaps those
            days.
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data.drivers.map((driver, index) => (
              <DriverCard key={driver.id} driver={driver} rank={index + 1} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-medium">Day comparison</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Each calendar day is paired with that day&apos;s non-workout Day Strain, that night&apos;s
            sleep quality, and next-morning HRV and Recovery.
          </p>
        </div>
        {data.days.length === 0 ? (
          <p className="card px-4 py-3 text-sm text-[var(--muted)]">No calendar days to compare yet.</p>
        ) : (
          <div className="grid gap-3">
            {data.days.map((day) => (
              <DayRow key={day.date} day={day} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
