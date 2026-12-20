// Pure logic for the Patterns page: metric definitions, calendar colours and the month comparison periods.
import { DIVERGING_1_7, QUALITY_BINS, QUALITY_EDGE } from '../../../theme';
import type { MetricDay } from '../../../utils/metricDays';
import { mean } from '../../../utils/metricDays';
import { addDays, qualityAdjustedHours } from '../../../utils/metricsRange';
import type { RatingKey } from '../../../utils/metricInfo';

export type CategoryId = 'mood' | 'sleep' | 'activity' | 'productivity';
export type MetricId = 'mood' | 'quality' | 'amount' | 'qualityAdjusted' | 'score' | 'steps' | 'personal' | 'paid' | 'overall';
/** Ratings use the diverging 1-7 scale; amounts use five green bins in fifths of the year. */
export type MetricKind = 'rating' | 'hours' | 'steps';

export interface PatternMetric {
  id: MetricId;
  category: CategoryId;
  /** Sub-option chip and comparison row label. */
  label: string;
  /** Calendar heading, e.g. "Mood, day by day". */
  title: string;
  kind: MetricKind;
  /** Needs Fitbit data (hidden when it is not connected). */
  fitbitOnly: boolean;
  /** The rating whose (i) explains the numbers, if there is one. */
  info: RatingKey | null;
  value: (day: MetricDay) => number | null;
}

/** Mean of paid and personal productivity where logged, or the one that is logged. */
export function overallProductivity(paid: number | null | undefined, personal: number | null | undefined): number | null {
  return mean([paid, personal]);
}

function qualityAdjusted(day: MetricDay): number | null {
  const q = day.metrics?.sleep_quality;
  return day.hoursAsleep != null && q != null ? qualityAdjustedHours(day.hoursAsleep, q) : null;
}

export const CATEGORIES: ReadonlyArray<{ id: CategoryId; label: string }> = [
  { id: 'mood', label: 'Mood' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'activity', label: 'Activity' },
  { id: 'productivity', label: 'Productivity' },
];

export const METRICS: readonly PatternMetric[] = [
  { id: 'mood', category: 'mood', label: 'Mood', title: 'Mood, day by day', kind: 'rating', fitbitOnly: false, info: 'overall_mood', value: (d) => d.metrics?.overall_mood ?? null },
  { id: 'quality', category: 'sleep', label: 'Quality', title: 'Sleep quality, night by night', kind: 'rating', fitbitOnly: false, info: 'sleep_quality', value: (d) => d.metrics?.sleep_quality ?? null },
  { id: 'amount', category: 'sleep', label: 'Amount', title: 'Hours asleep, night by night', kind: 'hours', fitbitOnly: false, info: null, value: (d) => d.hoursAsleep },
  { id: 'qualityAdjusted', category: 'sleep', label: 'Quality-adjusted', title: 'Quality-adjusted sleep, night by night', kind: 'hours', fitbitOnly: false, info: null, value: qualityAdjusted },
  { id: 'score', category: 'activity', label: 'Score', title: 'Activity score, day by day', kind: 'rating', fitbitOnly: false, info: 'physical_activity', value: (d) => d.metrics?.physical_activity ?? null },
  { id: 'steps', category: 'activity', label: 'Steps', title: 'Steps, day by day', kind: 'steps', fitbitOnly: true, info: null, value: (d) => d.health?.steps ?? null },
  { id: 'personal', category: 'productivity', label: 'Personal', title: 'Personal productivity, day by day', kind: 'rating', fitbitOnly: false, info: 'personal_productivity', value: (d) => d.metrics?.personal_productivity ?? null },
  { id: 'paid', category: 'productivity', label: 'Paid', title: 'Paid productivity, day by day', kind: 'rating', fitbitOnly: false, info: 'paid_productivity', value: (d) => d.metrics?.paid_productivity ?? null },
  {
    id: 'overall',
    category: 'productivity',
    label: 'Overall',
    title: 'Overall productivity, day by day',
    kind: 'rating',
    fitbitOnly: false,
    info: null,
    value: (d) => overallProductivity(d.metrics?.paid_productivity, d.metrics?.personal_productivity),
  },
];

/** The metrics of a category, without Fitbit-only ones when Fitbit is not connected. */
export function metricsOf(category: CategoryId, healthEnabled: boolean): PatternMetric[] {
  return METRICS.filter((m) => m.category === category && (healthEnabled || !m.fitbitOnly));
}

// ---- Calendar colours ----

export interface CellStyle {
  fill: string;
  /** Outline for fills too light to stand on white (or too close to "no entry"). */
  stroke: string | null;
}

