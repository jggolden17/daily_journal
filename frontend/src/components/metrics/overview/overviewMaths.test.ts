import { describe, expect, it } from 'vitest';
import { mergeDays } from '../../../utils/metricDays';
import { datesBetween } from '../../../utils/metricsRange';
import type { DailyMetrics } from '../../../types/metrics';
import {
  clockFromEvening,
  dateTicks,
  formatHours,
  labelAnchor,
  missingProductivity,
  moodBand,
  moodVolPoints,
  niceDomain,
  rollingMean,
  sleepDomain,
  stackProductivity,
  tileFigures,
  whiskerHalf,
} from './overviewMaths';

const days = (from: string, to: string, metrics: DailyMetrics[]) => mergeDays(from, to, metrics, []);

describe('whiskers', () => {
  it('scales 0.4 mood points per step above 1', () => {
    expect(whiskerHalf(1)).toBe(0);
    expect(whiskerHalf(4)).toBeCloseTo(1.2);
    expect(whiskerHalf(7)).toBeCloseTo(2.4);
  });

  it('applies the assumed-4 rule only once tracking has begun', () => {
    const ds = days('2026-12-01', '2026-12-04', [
      { date: '2026-12-01', overall_mood: 4 },
      { date: '2026-12-02', overall_mood: 5, mood_volatility: 3 },
      { date: '2026-12-03', overall_mood: 6 },
      { date: '2026-12-04', mood_volatility: 5 },
    ]);
    const pts = moodVolPoints(ds, '2026-12-02');
    expect(pts[0]).toMatchObject({ mood: 4, assumed: false, lo: null, hi: null });
    expect(pts[1]).toMatchObject({ assumed: false, volatility: 3 });
    expect(pts[1].lo).toBeCloseTo(4.2);
    expect(pts[1].hi).toBeCloseTo(5.8);
    expect(pts[2]).toMatchObject({ assumed: true, volatility: 4 });
    expect(pts[2].hi).toBe(7); // 6 + 1.2 clamped
    expect(pts[3]).toMatchObject({ mood: null, lo: null, assumed: false });
  });

  it('draws no whiskers when volatility was never logged', () => {
    const ds = days('2026-12-01', '2026-12-01', [{ date: '2026-12-01', overall_mood: 4 }]);
    expect(moodVolPoints(ds, null)[0]).toMatchObject({ assumed: false, lo: null });
  });
});

describe('rolling means and the band', () => {
  it('needs three values in the trailing seven', () => {
    expect(rollingMean([1, null, 3, 5])).toEqual([null, null, null, 3]);
    expect(rollingMean([1, 1, 1, 1, 1, 1, 1, 8])[7]).toBeCloseTo((6 + 8) / 7);
  });

  it('is 7-day mood ± mean swing, absent before tracking', () => {
    const metrics: DailyMetrics[] = datesBetween('2026-12-01', '2026-12-10').map((date, i) => ({
      date,
      overall_mood: 4,
      mood_volatility: i >= 3 ? 4 : null,
    }));
    const pts = moodVolPoints(days('2026-12-01', '2026-12-10', metrics), '2026-12-04');
    const band = moodBand(pts);
    expect(band[2]).toBeNull(); // three moods but no swing yet
    expect(band[3]).toMatchObject({ centre: 4 });
    expect(band[3]!.lo).toBeCloseTo(2.8);
    expect(band[3]!.hi).toBeCloseTo(5.2);
  });
});

