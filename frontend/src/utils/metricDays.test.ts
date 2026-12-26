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
          went_to_bed_at: at(9, 22, 30),
          asleep_by: at(9, 23, 30),
          awoke_at: at(10, 7),
          out_of_bed_at: at(10, 7, 30),
          naps: [
            { asleep_at: at(10, 14), awoke_at: at(10, 14, 30), quality: 5 },
            { asleep_at: at(10, 16), awoke_at: at(10, 15), quality: null },
          ],
        },
        { date: '2026-12-11', went_to_bed_at: at(10, 23, 30), asleep_by: at(10, 23), awoke_at: at(11, 7), out_of_bed_at: at(11, 6) },
      ],
      [],
    );
    expect(days[0].toBed).toEqual({ start: 4.5, end: 5.5 });
    expect(days[1].toBed).toBeNull();
    expect(days[0].outOfBed).toEqual({ start: 13, end: 13.5 });
    expect(days[0].naps).toEqual([{ start: 20, end: 20.5, quality: 5 }]);
    expect(days[1].outOfBed).toBeNull();
    expect(days[1].naps).toEqual([]);
  });

  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 10, h, m)).toISOString();
  const night = { date: '2026-12-10', asleep_by: at(0), awoke_at: at(8), awake_periods: [{ awake_from: at(3), awake_to: at(4) }] };
  const fitbit = {
    date: '2026-12-10', sleep_minutes_asleep: 560, sleep_deep_minutes: 100, sleep_light_minutes: 360, sleep_rem_minutes: 100,
    steps: null, active_zone_minutes: null, exercise_sessions: null, exercise_minutes: null, resting_heart_rate: null, hrv_avg_ms: null,
    night: { sleep_minutes_asleep: 410, sleep_deep_minutes: 80, sleep_light_minutes: 250, sleep_rem_minutes: 80 },
  };
  const merge = (extra: object, health: (typeof fitbit)[] = []) => mergeDays('2026-12-10', '2026-12-10', [{ ...night, ...extra }], health)[0];

  it('leaves awake periods out of the hours asleep', () => {
    expect(merge({}).awake).toEqual([{ start: 9, end: 10 }]);
    expect(merge({}).hoursAsleep).toBeCloseTo(7);
  });

  it("uses the night's own figures for imported times, else the whole record", () => {
    expect(merge({ field_sources: { awoke_at: 'google' } }, [fitbit]).hoursAsleep).toBeCloseTo(410 / 60);
    expect(merge({ field_sources: { awoke_at: 'manual' } }, [fitbit]).hoursAsleep).toBeCloseTo(560 / 60);
  });

  it('does not count sleep twice once the user says they got up', () => {
    const naps = [{ asleep_at: at(4), awoke_at: at(8), quality: null }];
    const day = merge({ awoke_at: at(3), awake_periods: [], naps, field_sources: { awoke_at: 'manual' } }, [fitbit]);
    expect(day.hoursAsleep).toBeCloseTo(3);
  });

  it('reads times on the clock where the user was', () => {
    expect(merge({ timezone: 'Europe/Madrid' }).window).toEqual({ start: 7, end: 15 });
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
