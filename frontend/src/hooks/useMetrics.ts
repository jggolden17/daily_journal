import { useState, useEffect, useCallback } from 'react';
import { metricsApi } from '../api/metrics';
import { healthApi } from '../api/health';
import type { DailyMetrics, MetricsSummary } from '../types/metrics';

// Fitbit fill on open (G1): only recent days, and once per day per page load (the scheduled fill covers the rest).
const FILL_ON_OPEN_DAYS = 7;
const fillAttempted = new Set<string>();

function daysAgo(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const then = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - then.getTime()) / 86_400_000);
}

function shouldFillOnOpen(date: string, metrics: DailyMetrics | null): boolean {
  if (fillAttempted.has(date)) return false;
  const age = daysAgo(date);
  if (age < 0 || age > FILL_ON_OPEN_DAYS) return false;
  return !metrics?.asleep_by || !metrics?.awoke_at;
}

export function useMetrics(date: string) {
  const [metrics, setMetrics] = useState<DailyMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await metricsApi.getDaily(date);
      setMetrics(data || { date });
      if (shouldFillOnOpen(date, data)) {
        fillAttempted.add(date);
        // In the background: the day shows at once, and again if Fitbit had something to add.
        healthApi
          .fill(date, date)
          .then(async (result) => {
            if (result.filled_dates.length === 0) return;
            const filled = await metricsApi.getDaily(date);
            if (filled) setMetrics((current) => (current?.date === date || current === null ? filled : current));
          })
          .catch((error) => console.warn('Fitbit fill skipped:', error));
      }
    } catch (error) {
      console.error('Failed to load metrics:', error);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  /** Read the day again without the loading state, so an open form stays on screen. */
  const reloadQuietly = useCallback(async () => {
    const data = await metricsApi.getDaily(date);
    if (data) setMetrics(data);
  }, [date]);

  const saveMetrics = useCallback(async (updatedMetrics: DailyMetrics) => {
    setSaving(true);
    try {
      const saved = await metricsApi.saveDaily(date, updatedMetrics);
      setMetrics(saved);
      return saved;
    } catch (error) {
      console.error('Failed to save metrics:', error);
      throw error;
    } finally {
      setSaving(false);
    }
  }, [date]);

  return {
    metrics,
    loading,
    saving,
    saveMetrics,
    refresh: loadMetrics,
    reloadQuietly,
  };
}

export function useMetricsSummary(from: string, to: string) {
  const [summary, setSummary] = useState<MetricsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const data = await metricsApi.getSummary(from, to);
      setSummary(data);
    } catch (error) {
      console.error('Failed to load metrics summary:', error);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  return {
    summary,
    loading,
    refresh: loadSummary,
  };
}

