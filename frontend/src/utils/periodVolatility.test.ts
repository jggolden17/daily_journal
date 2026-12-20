import { describe, expect, it } from 'vitest';
import { moodRmssd, periodVolatility, volatilityParts } from './periodVolatility';

function week(moods: Array<number | null>, vols: Array<number | null>, start = '2026-12-14') {
  const [y, m, d] = start.split('-').map(Number);
  return moods.map((mood, i) => {
    const date = new Date(y, m - 1, d + i);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date: key, overall_mood: mood, mood_volatility: vols[i] };
  });
}

describe('periodVolatility', () => {
  it('scores a steady week low and a swinging week high, at the same average mood', () => {
    const steady = periodVolatility(week([5, 5, 4, 5, 5, 4, 5], [2, 3, 2, 2, 3, 2, 2]), '2026-12-14', '2026-12-20');
    const swinging = periodVolatility(week([3, 6, 4, 6, 3, 6, 5], [4, 5, 3, 5, 4, 5, 4]), '2026-12-14', '2026-12-20');
    expect(steady.within).toBeCloseTo(16 / 7);
    expect(steady.between).toBeCloseTo(1 + 6 * (Math.sqrt(4 / 6) / 3));
    expect(swinging.combined!).toBeGreaterThan(steady.combined! + 2);
  });

  it('counts only adjacent rated days for the day-to-day part', () => {
    // Pairs: (5,5) and (4,6) only; the gap breaks the others.
    expect(moodRmssd([5, 5, null, 4, 6])).toBeCloseTo(Math.sqrt(2));
    expect(moodRmssd([5, null, 4, null, 6])).toBeNull();
  });

  it('caps the day-to-day part at 7', () => {
    const v = periodVolatility(week([1, 7, 1, 7, 1, 7, 1], [null, null, null, null, null, null, null]), '2026-12-14', '2026-12-20');
    expect(v.between).toBe(7);
    expect(v.within).toBeNull();
    expect(v.combined).toBe(7);
  });

  it('falls back to the recorded part alone, and to null with too little data', () => {
    const onlyRecorded = periodVolatility(week([5, null, 4, null, 6, null, null], [3, 3, 4, null, null, null, null]), '2026-12-14', '2026-12-20');
    expect(onlyRecorded.between).toBeNull();
    expect(onlyRecorded.combined).toBeCloseTo(10 / 3);
    expect(periodVolatility(week([5, null], [2, null]), '2026-12-14', '2026-12-20').combined).toBeNull();
  });

  it('ignores days outside the period and spans months', () => {
    const days = week([7, 4, 4, 4, 1], [7, 2, 2, 2, 7], '2026-12-30');
    const v = periodVolatility(days, '2026-12-31', '2027-01-02');
    expect(v.between).toBe(1);
    expect(v.within).toBe(2);
  });

  it('describes its parts, and nothing when there is no figure', () => {
    expect(volatilityParts({ within: 2.25, between: 3.2, combined: 2.7 })).toBe('2.3 in-day · 3.2 across');
    expect(volatilityParts({ within: null, between: 4, combined: 4 })).toBe('– in-day · 4.0 across');
    expect(volatilityParts({ within: null, between: null, combined: null })).toBe('');
  });
});
