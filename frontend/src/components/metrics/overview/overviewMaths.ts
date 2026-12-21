// Pure maths for the Overview charts: volatility whiskers and band, stacking, rolling means, date ticks.
import { mean, type MetricDay } from '../../../utils/metricDays';

/** Mood points per volatility step above 1: volatility 1 draws no whisker, 7 draws ±2.4. */
export const WHISKER_PER_STEP = 0.4;
/** Volatility drawn for a day with mood but no volatility once tracking has begun. */
export const ASSUMED_VOLATILITY = 4;
/** From this many days the whiskers give way to a band. */
export const BAND_FROM_DAYS = 90;

/** Half-length of a volatility whisker, in mood points. */
export function whiskerHalf(volatility: number): number {
  return Math.max(0, volatility - 1) * WHISKER_PER_STEP;
}

export interface MoodVolPoint {
  date: string;
  mood: number | null;
  /** Logged volatility, or ASSUMED_VOLATILITY on an assumed day, or null (no whisker). */
  volatility: number | null;
  assumed: boolean;
  /** Whisker ends, clamped to the 1-7 scale; null when there is no whisker. */
  lo: number | null;
  hi: number | null;
}

/**
 * One point per day: mood, and the volatility whisker under the assumed-4 rule.
 *
 * Before `volStart` (the first logged volatility) there are no whiskers. From it on, a day with mood
 * but no volatility is drawn with ASSUMED_VOLATILITY and `assumed: true`.
 */
export function moodVolPoints(days: readonly MetricDay[], volStart: string | null): MoodVolPoint[] {
  return days.map((d) => {
    const mood = d.metrics?.overall_mood ?? null;
    const logged = d.metrics?.mood_volatility ?? null;
    const tracking = volStart != null && d.date >= volStart;
    const assumed = mood != null && logged == null && tracking;
    const volatility = logged ?? (assumed ? ASSUMED_VOLATILITY : null);
    if (mood == null || volatility == null) return { date: d.date, mood, volatility: logged, assumed: false, lo: null, hi: null };
    const half = whiskerHalf(volatility);
    return { date: d.date, mood, volatility, assumed, lo: Math.max(1, mood - half), hi: Math.min(7, mood + half) };
  });
}

/**
 * Trailing mean over `window` values; null where fewer than `minCount` values are present.
 *
 * `values` may start with padding days before the shown range so the first shown means are complete.
 */
export function rollingMean(values: ReadonlyArray<number | null>, window = 7, minCount = 3): Array<number | null> {
  return values.map((_, i) => {
    const win = values.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v != null);
    return win.length >= minCount ? win.reduce((a, b) => a + b, 0) / win.length : null;
  });
}

export interface BandPoint {
  date: string;
  centre: number;
  lo: number;
  hi: number;
}

/**
 * The long-range band: 7-day mean mood ± 7-day mean whisker half-length (assumed days count as 4).
 *
 * Null where there are too few moods or no volatility in the window (before tracking began).
 */
export function moodBand(points: readonly MoodVolPoint[]): Array<BandPoint | null> {
  const centre = rollingMean(points.map((p) => p.mood));
  const swing = rollingMean(
    points.map((p) => (p.mood != null && p.volatility != null ? whiskerHalf(p.volatility) : null)),
    7,
    1,
  );
  return points.map((p, i) => {
    const c = centre[i];
    const s = swing[i];
    if (c == null || s == null) return null;
    return { date: p.date, centre: c, lo: Math.max(1, c - s), hi: Math.min(7, c + s) };
  });
}

export interface ProductivityStack {
  date: string;
  paid: number;
  personal: number;
  /** Paid + personal, out of 14; null when neither is logged. */
  total: number | null;
}

/** Paid at the base, personal on top; whatever is logged is drawn (weekends usually have personal only). */
export function stackProductivity(days: readonly MetricDay[]): ProductivityStack[] {
  return days.map((d) => {
    const paid = d.metrics?.paid_productivity ?? null;
    const personal = d.metrics?.personal_productivity ?? null;
    const total = paid == null && personal == null ? null : (paid ?? 0) + (personal ?? 0);
    return { date: d.date, paid: paid ?? 0, personal: personal ?? 0, total };
  });
}

