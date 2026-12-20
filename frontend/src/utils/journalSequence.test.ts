import { describe, expect, it } from 'vitest';
import { monthStop, nextStop, previousStop, stopPath, weekStop, type Stop } from './journalSequence';

const day = (date: string): Stop => ({ kind: 'day', date });

function walk(from: Stop, steps: number): Stop[] {
  const out = [from];
  for (let i = 0; i < steps; i += 1) out.push(nextStop(out[out.length - 1]));
  return out;
}

describe('journalSequence', () => {
  it('puts a week after its Sunday and Monday after the week', () => {
    expect(walk(day('2026-12-19'), 3).map(stopPath)).toEqual([
      '/day/2026-12-19',
      '/day/2026-12-20',
      '/week/2026-12-14',
      '/day/2026-12-21',
    ]);
  });

  it('puts a month ending mid-week after the week holding its last day', () => {
    expect(walk(day('2027-01-03'), 3).map(stopPath)).toEqual([
      '/day/2027-01-03',
      '/week/2026-12-28',
      '/month/2026-12',
      '/day/2027-01-04',
    ]);
  });

  it('puts a month ending on a Sunday straight after its own week', () => {
    expect(walk(day('2027-01-31'), 3).map(stopPath)).toEqual([
      '/day/2027-01-31',
      '/week/2027-01-25',
      '/month/2027-01',
      '/day/2027-02-01',
    ]);
  });

  it('carries on across the year boundary without a month stop mid-week', () => {
    expect(walk(day('2026-12-30'), 2).map(stopPath)).toEqual(['/day/2026-12-30', '/day/2026-12-31', '/day/2027-01-01']);
  });

  it('handles a month ending on a Monday', () => {
    // 31 Aug 2026 is a Monday: August comes after the week 31 Aug - 6 Sep.
    expect(walk(day('2026-09-06'), 3).map(stopPath)).toEqual([
      '/day/2026-09-06',
      '/week/2026-08-31',
      '/month/2026-08',
      '/day/2026-09-07',
    ]);
  });

  it('makes previous the exact inverse of next over a year', () => {
    let stop: Stop = day('2026-01-01');
    for (let i = 0; i < 450; i += 1) {
      const next = nextStop(stop);
      expect(previousStop(next)).toEqual(stop);
      stop = next;
    }
  });

  it('builds week and month stops from any day inside them', () => {
    expect(weekStop('2026-12-17')).toEqual({ kind: 'week', startDate: '2026-12-14', endDate: '2026-12-20' });
    expect(weekStop('2026-12-20')).toEqual({ kind: 'week', startDate: '2026-12-14', endDate: '2026-12-20' });
    expect(monthStop('2027-02-10')).toEqual({ kind: 'month', startDate: '2027-02-01', endDate: '2027-02-28' });
  });
});
