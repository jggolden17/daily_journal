// One record per day for the charts: the journal's metrics plus the day's Fitbit figures.
import type { HealthDay } from '../api/health';
import { importedFrom, type DailyMetrics } from '../types/metrics';
import { awakeHours } from './awakePeriods';
import { HOME_ZONE, instantAt, zoneOf } from './dayZone';
import { addDays, datesBetween } from './metricsRange';

export interface MetricDay {
  date: string;
  metrics: DailyMetrics | null;
  /** Google's figures; its sleep is the night's, without awake periods and naps. */
  health: HealthDay | null;
  /** Hours asleep for the night ending this morning: Fitbit if known, else the asleep-awake window. */
  hoursAsleep: number | null;
  /** The night as hours after 18:00 on the evening before (23:30 -> 5.5, 07:00 -> 13), or null. */
  window: { start: number; end: number } | null;
  /** Trying to sleep: from going to bed to falling asleep, same units as `window`; null when not known. */
  toBed: { start: number; end: number } | null;
  /** Getting up: from waking to out of bed, same units as `window`; null when not logged. */
  outOfBed: { start: number; end: number } | null;
  /** Naps that day, same units as `window` (14:00 -> 20). */
  naps: Array<{ start: number; end: number; quality: number | null }>;
  /** Spells awake within `window`, same units. */
  awake: Array<{ start: number; end: number }>;
}

/** Hours after 18:00 on the evening before `date`, on the clock in `zone`, for an ISO instant. */
export function hoursAfterEveningBefore(iso: string, date: string, zone: string = HOME_ZONE): number {
  const evening = instantAt(addDays(date, -1), '18:00', zone)!;
  return (new Date(iso).getTime() - new Date(evening).getTime()) / 3_600_000;
}

function windowOf(metrics: DailyMetrics | null, date: string): MetricDay['window'] {
  if (!metrics?.asleep_by || !metrics?.awoke_at) return null;
  const start = hoursAfterEveningBefore(metrics.asleep_by, date, zoneOf(metrics));
  const end = hoursAfterEveningBefore(metrics.awoke_at, date, zoneOf(metrics));
  // Ignore nonsense (awake before asleep, or a window over 16 hours).
  return end > start && end - start <= 16 ? { start, end } : null;
}

function toBedOf(metrics: DailyMetrics | null, date: string, win: MetricDay['window']): MetricDay['toBed'] {
  if (!win || !metrics?.went_to_bed_at) return null;
  const start = hoursAfterEveningBefore(metrics.went_to_bed_at, date, zoneOf(metrics));
  // Ignore a bedtime after falling asleep or more than 8 hours before it.
  return start < win.start && win.start - start <= 8 ? { start, end: win.start } : null;
}

function outOfBedOf(metrics: DailyMetrics | null, date: string, win: MetricDay['window']): MetricDay['outOfBed'] {
  if (!win || !metrics?.out_of_bed_at) return null;
  const end = hoursAfterEveningBefore(metrics.out_of_bed_at, date, zoneOf(metrics));
  // Ignore an out-of-bed time before waking or more than 4 hours after it.
  return end > win.end && end - win.end <= 4 ? { start: win.end, end } : null;
}

function napsOf(metrics: DailyMetrics | null, date: string): MetricDay['naps'] {
  return (metrics?.naps ?? [])
    .map((n) => ({ start: hoursAfterEveningBefore(n.asleep_at, date, zoneOf(metrics)), end: hoursAfterEveningBefore(n.awoke_at, date, zoneOf(metrics)), quality: n.quality }))
    .filter((n) => n.end > n.start && n.end - n.start <= 6);
}

function awakeOf(metrics: DailyMetrics | null, date: string, win: MetricDay['window']): MetricDay['awake'] {
  if (!win) return [];
  const zone = zoneOf(metrics);
  return (metrics?.awake_periods ?? [])
    .map((p) => ({ start: hoursAfterEveningBefore(p.awake_from, date, zone), end: hoursAfterEveningBefore(p.awake_to, date, zone) }))
    .filter((p) => p.end > p.start && p.start > win.start && p.end < win.end);
}

/** The night's own figures when its times are imported; a night whose times the user typed keeps the whole record. */
function nightOnly(health: HealthDay | null, metrics: DailyMetrics | null): HealthDay | null {
  return health?.night && importedFrom(metrics?.field_sources?.awoke_at) ? { ...health, ...health.night } : health;
}

/** Hours asleep that night: the device's figure, but no more than a night the user cut short ("got up", then naps) can hold. */
function hoursAsleepOf(health: HealthDay | null, metrics: DailyMetrics | null, win: MetricDay['window'], naps: MetricDay['naps']): number | null {
  const measured = health?.sleep_minutes_asleep != null ? health.sleep_minutes_asleep / 60 : null;
  if (!win || !metrics?.asleep_by || !metrics.awoke_at) return measured;
  const inWindow = win.end - win.start - awakeHours(metrics.awake_periods, metrics.asleep_by, metrics.awoke_at);
  if (measured == null) return inWindow;
  return !importedFrom(metrics.field_sources?.awoke_at) && naps.some((n) => n.start > win.end) ? Math.min(measured, inWindow) : measured;
}

/** Merge metrics and health days into one record per date from `from` to `to`. */
export function mergeDays(from: string, to: string, metrics: readonly DailyMetrics[], health: readonly HealthDay[]): MetricDay[] {
  const m = new Map(metrics.map((x) => [x.date, x]));
  const h = new Map(health.map((x) => [x.date, x]));
  return datesBetween(from, to).map((date) => {
    const dm = m.get(date) ?? null;
    const hd = nightOnly(h.get(date) ?? null, dm);
    const win = windowOf(dm, date);
    const naps = napsOf(dm, date);
    return {
      date,
      metrics: dm,
      health: hd,
      hoursAsleep: hoursAsleepOf(hd, dm, win, naps),
      window: win,
      toBed: toBedOf(dm, date, win),
      outOfBed: outOfBedOf(dm, date, win),
      naps,
      awake: awakeOf(dm, date, win),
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
