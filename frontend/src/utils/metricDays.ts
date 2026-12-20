// One record per day for the charts: the journal's metrics plus the day's Fitbit figures.
import type { HealthDay } from '../api/health';
import type { DailyMetrics } from '../types/metrics';
import { addDays, datesBetween } from './metricsRange';

export interface MetricDay {
  date: string;
  metrics: DailyMetrics | null;
  health: HealthDay | null;
  /** Hours asleep for the night ending this morning: Fitbit if known, else the asleep-awake window. */
  hoursAsleep: number | null;
  /** The night as hours after 18:00 on the evening before (23:30 -> 5.5, 07:00 -> 13), or null. */
  window: { start: number; end: number } | null;
  /** Getting up: from waking to out of bed, same units as `window`; null when not logged. */
  outOfBed: { start: number; end: number } | null;
  /** Naps that day, same units as `window` (14:00 -> 20). */
  naps: Array<{ start: number; end: number; quality: number | null }>;
}

/** Hours after 18:00 on the evening before `date` for an ISO instant. */
export function hoursAfterEveningBefore(iso: string, date: string): number {
  const [y, m, d] = addDays(date, -1).split('-').map(Number);
  const evening = new Date(y, m - 1, d, 18, 0).getTime();
  return (new Date(iso).getTime() - evening) / 3_600_000;
}

function windowOf(metrics: DailyMetrics | null, date: string): MetricDay['window'] {
  if (!metrics?.asleep_by || !metrics?.awoke_at) return null;
  const start = hoursAfterEveningBefore(metrics.asleep_by, date);
  const end = hoursAfterEveningBefore(metrics.awoke_at, date);
  // Ignore nonsense (awake before asleep, or a window over 16 hours).
  return end > start && end - start <= 16 ? { start, end } : null;
}

function outOfBedOf(metrics: DailyMetrics | null, date: string, win: MetricDay['window']): MetricDay['outOfBed'] {
  if (!win || !metrics?.out_of_bed_at) return null;
  const end = hoursAfterEveningBefore(metrics.out_of_bed_at, date);
  // Ignore an out-of-bed time before waking or more than 4 hours after it.
  return end > win.end && end - win.end <= 4 ? { start: win.end, end } : null;
}

function napsOf(metrics: DailyMetrics | null, date: string): MetricDay['naps'] {
  return (metrics?.naps ?? [])
    .map((n) => ({ start: hoursAfterEveningBefore(n.asleep_at, date), end: hoursAfterEveningBefore(n.awoke_at, date), quality: n.quality }))
    .filter((n) => n.end > n.start && n.end - n.start <= 6);
}

/** Merge metrics and health days into one record per date from `from` to `to`. */
export function mergeDays(from: string, to: string, metrics: readonly DailyMetrics[], health: readonly HealthDay[]): MetricDay[] {
  const m = new Map(metrics.map((x) => [x.date, x]));
  const h = new Map(health.map((x) => [x.date, x]));
  return datesBetween(from, to).map((date) => {
    const dm = m.get(date) ?? null;
    const hd = h.get(date) ?? null;
    const win = windowOf(dm, date);
    const fitbitHours = hd?.sleep_minutes_asleep != null ? hd.sleep_minutes_asleep / 60 : null;
    return {
      date,
      metrics: dm,
      health: hd,
      hoursAsleep: fitbitHours ?? (win ? win.end - win.start : null),
      window: win,
      outOfBed: outOfBedOf(dm, date, win),
      naps: napsOf(dm, date),
    };
  });
}

/** The first date with a mood volatility value: before it there are no volatility bars. */
export function volatilityStart(days: readonly MetricDay[]): string | null {
  return days.find((d) => d.metrics?.mood_volatility != null)?.date ?? null;
}

/** Mean of the non-null values, or null. */
export function mean(values: ReadonlyArray<number | null | undefined>): number | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/** Median of the non-null values, or null. */
export function median(values: ReadonlyArray<number | null | undefined>): number | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}
