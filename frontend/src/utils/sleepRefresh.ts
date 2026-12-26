// Re-fetch one night from Fitbit: fill the day from the health store, start a new sync there, then keep filling
// until the night changes or the sync ends. The sync writes sleep first, so a change shows well before it ends.
import type { HealthRefresh } from '../api/health';

const POLL_MS = 4_000;
const GIVE_UP_MS = 180_000;

export interface SleepRefreshDeps {
  refresh: (date: string) => Promise<HealthRefresh>;
  /** Fill the day from the store; returns how many fields changed. */
  fill: (date: string) => Promise<number>;
  lastSuccessAt: (date: string) => Promise<string | null>;
  /** Called after each change to the day. */
  onChange: () => Promise<void>;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

export interface SleepRefreshOutcome {
  ok: boolean;
  message: string;
}

const UPDATED: SleepRefreshOutcome = { ok: true, message: 'Updated from Fitbit.' };

function movedPast(last: string | null, previous: string | null): boolean {
  if (!last) return false;
  return !previous || new Date(last).getTime() > new Date(previous).getTime();
}

/** Run a re-fetch to its end. Rejects only if the first request fails; a failed poll is tried again. */
export async function runSleepRefresh(date: string, deps: SleepRefreshDeps): Promise<SleepRefreshOutcome> {
  const started = await deps.refresh(date);
  if (!started.enabled) return { ok: false, message: 'No Fitbit data for this account.' };
  if (!started.available) return { ok: false, message: "Couldn't reach the Fitbit data. Try again in a minute." };
  const changed = started.fields_filled > 0;
  if (changed) await deps.onChange();
  if (!started.sync_started) {
    if (started.sync_error) {
      return { ok: false, message: `Couldn't start a new Fitbit sync: ${started.sync_error}.` };
    }
    return changed ? UPDATED : { ok: true, message: 'Nothing newer in the last Fitbit sync.' };
  }

  const giveUpAt = deps.now() + GIVE_UP_MS;
  while (deps.now() < giveUpAt) {
    await deps.wait(POLL_MS);
    try {
      // Read before filling: once the sync has ended, the fill after it sees everything it wrote.
      const ended = movedPast(await deps.lastSuccessAt(date), started.previous_success_at);
      if ((await deps.fill(date)) > 0) {
        await deps.onChange();
        return UPDATED;
      }
      if (ended) return changed ? UPDATED : { ok: true, message: 'Already matches Fitbit.' };
    } catch (e) {
      console.warn('Fitbit re-fetch poll failed:', e);
    }
  }
  return { ok: false, message: 'The Fitbit sync is taking a while. Try again in a few minutes.' };
}
