import type { DailyMetrics, Nap } from "../../types/metrics";
import { getPreviousDay } from "../../utils/dateFormatting";

/** Form state for one nap (time only; date is always the thread date). */
export interface NapFormEntry {
  id: string;
  asleepAtTime: string;
  awokeAtTime: string;
  quality: number | null;
}

/** Everything the pop-up holds, across all steps. Empty string / null means "no value". */
export interface MetricsFormState {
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
  naps: NapFormEntry[];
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

/** Convert a local date and HH:MM time to an ISO string, or null if either is missing or invalid. */
export function localDateTimeToIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  const parsed = new Date(`${date}T${time}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Build the full metrics record to save from the pop-up's form state.
 *
 * Every field is always present: an empty field is sent as null so that saving clears it,
 * rather than leaving the stored value unchanged.
 */
export function buildMetricsPayload({
  date,
  threadId,
  form,
}: {
  date: string;
  threadId: string | undefined;
  form: MetricsFormState;
}): DailyMetrics {
  const naps: Nap[] = form.naps
    .map((nap) => {
      const asleepAt = localDateTimeToIso(date, nap.asleepAtTime);
      const awokeAt = localDateTimeToIso(date, nap.awokeAtTime);
      if (!asleepAt || !awokeAt) return null;
      return {
        asleep_at: asleepAt,
        awoke_at: awokeAt,
        quality: nap.quality,
      };
    })
    .filter((nap): nap is Nap => nap !== null);

  return {
    date,
    thread_id: threadId,
    asleep_by: localDateTimeToIso(form.asleepByDate, form.asleepByTime),
    awoke_at: localDateTimeToIso(form.awokeAtDate, form.awokeAtTime),
    out_of_bed_at: localDateTimeToIso(form.outOfBedAtDate, form.outOfBedAtTime),
    sleep_quality: form.sleepQuality,
    paid_productivity: form.paidProductivity,
    personal_productivity: form.personalProductivity,
    physical_activity: form.physicalActivity,
    overall_mood: form.overallMood,
    mood_volatility: form.moodVolatility,
    naps: naps.length > 0 ? naps : null,
  };
}
