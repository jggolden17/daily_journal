import { useCallback, useEffect, useState } from 'react';
import { healthApi } from '../api/health';
import { metricsApi } from '../api/metrics';
import { mergeDays, type MetricDay } from '../utils/metricDays';

export interface MetricDaysState {
  days: MetricDay[];
  /** The user has Fitbit data at all (steps, stages, heart figures). */
  healthEnabled: boolean;
  loading: boolean;
  error: string | null;
}

/** Journal metrics and Fitbit figures for every day from `from` to `to`, merged. */
export function useMetricDays(from: string, to: string): MetricDaysState & { reload: () => void } {
  const [state, setState] = useState<MetricDaysState>({ days: [], healthEnabled: false, loading: true, error: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.all([
      metricsApi.getSummary(from, to),
      healthApi.getDaily(from, to).catch((e) => {
        console.warn('Fitbit data unavailable:', e);
        return null;
      }),
    ])
      .then(([summary, health]) => {
        if (cancelled) return;
        setState({
          days: mergeDays(from, to, summary.data, health?.days ?? []),
          healthEnabled: Boolean(health?.enabled),
          loading: false,
          error: null,
        });
      })
      .catch((e) => {
        console.error('Failed to load metrics:', e);
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: 'Could not load metrics.' }));
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, version]);

  return { ...state, reload };
}
