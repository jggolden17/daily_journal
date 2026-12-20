// Per-day save queue for grid edits: at most one save in flight per day, later edits coalesce
// into the next save, and a failed day keeps its local version until it is retried.
import type { DailyMetrics } from '../types/metrics';

export type RowSaveStatus =
  | { state: 'saving' }
  | { state: 'saved' }
  | { state: 'error'; message: string };

export interface RowSaveEvent {
  date: string;
  status: RowSaveStatus;
  /** Server copy after a save that left nothing newer queued. */
  saved?: DailyMetrics;
}

export interface MetricsSaveQueue {
  /** Queue the full local version of a day for saving. */
  enqueue: (date: string, metrics: DailyMetrics) => void;
  /** Save a failed day again. */
  retry: (date: string) => void;
  /** Local versions not yet confirmed by the server (queued, in flight or failed). */
  unsynced: () => ReadonlyMap<string, DailyMetrics>;
  status: (date: string) => RowSaveStatus | undefined;
  hasUnsaved: () => boolean;
  subscribe: (listener: (event: RowSaveEvent) => void) => () => void;
}

/** Create a save queue that saves each day with `save`. */
export function createMetricsSaveQueue(
  save: (date: string, metrics: DailyMetrics) => Promise<DailyMetrics>,
): MetricsSaveQueue {
  const unsynced = new Map<string, DailyMetrics>();
  const queued = new Map<string, DailyMetrics>();
  const running = new Set<string>();
  const statuses = new Map<string, RowSaveStatus>();
  const listeners = new Set<(event: RowSaveEvent) => void>();

  const emit = (event: RowSaveEvent) => {
    statuses.set(event.date, event.status);
    listeners.forEach((l) => l(event));
  };

  const run = async (date: string) => {
    running.add(date);
    try {
      let next = queued.get(date);
      while (next) {
        queued.delete(date);
        emit({ date, status: { state: 'saving' } });
        try {
          const saved = await save(date, next);
          if (!queued.has(date)) {
            unsynced.delete(date);
            emit({ date, status: { state: 'saved' }, saved });
          }
        } catch (err) {
          if (!queued.has(date)) {
            // The API client rejects with plain { message } objects as well as Errors.
            const raw = (err as { message?: unknown } | null)?.message;
            const message = typeof raw === 'string' && raw !== '' ? raw : 'Save failed';
            emit({ date, status: { state: 'error', message } });
          }
        }
        next = queued.get(date);
      }
    } finally {
      running.delete(date);
    }
  };

  const enqueue = (date: string, metrics: DailyMetrics) => {
    unsynced.set(date, metrics);
    queued.set(date, metrics);
    if (!running.has(date)) void run(date);
    else emit({ date, status: { state: 'saving' } });
  };

  return {
    enqueue,
    retry(date) {
      const local = unsynced.get(date);
      if (local) enqueue(date, local);
    },
    unsynced: () => unsynced,
    status: (date) => statuses.get(date),
    hasUnsaved: () => unsynced.size > 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
