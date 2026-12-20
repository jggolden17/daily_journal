// Pure figures for the Sleep page: last night, its stages, the multi-night composition and summary.
import { mean, median, type MetricDay } from '../../../utils/metricDays';

/** Minutes in each stage for one night; awake is null when the window or minutes asleep is unknown. */
export interface NightStages {
  deep: number;
  light: number;
  rem: number;
  awake: number | null;
}

export interface LastNight {
  day: MetricDay;
  /** The night ends on today's date (otherwise it is the latest night with data). */
  isToday: boolean;
  /** Hours asleep minus the median over the 30 nights ending with this one; null if either is unknown. */
  diffFromMedian: number | null;
  medianHours: number | null;
}

export interface CompositionBar {
  /** First date the bar covers (the night itself, or a week's Monday-ish start when grouped). */
  date: string;
  /** Last date the bar covers; equals `date` for a single night. */
  endDate: string;
  nights: number;
  stages: NightStages;
}

export interface RangeSummary {
  nights: number;
  nightsWithSleep: number;
  nightsRated: number;
  averageHours: number | null;
  /** Hours after 18:00 the evening before. */
  medianAsleep: number | null;
  medianAwake: number | null;
}

/** More nights than this are grouped by week in "How you slept", so bars stay readable. */
export const WEEKLY_AFTER = 120;

const hasNight = (d: MetricDay) => d.hoursAsleep != null || d.window != null || d.metrics?.sleep_quality != null;

/** Minutes awake in the window: window length minus minutes asleep, or null when either is unknown or it is negative. */
export function awakeMinutes(day: MetricDay): number | null {
  const asleep = day.health?.sleep_minutes_asleep;
  if (asleep == null || !day.window) return null;
  const awake = Math.round((day.window.end - day.window.start) * 60 - asleep);
  return awake >= 0 ? awake : null;
}

/** Stage minutes for a night, or null unless deep, light and REM are all known. */
export function nightStages(day: MetricDay): NightStages | null {
  const h = day.health;
  if (h?.sleep_deep_minutes == null || h.sleep_light_minutes == null || h.sleep_rem_minutes == null) return null;
  return { deep: h.sleep_deep_minutes, light: h.sleep_light_minutes, rem: h.sleep_rem_minutes, awake: awakeMinutes(day) };
}

/**
 * The latest night up to `today` with any sleep data, plus its difference from the 30-night median.
 *
 * `days` must be in date order. The median covers the 30 nights ending with the chosen night.
 */
export function selectLastNight(days: readonly MetricDay[], today: string): LastNight | null {
  let idx = days.length - 1;
  while (idx >= 0 && !(days[idx].date <= today && hasNight(days[idx]))) idx -= 1;
  if (idx < 0) return null;
  const day = days[idx];
  const medianHours = median(days.slice(Math.max(0, idx - 29), idx + 1).map((d) => d.hoursAsleep));
  const diffFromMedian = day.hoursAsleep != null && medianHours != null ? day.hoursAsleep - medianHours : null;
  return { day, isToday: day.date === today, diffFromMedian, medianHours };
}

function averageStages(group: readonly NightStages[]): NightStages {
  const awake = mean(group.map((s) => s.awake));
  return {
    deep: mean(group.map((s) => s.deep)) ?? 0,
    light: mean(group.map((s) => s.light)) ?? 0,
    rem: mean(group.map((s) => s.rem)) ?? 0,
    awake: awake == null ? null : Math.round(awake),
  };
}

/**
 * One bar per night with stage data, or per 7-night block (averaged) when the range is over `WEEKLY_AFTER` nights.
 *
 * Nights without stages are skipped, so a gap stays a gap on the date axis.
 */
export function composition(days: readonly MetricDay[]): CompositionBar[] {
  if (days.length <= WEEKLY_AFTER) {
    return days.flatMap((d) => {
      const stages = nightStages(d);
      return stages ? [{ date: d.date, endDate: d.date, nights: 1, stages }] : [];
    });
  }
  const bars: CompositionBar[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const block = days.slice(i, i + 7);
    const stages = block.map(nightStages).filter((s): s is NightStages => s != null);
    if (stages.length) bars.push({ date: block[0].date, endDate: block[block.length - 1].date, nights: stages.length, stages: averageStages(stages) });
  }
  return bars;
}

/** Headline figures for a range: average hours, median asleep/awake times and nights rated. */
export function summarise(days: readonly MetricDay[]): RangeSummary {
  return {
    nights: days.length,
    nightsWithSleep: days.filter((d) => d.hoursAsleep != null).length,
    nightsRated: days.filter((d) => d.metrics?.sleep_quality != null).length,
    averageHours: mean(days.map((d) => d.hoursAsleep)),
    medianAsleep: median(days.map((d) => d.window?.start)),
    medianAwake: median(days.map((d) => d.window?.end)),
  };
}

/** "7h 04m" from minutes. */
export function formatHM(minutes: number): string {
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** Awake minutes: "30m" under an hour, else "1h 53m". */
export function formatAwake(minutes: number): string {
  return minutes < 59.5 ? `${Math.round(minutes)}m` : formatHM(minutes);
}

/** Signed difference from hours: "−09m", "+1h 05m". */
export function formatDiff(hours: number): string {
  const m = Math.round(Math.abs(hours) * 60);
  const sign = Math.round(hours * 60) < 0 ? '−' : '+';
  return `${sign}${m >= 60 ? formatHM(m) : `${String(m).padStart(2, '0')}m`}`;
}

/** "23:09" from hours after 18:00 the evening before. */
export function formatClock(hoursAfterSix: number): string {
  const total = Math.round(hoursAfterSix * 60) + 18 * 60;
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "20 Dec" from an ISO date. */
export function formatDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
