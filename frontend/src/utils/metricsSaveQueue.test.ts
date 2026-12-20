import { describe, expect, it } from 'vitest';
import type { DailyMetrics } from '../types/metrics';
import { createMetricsSaveQueue, type RowSaveEvent } from './metricsSaveQueue';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const day = (mood: number): DailyMetrics => ({ date: '2026-03-01', overall_mood: mood });

describe('createMetricsSaveQueue', () => {
  it('saves one version at a time and coalesces edits made while a save is in flight', async () => {
    const calls: DailyMetrics[] = [];
    const pending: ReturnType<typeof deferred<DailyMetrics>>[] = [];
    const queue = createMetricsSaveQueue((_date, m) => {
      calls.push(m);
      const d = deferred<DailyMetrics>();
      pending.push(d);
      return d.promise;
    });
    const events: RowSaveEvent[] = [];
    queue.subscribe((e) => events.push(e));

    queue.enqueue('2026-03-01', day(1));
    queue.enqueue('2026-03-01', day(2));
    queue.enqueue('2026-03-01', day(3));
    expect(calls).toEqual([day(1)]);

    pending[0].resolve(day(1));
    await flush();
    // The first response must not mark the day saved: a newer version is queued.
    expect(events.some((e) => e.status.state === 'saved')).toBe(false);
    expect(calls).toEqual([day(1), day(3)]);
    expect(queue.unsynced().get('2026-03-01')).toEqual(day(3));

    pending[1].resolve(day(3));
    await flush();
    expect(events[events.length - 1]).toEqual({ date: '2026-03-01', status: { state: 'saved' }, saved: day(3) });
    expect(queue.hasUnsaved()).toBe(false);
  });

  it('keeps a failed day as unsynced until a retry succeeds', async () => {
    let fail = true;
    const queue = createMetricsSaveQueue(async (_date, m) => {
      if (fail) throw new Error('HTTP error! status: 500');
      return m;
    });
    queue.enqueue('2026-03-01', day(4));
    await flush();
    expect(queue.status('2026-03-01')).toEqual({ state: 'error', message: 'HTTP error! status: 500' });
    expect(queue.unsynced().get('2026-03-01')).toEqual(day(4));

    fail = false;
    queue.retry('2026-03-01');
    await flush();
    expect(queue.status('2026-03-01')).toEqual({ state: 'saved' });
    expect(queue.hasUnsaved()).toBe(false);
  });

  it('saves different days independently', async () => {
    const seen: string[] = [];
    const queue = createMetricsSaveQueue(async (date, m) => {
      seen.push(date);
      return m;
    });
    queue.enqueue('2026-03-01', day(1));
    queue.enqueue('2026-03-02', { date: '2026-03-02', overall_mood: 2 });
    await flush();
    expect(seen).toEqual(['2026-03-01', '2026-03-02']);
  });
});
