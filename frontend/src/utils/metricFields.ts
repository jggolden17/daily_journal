// One definition per editable daily metric: how it is labelled, parsed from text and formatted
// back to text. Shared by the metrics grid (typing and paste). Rules mirror the backend
// (backend/src/api/api_schemas/journal/metrics.py, MetricUpsertSchema).
import { getPreviousDay } from './dateFormatting';
import type { DailyMetrics } from '../types/metrics';

export type MetricFieldKey =
  | 'asleep_by'
  | 'awoke_at'
  | 'out_of_bed_at'
  | 'sleep_quality'
  | 'physical_activity'
  | 'overall_mood'
  | 'mood_volatility'
  | 'paid_productivity'
  | 'personal_productivity';

export type MetricFieldKind = 'time' | 'scale' | 'number';

export type MetricValue = string | number | null;

/** Result of parsing cell text: a value (null means cleared) or a reason it was rejected. */
export type ParseResult =
  | { ok: true; value: MetricValue }
  | { ok: false; error: string };

export interface MetricField {
  key: MetricFieldKey;
  label: string;
  /** Narrow header label for the grid. */
  shortLabel: string;
  kind: MetricFieldKind;
  /** Parse cell text for the day `date` (YYYY-MM-DD). Empty text clears the value. */
  parse: (text: string, date: string) => ParseResult;
  /** Format a stored value for the day `date`. Null formats as an empty string. */
  format: (value: MetricValue | undefined, date: string) => string;
  /** Hint shown to explain accepted input. */
  hint: string;
  /** Why a stored value breaks the current rules (e.g. old out-of-range data), or null if it is fine. */
  storedProblem: (value: MetricValue | undefined) => string | null;
}

const SCALE_MIN = 1;
const SCALE_MAX = 7;
// Matches the pop-up: a bedtime before 15:00 is on the day itself, otherwise the evening before.
const ASLEEP_SAME_DAY_BEFORE_HOUR = 15;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function localDateString(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isValidDateParts(year: number, month: number, day: number): boolean {
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

interface ParsedTime {
  hours: number;
  minutes: number;
  /** Explicit calendar date (YYYY-MM-DD) if the text included one. */
  date: string | null;
}

const TIME_24_OR_12 = /^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*([ap])?\.?\s*(m\.?)?$/i;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](.+)$/;

function parseTimeOfDay(text: string): Omit<ParsedTime, 'date'> | null {
  const match = TIME_24_OR_12.exec(text);
  if (!match) return null;
  const [, hRaw, mRaw, sRaw, ampm, mSuffix] = match;
  // "23" alone is ambiguous with a number; require minutes or am/pm.
  if (mRaw === undefined && ampm === undefined) return null;
  // "11 m" is not a time.
  if (mSuffix !== undefined && ampm === undefined) return null;
  let hours = Number(hRaw);
  const minutes = mRaw === undefined ? 0 : Number(mRaw);
  if (sRaw !== undefined && Number(sRaw) > 59) return null;
  if (minutes > 59) return null;
  if (ampm !== undefined) {
    if (hours < 1 || hours > 12) return null;
    const isPm = ampm.toLowerCase() === 'p';
    if (hours === 12) hours = isPm ? 12 : 0;
    else if (isPm) hours += 12;
  } else if (hours > 23) {
    return null;
  }
  return { hours, minutes };
}

function parseTimeText(text: string): ParsedTime | null {
  const dt = DATE_TIME.exec(text);
  if (dt) {
    const [, y, mo, d, rest] = dt;
    if (!isValidDateParts(Number(y), Number(mo), Number(d))) return null;
    const time = parseTimeOfDay(rest.trim());
    return time ? { ...time, date: `${y}-${mo}-${d}` } : null;
  }
  const time = parseTimeOfDay(text);
  return time ? { ...time, date: null } : null;
}

function toIso(date: string, hours: number, minutes: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hours, minutes).toISOString();
}

function makeTimeField(
  key: MetricFieldKey,
  label: string,
  shortLabel: string,
  inferDate: (rowDate: string, hours: number) => string,
): MetricField {
  return {
    key,
    label,
    shortLabel,
    kind: 'time',
    hint: 'A time such as 23:15 or 7:30am, or a full date and time (2026-01-31 23:15).',
    storedProblem: () => null,
    parse(text, date) {
      const trimmed = text.trim();
      if (trimmed === '') return { ok: true, value: null };
      const parsed = parseTimeText(trimmed);
      if (!parsed) {
        return { ok: false, error: `"${trimmed}" is not a time (use e.g. 23:15 or 7:30am)` };
      }
      const day = parsed.date ?? inferDate(date, parsed.hours);
      return { ok: true, value: toIso(day, parsed.hours, parsed.minutes) };
    },
    format(value, date) {
      if (value === null || value === undefined || value === '') return '';
      const d = new Date(String(value));
      if (Number.isNaN(d.getTime())) return String(value);
      const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      // Show the date only when it differs from the one a bare time would imply, so text round-trips.
      const actualDate = localDateString(d);
      return actualDate === inferDate(date, d.getHours()) ? hhmm : `${actualDate} ${hhmm}`;
    },
  };
}

