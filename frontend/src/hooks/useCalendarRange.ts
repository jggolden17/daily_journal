import { useEffect, useState } from 'react';
import { journalApi } from '../api/journal';
import { reflectionsApi } from '../api/reflections';
import type { CalendarEntry } from '../types/journal';
import type { ReflectionType } from '../types/reflections';

export interface CalendarRange {
  entries: CalendarEntry[] | null;
  error: boolean;
}

/** Per-day "done" flags for `start`..`end` (YYYY-MM-DD, inclusive); `entries` is null while fetching. */
export function useCalendarRange(start: string, end: string): CalendarRange {
  const [range, setRange] = useState<CalendarRange>({ entries: null, error: false });

  useEffect(() => {
    let cancelled = false;
    setRange({ entries: null, error: false });
    journalApi
      .getCalendarRange(start, end)
      .then((entries) => !cancelled && setRange({ entries, error: false }))
      .catch((error) => {
        console.warn('Calendar range unavailable:', error);
        if (!cancelled) setRange({ entries: [], error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  return range;
}

/** Start dates of written reflections of `type` overlapping `start`..`end`; null while fetching. */
export function useWrittenReflections(type: ReflectionType, start: string, end: string): Set<string> | null {
  const [written, setWritten] = useState<Set<string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setWritten(null);
    reflectionsApi
      .getAvailability(type, start, end)
      .then((a) => !cancelled && setWritten(new Set(a.periods.map((p) => p.startDate))))
      .catch((error) => {
        console.warn('Reflection availability unavailable:', error);
        if (!cancelled) setWritten(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [type, start, end]);

  return written;
}
