import { describe, expect, it } from 'vitest';
import { DIVERGING_1_7, QUALITY_BINS, QUALITY_EDGE } from '../../../theme';
import type { MetricDay } from '../../../utils/metricDays';
import {
  binCell,
  binLabels,
  binOf,
  calendarRange,
  comparisonPeriods,
  divergingCell,
  formatDelta,
  METRICS,
  metricsOf,
  nowLegendLabel,
  overallProductivity,
  periodMean,
  quintileEdges,
  rangeLabel,
  rowScale,
  weekdayMon,
} from './patternsLogic';

const day = (date: string, metrics: MetricDay['metrics'] = null, hoursAsleep: number | null = null): MetricDay => ({
  date,
  metrics,
  health: null,
  hoursAsleep,
  window: null,
  toBed: null,
  outOfBed: null,
  naps: [], awake: [],
});

describe('quintile bins', () => {
  it('puts about a fifth of the values in each bin', () => {
    const values = Array.from({ length: 100 }, (_, i) => 4 + i * 0.04); // 4h to ~8h
    const edges = quintileEdges(values, 'hours')!;
    expect(edges).toEqual([4.75, 5.5, 6.5, 7.25]);
    const counts = [0, 0, 0, 0, 0];
    values.forEach((v) => counts[binOf(v, edges)]++);
    counts.forEach((c) => expect(c).toBeGreaterThanOrEqual(15));
    expect(counts.reduce((a, b) => a + b)).toBe(100);
  });

  it('ignores nulls and rounds steps to hundreds', () => {
    expect(quintileEdges([null, 1234, 5678, 9012, 3456, 7890], 'steps')).toEqual([3500, 5700, 7900, 9000]);
    expect(quintileEdges([null, null], 'hours')).toBeNull();
  });

  it('counts a value on an edge into the upper bin', () => {
    expect(binOf(5, [5, 6, 7, 8])).toBe(1);
    expect(binOf(4.99, [5, 6, 7, 8])).toBe(0);
    expect(binOf(9, [5, 6, 7, 8])).toBe(4);
  });

  it('labels the bins and outlines only the lightest', () => {
    expect(binLabels([5, 6, 6.5, 7.25], 'hours')).toEqual(['< 5h00', '5h00–6h00', '6h00–6h30', '6h30–7h15', '≥ 7h15']);
    expect(binLabels([5000, 7500, 9000, 11000], 'steps')).toEqual(['< 5k', '5k–7.5k', '7.5k–9k', '9k–11k', '≥ 11k']);
    expect(binCell(0)).toEqual({ fill: QUALITY_BINS[0], stroke: QUALITY_EDGE });
    expect(binCell(4)).toEqual({ fill: QUALITY_BINS[4], stroke: null });
  });
});

describe('divergingCell', () => {
  it('maps 1-7 onto the diverging scale around a neutral 4', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((v) => divergingCell(v).fill)).toEqual([...DIVERGING_1_7]);
    expect(divergingCell(4).stroke).not.toBeNull();
    expect(divergingCell(7).stroke).toBeNull();
  });

  it('rounds and clamps, and flips for high-is-bad scales', () => {
    expect(divergingCell(4.5).fill).toBe(DIVERGING_1_7[4]);
    expect(divergingCell(0).fill).toBe(DIVERGING_1_7[0]);
    expect(divergingCell(9).fill).toBe(DIVERGING_1_7[6]);
    expect(divergingCell(7, true).fill).toBe(DIVERGING_1_7[0]);
    expect(divergingCell(1, true).fill).toBe(DIVERGING_1_7[6]);
  });
});

describe('overallProductivity', () => {
  it('is the mean of paid and personal, or the one logged', () => {
    expect(overallProductivity(4, 6)).toBe(5);
    expect(overallProductivity(null, 6)).toBe(6);
    expect(overallProductivity(3, undefined)).toBe(3);
    expect(overallProductivity(null, null)).toBeNull();
  });

  it('feeds the Overall metric', () => {
    const overall = METRICS.find((m) => m.id === 'overall')!;
    expect(overall.value(day('2026-12-01', { date: '2026-12-01', paid_productivity: 2, personal_productivity: 5 }))).toBe(3.5);
  });
});

describe('metric options', () => {
  it('hides steps without Fitbit', () => {
    expect(metricsOf('activity', false).map((m) => m.id)).toEqual(['score']);
    expect(metricsOf('activity', true).map((m) => m.id)).toEqual(['score', 'steps']);
  });

  it('computes quality-adjusted sleep only with hours and a rating', () => {
    const qa = METRICS.find((m) => m.id === 'qualityAdjusted')!;
    expect(qa.value(day('2026-12-01', { date: '2026-12-01', sleep_quality: 4 }, 8))).toBeCloseTo(6);
    expect(qa.value(day('2026-12-01', null, 8))).toBeNull();
  });
});

