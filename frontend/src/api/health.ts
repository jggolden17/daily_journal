import { apiClient } from './client';

// Fitbit data from the separate health store (G1, G2). Only the user it belongs to gets any.

/** Sleep in the night by the user's rules: awake periods and naps left out. */
export interface HealthNight {
  sleep_minutes_asleep: number;
  sleep_deep_minutes: number | null;
  sleep_light_minutes: number | null;
  sleep_rem_minutes: number | null;
}

export interface HealthDay {
  date: string;
  sleep_minutes_asleep: number | null;
  sleep_deep_minutes: number | null;
  sleep_light_minutes: number | null;
  sleep_rem_minutes: number | null;
  steps: number | null;
  active_zone_minutes: number | null;
  exercise_sessions: number | null;
  exercise_minutes: number | null;
  resting_heart_rate: number | null;
  hrv_avg_ms: number | null;
  /** Set when it differs from the figures above. */
  night?: HealthNight | null;
}

export interface HealthSync {
  last_success_at: string | null;
  last_status: string | null;
  is_stale: boolean;
}

/** enabled: the user has health data; available: it could be read just now. */
export interface HealthDaily {
  enabled: boolean;
  available: boolean;
  days: HealthDay[];
  sync: HealthSync | null;
}

export interface HealthFill {
  enabled: boolean;
  available: boolean;
  dry_run: boolean;
  filled_dates: string[];
  fields_filled: number;
}

/** Outcome of asking for a re-fetch of one day's sleep; the new sync itself runs on after this. */
export interface HealthRefresh {
  enabled: boolean;
  available: boolean;
  fields_filled: number;
  sync_started: boolean;
  /** Why no sync started, when one should have. */
  sync_error: string | null;
  previous_success_at: string | null;
}

export const healthApi = {
  async getDaily(startDate: string, endDate: string): Promise<HealthDaily> {
    const params = new URLSearchParams({ start_date: startDate, end_date: endDate });
    const response = await apiClient.get<{ data: HealthDaily }>(`/latest/health-data/daily?${params.toString()}`);
    return response.data;
  },

  /** Fill empty sleep times and naps from Fitbit; never overwrites the user's own values. */
  async fill(startDate: string, endDate: string): Promise<HealthFill> {
    const params = new URLSearchParams({ start_date: startDate, end_date: endDate });
    const response = await apiClient.post<{ data: HealthFill }>(`/latest/health-data/fill?${params.toString()}`);
    return response.data;
  },

  /** Fill a day from the last sync, then start a new Fitbit sync (see utils/sleepRefresh.ts for waiting on it). */
  async refresh(date: string): Promise<HealthRefresh> {
    const params = new URLSearchParams({ date });
    const response = await apiClient.post<{ data: HealthRefresh }>(`/latest/health-data/refresh?${params.toString()}`);
    return response.data;
  },
};
