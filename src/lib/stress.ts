import { cycleDateKey } from "./csv";
import {
  DENSITY_LABELS,
  DENSITY_TAGS,
  EVENT_TYPE_LABELS,
  isMeetingType,
  parseTags,
  type DensityTag,
  type EventType,
} from "./calendar-tags";
import { densityTagsForDay } from "./calendar-density";
import { addDays, zonedDateKey } from "./dates";
import { googleCredentialsErrorMessage, missingGoogleEnv } from "./google-env";
import { hasStoredGoogleTokens, loadGoogleTokens } from "./google-tokens";
import { prisma } from "./prisma";

export type WhoopDay = {
  date: string;
  dayStrain: number | null;
  workoutStrain: number | null;
  nonWorkoutStrain: number | null;
  sleepPerformance: number | null;
  hrv: number | null;
  recovery: number | null;
};

export type CalendarDaySignal = {
  date: string;
  meetingMinutes: number;
  meetingCount: number;
  eventTypes: string[];
  densityTags: DensityTag[];
  events: { summary: string; eventType: string; start: string; end: string | null }[];
};

export type ComparedDay = CalendarDaySignal & {
  nonWorkoutStrain: number | null;
  sleepPerformance: number | null;
  nextHrv: number | null;
  nextRecovery: number | null;
  hrvDrop: boolean;
  poorSleep: boolean;
};

export type StressDriver = {
  id: string;
  kind: "type" | "density";
  label: string;
  days: number;
  hrvDropDays: number;
  poorSleepDays: number;
  hrvDropRate: number | null;
  poorSleepRate: number | null;
  avgNextHrv: number | null;
  avgNextRecovery: number | null;
  avgSleep: number | null;
  avgNonWorkoutStrain: number | null;
  impact: number | null;
};

export type StressPayload = {
  googleCredentialsConfigured: boolean;
  googleCredentialsMessage: string | null;
  calendarConnected: boolean;
  calendarEventCount: number;
  calendarTimezone: string | null;
  lastCalendarSync: { at: string; status: string; message: string | null } | null;
  whoopDays: number;
  overlapDays: number;
  hrvBaseline: number | null;
  sleepBaseline: number | null;
  drivers: StressDriver[];
  days: ComparedDay[];
};

function mean(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => value != null && Number.isFinite(value));
  if (nums.length === 0) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function median(values: Array<number | null | undefined>): number | null {
  const nums = values
    .filter((value): value is number => value != null && Number.isFinite(value))
    .sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
}

function workoutStrainForCycle(
  cycleStart: Date,
  cycleEnd: Date | null,
  workouts: { start: Date; cycleStart: Date | null; strain: number | null }[],
): number {
  const end = cycleEnd ?? new Date();
  return workouts
    .filter((workout) => {
      if (workout.cycleStart && workout.cycleStart.getTime() === cycleStart.getTime()) return true;
      return workout.start >= cycleStart && workout.start < end;
    })
    .reduce((sum, workout) => sum + (workout.strain ?? 0), 0);
}

function rate(part: number, total: number): number | null {
  if (total === 0) return null;
  return part / total;
}

