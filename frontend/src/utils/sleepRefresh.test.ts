import { describe, expect, it, vi } from 'vitest';
import type { HealthRefresh } from '../api/health';
import { runSleepRefresh, type SleepRefreshDeps } from './sleepRefresh';

const DATE = '2026-12-26';
const BEFORE = '2026-12-26T06:31:09Z';
const AFTER = '2026-12-26T07:10:00Z';

const started = (extra: Partial<HealthRefresh> = {}): HealthRefresh => ({
  enabled: true,
  available: true,
  fields_filled: 0,
  sync_started: true,
  sync_error: null,
  previous_success_at: BEFORE,
  ...extra,
});

function setup(first: HealthRefresh, overrides: Partial<SleepRefreshDeps> = {}) {
  let clock = 0;
  const deps = {
    refresh: vi.fn(async () => first),
    fill: vi.fn(async () => 0),
    lastSuccessAt: vi.fn(async (): Promise<string | null> => BEFORE),
    onChange: vi.fn(async () => undefined),
    wait: vi.fn(async (ms: number) => {
      clock += ms;
    }),
    now: () => clock,
    ...overrides,
  };
  return deps;
}

describe('runSleepRefresh', () => {
  it('stops at the first change, before the sync has ended', async () => {
    const fill = vi.fn(async () => 0).mockResolvedValueOnce(0).mockResolvedValueOnce(2);
    const deps = setup(started(), { fill });
    expect(await runSleepRefresh(DATE, deps)).toEqual({ ok: true, message: 'Updated from Fitbit.' });
    expect(fill).toHaveBeenCalledTimes(2);
    expect(deps.onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting for the new sync when the store was already ahead of the journal', async () => {
    const fill = vi.fn(async () => 0).mockResolvedValueOnce(1);
    const deps = setup(started({ fields_filled: 3 }), { fill });
    expect((await runSleepRefresh(DATE, deps)).ok).toBe(true);
    expect(deps.onChange).toHaveBeenCalledTimes(2);
  });

  it('fills once more after the sync ends, then says nothing changed', async () => {
    const deps = setup(started(), { lastSuccessAt: vi.fn(async () => AFTER) });
    expect(await runSleepRefresh(DATE, deps)).toEqual({ ok: true, message: 'Already matches Fitbit.' });
    expect(deps.fill).toHaveBeenCalledTimes(1);
    expect(deps.onChange).not.toHaveBeenCalled();
  });

  it('survives a failed poll', async () => {
    const fill = vi.fn(async () => 1).mockRejectedValueOnce(new Error('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await runSleepRefresh(DATE, setup(started(), { fill }))).ok).toBe(true);
    warn.mockRestore();
  });

  it('gives up on a sync that never ends', async () => {
    const deps = setup(started());
    expect((await runSleepRefresh(DATE, deps)).ok).toBe(false);
    expect(deps.wait).toHaveBeenCalledTimes(45);
  });

  it('does not poll when no sync started, and says why', async () => {
    const deps = setup(started({ sync_started: false, sync_error: 'Cloud Run answered 500' }));
    expect(await runSleepRefresh(DATE, deps)).toEqual({ ok: false, message: "Couldn't start a new Fitbit sync: Cloud Run answered 500." });
    expect(deps.fill).not.toHaveBeenCalled();
    expect((await runSleepRefresh(DATE, setup(started({ available: false })))).ok).toBe(false);
    expect((await runSleepRefresh(DATE, setup(started({ enabled: false })))).ok).toBe(false);
  });
});
