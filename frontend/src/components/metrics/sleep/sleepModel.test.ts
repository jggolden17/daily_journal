import { describe, expect, it } from 'vitest';
import type { HealthDay } from '../../../api/health';
import type { MetricDay } from '../../../utils/metricDays';
import {
  awakeMinutes,
  composition,
  formatClock,
  formatAwake,
  formatDiff,
  formatHM,
  nightStages,
  selectLastNight,
  summarise,
  WEEKLY_AFTER,
} from './sleepModel';

const health = (date: string, asleep: number, deep = 60, light = 240, rem = 90): HealthDay => ({
  date,
  sleep_minutes_asleep: asleep,
  sleep_deep_minutes: deep,
  sleep_light_minutes: light,
  sleep_rem_minutes: rem,
  steps: null,
  active_zone_minutes: null,
  exercise_sessions: null,
  exercise_minutes: null,
  resting_heart_rate: null,
  hrv_avg_ms: null,
});

const night = (date: string, opts: { hours?: number | null; window?: [number, number]; quality?: number; health?: HealthDay } = {}): MetricDay => ({
  date,
  metrics: opts.quality != null ? { date, sleep_quality: opts.quality } : null,
  health: opts.health ?? null,
  hoursAsleep: opts.hours ?? null,
  window: opts.window ? { start: opts.window[0], end: opts.window[1] } : null,
  toBed: null,
  outOfBed: null,
  naps: [], awake: [],
});

const dates = (n: number, start = '2026-11-01') => {
  const [y, m, d] = start.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const t = new Date(y, m - 1, d + i);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  });
};

describe('selectLastNight', () => {
  it('picks today when it has data and compares with the 30-night median', () => {
    const ds = dates(40);
    const days = ds.map((d, i) => night(d, { hours: i < 39 ? 7 + (i % 3) * 0.5 : 6.5 }));
    const last = selectLastNight(days, ds[39]);
    expect(last?.day.date).toBe(ds[39]);
    expect(last?.isToday).toBe(true);
    expect(last?.medianHours).toBe(7.5);
    expect(last?.diffFromMedian).toBe(-1);
  });

  it('falls back to the latest night with any data', () => {
    const days = [night('2026-12-18', { quality: 4 }), night('2026-12-19'), night('2026-12-20')];
    const last = selectLastNight(days, '2026-12-20');
    expect(last?.day.date).toBe('2026-12-18');
    expect(last?.isToday).toBe(false);
    expect(last?.diffFromMedian).toBeNull();
  });

  it('ignores future dates and returns null with no data', () => {
    expect(selectLastNight([night('2026-12-21', { hours: 7 })], '2026-12-20')).toBeNull();
    expect(selectLastNight([], '2026-12-20')).toBeNull();
  });
});

describe('stages', () => {
  it('derives awake minutes from the window and minutes asleep', () => {
    const d = night('2026-12-20', { window: [5, 12.5], health: health('2026-12-20', 420) });
    expect(awakeMinutes(d)).toBe(30);
    expect(nightStages(d)).toEqual({ deep: 60, light: 240, rem: 90, awake: 30 });
  });

  it('leaves awake unknown without a window, or when it would be negative', () => {
    expect(awakeMinutes(night('2026-12-20', { health: health('2026-12-20', 420) }))).toBeNull();
    expect(awakeMinutes(night('2026-12-20', { window: [5, 11], health: health('2026-12-20', 420) }))).toBeNull();
  });

  it('needs all three stages', () => {
    const h = { ...health('2026-12-20', 420), sleep_rem_minutes: null };
    expect(nightStages(night('2026-12-20', { health: h }))).toBeNull();
  });
});

describe('composition', () => {
  it('has one bar per night with stages', () => {
    const ds = dates(5);
    const days = ds.map((d, i) => night(d, i === 2 ? {} : { health: health(d, 400) }));
    const bars = composition(days);
    expect(bars.map((b) => b.date)).toEqual([ds[0], ds[1], ds[3], ds[4]]);
    expect(bars[0].nights).toBe(1);
  });

  it('averages 7-night blocks for long ranges', () => {
    const ds = dates(WEEKLY_AFTER + 5);
    const days = ds.map((d, i) => night(d, { window: [5, 13], health: health(d, 420, i % 2 ? 50 : 70) }));
    const bars = composition(days);
    expect(bars).toHaveLength(Math.ceil(days.length / 7));
    expect(bars[0]).toMatchObject({ date: ds[0], endDate: ds[6], nights: 7 });
    expect(bars[0].stages.deep).toBeCloseTo((4 * 70 + 3 * 50) / 7);
    expect(bars[0].stages.awake).toBe(60);
  });
});

describe('summarise', () => {
  it('averages hours and takes median times', () => {
    const s = summarise([
      night('2026-12-18', { hours: 7, window: [5, 12], quality: 5 }),
      night('2026-12-19', { hours: 8, window: [6, 14] }),
      night('2026-12-20'),
    ]);
    expect(s).toEqual({ nights: 3, nightsWithSleep: 2, nightsRated: 1, averageHours: 7.5, medianAsleep: 5.5, medianAwake: 13 });
  });
});

describe('formatting', () => {
  it('formats durations, differences and clock times', () => {
    expect(formatHM(424)).toBe('7h 04m');
    expect(formatDiff(-0.15)).toBe('−09m');
    expect(formatDiff(65 / 60)).toBe('+1h 05m');
    expect(formatClock(5.15)).toBe('23:09');
    expect(formatClock(12.75)).toBe('06:45');
    expect(formatAwake(30)).toBe('30m');
    expect(formatAwake(113)).toBe('1h 53m');
  });
});
