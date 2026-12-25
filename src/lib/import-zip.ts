import JSZip from "jszip";
import { prisma } from "./prisma";
import {
  getField,
  parseBool,
  parseCsv,
  parseNumber,
  parseWhoopDate,
} from "./csv";

type CsvKind = "cycles" | "sleeps" | "workouts";

function detectKind(filename: string, headers: string[]): CsvKind | null {
  const name = filename.toLowerCase();
  if (name.includes("physiological") || name.includes("cycle")) return "cycles";
  if (name.includes("sleep") || name.includes("sueño") || name.includes("sueno")) return "sleeps";
  if (name.includes("workout") || name.includes("entrenamiento")) return "workouts";

  const joined = headers.map((header) => header.toLowerCase()).join("|");
  if (joined.includes("recovery score") && joined.includes("day strain")) return "cycles";
  if (joined.includes("nap") && joined.includes("sleep performance")) return "sleeps";
  if (joined.includes("activity strain") || joined.includes("activity name")) return "workouts";
  return null;
}

async function readZipCsvs(buffer: Buffer): Promise<{ kind: CsvKind; rows: Record<string, string>[] }[]> {
  const zip = await JSZip.loadAsync(buffer);
  const found: { kind: CsvKind; rows: Record<string, string>[] }[] = [];

  for (const [filename, entry] of Object.entries(zip.files)) {
    if (entry.dir || !filename.toLowerCase().endsWith(".csv")) continue;
    const text = await entry.async("string");
    const rows = parseCsv(text);
    if (rows.length === 0) continue;
    const kind = detectKind(filename, Object.keys(rows[0]));
    if (kind) found.push({ kind, rows });
  }

  return found;
}

