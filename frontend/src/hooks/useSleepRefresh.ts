import { useCallback, useEffect, useRef, useState } from 'react';
import { healthApi } from '../api/health';
import { runSleepRefresh } from '../utils/sleepRefresh';

export interface SleepRefreshState {
  busy: boolean;
  outcome: { ok: boolean; message: string } | null;
  start: () => void;
}

/**
 * Re-fetch `date`'s sleep from Fitbit. Keep it in a component that stays mounted: `onChange` runs up to a minute
 * later, after each change to the day's stored sleep.
 */
export function useSleepRefresh(date: string, onChange: () => Promise<void>): SleepRefreshState {
  const [state, setState] = useState<Pick<SleepRefreshState, 'busy' | 'outcome'>>({ busy: false, outcome: null });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // Bumped when the date changes or the component goes, so an older run no longer reports here.
  const runRef = useRef(0);

  useEffect(() => {
    setState({ busy: false, outcome: null });
    return () => {
      runRef.current += 1;
    };
  }, [date]);

  const start = useCallback(() => {
    const run = ++runRef.current;
    const current = () => runRef.current === run;
    setState({ busy: true, outcome: null });
    runSleepRefresh(date, {
      refresh: healthApi.refresh,
      fill: async (d) => (await healthApi.fill(d, d)).fields_filled,
      lastSuccessAt: async (d) => (await healthApi.getDaily(d, d)).sync?.last_success_at ?? null,
      onChange: async () => {
        if (current()) await onChangeRef.current();
      },
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
    })
      .catch((e) => {
        console.warn('Fitbit re-fetch failed:', e);
        return {
          ok: false,
          message: navigator.onLine ? "Couldn't re-fetch from Fitbit. Try again." : "You're offline: connect to re-fetch from Fitbit.",
        };
      })
      .then((outcome) => {
        if (current()) setState({ busy: false, outcome });
      });
  }, [date]);

  return { ...state, start };
}
