import { describe, expect, it } from 'vitest';
import { asleepByDateFor, buildMetricsPayload, type MetricsFormState } from './metricsPopupPayload';

const emptyForm: MetricsFormState = {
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
    ] as const) {
      expect(payload).toHaveProperty(key, null);
    }
  });

  it('keeps only what has been filled', () => {
    const payload = build({ sleepQuality: 5, awokeAtTime: '07:30' });
    expect(payload.sleep_quality).toBe(5);
    expect(payload.awoke_at).toBe(new Date('2026-12-20T07:30').toISOString());
    expect(payload.asleep_by).toBeNull();
    expect(payload.overall_mood).toBeNull();
  });

  it('treats a time with no date as empty', () => {
    expect(build({ awokeAtDate: '', awokeAtTime: '07:30' }).awoke_at).toBeNull();
  });

  it('drops incomplete naps and keeps a missing nap quality as null', () => {
    const payload = build({
      naps: [
        { id: 'a', asleepAtTime: '14:00', awokeAtTime: '14:30', quality: null },
        { id: 'b', asleepAtTime: '', awokeAtTime: '15:00', quality: 6 },
      ],
    });
    expect(payload.naps).toEqual([
      {
        asleep_at: new Date('2026-12-20T14:00').toISOString(),
        awoke_at: new Date('2026-12-20T14:30').toISOString(),
        quality: null,
      },
    ]);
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