export async function importWhoopZip(buffer: Buffer): Promise<{
  cycles: number;
  sleeps: number;
  workouts: number;
}> {
  const log = await prisma.syncLog.create({
    data: { source: "csv", status: "running" },
  });

  try {
    const files = await readZipCsvs(buffer);
    const cycles = files.find((file) => file.kind === "cycles")?.rows ?? [];
    const sleeps = files.find((file) => file.kind === "sleeps")?.rows ?? [];
    const workouts = files.find((file) => file.kind === "workouts")?.rows ?? [];

    if (cycles.length === 0 && sleeps.length === 0 && workouts.length === 0) {
      throw new Error(
        "No WHOOP CSV files found. Upload the official Data Export ZIP containing physiological_cycles.csv, sleeps.csv, and workouts.csv.",
      );
    }

    let cycleCount = 0;
    for (const row of cycles) {
      const timezone = getField(row, ["Cycle timezone", "Cycle timezone offset"]);
      const start = parseWhoopDate(getField(row, ["Cycle start time"]), timezone);
      if (!start) continue;
      const end = parseWhoopDate(getField(row, ["Cycle end time"]), timezone);
      const data = {
        source: "csv",
        start,
        end,
        timezoneOffset: timezone || null,
        recoveryScore: parseNumber(getField(row, ["Recovery score %", "Recovery score"])),
        restingHeartRate: parseNumber(getField(row, ["Resting heart rate (bpm)", "Resting heart rate"])),
        hrvRmssdMilli: parseNumber(getField(row, ["Heart rate variability (ms)", "Heart rate variability"])),
        skinTempCelsius: parseNumber(getField(row, ["Skin temp (celsius)", "Skin temp"])),
        spo2Percentage: parseNumber(getField(row, ["Blood oxygen %", "Blood oxygen"])),
        strain: parseNumber(getField(row, ["Day Strain", "Day strain"])),
        energyKcal: parseNumber(getField(row, ["Energy burned (cal)", "Energy burned"])),
        maxHeartRate: (() => {
          const value = parseNumber(getField(row, ["Max HR (bpm)", "Max HR"]));
          return value == null ? null : Math.round(value);
        })(),
        averageHeartRate: (() => {
          const value = parseNumber(getField(row, ["Average HR (bpm)", "Average HR"]));
          return value == null ? null : Math.round(value);
        })(),
        sleepPerformance: parseNumber(getField(row, ["Sleep performance %", "Sleep performance"])),
        respiratoryRate: parseNumber(getField(row, ["Respiratory rate (rpm)", "Respiratory rate"])),
        asleepMin: parseNumber(getField(row, ["Asleep duration (min)", "Asleep duration"])),
        inBedMin: parseNumber(getField(row, ["In bed duration (min)", "In bed duration"])),
        lightMin: parseNumber(getField(row, ["Light sleep duration (min)", "Light sleep duration"])),
        deepMin: parseNumber(getField(row, ["Deep (SWS) duration (min)", "Deep sleep duration (min)"])),
        remMin: parseNumber(getField(row, ["REM duration (min)", "REM duration"])),
        awakeMin: parseNumber(getField(row, ["Awake duration (min)", "Awake duration"])),
        sleepNeedMin: parseNumber(getField(row, ["Sleep need (min)", "Sleep need"])),
        sleepDebtMin: parseNumber(getField(row, ["Sleep debt (min)", "Sleep debt"])),
        sleepEfficiency: parseNumber(getField(row, ["Sleep efficiency %", "Sleep efficiency"])),
        sleepConsistency: parseNumber(getField(row, ["Sleep consistency %", "Sleep consistency"])),
      };

      await prisma.cycle.upsert({
        where: { start },
        create: { id: `cycle:${start.toISOString()}`, ...data },
        update: data,
      });
      cycleCount += 1;
    }

    let sleepCount = 0;
    for (const row of sleeps) {
      const timezone = getField(row, ["Cycle timezone"]);
      const cycleStart = parseWhoopDate(getField(row, ["Cycle start time"]), timezone);
      const start = parseWhoopDate(getField(row, ["Sleep onset", "Cycle start time"]), timezone);
      if (!start) continue;
      const end = parseWhoopDate(getField(row, ["Wake onset", "Cycle end time"]), timezone);
      const nap = parseBool(getField(row, ["Nap"]));
      const id = `csv-sleep:${start.toISOString()}:${nap ? "nap" : "main"}`;
      const data = {
        source: "csv",
        cycleStart,
        start,
        end,
        timezoneOffset: timezone || null,
        nap,
        performance: parseNumber(getField(row, ["Sleep performance %", "Sleep performance"])),
        needMin: parseNumber(getField(row, ["Sleep need (min)", "Sleep need"])),
        debtMin: parseNumber(getField(row, ["Sleep debt (min)", "Sleep debt"])),
        respiratoryRate: parseNumber(getField(row, ["Respiratory rate (rpm)", "Respiratory rate"])),
        asleepMin: parseNumber(getField(row, ["Asleep duration (min)", "Asleep duration"])),
        inBedMin: parseNumber(getField(row, ["In bed duration (min)", "In bed duration"])),
        lightMin: parseNumber(getField(row, ["Light sleep duration (min)", "Light sleep duration"])),
        deepMin: parseNumber(getField(row, ["Deep (SWS) duration (min)", "Deep sleep duration (min)"])),
        remMin: parseNumber(getField(row, ["REM duration (min)", "REM duration"])),
        awakeMin: parseNumber(getField(row, ["Awake duration (min)", "Awake duration"])),
        efficiency: parseNumber(getField(row, ["Sleep efficiency %", "Sleep efficiency"])),
        consistency: parseNumber(getField(row, ["Sleep consistency %", "Sleep consistency"])),
      };

      await prisma.sleep.upsert({
        where: { id },
        create: { id, ...data },
        update: data,
      });

      if (!nap && cycleStart) {
        await prisma.cycle.updateMany({
          where: { start: cycleStart },
          data: {
            sleepPerformance: data.performance,
            sleepNeedMin: data.needMin,
            sleepDebtMin: data.debtMin,
            respiratoryRate: data.respiratoryRate,
            asleepMin: data.asleepMin,
            inBedMin: data.inBedMin,
            lightMin: data.lightMin,
            deepMin: data.deepMin,
            remMin: data.remMin,
            awakeMin: data.awakeMin,
            sleepEfficiency: data.efficiency,
            sleepConsistency: data.consistency,
          },
        });
      }
      sleepCount += 1;
    }

    let workoutCount = 0;
    for (const row of workouts) {
      const timezone = getField(row, ["Cycle timezone"]);
      const cycleStart = parseWhoopDate(getField(row, ["Cycle start time"]), timezone);
      const start = parseWhoopDate(getField(row, ["Workout start time"]), timezone);
      if (!start) continue;
      const end = parseWhoopDate(getField(row, ["Workout end time"]), timezone);
      const sportName = getField(row, ["Activity name", "Sport name"]) || "Workout";
      const id = `csv-workout:${start.toISOString()}:${sportName}`;
      const data = {
        source: "csv",
        cycleStart,
        start,
        end,
        timezoneOffset: timezone || null,
        sportName,
        durationMin: parseNumber(getField(row, ["Duration (min)", "Duration"])),
        strain: parseNumber(getField(row, ["Activity Strain", "Activity strain"])),
        energyKcal: parseNumber(getField(row, ["Energy burned (cal)", "Energy burned"])),
        maxHeartRate: (() => {
          const value = parseNumber(getField(row, ["Max HR (bpm)", "Max HR"]));
          return value == null ? null : Math.round(value);
        })(),
        averageHeartRate: (() => {
          const value = parseNumber(getField(row, ["Average HR (bpm)", "Average HR"]));
          return value == null ? null : Math.round(value);
        })(),
      };

      await prisma.workout.upsert({
        where: { id },
        create: { id, ...data },
        update: data,
      });
      workoutCount += 1;
    }

    const summary = { cycles: cycleCount, sleeps: sleepCount, workouts: workoutCount };
    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "ok",
        finishedAt: new Date(),
        message: `Imported ${summary.cycles} cycles, ${summary.sleeps} sleeps, ${summary.workouts} workouts from CSV.`,
      },
    });
    return summary;
  } catch (error) {
    const message = error instanceof Error ? error.message : "CSV import failed";
    await prisma.syncLog.update({
      where: { id: log.id },
      data: { status: "error", finishedAt: new Date(), message },
    });
    throw error;
  }
}