describe('calendar', () => {
  it('spans from the 1st, 11 months back, to today', () => {
    expect(calendarRange('2026-12-20')).toEqual({ from: '2026-01-01', to: '2026-12-20' });
    expect(calendarRange('2026-03-05')).toEqual({ from: '2025-04-01', to: '2026-03-05' });
  });

  it('numbers weekdays from Monday', () => {
    expect(weekdayMon('2026-12-21')).toBe(0); // Monday
    expect(weekdayMon('2026-12-20')).toBe(6); // Sunday
  });
});

describe('comparisonPeriods', () => {
  const today = '2026-12-20';

  it('compares this month to date with the whole of last month', () => {
    const c = comparisonPeriods('lastMonth', today);
    expect(c.now).toEqual({ from: '2026-12-01', to: '2026-12-20', label: '1–20 Dec' });
    expect(c.before).toEqual({ from: '2026-11-01', to: '2026-11-30', label: 'November' });
    expect(nowLegendLabel(c.now, today)).toBe('December so far (1–20)');
  });

  it('takes the three whole months before', () => {
    expect(comparisonPeriods('last3Months', today).before).toEqual({ from: '2026-09-01', to: '2026-11-30', label: 'Sep–Nov' });
    expect(comparisonPeriods('last3Months', '2026-02-10').before).toEqual({ from: '2025-11-01', to: '2026-01-31', label: 'Nov 2025 – Jan 2026' });
  });

  it('takes the whole of the same month last year', () => {
    expect(comparisonPeriods('sameMonthLastYear', today).before).toEqual({ from: '2025-12-01', to: '2025-12-31', label: 'December 2025' });
    expect(comparisonPeriods('sameMonthLastYear', '2028-02-29').before).toEqual({ from: '2027-02-01', to: '2027-02-28', label: 'February 2027' });
  });

  it('handles January and the 1st of a month', () => {
    const c = comparisonPeriods('lastMonth', '2027-01-01');
    expect(c.now.label).toBe('1 Jan');
    expect(c.before).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026' });
    expect(nowLegendLabel(c.now, '2027-01-01')).toBe('January so far (1st)');
  });

  it('uses both custom ranges as given', () => {
    const c = comparisonPeriods('custom', today, {
      now: { from: '2026-12-01', to: '2026-12-20' },
      before: { from: '2026-10-15', to: '2026-11-14' },
    });
    expect(c.now.label).toBe('1–20 Dec');
    expect(c.before.label).toBe('15 Oct – 14 Nov');
    expect(() => comparisonPeriods('custom', today)).toThrow();
  });

  it('labels ranges across years', () => {
    expect(rangeLabel('2025-12-28', '2026-01-03', 2026)).toBe('28 Dec 2025 – 3 Jan 2026');
    expect(rangeLabel('2025-03-01', '2025-03-09', 2026)).toBe('1–9 Mar 2025');
  });
});

describe('periodMean and rowScale', () => {
  it('averages the days with a value inside the period', () => {
    const mood = METRICS.find((m) => m.id === 'mood')!;
    const days = [
      day('2026-11-30', { date: '2026-11-30', overall_mood: 1 }),
      day('2026-12-01', { date: '2026-12-01', overall_mood: 4 }),
      day('2026-12-02', { date: '2026-12-02', overall_mood: 6 }),
      day('2026-12-03'),
    ];
    expect(periodMean(days, { from: '2026-12-01', to: '2026-12-31' }, mood)).toEqual({ value: 5, n: 2 });
  });

  it('keeps ratings on 1-7 and widens hours and steps to fit', () => {
    expect(rowScale('rating', [2, 3])).toEqual({ lo: 1, hi: 7 });
    expect(rowScale('hours', [6.5, 7.2])).toEqual({ lo: 4, hi: 9 });
    expect(rowScale('hours', [3.4, 9.6])).toEqual({ lo: 3, hi: 10 });
    expect(rowScale('steps', [8000, 17200])).toEqual({ lo: 0, hi: 20000 });
  });
});

describe('formatDelta', () => {
  it('shows small hour changes in minutes', () => {
    expect(formatDelta(0.22, 'hours')).toBe('13m');
    expect(formatDelta(1.25, 'hours')).toBe('1h15');
    expect(formatDelta(0.6, 'rating')).toBe('0.6');
    expect(formatDelta(600, 'steps')).toBe('0.6k');
  });
});
