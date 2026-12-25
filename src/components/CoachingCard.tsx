"use client";

import type { CoachingPayload } from "@/lib/coaching";

function formatMinutes(value: number | null | undefined): string {
  if (value == null) return "—";
  const hours = Math.floor(value / 60);
  const minutes = Math.round(value % 60);
  return `${hours}h ${minutes}m`;
}

function trendLabel(trend: NonNullable<CoachingPayload["sleep"]>["consistencyTrend"]): string {
  if (trend === "improving") return "Improving";
  if (trend === "declining") return "Declining";
  if (trend === "stable") return "Stable";
  return "Not enough data";
}

export function CoachingCard({ data }: { data: CoachingPayload | null }) {
  if (!data) {
    return (
      <section className="card p-5">
        <p className="text-xs tracking-[0.24em] text-[var(--accent)] uppercase">Daily coach</p>
        <h2 className="mt-1 text-xl font-medium">Today&apos;s coaching</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Loading the last 14 days of WHOOP data and today&apos;s calendar…</p>
      </section>
    );
  }

  const incomplete = data.missing.length > 0;

  return (
    <section className="card p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.24em] text-[var(--accent)] uppercase">Daily coach</p>
          <h2 className="mt-1 text-xl font-medium">Today&apos;s coaching</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
            Bedtime, strain, and training from the last {data.windowDays} days of WHOOP data plus today&apos;s
            calendar. {data.whoopDaysInWindow} WHOOP day{data.whoopDaysInWindow === 1 ? "" : "s"} in that window.
          </p>
        </div>
        <p className="text-xs text-[var(--muted)]">{data.today}</p>
      </div>

      {incomplete ? (
        <div className="mt-4 rounded-2xl border border-[var(--warn)]/40 px-4 py-3">
          <p className="text-sm font-medium text-[var(--warn)]">Coaching is incomplete until this data is loaded</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            {data.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-[var(--line)] p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Sleep</p>
          {data.sleep ? (
            <>
              <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{data.sleep.bedtime}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">Bedtime target · wake {data.sleep.wakeTime}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[var(--muted)]">Sleep need</dt>
                  <dd className="mt-1 font-medium">{formatMinutes(data.sleep.sleepNeedMin)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Sleep debt</dt>
                  <dd className="mt-1 font-medium">{formatMinutes(data.sleep.sleepDebtMin)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Consistency</dt>
                  <dd className="mt-1 font-medium">
                    {data.sleep.consistency != null ? `${Math.round(data.sleep.consistency)}%` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Consistency trend</dt>
                  <dd className="mt-1 font-medium">{trendLabel(data.sleep.consistencyTrend)}</dd>
                </div>
              </dl>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[var(--muted)]">
                {data.sleep.rationale.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
              A bedtime target needs sleep need, sleep debt, wake times, and consistency from the last 14 days of
              WHOOP data. Those fields are listed above when they are missing.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-[var(--line)] p-4">
          <p className="text-xs tracking-wide text-[var(--muted)] uppercase">Recovery and training</p>
          {data.training ? (
            <>
              <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{data.training.workoutLabel}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Target strain {data.training.strainMin.toFixed(1)}–{data.training.strainMax.toFixed(1)}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[var(--muted)]">Recovery</dt>
                  <dd className="mt-1 font-medium">{Math.round(data.training.recovery)}%</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Meeting hours</dt>
                  <dd className="mt-1 font-medium">{data.training.meetingHours.toFixed(1)}h</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Back-to-back</dt>
                  <dd className="mt-1 font-medium">{data.training.backToBack ? "Yes" : "No"}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Late meetings</dt>
                  <dd className="mt-1 font-medium">{data.training.lateMeetings ? "Yes" : "No"}</dd>
                </div>
              </dl>
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[var(--muted)]">
                {data.training.scheduleNotes.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {data.training.rationale.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
              A strain zone and workout recommendation need a Recovery score and today&apos;s calendar, including
              meeting hours, back-to-back blocks, and late meetings. Missing inputs are listed above.
            </p>
          )}
        </article>
      </div>
    </section>
  );
}