/** Heights of the grey placeholders for a missing part: a typical day when nothing was logged. */
export const PLACEHOLDER_PAID = 4;
export const PLACEHOLDER_PERSONAL = 2;

export interface MissingParts {
  paid: boolean;
  personal: boolean;
}

/**
 * Which parts get a placeholder bar: paid on days without a paid score (weekdays only when `skipPaidAtWeekends`),
 * personal on any day without one.
 *
 * Each part counts from its first logged score (`firstPaid`, `firstPersonal`; null means never, so no placeholders)
 * up to the day before `today`. Placeholders never enter averages.
 */
export function missingProductivity(
  days: readonly MetricDay[],
  today: string,
  { skipPaidAtWeekends, firstPaid, firstPersonal }: { skipPaidAtWeekends: boolean; firstPaid: string | null; firstPersonal: string | null },
): MissingParts[] {
  return days.map((d) => {
    if (d.date >= today) return { paid: false, personal: false };
    const [y, m, day] = d.date.split('-').map(Number);
    const dow = new Date(y, m - 1, day).getDay();
    const weekday = dow >= 1 && dow <= 5;
    return {
      paid: firstPaid != null && d.date >= firstPaid && (weekday || !skipPaidAtWeekends) && d.metrics?.paid_productivity == null,
      personal: firstPersonal != null && d.date >= firstPersonal && d.metrics?.personal_productivity == null,
    };
  });
}

/** Index of the last day with both parts, for placing the right-end labels; else the last with any. */
export function labelAnchor(stacks: readonly ProductivityStack[]): number | null {
  for (let i = stacks.length - 1; i >= 0; i--) if (stacks[i].paid && stacks[i].personal) return i;
  for (let i = stacks.length - 1; i >= 0; i--) if (stacks[i].total != null) return i;
  return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "4 Dec" for an ISO date. */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "Thu 4 Dec" for an ISO date. */
export function formatDayDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(y, m - 1, d).getDay()];
  return `${dow} ${d} ${MONTHS[m - 1]}`;
}

export interface DateTick {
  index: number;
  label: string;
}

function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Which calendar days get a label, and how they read, for a span of `span` days. */
function tickRule(span: number): { keep: (date: string) => boolean; label: (date: string) => string } {
  const day = (d: string) => Number(d.slice(8, 10));
  const month = (d: string) => Number(d.slice(5, 7));
  const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  const yearOnJan = (d: string) => (month(d) === 1 ? `Jan ${d.slice(0, 4)}` : MONTHS[month(d) - 1]);
  if (span <= 10) return { keep: () => true, label: (d) => `${DOW[dow(d)]} ${day(d)}` };
  if (span <= 45) return { keep: (d) => dow(d) === 1, label: formatShortDate };
  if (span <= 120) return { keep: (d) => day(d) === 1 || day(d) === 15, label: formatShortDate };
  if (span <= 400) return { keep: (d) => day(d) === 1, label: yearOnJan };
  if (span <= 1200) return { keep: (d) => day(d) === 1 && (month(d) - 1) % 3 === 0, label: yearOnJan };
  return { keep: (d) => day(d) === 1 && month(d) === 1, label: (d) => d.slice(0, 4) };
}

/**
 * Angled x-axis labels on calendar boundaries that suit the span.
 *
 * Up to 10 days every day; to 45 days each Monday; to 120 days the 1st and 15th; to 400 days each month;
 * longer, each quarter (each year past ~3 years). `dates` are the slots' first days (daily or weekly);
 * a boundary falling inside a slot labels that slot. Labels closer than `minGap` px are thinned.
 */
