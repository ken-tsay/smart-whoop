import { cycleDateKey } from "./csv";
import { isMeetingType } from "./calendar-tags";
import { densityTagsForDay } from "./calendar-density";
import { addDays, zonedDateKey, zonedHourMinute } from "./dates";
import { hasStoredGoogleTokens, loadGoogleTokens } from "./google-tokens";
import { prisma } from "./prisma";

const WINDOW_DAYS = 14;

export type WorkoutKind = "high_intensity" | "zone_2" | "active_recovery";

export type CoachingPayload = {
  today: string;
  windowDays: number;
  whoopDaysInWindow: number;
  calendarReady: boolean;
  missing: string[];
  sleep: SleepAdvice | null;
  training: TrainingAdvice | null;
};

export type SleepAdvice = {
  bedtime: string;
  bedtimeMinutes: number;
  wakeTime: string;
  sleepNeedMin: number;
  sleepDebtMin: number;
  consistency: number | null;
  consistencyTrend: "improving" | "declining" | "stable" | "unknown";
  consistencyDelta: number | null;
  targetSleepMin: number;
  rationale: string[];
};

export type TrainingAdvice = {
  recovery: number;
  recoveryDate: string;
  strainMin: number;
  strainMax: number;
  workout: WorkoutKind;
  workoutLabel: string;
  meetingHours: number;
  meetingCount: number;
  backToBack: boolean;
  lateMeetings: boolean;
  highMeetingLoad: boolean;
  scheduleNotes: string[];
  rationale: string[];
};

