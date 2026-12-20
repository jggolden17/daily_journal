import { describe, expect, it } from 'vitest';
import { hoursAfterEveningBefore, mergeDays, median, volatilityStart } from './metricDays';
import { qualityAdjustedHours } from './metricsRange';

describe('mergeDays', () => {
  it('builds a window and prefers Fitbit hours', () => {
    const asleep = new Date(2026, 11, 9, 23, 30).toISOString();
    const awoke = new Date(2026, 11, 10, 7, 0).toISOString();
    const days = mergeDays('2026-12-10', '2026-12-11', [{ date: '2026-12-10', asleep_by: asleep, awoke_at: awoke }], []);
    expect(days).toHaveLength(2);
    expect(days[0].window).toEqual({ start: 5.5, end: 13 });
    expect(days[0].hoursAsleep).toBe(7.5);
    expect(days[1].window).toBeNull();
  });

  it('adds getting up and naps, dropping nonsense', () => {
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();
    const days = mergeDays(
      '2026-12-10',
      '2026-12-11',
      [
        {
          date: '2026-12-10',
          asleep_by: at(9, 23, 30),
          awoke_at: at(10, 7),
          out_of_bed_at: at(10, 7, 30),
          naps: [
            { asleep_at: at(10, 14), awoke_at: at(10, 14, 30), quality: 5 },
            { asleep_at: at(10, 16), awoke_at: at(10, 15), quality: null },
          ],
        },
        { date: '2026-12-11', asleep_by: at(10, 23), awoke_at: at(11, 7), out_of_bed_at: at(11, 6) },
      ],
      [],
    );
    expect(days[0].outOfBed).toEqual({ start: 13, end: 13.5 });
    expect(days[0].naps).toEqual([{ start: 20, end: 20.5, quality: 5 }]);
    expect(days[1].outOfBed).toBeNull();
    expect(days[1].naps).toEqual([]);
  });

  it('measures hours after 18:00 the evening before', () => {
    expect(hoursAfterEveningBefore(new Date(2026, 11, 10, 1, 0).toISOString(), '2026-12-10')).toBe(7);
  });
});

describe('helpers', () => {
  it('finds when volatility tracking began', () => {
    const days = mergeDays('2026-12-01', '2026-12-03', [{ date: '2026-12-02', mood_volatility: 3 }], []);
    expect(volatilityStart(days)).toBe('2026-12-02');
  });

  it('takes medians', () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('weights hours by quality', () => {
    expect(qualityAdjustedHours(8, 4)).toBeCloseTo(6);
    expect(qualityAdjustedHours(8, 7)).toBeCloseTo(7.9, 1);
    expect(qualityAdjustedHours(8, 1)).toBeCloseTo(4.1, 1);
  });
});
