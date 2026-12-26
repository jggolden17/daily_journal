// Awake in the night: "stayed in bed" is one sleep with an awake period; "got up" ends the night, and what follows is a nap.
import type { AwakePeriod, Nap } from '../types/metrics';

export interface NightParts {
  awokeAt: string | null;
  outOfBedAt: string | null;
  awake: AwakePeriod[];
  naps: Nap[];
}

const ms = (iso: string) => new Date(iso).getTime();
const byStart = (a: Nap, b: Nap) => ms(a.asleep_at) - ms(b.asleep_at);

/** End the night at awake period `index`: each stretch of sleep after it becomes a nap. */
export function gotUp(night: NightParts, index: number): NightParts {
  const spell = night.awake[index];
  if (!spell || !night.awokeAt) return night;
  const later = night.awake.slice(index + 1);
  const ends = [...later.map((p) => p.awake_from), night.awokeAt];
  const starts = [spell.awake_to, ...later.map((p) => p.awake_to)];
  const naps = starts.map((asleep_at, i): Nap => ({ asleep_at, awoke_at: ends[i], quality: null }));
  return {
    awokeAt: spell.awake_from,
    outOfBedAt: spell.awake_from,
    awake: night.awake.slice(0, index),
    naps: [...night.naps, ...naps].sort(byStart),
  };
}

/** The nap that could be more of the same sleep: the first one after waking. -1 if there is none. */
export function joinableNap(night: NightParts): number {
  if (!night.awokeAt) return -1;
  const awoke = ms(night.awokeAt);
  let best = -1;
  night.naps.forEach((nap, i) => {
    if (ms(nap.asleep_at) > awoke && ms(nap.awoke_at) > ms(nap.asleep_at) && (best < 0 || ms(nap.asleep_at) < ms(night.naps[best].asleep_at))) best = i;
  });
  return best;
}

/** Make nap `index` part of the night, with an awake period before it. */
export function stayedInBed(night: NightParts, index: number): NightParts {
  const nap = night.naps[index];
  if (!nap || !night.awokeAt) return night;
  const up = night.outOfBedAt;
  return {
    awokeAt: nap.awoke_at,
    outOfBedAt: up && ms(up) >= ms(nap.awoke_at) ? up : null,
    awake: [...night.awake, { awake_from: night.awokeAt, awake_to: nap.asleep_at }],
    naps: night.naps.filter((_, i) => i !== index),
  };
}

/** Hours awake in the night, counting only what lies between falling asleep and waking. */
export function awakeHours(awake: readonly AwakePeriod[] | null | undefined, asleepBy: string, awokeAt: string): number {
  const inside = (awake ?? []).map((p) => Math.min(ms(p.awake_to), ms(awokeAt)) - Math.max(ms(p.awake_from), ms(asleepBy)));
  return inside.reduce((t, d) => t + Math.max(0, d), 0) / 3_600_000;
}
