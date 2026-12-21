import { useEffect, useState } from 'react';
import { metricsApi } from '../api/metrics';

export interface FirstProductivityDates {
  paid: string | null;
  personal: string | null;
}

let cache: FirstProductivityDates | undefined;

/** First dates with a paid and a personal productivity score, fetched once a session; null until known. */
export function useFirstProductivityDates(): FirstProductivityDates | null {
  const [first, setFirst] = useState<FirstProductivityDates | null>(cache ?? null);
  useEffect(() => {
    if (cache !== undefined) return;
    metricsApi
      .getFirstProductivityDates()
      .then((d) => {
        cache = d;
        setFirst(d);
      })
      .catch((e) => console.warn('First productivity dates unavailable:', e));
  }, []);
  return first;
}
