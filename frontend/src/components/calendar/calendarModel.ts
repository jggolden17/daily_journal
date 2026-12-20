// Pure logic for the calendar home page: the week grid with its reflection cells, 30-day counts
// and streaks. Only whether things were done; never entry text or rating values.
import type { CalendarEntry } from '../../types/journal';
import { getISOWeekStart } from '../../utils/reflectionDates';
import { localDateKey, monthPeriod, weekPeriod, type ReflectionPeriod } from '../../utils/reflectionStatus';

export type DoneKind = 'written' | 'ratings' | 'sleep';

/** One bar of a day cell: done, partly done (some ratings) or not done. */
export type BarState = 'done' | 'partial' | 'none';

export interface DayMarks {
  written: BarState;
  ratings: BarState;
  sleep: BarState;
}

export interface DayCell {
  key: string;
  date: Date;
  isToday: boolean;
  isFuture: boolean;
}

/** Read: written. Due/missed: can be written (missed is late). NotYet: the period isn't finished. */
export type ReflectionState = 'read' | 'due' | 'missed' | 'notYet';

export type GridRow =
  | { kind: 'week'; days: DayCell[]; period: ReflectionPeriod }
  | { kind: 'month'; period: ReflectionPeriod; label: string };

export const WEEKS_PER_PAGE = 6;
// Fixed so labels don't vary with the browser's ICU data ("Sep" vs "Sept").
export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Days after a period's last day during which its reflection is "due" rather than "missed".
const WEEKLY_DUE_DAYS = 6;
const MONTHLY_DUE_DAYS = 7;

/** Parse a local YYYY-MM-DD key to a Date at local midnight. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function shiftKey(key: string, days: number): string {
  return localDateKey(addDays(parseDateKey(key), days));
}

/** The three bars for a day, from the calendar endpoint's flags. */
export function dayMarks(entry: CalendarEntry | undefined): DayMarks {
  if (!entry) return { written: 'none', ratings: 'none', sleep: 'none' };
  const ratings: BarState = entry.hasCompleteMetrics ? 'done' : entry.hasMetrics ? 'partial' : 'none';
  return {
    written: entry.hasEntry ? 'done' : 'none',
    ratings,
    sleep: entry.hasSleepMetrics ? 'done' : 'none',
  };
}

function isDone(entry: CalendarEntry | undefined, kind: DoneKind): boolean {
  return dayMarks(entry)[kind] === 'done';
}

/** Index calendar entries by date key. */
export function indexEntries(entries: CalendarEntry[]): Map<string, CalendarEntry> {
  return new Map(entries.map((e) => [e.date, e]));
}

/** Days out of the last `days` (ending today, inclusive) on which `kind` was done. */
export function countLastDays(byDate: Map<string, CalendarEntry>, todayKey: string, kind: DoneKind, days: number): number {
  let count = 0;
  for (let i = 0; i < days; i += 1) {
    if (isDone(byDate.get(shiftKey(todayKey, -i)), kind)) count += 1;
  }
  return count;
}

/** Consecutive days done, counting back from today if today is done, else from yesterday. */
export function currentStreak(byDate: Map<string, CalendarEntry>, todayKey: string, kind: DoneKind): number {
  let key = isDone(byDate.get(todayKey), kind) ? todayKey : shiftKey(todayKey, -1);
  let streak = 0;
  // Bounded by the entries we hold, so this always terminates.
  while (isDone(byDate.get(key), kind)) {
    streak += 1;
    key = shiftKey(key, -1);
  }
  return streak;
}

/** First and last day (Monday, Sunday) shown on page `page` (0 = the page ending this week). */
export function gridRange(today: Date, page: number): { start: Date; end: Date } {
  const thisMonday = getISOWeekStart(today);
  const lastMonday = addDays(thisMonday, -7 * WEEKS_PER_PAGE * page);
  return { start: addDays(lastMonday, -7 * (WEEKS_PER_PAGE - 1)), end: addDays(lastMonday, 6) };
}

/** Week rows, oldest first, each followed by a month row when the month ends in that week. */
export function buildGrid(today: Date, page: number): GridRow[] {
  const todayKey = localDateKey(today);
  const { start } = gridRange(today, page);
  const rows: GridRow[] = [];
  for (let w = 0; w < WEEKS_PER_PAGE; w += 1) {
    const monday = addDays(start, 7 * w);
    const days: DayCell[] = [];
    let monthEnd: Date | null = null;
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(monday, d);
      const key = localDateKey(date);
      days.push({ key, date, isToday: key === todayKey, isFuture: key > todayKey });
      if (addDays(date, 1).getDate() === 1) monthEnd = date;
    }
    rows.push({ kind: 'week', days, period: weekPeriod(monday) });
    if (monthEnd) {
      const label = `${monthEnd.toLocaleString('en-GB', { month: 'long' })} reflection`;
      rows.push({ kind: 'month', period: monthPeriod(monthEnd), label });
    }
  }
  return rows;
}

/** State of a reflection's cell on `todayKey`, given the start dates of written reflections. */
export function reflectionState(period: ReflectionPeriod, written: Set<string>, todayKey: string): ReflectionState {
  if (written.has(period.startDate)) return 'read';
  if (todayKey < period.endDate) return 'notYet';
  const graceDays = period.type === 'weekly' ? WEEKLY_DUE_DAYS : MONTHLY_DUE_DAYS;
  return todayKey <= shiftKey(period.endDate, graceDays) ? 'due' : 'missed';
}

/** Short range label for a page, e.g. "9 Nov – 20 Dec" (ends today on the current page). */
export function rangeLabel(today: Date, page: number): string {
  const { start, end } = gridRange(today, page);
  const last = page === 0 ? today : end;
  const fmt = (d: Date) => `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
  const sameYear = start.getFullYear() === last.getFullYear() && last.getFullYear() === today.getFullYear();
  const suffix = sameYear ? '' : ` ${last.getFullYear()}`;
  return `${fmt(start)} – ${fmt(last)}${suffix}`;
}

/** A period's dates in short, e.g. "7–13 Dec" or "30 Nov–6 Dec". */
export function shortRange(period: ReflectionPeriod): string {
  const s = parseDateKey(period.startDate);
  const e = parseDateKey(period.endDate);
  const from = s.getMonth() === e.getMonth() ? String(s.getDate()) : `${s.getDate()} ${SHORT_MONTHS[s.getMonth()]}`;
  return `${from}–${e.getDate()} ${SHORT_MONTHS[e.getMonth()]}`;
}