export function dateTicks(dates: readonly string[], step: number, minGap = 16): DateTick[] {
  const n = dates.length;
  if (!n) return [];
  const first = dates[0];
  const last = dates[n - 1];
  const rule = tickRule(daysBetween(first, last) + 1);
  const out: DateTick[] = [];
  let slot = 0;
  for (let d = first; d <= last; d = nextDay(d)) {
    while (slot + 1 < n && dates[slot + 1] <= d) slot++;
    if (rule.keep(d) && out[out.length - 1]?.index !== slot) out.push({ index: slot, label: rule.label(d) });
  }
  const minSpacing = (ts: DateTick[]) => Math.min(Infinity, ...ts.slice(1).map((t, i) => (t.index - ts[i].index) * step));
  let every = 1;
  while (every < out.length && minSpacing(out.filter((_, i) => i % every === 0)) < minGap) every++;
  return out.filter((_, i) => i % every === 0);
}

/** Clock text for hours after 18:00 the evening before (5.5 -> "23:30"). */
export function clockFromEvening(hours: number): string {
  const mins = ((Math.round((hours + 18) * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** "7h 09m" for a number of hours. */
export function formatHours(hours: number): string {
  const mins = Math.round(hours * 60);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

/** Y domain for sleep windows in hours after 18:00: whole 3-hour steps around the data, at least 21:00-09:00. */
export function sleepDomain(windows: ReadonlyArray<{ start: number; end: number } | null>): [number, number] {
  const ws = windows.filter((w): w is { start: number; end: number } => w != null);
  const lo = Math.min(3, ...ws.map((w) => w.start));
  const hi = Math.max(15, ...ws.map((w) => w.end));
  return [Math.floor(lo / 3) * 3, Math.ceil(hi / 3) * 3];
}

function niceStep(raw: number): number {
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
}

/** Round "nice" ticks from lo to hi (about `count` steps). */
export function niceTicks(lo: number, hi: number, count = 3): number[] {
  if (hi <= lo) return [lo];
  const stepSize = niceStep((hi - lo) / count);
  const out: number[] = [];
  for (let v = Math.ceil(lo / stepSize) * stepSize; v <= hi + 1e-9; v += stepSize) out.push(Number(v.toFixed(6)));
  return out;
}

/** A padded y domain with nice ends and its ticks, for a free-scale series (resting HR, HRV, steps). */
export function niceDomain(values: ReadonlyArray<number | null>, { zero = false }: { zero?: boolean } = {}): { domain: [number, number]; ticks: number[] } {
  const xs = values.filter((v): v is number => v != null);
  if (!xs.length) return { domain: [0, 1], ticks: [0, 1] };
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  const pad = Math.max(1, (max - min) * 0.1);
  const from = zero ? 0 : min - pad;
  const stepSize = niceStep((max + pad - from) / 3);
  const lo = zero ? 0 : Math.floor(from / stepSize) * stepSize;
  const hi = Math.ceil((max + pad) / stepSize) * stepSize;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += stepSize) ticks.push(Number(v.toFixed(6)));
  return { domain: [lo, hi], ticks };
}

export interface TileFigures {
  mood: number | null;
  volatility: number | null;
  moodDelta: number | null;
  hoursAsleep: number | null;
  quality: number | null;
  productivity: number | null;
  activity: number | null;
  steps: number | null;
}

/** Last-30-day figures for the desktop picker tiles; `days` must end today and hold 60 days for the delta. */
export function tileFigures(days: readonly MetricDay[]): TileFigures {
  const last = days.slice(-30);
  const prev = days.slice(-60, -30);
  const mood = mean(last.map((d) => d.metrics?.overall_mood));
  const prevMood = mean(prev.map((d) => d.metrics?.overall_mood));
  return {
    mood,
    volatility: mean(last.map((d) => d.metrics?.mood_volatility)),
    moodDelta: mood != null && prevMood != null ? mood - prevMood : null,
    hoursAsleep: mean(last.map((d) => d.hoursAsleep)),
    quality: mean(last.map((d) => d.metrics?.sleep_quality)),
    productivity: mean(stackProductivity(last).map((s) => s.total)),
    activity: mean(last.map((d) => d.metrics?.physical_activity)),
    steps: mean(last.map((d) => d.health?.steps)),
  };
}