export async function getStressAnalysis(): Promise<StressPayload> {
  const missing = missingGoogleEnv();
  const [calendarConnected, googleTokens, events, cycles, sleeps, workouts, lastCalendarSync] =
    await Promise.all([
      hasStoredGoogleTokens(),
      loadGoogleTokens(),
      prisma.calendarEvent.findMany({ orderBy: { start: "asc" } }),
      prisma.cycle.findMany({ orderBy: { start: "asc" } }),
      prisma.sleep.findMany({ where: { nap: false }, orderBy: { start: "asc" } }),
      prisma.workout.findMany({ orderBy: { start: "asc" } }),
      prisma.syncLog.findFirst({ where: { source: "calendar" }, orderBy: { startedAt: "desc" } }),
    ]);

  const apiWorkouts = workouts.filter((workout) => workout.source === "api");
  const visibleWorkouts = apiWorkouts.length > 0 ? apiWorkouts : workouts;
  const timeZone = googleTokens?.timezone || events.find((event) => event.timezone)?.timezone || "UTC";

  const whoopByDate = new Map<string, WhoopDay>();
  for (const cycle of cycles) {
    const sleep =
      sleeps.find((item) => item.cycleStart && item.cycleStart.getTime() === cycle.start.getTime()) ??
      sleeps.find((item) => item.start.getTime() === cycle.start.getTime());
    const date = cycleDateKey(sleep?.end ?? cycle.end ?? cycle.start, cycle.timezoneOffset);
    const workoutStrain = workoutStrainForCycle(cycle.start, cycle.end, visibleWorkouts);
    const dayStrain = cycle.strain;
    whoopByDate.set(date, {
      date,
      dayStrain,
      workoutStrain,
      nonWorkoutStrain:
        dayStrain == null ? null : Math.max(0, Number((dayStrain - workoutStrain).toFixed(2))),
      sleepPerformance: cycle.sleepPerformance ?? sleep?.performance ?? null,
      hrv: cycle.hrvRmssdMilli,
      recovery: cycle.recoveryScore,
    });
  }

  const eventsByDate = new Map<string, typeof events>();
  for (const event of events) {
    const date = event.allDay
      ? event.start.toISOString().slice(0, 10)
      : zonedDateKey(event.start, event.timezone || timeZone);
    const list = eventsByDate.get(date) ?? [];
    list.push(event);
    eventsByDate.set(date, list);
  }

  const hrvBaseline = median([...whoopByDate.values()].map((day) => day.hrv));
  const sleepBaseline = median([...whoopByDate.values()].map((day) => day.sleepPerformance));

  const compared: ComparedDay[] = [];
  for (const [date, dayEvents] of [...eventsByDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const meetings = dayEvents.filter((event) => !event.allDay && isMeetingType(event.eventType));
    const { meetingMinutes, densityTags } = densityTagsForDay(
      meetings.map((event) => ({ start: event.start, end: event.end })),
      timeZone,
    );
    const eventTypes = [...new Set(dayEvents.flatMap((event) => parseTags(event.tags).concat(event.eventType)))];
    const whoopToday = whoopByDate.get(date);
    const nextDate = addDays(date, 1);
    const whoopNext = whoopByDate.get(nextDate);
    const nextHrv = whoopNext?.hrv ?? null;
    const sleepPerformance = whoopNext?.sleepPerformance ?? null;
    const hrvDrop =
      nextHrv != null && hrvBaseline != null ? nextHrv < hrvBaseline * 0.92 : false;
    const poorSleep =
      sleepPerformance != null &&
      (sleepPerformance < 70 || (sleepBaseline != null && sleepPerformance < sleepBaseline - 8));

    compared.push({
      date,
      meetingMinutes,
      meetingCount: meetings.length,
      eventTypes,
      densityTags,
      events: dayEvents.map((event) => ({
        summary: event.summary ?? "(No title)",
        eventType: event.eventType,
        start: event.start.toISOString(),
        end: event.end?.toISOString() ?? null,
      })),
      nonWorkoutStrain: whoopToday?.nonWorkoutStrain ?? null,
      sleepPerformance,
      nextHrv,
      nextRecovery: whoopNext?.recovery ?? null,
      hrvDrop,
      poorSleep,
    });
  }

  const overlap = compared.filter(
    (day) => day.nextHrv != null || day.sleepPerformance != null || day.nonWorkoutStrain != null,
  );

  const driverIds: { id: string; kind: "type" | "density"; label: string }[] = [
    ...Object.entries(EVENT_TYPE_LABELS)
      .filter(([id]) => id !== "personal")
      .map(([id, label]) => ({ id, kind: "type" as const, label })),
    ...DENSITY_TAGS.map((id) => ({ id, kind: "density" as const, label: DENSITY_LABELS[id] })),
  ];

  const drivers: StressDriver[] = driverIds
    .map((driver) => {
      const days = overlap.filter((day) =>
        driver.kind === "density"
          ? day.densityTags.includes(driver.id as DensityTag)
          : day.eventTypes.includes(driver.id as EventType) || day.eventTypes.includes(driver.id),
      );
      const scored = days.filter((day) => day.nextHrv != null || day.sleepPerformance != null);
      const hrvDays = days.filter((day) => day.nextHrv != null);
      const sleepDays = days.filter((day) => day.sleepPerformance != null);
      const hrvDropDays = hrvDays.filter((day) => day.hrvDrop).length;
      const poorSleepDays = sleepDays.filter((day) => day.poorSleep).length;
      const hrvDropRate = rate(hrvDropDays, hrvDays.length);
      const poorSleepRate = rate(poorSleepDays, sleepDays.length);
      const impact =
        hrvDropRate == null && poorSleepRate == null
          ? null
          : ((hrvDropRate ?? 0) + (poorSleepRate ?? 0)) /
            ((hrvDropRate == null ? 0 : 1) + (poorSleepRate == null ? 0 : 1));

      return {
        id: driver.id,
        kind: driver.kind,
        label: driver.label,
        days: days.length,
        hrvDropDays,
        poorSleepDays,
        hrvDropRate,
        poorSleepRate,
        avgNextHrv: mean(days.map((day) => day.nextHrv)),
        avgNextRecovery: mean(days.map((day) => day.nextRecovery)),
        avgSleep: mean(days.map((day) => day.sleepPerformance)),
        avgNonWorkoutStrain: mean(days.map((day) => day.nonWorkoutStrain)),
        impact: scored.length === 0 ? null : impact,
      };
    })
    .filter((driver) => driver.days > 0)
    .sort((a, b) => {
      const impactDelta = (b.impact ?? -1) - (a.impact ?? -1);
      if (impactDelta !== 0) return impactDelta;
      return b.days - a.days;
    });

  return {
    googleCredentialsConfigured: missing.length === 0,
    googleCredentialsMessage: missing.length === 0 ? null : googleCredentialsErrorMessage(),
    calendarConnected,
    calendarEventCount: events.length,
    calendarTimezone: googleTokens?.timezone ?? (events.length > 0 ? timeZone : null),
    lastCalendarSync: lastCalendarSync
      ? {
          at: (lastCalendarSync.finishedAt ?? lastCalendarSync.startedAt).toISOString(),
          status: lastCalendarSync.status,
          message: lastCalendarSync.message,
        }
      : null,
    whoopDays: whoopByDate.size,
    overlapDays: overlap.length,
    hrvBaseline,
    sleepBaseline,
    drivers,
    days: compared.slice(-30).reverse(),
  };
}
