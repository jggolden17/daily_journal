import { describe, expect, it } from 'vitest';
import { awakeHours, gotUp, joinableNap, stayedInBed, type NightParts } from './awakePeriods';

const at = (hhmm: string) => `2026-09-05T${hhmm}:00.000Z`;
const night: NightParts = {
  awokeAt: at('11:00'),
  outOfBedAt: at('11:10'),
  awake: [
    { awake_from: at('03:39'), awake_to: at('04:26') },
    { awake_from: at('07:00'), awake_to: at('08:00') },
  ],
  naps: [],
};

describe('awake periods', () => {
  it('got up: the night ends there and each later stretch is a nap', () => {
    const result = gotUp(night, 0);
    expect(result.awokeAt).toBe(at('03:39'));
    expect(result.outOfBedAt).toBe(at('03:39'));
    expect(result.awake).toEqual([]);
    expect(result.naps).toEqual([
      { asleep_at: at('04:26'), awoke_at: at('07:00'), quality: null },
      { asleep_at: at('08:00'), awoke_at: at('11:00'), quality: null },
    ]);
  });

  it('stayed in bed: turns it back, first nap first', () => {
    let back = gotUp(night, 0);
    back = stayedInBed(back, joinableNap(back));
    back = stayedInBed(back, joinableNap(back));
    expect(back).toEqual({ ...night, outOfBedAt: null });
  });

  it('offers no nap from before waking', () => {
    expect(joinableNap({ ...night, naps: [{ asleep_at: at('01:00'), awoke_at: at('02:00'), quality: null }] })).toBe(-1);
  });

  it('counts only awake time inside the night', () => {
    expect(awakeHours(night.awake, at('00:42'), at('07:30'))).toBeCloseTo(47 / 60 + 0.5);
    expect(awakeHours(null, at('00:42'), at('07:30'))).toBe(0);
  });
});
