// Single nap entry (asleep_at, awoke_at, optional quality 1-7)
export interface Nap {
  asleep_at: string; // ISO datetime
  awoke_at: string; // ISO datetime
  quality: number | null;
}

// A spell awake within the night's sleep
export interface AwakePeriod {
  awake_from: string; // ISO datetime
  awake_to: string; // ISO datetime
}

// Where a sleep value came from: Fitbit ('google'), the Oura ring by way of Google, or typed by the user.
export type FieldSource = 'google' | 'oura' | 'manual';
export type FieldSources = Partial<Record<'went_to_bed_at' | 'asleep_by' | 'awoke_at' | 'out_of_bed_at' | 'awake_periods' | 'naps', FieldSource>>;

/** The device an imported value came from, or null for the user's own. */
export function importedFrom(source: FieldSource | undefined): 'Fitbit' | 'Oura' | null {
  if (source === 'google') return 'Fitbit';
  return source === 'oura' ? 'Oura' : null;
}

// Backend metric schema matching
export interface Metric {
  id: string;
  thread_id: string;
  went_to_bed_at?: string | null; // ISO datetime string
  asleep_by: string | null; // ISO datetime string
  awoke_at: string | null; // ISO datetime string
  out_of_bed_at: string | null; // ISO datetime string
  sleep_quality: number | null;
  physical_activity: number | null; // minutes or intensity score
  overall_mood: number | null;
  mood_volatility: number | null;
  paid_productivity: number | null;
  personal_productivity: number | null;
  additional_metrics: Record<string, unknown> | null;
  naps: Nap[] | null;
  awake_periods?: AwakePeriod[] | null;
  timezone?: string | null;
  field_sources?: FieldSources | null;
  created_at: string; // ISO datetime string
  updated_at: string; // ISO datetime string
}

// Frontend-friendly metric structure for a specific date
export interface DailyMetrics {
  date: string; // ISO date string (YYYY-MM-DD)
  thread_id?: string;
  /** When the user started trying to sleep (not reading in bed); null when not known. */
  went_to_bed_at?: string | null; // ISO datetime string
  asleep_by?: string | null; // ISO datetime string
  awoke_at?: string | null; // ISO datetime string
  out_of_bed_at?: string | null; // ISO datetime string
  sleep_quality?: number | null; // 1-7 scale
  physical_activity?: number | null; // 1-7 scale
  overall_mood?: number | null; // 1-7 scale
  mood_volatility?: number | null; // 1-7 scale
  paid_productivity?: number | null;
  personal_productivity?: number | null;
  /** null: not known; empty: the user said there were none. */
  naps?: Nap[] | null;
  /** Spells awake between asleep_by and awoke_at; null and empty as for naps. */
  awake_periods?: AwakePeriod[] | null;
  /** IANA name of where the user was; null for Europe/London. */
  timezone?: string | null;
  /** Read-only: set by the backend, never sent on save. */
  field_sources?: FieldSources | null;
}

export interface MetricsSummary {
  from: string; // ISO date string
  to: string; // ISO date string
  averages: {
    sleep_quality?: number;
    physical_activity?: number;
    overall_mood?: number;
    mood_volatility?: number;
    paid_productivity?: number;
    personal_productivity?: number;
    [key: string]: number | undefined;
  };
  data: DailyMetrics[];
}