describe('productivity', () => {
  it('stacks whatever is logged', () => {
    const ds = days('2026-12-05', '2026-12-08', [
      { date: '2026-12-05', personal_productivity: 5 },
      { date: '2026-12-07', paid_productivity: 4, personal_productivity: 3 },
      { date: '2026-12-08', paid_productivity: 6 },
    ]);
    const s = stackProductivity(ds);
    expect(s.map((x) => x.total)).toEqual([5, null, 7, 6]);
    expect(s[0]).toMatchObject({ paid: 0, personal: 5 });
    expect(labelAnchor(s)).toBe(2);
  });

  it('marks missing paid on weekdays and missing personal on any day, before today only', () => {
    // Fri 4 Dec to Tue 8 Dec; today is Tue 8 Dec.
    const ds = days('2026-12-04', '2026-12-08', [
      { date: '2026-12-04', paid_productivity: 5 },
      { date: '2026-12-05', personal_productivity: 4 },
      { date: '2026-12-07', paid_productivity: 6, personal_productivity: 3 },
    ]);
    expect(missingProductivity(ds, '2026-12-08', { skipPaidAtWeekends: true, firstPaid: '2026-01-01', firstPersonal: '2026-01-01' })).toEqual([
      { paid: false, personal: true },
      { paid: false, personal: false },
      { paid: false, personal: true },
      { paid: false, personal: false },
      { paid: false, personal: false },
    ]);
  });

  it('leaves placeholders out of the totals', () => {
    const ds = days('2026-12-07', '2026-12-08', [{ date: '2026-12-08', paid_productivity: 6 }]);
    expect(stackProductivity(ds).map((x) => x.total)).toEqual([null, 6]);
    expect(missingProductivity(ds, '2026-12-09', { skipPaidAtWeekends: true, firstPaid: '2026-01-01', firstPersonal: '2026-01-01' })).toEqual([
      { paid: true, personal: true },
      { paid: false, personal: true },
    ]);
  });

  it('starts each part at its first logged score', () => {
    // Mon 7 Dec to Wed 9 Dec: paid first logged 8 Dec, personal never.
    const ds = days('2026-12-07', '2026-12-09', []);
    expect(missingProductivity(ds, '2026-12-10', { skipPaidAtWeekends: true, firstPaid: '2026-12-08', firstPersonal: null })).toEqual([
      { paid: false, personal: false },
      { paid: true, personal: false },
      { paid: true, personal: false },
    ]);
  });

  it('marks missing paid at weekends when paid is tracked at weekends', () => {
    const ds = days('2026-12-05', '2026-12-05', []);
    expect(missingProductivity(ds, '2026-12-08', { skipPaidAtWeekends: false, firstPaid: '2026-01-01', firstPersonal: '2026-01-01' })).toEqual([{ paid: true, personal: true }]);
  });
});

describe('dates and times', () => {
  it('labels every day on a week', () => {
    const ticks = dateTicks(datesBetween('2026-12-14', '2026-12-20'), 40);
    expect(ticks.map((t) => t.label)).toEqual(['Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19', 'Sun 20']);
  });

  it('labels each Monday on 30 days', () => {
    const ticks = dateTicks(datesBetween('2026-11-21', '2026-12-20'), 10);
    expect(ticks).toEqual([
      { index: 2, label: '23 Nov' },
      { index: 9, label: '30 Nov' },
      { index: 16, label: '7 Dec' },
      { index: 23, label: '14 Dec' },
    ]);
  });

  it('labels the 1st and 15th on 90 days', () => {
    const ticks = dateTicks(datesBetween('2026-09-22', '2026-12-20'), 3.5);
    expect(ticks.map((t) => t.label)).toEqual(['1 Oct', '15 Oct', '1 Nov', '15 Nov', '1 Dec', '15 Dec']);
  });

  it('labels each month on a year, with the year on January', () => {
    const ticks = dateTicks(datesBetween('2025-12-21', '2026-12-20'), 1);
    expect(ticks.map((t) => t.label)).toEqual(['Jan 2026', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  });

  it('thins labels that would crowd', () => {
    const ticks = dateTicks(datesBetween('2025-12-21', '2026-12-20'), 0.5);
    expect(ticks.map((t) => t.label)).toEqual(['Jan 2026', 'Mar', 'May', 'Jul', 'Sep', 'Nov']);
  });

  it('labels the slot holding the boundary when slots are weeks', () => {
    const weeks = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
    expect(dateTicks(weeks, 30).map((t) => t.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('formats clock and hours', () => {
    expect(clockFromEvening(5.5)).toBe('23:30');
    expect(clockFromEvening(13)).toBe('07:00');
    expect(formatHours(7.15)).toBe('7h 09m');
  });

  it('widens the sleep domain in 3-hour steps', () => {
    expect(sleepDomain([])).toEqual([3, 15]);
    expect(sleepDomain([{ start: 1.5, end: 16 }])).toEqual([0, 18]);
  });
});

describe('tiles', () => {
  it('compares the last 30 days with the 30 before', () => {
    const metrics = datesBetween('2026-10-22', '2026-12-20').map((date, i) => ({ date, overall_mood: i < 30 ? 4 : 5 }));
    const f = tileFigures(days('2026-10-22', '2026-12-20', metrics));
    expect(f.mood).toBe(5);
    expect(f.moodDelta).toBe(1);
    expect(f.steps).toBeNull();
  });
});

describe('free domains', () => {
  it('labels both ends with nice ticks', () => {
    const { domain, ticks } = niceDomain([52, 62]);
    expect(ticks[0]).toBe(domain[0]);
    expect(ticks[ticks.length - 1]).toBe(domain[1]);
    expect(domain[0]).toBeLessThan(52);
    expect(domain[1]).toBeGreaterThan(62);
    expect(niceDomain([3000, 16000], { zero: true }).domain[0]).toBe(0);
  });
});

describe('free domain steps', () => {
  it('keeps a few ticks for a wide spread', () => {
    const { ticks } = niceDomain([28.4, 54.9]);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(6);
  });
});
