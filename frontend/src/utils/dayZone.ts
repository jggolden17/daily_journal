// Clock times in the zone a day was lived in: London unless the day says otherwise, never the device's own zone.
import type { DailyMetrics } from '../types/metrics';

export const HOME_ZONE = 'Europe/London';

export interface ClockTime {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
}

export function zoneOf(metrics: DailyMetrics | null | undefined): string {
  return metrics?.timezone ?? HOME_ZONE;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(zone, f);
  }
  return f;
}

/** The clock in `zone` at an instant, or null if `iso` is not a time. */
export function clockIn(iso: string, zone: string): ClockTime | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const p = Object.fromEntries(formatterFor(zone).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Minutes `zone` is ahead of UTC at an instant. */
function offsetMinutes(ms: number, zone: string): number {
  const c = clockIn(new Date(ms).toISOString(), zone)!;
  return Math.round((Date.parse(`${c.date}T${c.time}:00Z`) - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

/** The instant a clock in `zone` shows this date and HH:MM, or null if either is missing or invalid. */
export function instantAt(date: string, time: string, zone: string): string | null {
  if (!date || !time) return null;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wall)) return null;
  // The offset at the first guess can be wrong within hours of a clock change; the second look settles it.
  const guess = wall - offsetMinutes(wall, zone) * 60_000;
  return new Date(wall - offsetMinutes(guess, zone) * 60_000).toISOString();
}

/** "Madrid" from "Europe/Madrid". */
export function zoneCity(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}

/** The device's zone, if its clock differs from `zone` on `date`; else null. */
export function deviceZoneIfDifferent(date: string, zone: string, device = Intl.DateTimeFormat().resolvedOptions().timeZone): string | null {
  const noon = Date.parse(`${date}T12:00:00Z`);
  return device && offsetMinutes(noon, device) !== offsetMinutes(noon, zone) ? device : null;
}

/** Every zone the browser knows, London first. */
export function allZones(): string[] {
  // Newer than the TypeScript library this project compiles against.
  const intl = Intl as typeof Intl & { supportedValuesOf: (key: 'timeZone') => string[] };
  return [HOME_ZONE, ...intl.supportedValuesOf('timeZone').filter((z) => z !== HOME_ZONE)];
}
