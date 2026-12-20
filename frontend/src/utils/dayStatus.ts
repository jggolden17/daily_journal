// What is still to do for a day, plus streaks and frequency, from the metrics and the calendar flags.
import type { CalendarEntry } from '../types/journal';
import type { DailyMetrics } from '../types/metrics';
import type { RatingKey } from './metricInfo';
import { getPreviousDay } from './dateFormatting';

/** Ratings that describe a whole day, asked in the evening (or caught up the next morning). */
export const DAY_RATINGS: readonly RatingKey[] = [
  'overall_mood',
  'mood_volatility',
  'physical_activity',
  'paid_productivity',
  'personal_productivity',
];

function isWeekend(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 || day === 6;
}

/** Day ratings still empty for `date`; paid productivity is left out at weekends when asked to. */
export function missingDayRatings(
  metrics: DailyMetrics | null | undefined,
  date: string,
  { skipPaidAtWeekends }: { skipPaidAtWeekends: boolean },
): RatingKey[] {
  return DAY_RATINGS.filter((key) => {
    if (key === 'paid_productivity' && skipPaidAtWeekends && isWeekend(date)) return false;
    return metrics?.[key] == null;
  });
}

/** Whether last night's sleep times are known for `date` (sleep belongs to the day you wake up). */
export function sleepKnown(metrics: DailyMetrics | null | undefined): boolean {
  return Boolean(metrics?.asleep_by && metrics?.awoke_at);
}

export type DoneKind = 'written' | 'ratings' | 'sleep';

function isDone(day: CalendarEntry | undefined, kind: DoneKind): boolean {
  if (!day) return false;
  if (kind === 'written') return day.hasEntry;
  if (kind === 'ratings') return Boolean(day.hasCompleteMetrics);
  return Boolean(day.hasSleepMetrics);
}

/**
 * Consecutive days done, counting back from `today` if it is done, otherwise from yesterday
 * (so an unfinished today does not break the streak).
 */
export function streak(days: readonly CalendarEntry[], kind: DoneKind, today: string): number {
  const byDate = new Map(days.map((d) => [d.date, d]));
  let cursor = isDone(byDate.get(today), kind) ? today : getPreviousDay(today);
  let count = 0;
  while (isDone(byDate.get(cursor), kind)) {
    count += 1;
    cursor = getPreviousDay(cursor);
  }
  return count;
}

/** How many of the `window` days ending yesterday were done (today is still in progress). */
export function doneInLast(days: readonly CalendarEntry[], kind: DoneKind, today: string, window: number): number {
  const byDate = new Map(days.map((d) => [d.date, d]));
  let cursor = getPreviousDay(today);
  let count = 0;
  for (let i = 0; i < window; i += 1) {
    if (isDone(byDate.get(cursor), kind)) count += 1;
    cursor = getPreviousDay(cursor);
  }
  return count;
}
