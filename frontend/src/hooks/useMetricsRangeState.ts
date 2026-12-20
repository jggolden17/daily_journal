import { useEffect, useState } from 'react';
import { metricsApi } from '../api/metrics';
import { rangeForPreset, type MetricsRange, type RangePreset } from '../utils/metricsRange';

const KEY = 'metrics.range.v1';
let earliestCache: string | null | undefined;

/**
 * The selected range, kept for the session so switching tabs keeps it. A stored preset the page
 * doesn't offer (e.g. "Last night" outside Sleep) falls back to `fallback`.
 */
export function useMetricsRangeState(allowed: readonly RangePreset[], fallback: Exclude<RangePreset, 'custom'>) {
  const [earliest, setEarliest] = useState<string | null>(earliestCache ?? null);
  const [range, setRangeState] = useState<MetricsRange>(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as MetricsRange | null;
      if (stored && allowed.includes(stored.preset)) {
        return stored.preset === 'custom' ? stored : rangeForPreset(stored.preset, earliestCache ?? null);
      }
    } catch {
      // ignore unreadable storage
    }
    return rangeForPreset(fallback, earliestCache ?? null);
  });

  useEffect(() => {
    if (earliestCache !== undefined) return;
    metricsApi
      .getEarliestDate()
      .then((d) => {
        earliestCache = d;
        setEarliest(d);
        setRangeState((r) => (r.preset === 'all' ? rangeForPreset('all', d) : r));
      })
      .catch((e) => console.warn('Earliest metrics date unavailable:', e));
  }, []);

  const setRange = (next: MetricsRange) => {
    setRangeState(next);
    sessionStorage.setItem(KEY, JSON.stringify(next));
  };

  return { range, setRange, earliest };
}
