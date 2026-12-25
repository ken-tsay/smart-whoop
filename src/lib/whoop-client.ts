import { WHOOP_API_BASE } from "./env";
import { getValidAccessToken, loadTokens } from "./tokens";

type Page<T> = {
  records?: T[];
  next_token?: string | null;
};

async function whoopFetch(path: string, retried = false): Promise<Response> {
  const token = await getValidAccessToken();
  const response = await fetch(`${WHOOP_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (response.status === 401 && !retried) {
    const current = await loadTokens();
    if (current) {
      // Force a refresh by expiring the in-memory path: getValidAccessToken
      // refreshes when the stored expiry is near. Mark expiry in the past.
      const { prisma } = await import("./prisma");
      await prisma.whoopToken.update({
        where: { id: 1 },
        data: { expiresAt: new Date(0) },
      });
    }
    return whoopFetch(path, true);
  }

  if (response.status === 429 && !retried) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return whoopFetch(path, true);
  }

  return response;
}

export async function whoopGet<T>(path: string): Promise<T> {
  const response = await whoopFetch(path);
  if (!response.ok) {
    throw new Error(`WHOOP API ${path} failed with HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function whoopCollection<T>(path: string): Promise<T[]> {
  const records: T[] = [];
  let nextToken: string | null | undefined;

  do {
    const params = new URLSearchParams({ limit: "25" });
    if (nextToken) params.set("nextToken", nextToken);
    const page = await whoopGet<Page<T>>(`${path}?${params.toString()}`);
    records.push(...(page.records ?? []));
    nextToken = page.next_token;
  } while (nextToken);

  return records;
}

export type WhoopProfile = {
  user_id: number;
  email: string;
  first_name: string;
  last_name: string;
};

export type WhoopBody = {
  height_meter?: number;
  weight_kilogram?: number;
  max_heart_rate?: number;
};

export type WhoopCycle = {
  id: number;
  start: string;
  end?: string | null;
  timezone_offset?: string;
  score_state?: string;
  score?: {
    strain?: number;
    kilojoule?: number;
    average_heart_rate?: number;
    max_heart_rate?: number;
  };
};

export type WhoopRecovery = {
  cycle_id: number;
  sleep_id?: string;
  score_state?: string;
  score?: {
    recovery_score?: number;
    resting_heart_rate?: number;
    hrv_rmssd_milli?: number;
    spo2_percentage?: number;
    skin_temp_celsius?: number;
  };
};

export type WhoopSleep = {
  id: string;
  cycle_id?: number;
  start: string;
  end?: string | null;
  timezone_offset?: string;
  nap?: boolean;
  score_state?: string;
  score?: {
    stage_summary?: {
      total_in_bed_time_milli?: number;
      total_awake_time_milli?: number;
      total_light_sleep_time_milli?: number;
      total_slow_wave_sleep_time_milli?: number;
      total_rem_sleep_time_milli?: number;
    };
    sleep_needed?: {
      baseline_milli?: number;
      need_from_sleep_debt_milli?: number;
      need_from_recent_strain_milli?: number;
      need_from_recent_nap_milli?: number;
    };
    respiratory_rate?: number;
    sleep_performance_percentage?: number;
    sleep_consistency_percentage?: number;
    sleep_efficiency_percentage?: number;
  };
};

export type WhoopWorkout = {
  id: string;
  start: string;
  end?: string | null;
  timezone_offset?: string;
  sport_name?: string;
  score_state?: string;
  score?: {
    strain?: number;
    average_heart_rate?: number;
    max_heart_rate?: number;
    kilojoule?: number;
  };
};
