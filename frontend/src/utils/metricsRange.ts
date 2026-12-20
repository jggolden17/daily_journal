// Date ranges for the metrics pages: presets, custom from/to, and "last night" (Sleep, phone default).
import { localDateKey } from './reflectionStatus';

export type RangePreset = 'lastNight' | '7d' | '30d' | '90d' | '1y' | 'all' | 'custom';

export interface MetricsRange {
  preset: RangePreset;
  from: string;
  to: string;
}

export const PRESET_LABELS: Record<RangePreset, string> = {
  lastNight: 'Last night',
  '7d': '7d',
  '30d': '30d',
  '90d': '90d',
  '1y': '1y',
  all: 'All',
  custom: 'Custom',
};

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + days));
}

export { addDays };

/** The from/to for a preset ending today. `earliest` bounds "All" (falls back to two years). */
export function rangeForPreset(preset: Exclude<RangePreset, 'custom'>, earliest: string | null, today = localDateKey(new Date())): MetricsRange {
  const span = { lastNight: 1, '7d': 7, '30d': 30, '90d': 90, '1y': 365 } as const;
  if (preset === 'all') return { preset, from: earliest ?? addDays(today, -730), to: today };
  return { preset, from: addDays(today, -(span[preset] - 1)), to: today };
}

/** Every date from `from` to `to` inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Quality-adjusted sleep: hours x (0.5 + 0.5 * sigmoid(1.2 * (quality - 4))).
 * A night rated 7 counts almost in full (x0.99), 4 counts three quarters, 1 about half (x0.51).
 */
export function qualityAdjustedHours(hours: number, quality: number): number {
  return hours * (0.5 + 0.5 * sigmoid(1.2 * (quality - 4)));
}
