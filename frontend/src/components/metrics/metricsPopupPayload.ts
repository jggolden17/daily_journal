import type { AwakePeriod, DailyMetrics, Nap } from "../../types/metrics";
import { getPreviousDay } from "../../utils/dateFormatting";
import { clockIn, HOME_ZONE, instantAt } from "../../utils/dayZone";

/** Form state for one spell (a nap or an awake period): clock times in the day's zone. */
export interface SpellFormEntry {
  id: string;
  fromDate: string;
  fromTime: string;
  toDate: string;
  toTime: string;
  /** Naps only. */
  quality: number | null;
}

/** Everything the pop-up holds, across all steps. Empty string / null means "no value". */
export interface MetricsFormState {
  toBedDate: string;
  toBedTime: string;
  asleepByDate: string;
  asleepByTime: string;
  awokeAtDate: string;
  awokeAtTime: string;
  outOfBedAtDate: string;
  outOfBedAtTime: string;
  sleepQuality: number | null;
  paidProductivity: number | null;
  personalProductivity: number | null;
  physicalActivity: number | null;
  overallMood: number | null;
  moodVolatility: number | null;
  naps: SpellFormEntry[];
  awake: SpellFormEntry[];
  /** IANA name, or null for London. */
  timezone: string | null;
}

// Bedtimes before this hour are the small hours of the page's day; from it onwards, the evening before.
const BEDTIME_CUTOFF_HOUR = 15;

/** Pick the date an "asleep by" time (HH:MM) belongs to, for the given page date (YYYY-MM-DD). */
export function asleepByDateFor({
  pageDate,
  time,
}: {
  pageDate: string;
  time: string;
}): string {
  const hours = Number(time.split(":")[0]);
  return hours < BEDTIME_CUTOFF_HOUR ? pageDate : getPreviousDay(pageDate);
}

/** Form values for a spell between two instants. */
export function spellEntry(id: string, from: string, to: string, zone: string, quality: number | null = null): SpellFormEntry {
  const start = clockIn(from, zone);
  const end = clockIn(to, zone);
  return { id, fromDate: start?.date ?? "", fromTime: start?.time ?? "", toDate: end?.date ?? "", toTime: end?.time ?? "", quality };
}

/** The instants of a spell, or null if either time is missing. */
export function spellInstants(entry: SpellFormEntry, zone: string): { from: string; to: string } | null {
  const from = instantAt(entry.fromDate, entry.fromTime, zone);
  const to = instantAt(entry.toDate, entry.toTime, zone);
  return from && to ? { from, to } : null;
}

export function napsFrom(entries: readonly SpellFormEntry[], zone: string): Nap[] {
  return entries.flatMap((entry) => {
    const at = spellInstants(entry, zone);
    return at ? [{ asleep_at: at.from, awoke_at: at.to, quality: entry.quality }] : [];
  });
}

export function awakeFrom(entries: readonly SpellFormEntry[], zone: string): AwakePeriod[] {
  return entries.flatMap((entry) => {
    const at = spellInstants(entry, zone);
    return at ? [{ awake_from: at.from, awake_to: at.to }] : [];
  });
}

/** The same moment on the clock in another zone; an empty time stays as it is. */
export function rezone(clock: { date: string; time: string }, from: string, to: string): { date: string; time: string } {
  const at = instantAt(clock.date, clock.time, from);
  return (at && clockIn(at, to)) || clock;
}

/** What is wrong with the order of the night's times, or null. */
export function nightProblem(form: Pick<MetricsFormState, "awake" | "toBedDate" | "toBedTime" | "asleepByDate" | "asleepByTime" | "awokeAtDate" | "awokeAtTime">, zone: string): string | null {
  const asleep = instantAt(form.asleepByDate, form.asleepByTime, zone);
  const awoke = instantAt(form.awokeAtDate, form.awokeAtTime, zone);
  const toBed = instantAt(form.toBedDate, form.toBedTime, zone);
  if (toBed && asleep && toBed > asleep) return "You went to bed after falling asleep. Check those two times.";
  for (const { awake_from, awake_to } of awakeFrom(form.awake, zone)) {
    if (awake_to <= awake_from) return "An awake period ends before it starts.";
    if ((asleep && awake_from <= asleep) || (awoke && awake_to >= awoke)) return "An awake period must be between falling asleep and waking up.";
  }
  return null;
}

/**
 * Build the full metrics record to save from the pop-up's form state.
 *
 * Every field is always present: an empty field is sent as null so that saving clears it,
 * rather than leaving the stored value unchanged. Naps or awake periods the user took away (`stored` had some)
 * are sent as an empty list, which says there were none.
 */
export function buildMetricsPayload({
  date,
  threadId,
  form,
  stored = null,
}: {
  date: string;
  threadId: string | undefined;
  form: MetricsFormState;
  stored?: DailyMetrics | null;
}): DailyMetrics {
  const zone = form.timezone ?? HOME_ZONE;
  const naps = napsFrom(form.naps, zone);
  const awake = awakeFrom(form.awake, zone);

  return {
    date,
    thread_id: threadId,
    went_to_bed_at: instantAt(form.toBedDate, form.toBedTime, zone),
    asleep_by: instantAt(form.asleepByDate, form.asleepByTime, zone),
    awoke_at: instantAt(form.awokeAtDate, form.awokeAtTime, zone),
    out_of_bed_at: instantAt(form.outOfBedAtDate, form.outOfBedAtTime, zone),
    sleep_quality: form.sleepQuality,
    paid_productivity: form.paidProductivity,
    personal_productivity: form.personalProductivity,
    physical_activity: form.physicalActivity,
    overall_mood: form.overallMood,
    mood_volatility: form.moodVolatility,
    naps: naps.length > 0 ? naps : stored?.naps?.length ? [] : null,
    awake_periods: awake.length > 0 ? awake : stored?.awake_periods?.length ? [] : null,
    timezone: form.timezone,
  };
}