/** Fill for a day with nothing to show. Lighter than the neutral 4, which is outlined as well. */
export const EMPTY_CELL = '#f3f4f6';
const NEUTRAL_EDGE = '#bdbdbd';
const LIGHT_BLUE_EDGE = '#7ea8c9';

/** Diverging colour for a 1-7 rating (rounded to the nearest step); `flip` for scales where high is bad. */
export function divergingCell(value: number, flip = false): CellStyle {
  const step = Math.min(7, Math.max(1, Math.round(value)));
  const idx = flip ? 7 - step : step - 1;
  const fill = DIVERGING_1_7[idx];
  const stroke = idx === 3 ? NEUTRAL_EDGE : idx === 2 ? LIGHT_BLUE_EDGE : null;
  return { fill, stroke };
}

/** Round a bin edge so legend labels read cleanly: quarter hours for hours, hundreds of steps. */
export function roundEdge(value: number, kind: Exclude<MetricKind, 'rating'>): number {
  return kind === 'hours' ? Math.round(value * 4) / 4 : Math.round(value / 100) * 100;
}

/**
 * Four bin edges at the 20th, 40th, 60th and 80th percentiles, so each colour covers about a fifth of the days.
 *
 * Returns null when there are no values.
 */
export function quintileEdges(values: ReadonlyArray<number | null>, kind: Exclude<MetricKind, 'rating'>): number[] | null {
  const xs = values.filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  return [0.2, 0.4, 0.6, 0.8].map((p) => roundEdge(xs[Math.min(xs.length - 1, Math.floor(p * xs.length))], kind));
}

/** Bin 0-4 for a value against quintile edges: the number of edges at or below it. */
export function binOf(value: number, edges: readonly number[]): number {
  return edges.filter((e) => value >= e).length;
}

/** Five-step green for a bin 0-4; the lightest step is outlined. */
export function binCell(bin: number): CellStyle {
  return { fill: QUALITY_BINS[bin], stroke: bin === 0 ? QUALITY_EDGE : null };
}

