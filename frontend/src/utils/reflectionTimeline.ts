// Pure model for the reflections list: the timeline of written and missing periods, the due
// periods, the "look back" pick and the 12-week satisfaction strip. Due/missed rules come from
// reflectionStatus.ts so the list, the calendar and the Today shelf agree.
import type { ReflectionType } from '../types/reflections';
import { firstLine } from './reflectionContent';
import { addDays, daysBetween, getMonthStartEnd } from './reflectionDates';
import { dueMonthPeriod, dueWeekPeriod, localDateKey, weekPeriod, type ReflectionPeriod } from './reflectionStatus';

export interface WrittenReflection extends ReflectionPeriod {
  content: string;
  satisfaction: number | null;
}

export type TimelineItem =
  | (ReflectionPeriod & { kind: 'written'; firstLine: string; satisfaction: number | null })
  | (ReflectionPeriod & { kind: 'missing' });

export interface DuePeriod extends ReflectionPeriod {
  written: boolean;
}

export interface Timeline {
  /** Periods due today (weekly always, monthly in its window), with whether each is written. */
  due: DuePeriod[];
  /** Written and missing periods, newest first; due periods not yet written are left out. */
  items: TimelineItem[];
}

const key = (p: ReflectionPeriod) => `${p.type}:${p.startDate}`;

/** Weeks (Mon-Sun) from the one starting `firstStart` up to the last one ending before `beforeDate`. */
export function weeksBetween(firstStart: string, beforeDate: string): ReflectionPeriod[] {
  const weeks: ReflectionPeriod[] = [];
  for (let start = firstStart; addDays(start, 6) < beforeDate; start = addDays(start, 7)) {
    weeks.push({ type: 'weekly', startDate: start, endDate: addDays(start, 6) });
  }
  return weeks;
}

/** Months from the one starting `firstStart` up to the last one ending before `beforeDate`. */
export function monthsBetween(firstStart: string, beforeDate: string): ReflectionPeriod[] {
  const months: ReflectionPeriod[] = [];
  let [year, month] = firstStart.split('-').map(Number);
  month -= 1;
  for (;;) {
    const { start, end } = getMonthStartEnd(year, month);
    if (end >= beforeDate) break;
    months.push({ type: 'monthly', startDate: start, endDate: end });
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return months;
}

/**
 * Periods that are past their due window and were never written.
 *
 * Gaps only count from the first reflection of each type: weeks before the habit started are not
 * missing. A week is missing once it ends before the due week starts; a month once it has ended
 * and is not the month currently due.
 */
export function missingPeriods(written: ReflectionPeriod[], today: Date): ReflectionPeriod[] {
  const writtenKeys = new Set(written.map(key));
  const todayKey = localDateKey(today);
  const earliest = (type: ReflectionType) =>
    written
      .filter((p) => p.type === type)
      .map((p) => p.startDate)
      .sort()[0];

  const out: ReflectionPeriod[] = [];
  const firstWeek = earliest('weekly');
  if (firstWeek) {
    const alignedStart = weekPeriod(new Date(`${firstWeek}T12:00:00`)).startDate;
    const dueWeek = dueWeekPeriod(today);
    out.push(...weeksBetween(alignedStart, dueWeek.startDate).filter((p) => !writtenKeys.has(key(p))));
  }
  const firstMonth = earliest('monthly');
  if (firstMonth) {
    const dueMonth = dueMonthPeriod(today);
    out.push(
      ...monthsBetween(firstMonth.slice(0, 8) + '01', todayKey).filter(
        (p) => !writtenKeys.has(key(p)) && p.startDate !== dueMonth?.startDate,
      ),
    );
  }
  return out;
}

function compareNewestFirst(a: ReflectionPeriod, b: ReflectionPeriod): number {
  if (a.endDate !== b.endDate) return a.endDate < b.endDate ? 1 : -1;
  // A month and the week ending the same day: the month first.
  if (a.type !== b.type) return a.type === 'monthly' ? -1 : 1;
  return 0;
}

/** Build the list page's model from every written reflection. */
export function buildTimeline(written: WrittenReflection[], today: Date): Timeline {
  const writtenKeys = new Set(written.map(key));
  const duePeriods = [dueMonthPeriod(today), dueWeekPeriod(today)].filter((p): p is ReflectionPeriod => p !== null);
  const due = duePeriods.map((p) => ({ ...p, written: writtenKeys.has(key(p)) }));

  const items: TimelineItem[] = [
    ...written.map(
      (r): TimelineItem => ({
        kind: 'written',
        type: r.type,
        startDate: r.startDate,
        endDate: r.endDate,
        firstLine: firstLine(r.content),
        satisfaction: r.satisfaction,
      }),
    ),
    ...missingPeriods(written, today).map((p): TimelineItem => ({ kind: 'missing', ...p })),
  ];
  items.sort(compareNewestFirst);
  return { due, items };
}

export interface LookBack {
  reflection: WrittenReflection;
  firstLine: string;
  /** "A year ago", "4 weeks ago", "3 months ago". */
  label: string;
}

const RECENT_DAYS = 21;

/** Human label for how long ago a period ended. */
export function agoLabel(days: number): string {
  if (days >= 335 && days <= 395) return 'A year ago';
  if (days > 395) return `${Math.round(days / 365)} years ago`;
  if (days >= 60) return `${Math.round(days / 30.4)} months ago`;
  return `${Math.max(1, Math.round(days / 7))} weeks ago`;
}

/**
 * Pick one older reflection to re-read: about a year ago if one exists, else about four weeks ago,
 * else any older than three weeks. `random` (0-1) chooses among candidates, so it varies per visit.
 */
export function pickLookBack(written: WrittenReflection[], today: Date, random: number): LookBack | null {
  const todayKey = localDateKey(today);
  const withAge = written
    .filter((r) => firstLine(r.content))
    .map((r) => ({ r, days: daysBetween(r.endDate, todayKey) }))
    .filter(({ days }) => days >= RECENT_DAYS);
  const windows: Array<(days: number) => boolean> = [
    (d) => d >= 335 && d <= 395,
    (d) => d >= RECENT_DAYS && d <= 42,
    () => true,
  ];
  for (const inWindow of windows) {
    const candidates = withAge.filter(({ days }) => inWindow(days));
    if (candidates.length) {
      const index = Math.min(candidates.length - 1, Math.floor(random * candidates.length));
      const { r, days } = candidates[index];
      return { reflection: r, firstLine: firstLine(r.content), label: agoLabel(days) };
    }
  }
  return null;
}

export interface StripWeek extends ReflectionPeriod {
  satisfaction: number | null;
  written: boolean;
}

/** The last `count` weeks up to and including the due week, oldest first. */
export function satisfactionStrip(
  satisfactionByWeek: Map<string, number | null>,
  writtenWeekStarts: Set<string>,
  today: Date,
  count = 12,
): StripWeek[] {
  const lastStart = dueWeekPeriod(today).startDate;
  return Array.from({ length: count }, (_, i) => {
    const startDate = addDays(lastStart, -7 * (count - 1 - i));
    return {
      type: 'weekly' as const,
      startDate,
      endDate: addDays(startDate, 6),
      satisfaction: satisfactionByWeek.get(startDate) ?? null,
      written: writtenWeekStarts.has(startDate),
    };
  });
}
