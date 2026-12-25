import { prisma } from "./prisma";
import { cycleDateKey } from "./csv";
import { credentialsErrorMessage, missingWhoopEnv } from "./env";
import { hasStoredTokens } from "./tokens";

export type TrendPoint = {
  date: string;
  recovery: number | null;
  hrv: number | null;
  restingHr: number | null;
  sleepPerformance: number | null;
  sleepNeedMin: number | null;
  sleepDebtMin: number | null;
  dayStrain: number | null;
  workoutStrain: number | null;
};

export type Baselines = {
  recovery: number | null;
  hrv: number | null;
  restingHr: number | null;
  sleepPerformance: number | null;
  dayStrain: number | null;
  workoutStrain: number | null;
};

export type DashboardPayload = {
  credentialsConfigured: boolean;
  credentialsMessage: string | null;
  connected: boolean;
  profileName: string | null;
  lastSync: { at: string; source: string; status: string; message: string | null } | null;
  latest: {
    date: string;
    isToday: boolean;
    recovery: number | null;
    hrv: number | null;
    restingHr: number | null;
    sleepPerformance: number | null;
    sleepNeedMin: number | null;
    sleepDebtMin: number | null;
    dayStrain: number | null;
    workoutStrain: number | null;
    workouts: { name: string; strain: number | null; durationMin: number | null }[];
    vsBaseline: Baselines;
  } | null;
  trends: Record<"7" | "30" | "90", { points: TrendPoint[]; baselines: Baselines }>;
};

function mean(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((value): value is number => value != null && Number.isFinite(value));
  if (nums.length === 0) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function baselinesFor(points: TrendPoint[]): Baselines {
  return {
    recovery: mean(points.map((point) => point.recovery)),
    hrv: mean(points.map((point) => point.hrv)),
    restingHr: mean(points.map((point) => point.restingHr)),
    sleepPerformance: mean(points.map((point) => point.sleepPerformance)),
    dayStrain: mean(points.map((point) => point.dayStrain)),
    workoutStrain: mean(points.map((point) => point.workoutStrain)),
  };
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

export async function getDashboard(): Promise<DashboardPayload> {
  const [connected, profile, lastSync, cycles, sleeps, workouts] = await Promise.all([
    hasStoredTokens(),
    prisma.profile.findUnique({ where: { id: 1 } }),
    prisma.syncLog.findFirst({
      where: { source: { in: ["api", "csv"] } },
      orderBy: { startedAt: "desc" },
    }),
    prisma.cycle.findMany({ orderBy: { start: "asc" } }),
    prisma.sleep.findMany({ where: { nap: false }, orderBy: { start: "asc" } }),
    prisma.workout.findMany({ orderBy: { start: "asc" } }),
  ]);

  const apiWorkouts = workouts.filter((workout) => workout.source === "api");
  const visibleWorkouts = apiWorkouts.length > 0 ? apiWorkouts : workouts;

  const missing = missingWhoopEnv();
  const points: TrendPoint[] = cycles.map((cycle) => {
    const sleep =
      sleeps.find((item) => item.cycleStart && item.cycleStart.getTime() === cycle.start.getTime()) ??
      sleeps.find((item) => item.start.getTime() === cycle.start.getTime());
    const date = cycleDateKey(sleep?.end ?? cycle.end ?? cycle.start, cycle.timezoneOffset);
    return {
      date,
      recovery: cycle.recoveryScore,
      hrv: cycle.hrvRmssdMilli,
      restingHr: cycle.restingHeartRate,
      sleepPerformance: cycle.sleepPerformance ?? sleep?.performance ?? null,
      sleepNeedMin: cycle.sleepNeedMin ?? sleep?.needMin ?? null,
      sleepDebtMin: cycle.sleepDebtMin ?? sleep?.debtMin ?? null,
      dayStrain: cycle.strain,
      workoutStrain: workoutStrainForCycle(cycle.start, cycle.end, visibleWorkouts),
    };
  });

  const latestCycle = [...cycles].reverse().find((cycle) => cycle.recoveryScore != null || cycle.strain != null) ?? cycles.at(-1);
  const latestPoint = latestCycle
    ? points.find((point, index) => cycles[index].id === latestCycle.id) ?? points.at(-1)
    : null;

  const todayKey = cycleDateKey(new Date(), latestCycle?.timezoneOffset);
  const window = (days: number) => {
    const slice = points.slice(-days);
    return { points: slice, baselines: baselinesFor(slice) };
  };

  const trend30 = window(30);
  const latestWorkouts = latestCycle
    ? visibleWorkouts.filter((workout) => {
        if (workout.cycleStart && workout.cycleStart.getTime() === latestCycle.start.getTime()) return true;
        const end = latestCycle.end ?? new Date();
        return workout.start >= latestCycle.start && workout.start < end;
      })
    : [];

  return {
    credentialsConfigured: missing.length === 0,
    credentialsMessage: missing.length === 0 ? null : credentialsErrorMessage(),
    connected,
    profileName: profile?.firstName
      ? `${profile.firstName}${profile.lastName ? ` ${profile.lastName}` : ""}`
      : null,
    lastSync: lastSync
      ? {
          at: (lastSync.finishedAt ?? lastSync.startedAt).toISOString(),
          source: lastSync.source,
          status: lastSync.status,
          message: lastSync.message,
        }
      : null,
    latest: latestCycle && latestPoint
      ? {
          date: latestPoint.date,
          isToday: latestPoint.date === todayKey,
          recovery: latestPoint.recovery,
          hrv: latestPoint.hrv,
          restingHr: latestPoint.restingHr,
          sleepPerformance: latestPoint.sleepPerformance,
          sleepNeedMin: latestPoint.sleepNeedMin,
          sleepDebtMin: latestPoint.sleepDebtMin,
          dayStrain: latestPoint.dayStrain,
          workoutStrain: latestPoint.workoutStrain,
          workouts: latestWorkouts.map((workout) => ({
            name: workout.sportName ?? "Workout",
            strain: workout.strain,
            durationMin: workout.durationMin,
          })),
          vsBaseline: trend30.baselines,
        }
      : null,
    trends: {
      "7": window(7),
      "30": trend30,
      "90": window(90),
    },
  };
}
