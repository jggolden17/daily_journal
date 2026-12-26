import { describe, expect, it } from 'vitest';
import { asleepByDateFor, nightProblem, buildMetricsPayload, rezone, spellEntry, type MetricsFormState } from './metricsPopupPayload';

const emptyForm: MetricsFormState = {
  toBedDate: '',
  toBedTime: '',
  asleepByDate: '2026-12-19',
  asleepByTime: '',
  awokeAtDate: '2026-12-20',
  awokeAtTime: '',
  outOfBedAtDate: '2026-12-20',
  outOfBedAtTime: '',
  sleepQuality: null,
  paidProductivity: null,
  personalProductivity: null,
  physicalActivity: null,
  overallMood: null,
  moodVolatility: null,
  naps: [],
  awake: [],
  timezone: null,
};

const build = (form: Partial<MetricsFormState>) =>
  buildMetricsPayload({ date: '2026-12-20', threadId: 't1', form: { ...emptyForm, ...form } });

describe('buildMetricsPayload', () => {
  it('sends every field as explicit null when nothing is filled (so saving clears it)', () => {
    const payload = build({});
    for (const key of [
      'asleep_by',
      'awoke_at',
      'out_of_bed_at',
      'sleep_quality',
      'paid_productivity',
      'personal_productivity',
      'physical_activity',
      'overall_mood',
      'mood_volatility',
      'naps',
      'awake_periods',
      'went_to_bed_at',
      'timezone',
    ] as const) {
      expect(payload).toHaveProperty(key, null);
    }
  });

  it('keeps only what has been filled', () => {
    const payload = build({ sleepQuality: 5, awokeAtTime: '07:30' });
    expect(payload.sleep_quality).toBe(5);
    expect(payload.awoke_at).toBe('2026-12-20T07:30:00.000Z');
    expect(payload.asleep_by).toBeNull();
    expect(payload.overall_mood).toBeNull();
  });

  it('treats a time with no date as empty', () => {
    expect(build({ awokeAtDate: '', awokeAtTime: '07:30' }).awoke_at).toBeNull();
  });

  it('drops incomplete naps and keeps a missing nap quality as null', () => {
    const payload = build({
      naps: [
        { id: 'a', fromDate: '2026-12-20', fromTime: '14:00', toDate: '2026-12-20', toTime: '14:30', quality: null },
        { id: 'b', fromDate: '2026-12-20', fromTime: '', toDate: '2026-12-20', toTime: '15:00', quality: 6 },
      ],
    });
    expect(payload.naps).toEqual([
      {
        asleep_at: '2026-12-20T14:00:00.000Z',
        awoke_at: '2026-12-20T14:30:00.000Z',
        quality: null,
      },
    ]);
  });
});

describe('awake periods and time zone', () => {
  const spell = spellEntry('s', '2026-12-20T03:00:00Z', '2026-12-20T04:00:00Z', 'Europe/London');

  it('reads the form on the clock where the user was', () => {
    const payload = build({ awokeAtTime: '07:30', awake: [spell], timezone: 'Europe/Madrid' });
    expect(payload.awoke_at).toBe('2026-12-20T06:30:00.000Z');
    expect(payload.awake_periods).toEqual([{ awake_from: '2026-12-20T02:00:00.000Z', awake_to: '2026-12-20T03:00:00.000Z' }]);
    expect(payload.timezone).toBe('Europe/Madrid');
  });

  it('says there were none when the stored ones are taken away', () => {
    const stored = { date: '2026-12-20', awake_periods: [{ awake_from: 'a', awake_to: 'b' }], naps: [{ asleep_at: 'a', awoke_at: 'b', quality: null }] };
    const payload = buildMetricsPayload({ date: '2026-12-20', threadId: 't1', form: emptyForm, stored });
    expect(payload.awake_periods).toEqual([]);
    expect(payload.naps).toEqual([]);
  });

  it('shows the same moment on another clock', () => {
    expect(rezone({ date: '2026-12-20', time: '23:30' }, 'Europe/London', 'Europe/Madrid')).toEqual({ date: '2026-12-21', time: '00:30' });
    expect(rezone({ date: '2026-12-20', time: '' }, 'Europe/London', 'Europe/Madrid')).toEqual({ date: '2026-12-20', time: '' });
  });

  it('rejects awake periods that are backwards or outside the night', () => {
    const times = { toBedDate: '', toBedTime: '', asleepByDate: '2026-12-19', asleepByTime: '23:00', awokeAtDate: '2026-12-20', awokeAtTime: '07:00' };
    expect(nightProblem({ ...times, awake: [spell] }, 'Europe/London')).toBeNull();
    expect(nightProblem({ ...times, awake: [{ ...spell, toTime: '02:00' }] }, 'Europe/London')).toMatch(/ends before/);
    expect(nightProblem({ ...times, awake: [{ ...spell, toTime: '08:00' }] }, 'Europe/London')).toMatch(/between/);
    expect(nightProblem({ ...times, awake: [], toBedDate: '2026-12-19', toBedTime: '22:00' }, 'Europe/London')).toBeNull();
    expect(nightProblem({ ...times, awake: [], toBedDate: '2026-12-19', toBedTime: '23:30' }, 'Europe/London')).toMatch(/after falling asleep/);
  });
});

describe('asleepByDateFor', () => {
  it.each([
    ['00:30', '2026-12-20'],
    ['14:59', '2026-12-20'],
    ['15:00', '2026-12-19'],
    ['23:30', '2026-12-19'],
  ])('puts a bedtime of %s on %s for the page 2026-12-20', (time, expected) => {
    expect(asleepByDateFor({ pageDate: '2026-12-20', time })).toBe(expected);
  });

  it('crosses a month boundary for evening bedtimes', () => {
    expect(asleepByDateFor({ pageDate: '2026-01-01', time: '22:00' })).toBe('2025-12-31');
  });
});