function makeScaleField(key: MetricFieldKey, label: string, shortLabel: string): MetricField {
  return {
    key,
    label,
    shortLabel,
    kind: 'scale',
    hint: `A whole number from ${SCALE_MIN} to ${SCALE_MAX}.`,
    storedProblem(value) {
      if (value === null || value === undefined) return null;
      const n = Number(value);
      return Number.isInteger(n) && n >= SCALE_MIN && n <= SCALE_MAX
        ? null
        : `Stored value ${value} is not a whole number from ${SCALE_MIN} to ${SCALE_MAX}`;
    },
    parse(text) {
      const trimmed = text.trim();
      if (trimmed === '') return { ok: true, value: null };
      const n = Number(trimmed);
      if (!/^[+-]?\d+(\.0*)?$/.test(trimmed) || !Number.isInteger(n) || n < SCALE_MIN || n > SCALE_MAX) {
        return { ok: false, error: `"${trimmed}" must be a whole number from ${SCALE_MIN} to ${SCALE_MAX}` };
      }
      return { ok: true, value: n };
    },
    format(value) {
      return value === null || value === undefined ? '' : String(value);
    },
  };
}

function makeNumberField(key: MetricFieldKey, label: string, shortLabel: string): MetricField {
  return {
    key,
    label,
    shortLabel,
    kind: 'number',
    hint: `A number from ${SCALE_MIN} to ${SCALE_MAX}, e.g. 5 or 5.5.`,
    storedProblem(value) {
      if (value === null || value === undefined) return null;
      const n = Number(value);
      return Number.isFinite(n) && n >= SCALE_MIN && n <= SCALE_MAX
        ? null
        : `Stored value ${value} is outside ${SCALE_MIN} to ${SCALE_MAX}`;
    },
    parse(text) {
      const trimmed = text.trim();
      if (trimmed === '') return { ok: true, value: null };
      const n = Number(trimmed);
      if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(trimmed) || n < SCALE_MIN || n > SCALE_MAX) {
        return { ok: false, error: `"${trimmed}" must be a number from ${SCALE_MIN} to ${SCALE_MAX}` };
      }
      return { ok: true, value: n };
    },
    format(value) {
      return value === null || value === undefined ? '' : String(value);
    },
  };
}

export const METRIC_FIELDS: readonly MetricField[] = [
  makeTimeField('asleep_by', 'Asleep by', 'Asleep', (rowDate, hours) =>
    hours < ASLEEP_SAME_DAY_BEFORE_HOUR ? rowDate : getPreviousDay(rowDate),
  ),
  makeTimeField('awoke_at', 'Awoke at', 'Awoke', (rowDate) => rowDate),
  makeTimeField('out_of_bed_at', 'Out of bed at', 'Up', (rowDate) => rowDate),
  makeScaleField('sleep_quality', 'Sleep quality', 'Sleep q.'),
  makeScaleField('physical_activity', 'Physical activity', 'Activity'),
  makeScaleField('overall_mood', 'Overall mood', 'Mood'),
  makeScaleField('mood_volatility', 'Mood volatility', 'Volatility'),
  makeNumberField('paid_productivity', 'Paid productivity', 'Paid'),
  makeNumberField('personal_productivity', 'Personal productivity', 'Personal'),
];

export const METRIC_FIELDS_BY_KEY: Readonly<Record<MetricFieldKey, MetricField>> = Object.fromEntries(
  METRIC_FIELDS.map((f) => [f.key, f]),
) as Record<MetricFieldKey, MetricField>;

/** Read a field's stored value from a day's metrics (missing means null). */
export function getMetricValue(metrics: DailyMetrics | null | undefined, key: MetricFieldKey): MetricValue {
  return (metrics?.[key] as MetricValue | undefined) ?? null;
}

/** Whether two stored values are the same (times compared as instants). */
export function metricValuesEqual(field: MetricField, a: MetricValue, b: MetricValue): boolean {
  if (a === null || b === null) return a === b;
  if (field.kind === 'time') return new Date(String(a)).getTime() === new Date(String(b)).getTime();
  return a === b;
}

/** Problems with a day's stored values under the current rules, e.g. "Paid productivity: Stored value 9 is outside 1 to 7". */
export function storedProblems(metrics: DailyMetrics | null | undefined): string[] {
  return METRIC_FIELDS.flatMap((field) => {
    const problem = field.storedProblem(getMetricValue(metrics, field.key));
    return problem ? [`${field.label}: ${problem}`] : [];
  });
}
