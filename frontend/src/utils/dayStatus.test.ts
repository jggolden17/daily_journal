import { describe, expect, it } from 'vitest';
import { doneInLast, missingDayRatings, sleepKnown, streak } from './dayStatus';
import type { CalendarEntry } from '../types/journal';

const day = (date: string, hasEntry: boolean, hasCompleteMetrics = false): CalendarEntry => ({ date, hasEntry, hasCompleteMetrics });

describe('streak', () => {
  const days = [day('2026-12-16', false), day('2026-12-17', true), day('2026-12-18', true), day('2026-12-19', true)];

  it('counts back from yesterday when today is not done yet', () => {
    expect(streak(days, 'written', '2026-12-20')).toBe(3);
  });

  it('includes today when it is done', () => {
    expect(streak([...days, day('2026-12-20', true)], 'written', '2026-12-20')).toBe(4);
  });

  it('is zero when yesterday was missed', () => {
    expect(streak(days.slice(0, 3), 'written', '2026-12-20')).toBe(0);
  });
});

describe('doneInLast', () => {
  it('counts the window ending yesterday', () => {
    const days = [day('2026-12-13', true), day('2026-12-14', true), day('2026-12-19', true), day('2026-12-20', true)];
    expect(doneInLast(days, 'written', '2026-12-20', 7)).toBe(3);
  });
});

describe('missingDayRatings', () => {
  it('lists empty ratings', () => {
    expect(missingDayRatings({ date: '2026-12-18', overall_mood: 5 }, '2026-12-18', { skipPaidAtWeekends: true })).toEqual([
      'mood_volatility',
      'physical_activity',
      'paid_productivity',
      'personal_productivity',
    ]);
  });

  it('skips paid productivity at weekends when asked', () => {
    // 2026-12-20 is a Sunday
    expect(missingDayRatings(null, '2026-12-20', { skipPaidAtWeekends: true })).not.toContain('paid_productivity');
    expect(missingDayRatings(null, '2026-12-20', { skipPaidAtWeekends: false })).toContain('paid_productivity');
  });
});

describe('sleepKnown', () => {
  it('needs both times', () => {
    expect(sleepKnown({ date: 'x', asleep_by: 'a' })).toBe(false);
    expect(sleepKnown({ date: 'x', asleep_by: 'a', awoke_at: 'b' })).toBe(true);
  });
});
