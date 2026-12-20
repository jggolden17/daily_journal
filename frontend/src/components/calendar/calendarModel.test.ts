import { describe, expect, it } from 'vitest';
import type { CalendarEntry } from '../../types/journal';
import {
  buildGrid,
  countLastDays,
  currentStreak,
  dayMarks,
  gridRange,
  indexEntries,
  rangeLabel,
  reflectionState,
  shortRange,
} from './calendarModel';
import { localDateKey } from '../../utils/reflectionStatus';

const TODAY = new Date(2026, 11, 20); // Sunday 20 Dec 2026

function entry(date: string, flags: Partial<CalendarEntry> = {}): CalendarEntry {
  return { date, hasEntry: true, hasMetrics: true, hasCompleteMetrics: true, hasSleepMetrics: true, ...flags };
}

describe('dayMarks', () => {
  it('maps flags to bars, with some ratings as partial', () => {
    expect(dayMarks(entry('2026-12-01', { hasCompleteMetrics: false, hasSleepMetrics: false }))).toEqual({
      written: 'done',
      ratings: 'partial',
      sleep: 'none',
    });
    expect(dayMarks(undefined)).toEqual({ written: 'none', ratings: 'none', sleep: 'none' });
  });
});

describe('countLastDays', () => {
  it('counts days done in the window ending today', () => {
    const byDate = indexEntries([
      entry('2026-12-20'),
      entry('2026-12-19', { hasEntry: false }),
      entry('2026-11-21'), // 30th day back, inside
      entry('2026-11-20'), // 31st day back, outside
    ]);
    expect(countLastDays(byDate, '2026-12-20', 'written', 30)).toBe(2);
    expect(countLastDays(byDate, '2026-12-20', 'ratings', 30)).toBe(3);
  });

  it('does not count partial ratings', () => {
    const byDate = indexEntries([entry('2026-12-20', { hasCompleteMetrics: false })]);
    expect(countLastDays(byDate, '2026-12-20', 'ratings', 30)).toBe(0);
  });
});

describe('currentStreak', () => {
  const run = [entry('2026-12-17'), entry('2026-12-18'), entry('2026-12-19')];

  it('counts back from yesterday when today is not done yet', () => {
    expect(currentStreak(indexEntries(run), '2026-12-20', 'written')).toBe(3);
  });

  it('includes today when today is done', () => {
    expect(currentStreak(indexEntries([...run, entry('2026-12-20')]), '2026-12-20', 'written')).toBe(4);
  });

  it('is zero when yesterday was missed', () => {
    expect(currentStreak(indexEntries([entry('2026-12-17')]), '2026-12-20', 'written')).toBe(0);
  });

  it('crosses month ends', () => {
    const byDate = indexEntries([entry('2026-11-30'), entry('2026-12-01')]);
    expect(currentStreak(byDate, '2026-12-02', 'written')).toBe(2);
  });
});

describe('buildGrid', () => {
  it('shows six Monday-start weeks ending this week', () => {
    const { start, end } = gridRange(TODAY, 0);
    expect(localDateKey(start)).toBe('2026-11-09');
    expect(localDateKey(end)).toBe('2026-12-20');
    const weeks = buildGrid(TODAY, 0).filter((r) => r.kind === 'week');
    expect(weeks).toHaveLength(6);
  });

  it('puts a month row after the week holding the month end', () => {
    const rows = buildGrid(TODAY, 0);
    const i = rows.findIndex((r) => r.kind === 'month');
    expect(rows[i]).toMatchObject({
      kind: 'month',
      label: 'November reflection',
      period: { type: 'monthly', startDate: '2026-11-01', endDate: '2026-11-30' },
    });
    const before = rows[i - 1];
    expect(before.kind === 'week' && before.days.map((d) => d.key)).toContain('2026-11-30');
    expect(rows.filter((r) => r.kind === 'month')).toHaveLength(1);
  });

  it('marks today and future days', () => {
    const wed = new Date(2026, 11, 16);
    const weeks = buildGrid(wed, 0).filter((r) => r.kind === 'week');
    const lastWeek = weeks[weeks.length - 1];
    if (lastWeek.kind !== 'week') throw new Error('no week row');
    expect(lastWeek.days.find((d) => d.isToday)?.key).toBe('2026-12-16');
    expect(lastWeek.days.filter((d) => d.isFuture).map((d) => d.key)).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
  });

  it('pages back by six weeks', () => {
    const { start, end } = gridRange(TODAY, 1);
    expect(localDateKey(start)).toBe('2026-09-28');
    expect(localDateKey(end)).toBe('2026-11-08');
    expect(rangeLabel(TODAY, 1)).toBe('28 Sep – 8 Nov');
  });
});

describe('reflectionState', () => {
  const week = { type: 'weekly' as const, startDate: '2026-12-07', endDate: '2026-12-13' };
  const month = { type: 'monthly' as const, startDate: '2026-11-01', endDate: '2026-11-30' };

  it('is read when written', () => {
    expect(reflectionState(week, new Set(['2026-12-07']), '2026-12-08')).toBe('read');
  });

  it('weekly: not yet before Sunday, due Sunday to Saturday, then missed', () => {
    expect(reflectionState(week, new Set(), '2026-12-12')).toBe('notYet');
    expect(reflectionState(week, new Set(), '2026-12-13')).toBe('due');
    expect(reflectionState(week, new Set(), '2026-12-19')).toBe('due');
    expect(reflectionState(week, new Set(), '2026-12-20')).toBe('missed');
  });

  it('monthly: due from the last day to the 7th, then missed', () => {
    expect(reflectionState(month, new Set(), '2026-11-29')).toBe('notYet');
    expect(reflectionState(month, new Set(), '2026-11-30')).toBe('due');
    expect(reflectionState(month, new Set(), '2026-12-07')).toBe('due');
    expect(reflectionState(month, new Set(), '2026-12-08')).toBe('missed');
  });
});

describe('shortRange', () => {
  it('names the month once when the week stays in one month', () => {
    expect(shortRange({ type: 'weekly', startDate: '2026-12-07', endDate: '2026-12-13' })).toBe('7–13 Dec');
    expect(shortRange({ type: 'weekly', startDate: '2026-11-30', endDate: '2026-12-06' })).toBe('30 Nov–6 Dec');
  });
});
