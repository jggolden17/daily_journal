import { useEffect, useState } from 'react';

// Matches Tailwind's `sm` breakpoint: below it the page is laid out for a phone.
const QUERY = '(max-width: 639.98px)';

/** True below 640 px wide, kept current as the window resizes. */
export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const onChange = (e: MediaQueryListEvent) => setPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return phone;
}
