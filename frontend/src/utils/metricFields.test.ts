import { describe, expect, it } from 'vitest';
import { METRIC_FIELDS, METRIC_FIELDS_BY_KEY, metricValuesEqual, storedProblems } from './metricFields';

const DAY = '2026-03-10';
const local = (y: number, m: number, d: number, h: number, min: number) =>
  new Date(y, m - 1, d, h, min).toISOString();

const asleep = METRIC_FIELDS_BY_KEY.asleep_by;
const awoke = METRIC_FIELDS_BY_KEY.awoke_at;
const mood = METRIC_FIELDS_BY_KEY.overall_mood;
const paid = METRIC_FIELDS_BY_KEY.paid_productivity;

describe('metric field definitions', () => {
  it('covers every editable DailyMetrics field once', () => {
    expect(METRIC_FIELDS.map((f) => f.key)).toEqual([
      'went_to_bed_at',
      'asleep_by',
      'awoke_at',
      'out_of_bed_at',
      'sleep_quality',
      'physical_activity',
      'overall_mood',
      'mood_volatility',
      'paid_productivity',
      'personal_productivity',
    ]);
  });

  it('treats empty or blank text as a clear for every field', () => {
    for (const field of METRIC_FIELDS) {
      expect(field.parse('', DAY)).toEqual({ ok: true, value: null });
      expect(field.parse('   ', DAY)).toEqual({ ok: true, value: null });
      expect(field.format(null, DAY)).toBe('');
      expect(field.format(undefined, DAY)).toBe('');
    }
  });
});

describe('1–7 scales', () => {
  it.each([
    ['1', 1],
    ['7', 7],
    [' 4 ', 4],
    ['5.0', 5],
  ])('accepts %j', (text, value) => {
    expect(mood.parse(text, DAY)).toEqual({ ok: true, value });
  });

  it.each(['0', '8', '4.5', 'abc', '-1', '1e1', '4,0', 'NaN'])('rejects %j with a reason', (text) => {
    const result = mood.parse(text, DAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('whole number from 1 to 7');
  });

  it('formats integers', () => {
    expect(mood.format(3, DAY)).toBe('3');
  });

  it('flags old stored values that break the scale', () => {
    expect(mood.storedProblem(9)).toContain('whole number from 1 to 7');
    expect(mood.storedProblem(4)).toBeNull();
  });
});

describe('productivity numbers', () => {
  it.each([
    ['1', 1],
    ['5', 5],
    ['5.5', 5.5],
    ['7', 7],
    ['7.0', 7],
  ])('accepts %j (1 to 7, decimals allowed)', (text, value) => {
    expect(paid.parse(text, DAY)).toEqual({ ok: true, value });
  });

  it.each(['0', '.5', '0.99', '7.01', '8', '12', '-3', 'abc', '5,5', 'Infinity', '1e3', '5 hours'])('rejects %j', (text) => {
    const result = paid.parse(text, DAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('number from 1 to 7');
  });

  it('flags old stored values outside 1 to 7 but formats them as stored', () => {
    expect(paid.format(9, DAY)).toBe('9');
    expect(paid.storedProblem(9)).toContain('outside 1 to 7');
    expect(paid.storedProblem(0.5)).toContain('outside 1 to 7');
    expect(paid.storedProblem(6.5)).toBeNull();
    expect(paid.storedProblem(null)).toBeNull();
  });

  it('round-trips through format', () => {
    expect(paid.parse(paid.format(6.25, DAY), DAY)).toEqual({ ok: true, value: 6.25 });
  });
});

describe('times', () => {
  it('puts a bedtime from 15:00 on the previous day and an earlier one on the day itself', () => {
    expect(asleep.parse('23:15', DAY)).toEqual({ ok: true, value: local(2026, 3, 9, 23, 15) });
    expect(asleep.parse('00:40', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 0, 40) });
    expect(asleep.parse('14:30', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 14, 30) });
    expect(asleep.parse('14:59', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 14, 59) });
    expect(asleep.parse('15:00', DAY)).toEqual({ ok: true, value: local(2026, 3, 9, 15, 0) });
    expect(asleep.parse('2:59pm', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 14, 59) });
    expect(asleep.parse('3pm', DAY)).toEqual({ ok: true, value: local(2026, 3, 9, 15, 0) });
  });

  it('formats either side of the 15:00 cut-off as a bare time', () => {
    expect(asleep.format(local(2026, 3, 10, 14, 59), DAY)).toBe('14:59');
    expect(asleep.format(local(2026, 3, 9, 15, 0), DAY)).toBe('15:00');
    expect(asleep.format(local(2026, 3, 10, 15, 0), DAY)).toBe('2026-03-10 15:00');
  });

  it('puts waking times on the day itself', () => {
    expect(awoke.parse('07:05', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 7, 5) });
    expect(awoke.parse('13:00', DAY)).toEqual({ ok: true, value: local(2026, 3, 10, 13, 0) });
  });

  it('handles the previous day across a month boundary', () => {
    expect(asleep.parse('22:00', '2026-03-01')).toEqual({ ok: true, value: local(2026, 2, 28, 22, 0) });
  });

  it.each([
    ['7:30am', 7, 30],
    ['7:30 AM', 7, 30],
    ['7pm', 19, 0],
    ['12am', 0, 0],
    ['12:15pm', 12, 15],
    ['07:30:00', 7, 30],
  ])('accepts %j', (text, h, m) => {
    expect(awoke.parse(text, DAY)).toEqual({ ok: true, value: local(2026, 3, 10, h, m) });
  });

  it('accepts an explicit date and time', () => {
    expect(asleep.parse('2026-03-08 21:30', DAY)).toEqual({ ok: true, value: local(2026, 3, 8, 21, 30) });
    expect(asleep.parse('2026-03-08T21:30', DAY)).toEqual({ ok: true, value: local(2026, 3, 8, 21, 30) });
  });

  it.each(['24:00', '7:60', '23', '13pm', '0am', 'late', '2026-02-30 21:00', '7.30'])('rejects %j', (text) => {
    const result = awoke.parse(text, DAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('not a time');
  });

  it('formats as a bare time when the date is the inferred one', () => {
    expect(asleep.format(local(2026, 3, 9, 23, 15), DAY)).toBe('23:15');
    expect(asleep.format(local(2026, 3, 10, 1, 0), DAY)).toBe('01:00');
    expect(awoke.format(local(2026, 3, 10, 7, 5), DAY)).toBe('07:05');
  });

  it('includes the date when it differs from the inferred one, so text round-trips', () => {
    const odd = local(2026, 3, 8, 21, 30);
    const text = asleep.format(odd, DAY);
    expect(text).toBe('2026-03-08 21:30');
    expect(asleep.parse(text, DAY)).toEqual({ ok: true, value: odd });
  });

  it('compares times as instants', () => {
    expect(metricValuesEqual(asleep, '2026-03-09T23:15:00Z', '2026-03-09T23:15:00.000Z')).toBe(true);
    expect(metricValuesEqual(asleep, '2026-03-09T23:15:00Z', null)).toBe(false);
    expect(metricValuesEqual(mood, null, null)).toBe(true);
  });
});

describe('storedProblems', () => {
  it('lists each field holding a value that breaks the current rules', () => {
    expect(storedProblems({ date: DAY, paid_productivity: 9, overall_mood: 5, personal_productivity: 3.5 })).toEqual([
      'Paid productivity: Stored value 9 is outside 1 to 7',
    ]);
    expect(storedProblems(null)).toEqual([]);
  });
});
