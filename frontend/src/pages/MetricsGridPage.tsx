import { MenuButton } from '../components/layout/NavDrawer';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DateRangeSelector } from '../components/metrics/DateRangeSelector';
import { MetricsGrid, type GridRow } from '../components/metrics/MetricsGrid';
import { metricsApi } from '../api/metrics';
import type { DailyMetrics } from '../types/metrics';
import { getNextDay } from '../utils/dateFormatting';
import { storedProblems } from '../utils/metricFields';
import { applyRowChanges, type RowChanges } from '../utils/metricsGrid';
import { createMetricsSaveQueue, type RowSaveStatus } from '../utils/metricsSaveQueue';

// Module scope so saves in flight, and failed edits, outlive leaving the page.
// A day holding an old out-of-range value is not sent: the full-day upsert would either be rejected
// or (if the field were dropped) clear it. The row shows why until the value is fixed or cleared.
const saveQueue = createMetricsSaveQueue(async (date, metrics) => {
  const problems = storedProblems(metrics);
  if (problems.length > 0) throw new Error(`fix or clear first (${problems.join('; ')})`);
  return metricsApi.saveDaily(date, metrics);
});

function defaultDateRange() {
  const today = new Date();
  const from = new Date(today);
  from.setDate(from.getDate() - 29);
  return {
    from: from.toISOString().split('T')[0],
    to: today.toISOString().split('T')[0],
  };
}

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let d = from; d <= to && dates.length < 5000; d = getNextDay(d)) dates.push(d);
  return dates;
}

const HELP = [
  'Click or tap a cell to select it; double-click, tap again, Enter or just type to edit.',
  'Enter/Tab save and move; Esc cancels. Delete clears the selection.',
  'Shift+arrows or drag to select a range; Ctrl/⌘+C and Ctrl/⌘+V copy and paste (TSV from Excel or Sheets).',
  'Times: 23:15 or 11:15pm. A bedtime from 15:00 onwards counts as the evening before. Scales: 1–7; productivity 1–7 (decimals allowed).',
  'Blank cells in a paste leave existing values alone; only Delete or emptying a cell clears.',
  'Amber cells hold old values outside today\'s rules; fix or clear them to save that day.',
];

export function MetricsGridPage() {
  const [dateRange, setDateRange] = useState(defaultDateRange);
  const [earliestDate, setEarliestDate] = useState<string | null>(null);
  const [serverRows, setServerRows] = useState<Record<string, DailyMetrics | null>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowStatus, setRowStatus] = useState<Record<string, RowSaveStatus | undefined>>({});
  const [, setUnsyncedVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    metricsApi
      .getEarliestDate()
      .then((date) => !cancelled && setEarliestDate(date))
      .catch((error) => console.error('Failed to load earliest metrics date:', error));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    metricsApi
      .getSummary(dateRange.from, dateRange.to)
      .then((summary) => {
        if (cancelled) return;
        const byDate: Record<string, DailyMetrics | null> = {};
        for (const d of datesBetween(dateRange.from, dateRange.to)) byDate[d] = null;
        for (const m of summary.data) byDate[m.date] = m;
        setServerRows((prev) => ({ ...prev, ...byDate }));
      })
      .catch((error) => !cancelled && setLoadError(error?.message ?? 'Could not load metrics'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [dateRange]);

  useEffect(() => {
    // Pick up statuses of saves from an earlier visit.
    const initial: Record<string, RowSaveStatus | undefined> = {};
    for (const date of saveQueue.unsynced().keys()) initial[date] = saveQueue.status(date);
    setRowStatus((prev) => ({ ...prev, ...initial }));
    return saveQueue.subscribe((event) => {
      setRowStatus((prev) => ({ ...prev, [event.date]: event.status }));
      const { saved } = event;
      if (saved) setServerRows((prev) => ({ ...prev, [event.date]: saved }));
      setUnsyncedVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!saveQueue.hasUnsaved()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // Reuse row objects whose metrics are unchanged so unchanged rows skip re-rendering.
  const rowCache = useRef(new Map<string, GridRow>());
  const dates = useMemo(() => datesBetween(dateRange.from, dateRange.to), [dateRange]);
  const unsynced = saveQueue.unsynced();
  const rows: GridRow[] = dates.map((date) => {
    const metrics = unsynced.get(date) ?? serverRows[date] ?? null;
    const cached = rowCache.current.get(date);
    if (cached && cached.metrics === metrics) return cached;
    const row = { date, metrics };
    rowCache.current.set(date, row);
    return row;
  });
  const stableRows = useStableArray(rows);

  const handleChange = useCallback(
    (changes: Record<string, RowChanges>) => {
      for (const [date, rowChanges] of Object.entries(changes)) {
        const current = saveQueue.unsynced().get(date) ?? serverRows[date] ?? null;
        saveQueue.enqueue(date, applyRowChanges(date, current, rowChanges));
      }
      setUnsyncedVersion((v) => v + 1);
    },
    [serverRows],
  );

  const failed = Object.entries(rowStatus).filter(([, s]) => s?.state === 'error');
  const saving = Object.values(rowStatus).filter((s) => s?.state === 'saving').length;

  return (
    <div className="px-2 sm:px-4 pt-5 pb-8 bg-white min-h-screen">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MenuButton />
          <h1 className="text-xl font-semibold text-gray-900">Edit metrics</h1>
          <Link to="/metrics" className="text-sm text-gray-600 hover:underline">
            Back to Metrics
          </Link>
        </div>
        <DateRangeSelector
          dateRange={dateRange}
          onChange={(from, to) => setDateRange({ from, to })}
          earliestDate={earliestDate}
        />
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-3 text-sm" aria-live="polite">
        {saving > 0 && <span className="text-jade-700">Saving {saving} day{saving === 1 ? '' : 's'}…</span>}
        {failed.length > 0 && (
          <span className="text-red-700">
            {failed.length} day{failed.length === 1 ? '' : 's'} not saved.{' '}
            <button
              type="button"
              className="underline"
              onClick={() => failed.forEach(([date]) => saveQueue.retry(date))}
            >
              Retry
            </button>
          </span>
        )}
        {saving === 0 && failed.length === 0 && !loading && <span className="text-gray-500">All changes saved.</span>}
      </div>
      {failed.length > 0 && (
        <ul className="mb-2 list-disc pl-5 text-xs text-red-700" role="alert">
          {failed.slice(0, 5).map(([date, s]) => (
            <li key={date}>
              {date}: not saved, {s?.state === 'error' ? s.message : ''}
            </li>
          ))}
          {failed.length > 5 && <li>…and {failed.length - 5} more (marked “retry” in the grid)</li>}
        </ul>
      )}

      {loadError ? (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">Could not load metrics: {loadError}</div>
      ) : loading ? (
        // Never show rows before they load: a save sends the whole day, so editing a blank
        // placeholder would overwrite the day's other metrics.
        <div className="p-8 text-center text-gray-500">Loading metrics…</div>
      ) : (
        <MetricsGrid rows={stableRows} rowStatus={rowStatus} onChange={handleChange} onRetry={saveQueue.retry} />
      )}

      <details className="mt-3 text-xs text-gray-600">
        <summary className="cursor-pointer select-none">How to use</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {HELP.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

// Keep the same array identity while every element is unchanged, so the table keeps its row model.
function useStableArray<T>(items: T[]): T[] {
  const ref = useRef<T[]>(items);
  const prev = ref.current;
  if (prev.length !== items.length || prev.some((x, i) => x !== items[i])) ref.current = items;
  return ref.current;
}