type WhoopDay = {
  date: string;
  recovery: number | null;
  sleepNeedMin: number | null;
  sleepDebtMin: number | null;
  sleepConsistency: number | null;
  sleepEfficiency: number | null;
  wakeMinutes: number | null;
  onsetMinutes: number | null;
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

function offsetToMinutes(offset: string): number {
  if (offset === "Z") return 0;
  const match = offset.match(/([+-])(\d{2}):(\d{2})/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function timezoneOffset(timezone?: string | null): string {
  if (!timezone) return "Z";
  const utc = timezone.match(/UTC\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
  if (utc) {
    const hours = utc[2].padStart(2, "0");
    const minutes = utc[3] ?? "00";
    return `${utc[1]}${hours}:${minutes}`;
  }
  const plain = timezone.match(/^([+-]\d{2}):?(\d{2})$/);
  if (plain) return `${plain[1]}:${plain[2]}`;
  return "Z";
}

function localMinutesFromOffset(date: Date, timezoneOffsetValue?: string | null): number {
  const offset = timezoneOffset(timezoneOffsetValue);
  const shifted = new Date(date.getTime() + offsetToMinutes(offset) * 60000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

function localMinutesFromZone(date: Date, timeZone: string): number {
  const parts = zonedHourMinute(date, timeZone);
  return parts.hour * 60 + parts.minute;
}

function formatClock(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${minutes.toString().padStart(2, "0")} ${suffix}`;
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${hours}h ${mins}m`;
}

function workoutLabel(kind: WorkoutKind): string {
  if (kind === "high_intensity") return "High intensity";
  if (kind === "zone_2") return "Zone 2";
  return "Active recovery";
}

function roundStrain(value: number): number {
  return Math.round(value * 10) / 10;
}

function todayKey(timeZone: string | null, whoopOffset: string | null): string {
  if (timeZone) return zonedDateKey(new Date(), timeZone);
  return cycleDateKey(new Date(), whoopOffset);
}

export async function getCoaching(): Promise<CoachingPayload> {
  const [calendarConnected, googleTokens, events, cycles, sleeps, lastCalendarSync] = await Promise.all([
    hasStoredGoogleTokens(),
    loadGoogleTokens(),
    prisma.calendarEvent.findMany({ orderBy: { start: "asc" } }),
    prisma.cycle.findMany({ orderBy: { start: "asc" } }),
    prisma.sleep.findMany({ where: { nap: false }, orderBy: { start: "asc" } }),
    prisma.syncLog.findFirst({ where: { source: "calendar" }, orderBy: { startedAt: "desc" } }),
  ]);

  const timeZone = googleTokens?.timezone || events.find((event) => event.timezone)?.timezone || null;
  const latestCycle = [...cycles].reverse().find((cycle) => cycle.recoveryScore != null || cycle.strain != null) ?? cycles.at(-1);
  const today = todayKey(timeZone, latestCycle?.timezoneOffset ?? null);
  const windowStart = addDays(today, -(WINDOW_DAYS - 1));

  const whoopDays: WhoopDay[] = [];
  for (const cycle of cycles) {
    const sleep =
      sleeps.find((item) => item.cycleStart && item.cycleStart.getTime() === cycle.start.getTime()) ??
      sleeps.find((item) => item.start.getTime() === cycle.start.getTime());
    const date = cycleDateKey(sleep?.end ?? cycle.end ?? cycle.start, cycle.timezoneOffset);
    if (date < windowStart || date > today) continue;
    const wakeSource = sleep?.end ?? cycle.end;
    whoopDays.push({
      date,
      recovery: cycle.recoveryScore,
      sleepNeedMin: cycle.sleepNeedMin ?? sleep?.needMin ?? null,
      sleepDebtMin: cycle.sleepDebtMin ?? sleep?.debtMin ?? null,
      sleepConsistency: cycle.sleepConsistency ?? sleep?.consistency ?? null,
      sleepEfficiency: cycle.sleepEfficiency ?? sleep?.efficiency ?? null,
      wakeMinutes: wakeSource ? localMinutesFromOffset(wakeSource, sleep?.timezoneOffset ?? cycle.timezoneOffset) : null,
      onsetMinutes: sleep?.start
        ? localMinutesFromOffset(sleep.start, sleep.timezoneOffset ?? cycle.timezoneOffset)
        : null,
    });
  }

  const calendarReady =
    events.length > 0 || (calendarConnected && lastCalendarSync?.status === "ok");

  const missing: string[] = [];
  if (cycles.length === 0) {
    missing.push("WHOOP data is missing. Import a Data Export ZIP or sync WHOOP.");
  } else if (whoopDays.length === 0) {
    missing.push("WHOOP data from the last 14 days is missing. Import a recent Data Export ZIP or sync WHOOP.");
  }

  if (!calendarReady) {
    missing.push("Today's calendar data is missing. Connect Calendar and sync events.");
  }

  const latestWhoop = [...whoopDays].reverse()[0] ?? null;
  const sleepNeedMin = latestWhoop?.sleepNeedMin ?? mean(whoopDays.map((day) => day.sleepNeedMin));
  const sleepDebtMin = latestWhoop?.sleepDebtMin ?? null;
  const wakeMinutes = median(whoopDays.map((day) => day.wakeMinutes));
  const consistency = latestWhoop?.sleepConsistency ?? mean(whoopDays.map((day) => day.sleepConsistency));

  if (whoopDays.length > 0) {
    if (sleepNeedMin == null) missing.push("Sleep need is missing from the last 14 days of WHOOP data.");
    if (sleepDebtMin == null) missing.push("Sleep debt is missing from the latest WHOOP day.");
    if (wakeMinutes == null) missing.push("Wake times are missing from the last 14 days of WHOOP sleep data.");
    if (consistency == null) missing.push("Sleep consistency is missing from the last 14 days of WHOOP data.");
    if (latestWhoop?.recovery == null && whoopDays.every((day) => day.recovery == null)) {
      missing.push("Recovery score is missing from the last 14 days of WHOOP data.");
    }
  }

  const sleep = buildSleepAdvice({
    whoopDays,
    sleepNeedMin,
    sleepDebtMin,
    wakeMinutes,
    consistency,
  });

  const recoveryDay = [...whoopDays].reverse().find((day) => day.recovery != null) ?? null;
  const training = buildTrainingAdvice({
    today,
    timeZone: timeZone ?? "UTC",
    events,
    calendarReady,
    recoveryDay,
  });

  return {
    today,
    windowDays: WINDOW_DAYS,
    whoopDaysInWindow: whoopDays.length,
    calendarReady,
    missing,
    sleep,
    training,
  };
}

function consistencyTrendFor(days: WhoopDay[]): {
  trend: SleepAdvice["consistencyTrend"];
  delta: number | null;
} {
  const scored = days.filter((day) => day.sleepConsistency != null);
  if (scored.length < 4) return { trend: "unknown", delta: null };
  const split = Math.floor(scored.length / 2);
  const earlier = mean(scored.slice(0, split).map((day) => day.sleepConsistency));
  const later = mean(scored.slice(split).map((day) => day.sleepConsistency));
  if (earlier == null || later == null) return { trend: "unknown", delta: null };
  const delta = later - earlier;
  if (delta <= -4) return { trend: "declining", delta };
  if (delta >= 4) return { trend: "improving", delta };
  return { trend: "stable", delta };
}

function buildSleepAdvice(input: {
  whoopDays: WhoopDay[];
  sleepNeedMin: number | null;
  sleepDebtMin: number | null;
  wakeMinutes: number | null;
  consistency: number | null;
}): SleepAdvice | null {
  const { whoopDays, sleepNeedMin, sleepDebtMin, wakeMinutes, consistency } = input;
  if (sleepNeedMin == null || sleepDebtMin == null || wakeMinutes == null || consistency == null) {
    return null;
  }

  const { trend, delta } = consistencyTrendFor(whoopDays);
  const repayMin = Math.min(Math.max(sleepDebtMin, 0) * 0.5, 45);
  let extraMin = 0;
  const rationale: string[] = [
    `Sleep need is ${formatDuration(sleepNeedMin)}.`,
    sleepDebtMin > 0
      ? `Sleep debt is ${formatDuration(sleepDebtMin)}, so tonight's target adds ${formatDuration(repayMin)} toward repayment.`
      : "Sleep debt is clear, so tonight's target matches sleep need.",
  ];

  if (consistency < 70) {
    extraMin += 15;
    rationale.push(
      `Sleep consistency is ${Math.round(consistency)}%, so bedtime moves 15 minutes earlier to rebuild a steadier schedule.`,
    );
  } else {
    rationale.push(`Sleep consistency is ${Math.round(consistency)}%.`);
  }

  if (trend === "declining") {
    extraMin += 15;
    rationale.push(
      `Consistency is declining (${delta != null ? `${delta.toFixed(1)} pts` : "recent drop"} across the last 14 days), so bedtime moves another 15 minutes earlier.`,
    );
  } else if (trend === "improving") {
    rationale.push("Consistency is improving across the last 14 days, so the target holds the recent wake time.");
  } else if (trend === "stable") {
    rationale.push("Consistency is stable across the last 14 days.");
  } else {
    rationale.push("Not enough consistency scores to judge a 14-day trend.");
  }

  const efficiency = mean(whoopDays.map((day) => day.sleepEfficiency));
  const targetSleepMin = sleepNeedMin + repayMin + extraMin;
  const inBedMin = targetSleepMin + 15;
  rationale.push(`Time in bed is ${formatDuration(inBedMin)}, including a 15-minute wind-down buffer.`);
  if (efficiency != null) {
    rationale.push(`Average sleep efficiency over the last 14 days is ${Math.round(efficiency)}%.`);
  }

  const typicalOnset = median(whoopDays.map((day) => day.onsetMinutes));
  let bedtimeMinutes = wakeMinutes - inBedMin;
  if (typicalOnset != null && bedtimeMinutes > typicalOnset + 25) {
    bedtimeMinutes = typicalOnset;
    rationale.push(
      `Typical bedtime over the last 14 days is ${formatClock(typicalOnset)}, so tonight's target stays aligned with that schedule.`,
    );
  }

  rationale.push(`Median wake time over the last 14 days is ${formatClock(wakeMinutes)}.`);

  return {
    bedtime: formatClock(bedtimeMinutes),
    bedtimeMinutes: ((Math.round(bedtimeMinutes) % 1440) + 1440) % 1440,
    wakeTime: formatClock(wakeMinutes),
    sleepNeedMin,
    sleepDebtMin,
    consistency,
    consistencyTrend: trend,
    consistencyDelta: delta,
    targetSleepMin,
    rationale,
  };
}

function buildTrainingAdvice(input: {
  today: string;
  timeZone: string;
  events: {
    start: Date;
    end: Date | null;
    allDay: boolean;
    eventType: string;
    timezone: string | null;
  }[];
  calendarReady: boolean;
  recoveryDay: WhoopDay | null;
}): TrainingAdvice | null {
  const { today, timeZone, events, calendarReady, recoveryDay } = input;
  if (!calendarReady || recoveryDay?.recovery == null) return null;

  const todayEvents = events.filter((event) => {
    const date = event.allDay
      ? event.start.toISOString().slice(0, 10)
      : zonedDateKey(event.start, event.timezone || timeZone);
    return date === today;
  });
  const meetings = todayEvents.filter((event) => !event.allDay && isMeetingType(event.eventType));
  const { meetingMinutes, densityTags } = densityTagsForDay(
    meetings.map((event) => ({ start: event.start, end: event.end })),
    timeZone,
  );

  const lateMeetings =
    densityTags.includes("evening_calls") ||
    meetings.some((meeting) => localMinutesFromZone(meeting.start, meeting.timezone || timeZone) >= 18 * 60);
  const backToBack = densityTags.includes("back_to_back");
  const highMeetingLoad = densityTags.includes("high_meeting_load");
  const recovery = recoveryDay.recovery;

  let strainMin = 14;
  let strainMax = 18;
  let workout: WorkoutKind = "high_intensity";
  if (recovery < 34) {
    strainMin = 4;
    strainMax = 10;
    workout = "active_recovery";
  } else if (recovery < 67) {
    strainMin = 10;
    strainMax = 14;
    workout = "zone_2";
  }

  const rationale: string[] = [
    `Latest Recovery is ${Math.round(recovery)}% on ${recoveryDay.date}.`,
  ];
  if (recovery >= 67) {
    rationale.push("Green Recovery supports a higher strain zone and a high-intensity session.");
  } else if (recovery >= 34) {
    rationale.push("Yellow Recovery points to a moderate strain zone and Zone 2 work.");
  } else {
    rationale.push("Red Recovery points to a low strain zone and active recovery.");
  }

  const scheduleNotes: string[] = [];
  if (meetings.length === 0) {
    scheduleNotes.push("No meetings on today's calendar.");
  } else {
    scheduleNotes.push(
      `${meetings.length} meeting${meetings.length === 1 ? "" : "s"} totaling ${formatDuration(meetingMinutes)}.`,
    );
  }

  let drop = 0;
  if (highMeetingLoad) {
    drop += 1;
    strainMax -= 2;
    scheduleNotes.push("Meeting load is over 4 hours.");
  }
  if (backToBack) {
    drop += 1;
    strainMax -= 1;
    scheduleNotes.push("Back-to-back meeting blocks leave little room for a hard session.");
  }
  if (lateMeetings) {
    drop += 1;
    strainMax -= 1;
    scheduleNotes.push("A late meeting after 6 PM argues for finishing training earlier and keeping intensity in check.");
  }

  if (drop > 0) {
    if (workout === "high_intensity") workout = "zone_2";
    else if (workout === "zone_2") workout = "active_recovery";
    strainMin = Math.max(4, strainMin - drop * 2);
    strainMax = Math.max(strainMin + 2, strainMax);
    rationale.push(
      `Today's schedule is heavy, so the workout drops to ${workoutLabel(workout).toLowerCase()} and the strain ceiling comes down.`,
    );
  } else {
    rationale.push("Today's schedule is light enough to keep the Recovery-based training plan.");
  }

  strainMin = roundStrain(Math.min(strainMin, 18));
  strainMax = roundStrain(Math.min(Math.max(strainMax, strainMin + 1.5), 20));

  return {
    recovery,
    recoveryDate: recoveryDay.date,
    strainMin,
    strainMax,
    workout,
    workoutLabel: workoutLabel(workout),
    meetingHours: Math.round((meetingMinutes / 60) * 10) / 10,
    meetingCount: meetings.length,
    backToBack,
    lateMeetings,
    highMeetingLoad,
    scheduleNotes,
    rationale,
  };
}