/** "7h05" for hours. */
export function formatHours(h: number): string {
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`;
}

/** "9.8k" for steps. */
export function formatSteps(n: number): string {
  return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}

/** A value as shown in labels: one decimal for ratings, h/min for hours, k for steps. */
export function formatValue(value: number, kind: MetricKind): string {
  if (kind === 'hours') return formatHours(value);
  if (kind === 'steps') return formatSteps(value);
  return value.toFixed(1).replace(/\.0$/, '');
}

/** A change as shown beside a comparison row: minutes under an hour ("13m"), else as `formatValue`. */
export function formatDelta(delta: number, kind: MetricKind): string {
  if (kind === 'hours' && Math.abs(delta) < 1) return `${Math.round(Math.abs(delta) * 60)}m`;
  return formatValue(delta, kind);
}

/** Legend labels for five bins: "< a", "a–b", "b–c", "c–d", "≥ d". */
export function binLabels(edges: readonly number[], kind: Exclude<MetricKind, 'rating'>): string[] {
  const f = (v: number) => formatValue(v, kind);
  return [`< ${f(edges[0])}`, ...edges.slice(0, 3).map((e, i) => `${f(e)}–${f(edges[i + 1])}`), `≥ ${f(edges[3])}`];
}

// ---- Year calendar layout ----

/** The calendar's span: from the 1st of the month 11 months back to `today`. */
export function calendarRange(today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  const start = new Date(y, m - 1 - 11, 1);
  return { from: isoDate(start.getFullYear(), start.getMonth() + 1, 1), to: today };
}

/** Monday-based weekday 0-6 for an ISO date. */
export function weekdayMon(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

// ---- This month vs ----

export type CompareOption = 'lastMonth' | 'last3Months' | 'sameMonthLastYear' | 'custom';

export const COMPARE_LABELS: Record<CompareOption, string> = {
  lastMonth: 'Last month',
  last3Months: 'Last 3 months',
  sameMonthLastYear: 'Same month last year',
  custom: 'Custom',
};

export interface Period {
  from: string;
  to: string;
  /** Short label, e.g. "1–20 Dec", "November", "Sep–Nov", "December 2025". */
  label: string;
}

export interface Comparison {
  now: Period;
  before: Period;
}

export interface DateRange {
  from: string;
  to: string;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function isoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

/** First day of the month `offset` months from the month of `date`. */
function monthStart(date: string, offset: number): string {
  const [y, m] = parts(date);
  const s = new Date(y, m - 1 + offset, 1);
  return isoDate(s.getFullYear(), s.getMonth() + 1, 1);
}

function monthEnd(date: string, offset: number): string {
  return addDays(monthStart(date, offset + 1), -1);
}

/** "1–20 Dec", "15 Nov – 3 Dec", with the year when it is not `currentYear`. */
export function rangeLabel(from: string, to: string, currentYear: number): string {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  const yr = (y: number) => (y === currentYear ? '' : ` ${y}`);
  if (from === to) return `${fd} ${MONTHS_SHORT[fm - 1]}${yr(fy)}`;
  if (fy === ty && fm === tm) return `${fd}–${td} ${MONTHS_SHORT[fm - 1]}${yr(fy)}`;
  if (fy === ty) return `${fd} ${MONTHS_SHORT[fm - 1]} – ${td} ${MONTHS_SHORT[tm - 1]}${yr(fy)}`;
  return `${fd} ${MONTHS_SHORT[fm - 1]} ${fy} – ${td} ${MONTHS_SHORT[tm - 1]} ${ty}`;
}

/** Whole calendar months get a month label ("November", "Sep–Nov"); anything else a date range. */
function periodLabel(from: string, to: string, currentYear: number): string {
  const [fy, fm, fd] = parts(from);
  const [ty, tm] = parts(to);
  const wholeMonths = fd === 1 && to === monthEnd(to, 0);
  if (!wholeMonths) return rangeLabel(from, to, currentYear);
  const yr = (y: number) => (y === currentYear ? '' : ` ${y}`);
  if (fy === ty && fm === tm) return `${MONTHS_LONG[fm - 1]}${yr(fy)}`;
  if (fy === ty) return `${MONTHS_SHORT[fm - 1]}–${MONTHS_SHORT[tm - 1]}${yr(fy)}`;
  return `${MONTHS_SHORT[fm - 1]} ${fy} – ${MONTHS_SHORT[tm - 1]} ${ty}`;
}

/** This month to date, the default "now" period. */
export function monthToDate(today: string): DateRange {
  return { from: monthStart(today, 0), to: today };
}

/** The whole of last month, the default custom "compare to" period. */
export function lastMonthRange(today: string): DateRange {
  return { from: monthStart(today, -1), to: monthEnd(today, -1) };
}

/**
 * The two periods to compare: this month to date against the whole comparison period.
 *
 * `custom` is required for the custom option: its own "now" and "before" ranges.
 */
export function comparisonPeriods(option: CompareOption, today: string, custom?: { now: DateRange; before: DateRange }): Comparison {
  const year = parts(today)[0];
  const mtd = monthToDate(today);
  const nowPeriod = { ...mtd, label: rangeLabel(mtd.from, mtd.to, year) };
  const before = (from: string, to: string): Period => ({ from, to, label: periodLabel(from, to, year) });
  switch (option) {
    case 'lastMonth':
      return { now: nowPeriod, before: before(monthStart(today, -1), monthEnd(today, -1)) };
    case 'last3Months':
      return { now: nowPeriod, before: before(monthStart(today, -3), monthEnd(today, -1)) };
    case 'sameMonthLastYear':
      return { now: nowPeriod, before: before(monthStart(today, -12), monthEnd(today, -12)) };
    case 'custom': {
      if (!custom) throw new Error('custom comparison needs its two date ranges');
      return {
        now: { ...custom.now, label: periodLabel(custom.now.from, custom.now.to, year) },
        before: before(custom.before.from, custom.before.to),
      };
    }
  }
}

/** "December so far (1–20)" for a this-month-to-date period, else the period's label. */
export function nowLegendLabel(now: Period, today: string): string {
  const mtd = monthToDate(today);
  if (now.from !== mtd.from || now.to !== mtd.to) return now.label;
  const [, m, d] = parts(today);
  return d === 1 ? `${MONTHS_LONG[m - 1]} so far (1st)` : `${MONTHS_LONG[m - 1]} so far (1–${d})`;
}

/** Mean of a metric over the days within a period, and how many days had a value. */
export function periodMean(days: readonly MetricDay[], period: DateRange, metric: PatternMetric): { value: number | null; n: number } {
  const values = days.filter((d) => d.date >= period.from && d.date <= period.to).map(metric.value);
  const xs = values.filter((v): v is number => v != null);
  return { value: mean(xs), n: xs.length };
}

/** A row's own scale: 1-7 for ratings; hours and steps from a sensible floor/ceiling, widened to fit. */
export function rowScale(kind: MetricKind, values: ReadonlyArray<number | null>): { lo: number; hi: number } {
  if (kind === 'rating') return { lo: 1, hi: 7 };
  const xs = values.filter((v): v is number => v != null);
  if (kind === 'hours') return { lo: Math.min(4, ...xs.map(Math.floor)), hi: Math.max(9, ...xs.map(Math.ceil)) };
  return { lo: 0, hi: Math.max(15000, ...xs.map((v) => Math.ceil(v / 5000) * 5000)) };
}
