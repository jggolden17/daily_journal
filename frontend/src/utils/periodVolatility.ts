// One 1-7 volatility number for a week or month: the mean of how much mood moved within days (the
// recorded daily volatility) and how much it jumped between consecutive days (RMSSD of daily mood).
import type { DailyMetrics } from '../types/metrics';
import { addDays } from './reflectionDates';

export interface PeriodVolatility {
  /** Mean recorded daily volatility, 1-7; null with fewer than 3 recorded days. */
  within: number | null;
  /** Day-to-day swing mapped to 1-7; null with fewer than 2 pairs of adjacent rated days. */
  between: number | null;
  /** Mean of the parts that exist; null when neither does. */
  combined: number | null;
}

const MIN_RECORDED_DAYS = 3;
const MIN_ADJACENT_PAIRS = 2;
// An RMSSD of 3 mood points (a 3-point swing every day) or more maps to the top of the scale.
const RMSSD_AT_MAX = 3;

type MoodDay = Pick<DailyMetrics, 'date' | 'overall_mood' | 'mood_volatility'>;

/** Root mean square of successive differences over adjacent rated days, or null with too few pairs. */
export function moodRmssd(moods: Array<number | null | undefined>): number | null {
  const squares: number[] = [];
  for (let i = 1; i < moods.length; i += 1) {
    const a = moods[i - 1];
    const b = moods[i];
    if (a != null && b != null) squares.push((b - a) ** 2);
  }
  if (squares.length < MIN_ADJACENT_PAIRS) return null;
  return Math.sqrt(squares.reduce((s, v) => s + v, 0) / squares.length);
}

/** Volatility of the days from `startDate` to `endDate` inclusive; days outside are ignored. */
export function periodVolatility(days: readonly MoodDay[], startDate: string, endDate: string): PeriodVolatility {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const moods: Array<number | null> = [];
  const recorded: number[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    const d = byDate.get(date);
    moods.push(d?.overall_mood ?? null);
    if (d?.mood_volatility != null) recorded.push(d.mood_volatility);
  }
  const within = recorded.length >= MIN_RECORDED_DAYS ? recorded.reduce((s, v) => s + v, 0) / recorded.length : null;
  const rmssd = moodRmssd(moods);
  const between = rmssd == null ? null : 1 + 6 * Math.min(rmssd / RMSSD_AT_MAX, 1);
  const parts = [within, between].filter((v): v is number => v != null);
  const combined = parts.length ? parts.reduce((s, v) => s + v, 0) / parts.length : null;
  return { within, between, combined };
}

/** "2.3 in-day · 3.2 across": the parts behind a volatility figure, or "" when there is no figure. */
export function volatilityParts(v: PeriodVolatility): string {
  if (v.combined == null) return '';
  const fmt = (x: number | null) => (x == null ? '–' : x.toFixed(1));
  return `${fmt(v.within)} in-day · ${fmt(v.between)} across`;
}
