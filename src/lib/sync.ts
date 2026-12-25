import { prisma } from "./prisma";
import {
  whoopCollection,
  whoopGet,
  type WhoopBody,
  type WhoopCycle,
  type WhoopProfile,
  type WhoopRecovery,
  type WhoopSleep,
  type WhoopWorkout,
} from "./whoop-client";

function milliToMin(value?: number | null): number | null {
  if (value == null) return null;
  return value / 60000;
}

function kjToKcal(value?: number | null): number | null {
  if (value == null) return null;
  return value / 4.184;
}

function sleepNeedMin(sleep: WhoopSleep): number | null {
  const needed = sleep.score?.sleep_needed;
  if (!needed) return null;
  const total =
    (needed.baseline_milli ?? 0) +
    (needed.need_from_sleep_debt_milli ?? 0) +
    (needed.need_from_recent_strain_milli ?? 0) +
    (needed.need_from_recent_nap_milli ?? 0);
  return total > 0 ? total / 60000 : null;
}

export async function syncFromWhoop(): Promise<{
  cycles: number;
  recoveries: number;
  sleeps: number;
  workouts: number;
}> {
  const log = await prisma.syncLog.create({
    data: { source: "api", status: "running" },
  });

  try {
    const [profile, body, cycles, recoveries, sleeps, workouts] = await Promise.all([
      whoopGet<WhoopProfile>("/v2/user/profile/basic"),
      whoopGet<WhoopBody>("/v2/user/measurement/body"),
      whoopCollection<WhoopCycle>("/v2/cycle"),
      whoopCollection<WhoopRecovery>("/v2/recovery"),
      whoopCollection<WhoopSleep>("/v2/activity/sleep"),
      whoopCollection<WhoopWorkout>("/v2/activity/workout"),
    ]);

    await prisma.profile.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        whoopUserId: profile.user_id,
        email: profile.email,
        firstName: profile.first_name,
        lastName: profile.last_name,
        heightMeter: body.height_meter,
        weightKg: body.weight_kilogram,
        maxHeartRate: body.max_heart_rate,
      },
      update: {
        whoopUserId: profile.user_id,
        email: profile.email,
        firstName: profile.first_name,
        lastName: profile.last_name,
        heightMeter: body.height_meter,
        weightKg: body.weight_kilogram,
        maxHeartRate: body.max_heart_rate,
      },
    });

    const recoveryByCycle = new Map(recoveries.map((item) => [item.cycle_id, item]));
    const cycleStartById = new Map(cycles.map((cycle) => [cycle.id, new Date(cycle.start)]));

    for (const cycle of cycles) {
      const recovery = recoveryByCycle.get(cycle.id);
      const start = new Date(cycle.start);
      await prisma.cycle.upsert({
        where: { start },
        create: {
          id: `cycle:${start.toISOString()}`,
          source: "api",
          start,
          end: cycle.end ? new Date(cycle.end) : null,
          timezoneOffset: cycle.timezone_offset,
          scoreState: cycle.score_state,
          strain: cycle.score?.strain ?? null,
          kilojoule: cycle.score?.kilojoule ?? null,
          averageHeartRate: cycle.score?.average_heart_rate ?? null,
          maxHeartRate: cycle.score?.max_heart_rate ?? null,
          energyKcal: kjToKcal(cycle.score?.kilojoule),
          recoveryScore: recovery?.score?.recovery_score ?? null,
          restingHeartRate: recovery?.score?.resting_heart_rate ?? null,
          hrvRmssdMilli: recovery?.score?.hrv_rmssd_milli ?? null,
          spo2Percentage: recovery?.score?.spo2_percentage ?? null,
          skinTempCelsius: recovery?.score?.skin_temp_celsius ?? null,
        },
        update: {
          source: "api",
          end: cycle.end ? new Date(cycle.end) : null,
          timezoneOffset: cycle.timezone_offset,
          scoreState: cycle.score_state,
          strain: cycle.score?.strain ?? null,
          kilojoule: cycle.score?.kilojoule ?? null,
          averageHeartRate: cycle.score?.average_heart_rate ?? null,
          maxHeartRate: cycle.score?.max_heart_rate ?? null,
          energyKcal: kjToKcal(cycle.score?.kilojoule),
          recoveryScore: recovery?.score?.recovery_score ?? null,
          restingHeartRate: recovery?.score?.resting_heart_rate ?? null,
          hrvRmssdMilli: recovery?.score?.hrv_rmssd_milli ?? null,
          spo2Percentage: recovery?.score?.spo2_percentage ?? null,
          skinTempCelsius: recovery?.score?.skin_temp_celsius ?? null,
        },
      });
    }

    for (const sleep of sleeps) {
      const stages = sleep.score?.stage_summary;
      const asleepMilli =
        (stages?.total_light_sleep_time_milli ?? 0) +
        (stages?.total_slow_wave_sleep_time_milli ?? 0) +
        (stages?.total_rem_sleep_time_milli ?? 0);
      const cycleStart = sleep.cycle_id ? cycleStartById.get(sleep.cycle_id) : undefined;
      const needMin = sleepNeedMin(sleep);
      const debtMin = milliToMin(sleep.score?.sleep_needed?.need_from_sleep_debt_milli);

      await prisma.sleep.upsert({
        where: { id: sleep.id },
        create: {
          id: sleep.id,
          source: "api",
          cycleId: sleep.cycle_id != null ? String(sleep.cycle_id) : null,
          cycleStart: cycleStart ?? null,
          start: new Date(sleep.start),
          end: sleep.end ? new Date(sleep.end) : null,
          timezoneOffset: sleep.timezone_offset,
          nap: Boolean(sleep.nap),
          scoreState: sleep.score_state,
          performance: sleep.score?.sleep_performance_percentage ?? null,
          needMin,
          debtMin,
          respiratoryRate: sleep.score?.respiratory_rate ?? null,
          asleepMin: milliToMin(asleepMilli),
          inBedMin: milliToMin(stages?.total_in_bed_time_milli),
          lightMin: milliToMin(stages?.total_light_sleep_time_milli),
          deepMin: milliToMin(stages?.total_slow_wave_sleep_time_milli),
          remMin: milliToMin(stages?.total_rem_sleep_time_milli),
          awakeMin: milliToMin(stages?.total_awake_time_milli),
          efficiency: sleep.score?.sleep_efficiency_percentage ?? null,
          consistency: sleep.score?.sleep_consistency_percentage ?? null,
        },
        update: {
          source: "api",
          cycleId: sleep.cycle_id != null ? String(sleep.cycle_id) : null,
          cycleStart: cycleStart ?? null,
          start: new Date(sleep.start),
          end: sleep.end ? new Date(sleep.end) : null,
          timezoneOffset: sleep.timezone_offset,
          nap: Boolean(sleep.nap),
          scoreState: sleep.score_state,
          performance: sleep.score?.sleep_performance_percentage ?? null,
          needMin,
          debtMin,
          respiratoryRate: sleep.score?.respiratory_rate ?? null,
          asleepMin: milliToMin(asleepMilli),
          inBedMin: milliToMin(stages?.total_in_bed_time_milli),
          lightMin: milliToMin(stages?.total_light_sleep_time_milli),
          deepMin: milliToMin(stages?.total_slow_wave_sleep_time_milli),
          remMin: milliToMin(stages?.total_rem_sleep_time_milli),
          awakeMin: milliToMin(stages?.total_awake_time_milli),
          efficiency: sleep.score?.sleep_efficiency_percentage ?? null,
          consistency: sleep.score?.sleep_consistency_percentage ?? null,
        },
      });

      if (!sleep.nap && cycleStart) {
        await prisma.cycle.updateMany({
          where: { start: cycleStart },
          data: {
            sleepPerformance: sleep.score?.sleep_performance_percentage ?? null,
            sleepNeedMin: needMin,
            sleepDebtMin: debtMin,
            respiratoryRate: sleep.score?.respiratory_rate ?? null,
            asleepMin: milliToMin(asleepMilli),
            inBedMin: milliToMin(stages?.total_in_bed_time_milli),
            lightMin: milliToMin(stages?.total_light_sleep_time_milli),
            deepMin: milliToMin(stages?.total_slow_wave_sleep_time_milli),
            remMin: milliToMin(stages?.total_rem_sleep_time_milli),
            awakeMin: milliToMin(stages?.total_awake_time_milli),
            sleepEfficiency: sleep.score?.sleep_efficiency_percentage ?? null,
            sleepConsistency: sleep.score?.sleep_consistency_percentage ?? null,
          },
        });
      }
    }

    for (const workout of workouts) {
      const start = new Date(workout.start);
      const durationMin =
        workout.end != null
          ? (new Date(workout.end).getTime() - start.getTime()) / 60000
          : null;
      await prisma.workout.upsert({
        where: { id: workout.id },
        create: {
          id: workout.id,
          source: "api",
          start,
          end: workout.end ? new Date(workout.end) : null,
          timezoneOffset: workout.timezone_offset,
          sportName: workout.sport_name ?? null,
          durationMin,
          strain: workout.score?.strain ?? null,
          energyKcal: kjToKcal(workout.score?.kilojoule),
          averageHeartRate: workout.score?.average_heart_rate ?? null,
          maxHeartRate: workout.score?.max_heart_rate ?? null,
        },
        update: {
          source: "api",
          start,
          end: workout.end ? new Date(workout.end) : null,
          timezoneOffset: workout.timezone_offset,
          sportName: workout.sport_name ?? null,
          durationMin,
          strain: workout.score?.strain ?? null,
          energyKcal: kjToKcal(workout.score?.kilojoule),
          averageHeartRate: workout.score?.average_heart_rate ?? null,
          maxHeartRate: workout.score?.max_heart_rate ?? null,
        },
      });
    }

    const summary = {
      cycles: cycles.length,
      recoveries: recoveries.length,
      sleeps: sleeps.length,
      workouts: workouts.length,
    };

    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "ok",
        finishedAt: new Date(),
        message: `Synced ${summary.cycles} cycles, ${summary.sleeps} sleeps, ${summary.workouts} workouts.`,
      },
    });

    return summary;
  } catch (error) {
    const message = error instanceof Error ? error.message : "WHOOP sync failed";
    await prisma.syncLog.update({
      where: { id: log.id },
      data: { status: "error", finishedAt: new Date(), message },
    });
    throw error;
  }
}
