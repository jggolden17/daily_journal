// The sleep chart's toggles: colour by quality, naps, and time awake before getting up.
import { useState } from 'react';

export interface SleepOptions {
  byQuality: boolean;
  naps: boolean;
  outOfBed: boolean;
}

const OPTIONS_KEY = 'metrics.sleep.options.v1';
const DEFAULT_OPTIONS: SleepOptions = { byQuality: true, naps: true, outOfBed: true };

/** The sleep chart's options, kept for the session and shared by Overview and Sleep. */
export function useSleepOptions(): [SleepOptions, (o: SleepOptions) => void] {
  const [options, setOptions] = useState<SleepOptions>(() => {
    try {
      return { ...DEFAULT_OPTIONS, ...(JSON.parse(sessionStorage.getItem(OPTIONS_KEY) ?? '{}') as Partial<SleepOptions>) };
    } catch {
      return DEFAULT_OPTIONS;
    }
  });
  const set = (o: SleepOptions) => {
    setOptions(o);
    sessionStorage.setItem(OPTIONS_KEY, JSON.stringify(o));
  };
  return [options, set];
}
