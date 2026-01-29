import { useEffect, useState } from 'react';

/**
 * Hook to track mobile viewport and provide consistent chart dimensions
 */
export function useChartDimensions(breakpoint = 640) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => {
      if (typeof window === 'undefined') return;
      setIsMobile(window.innerWidth < breakpoint);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [breakpoint]);

  return {
    isMobile,
    height: isMobile ? 550 : 550,
    fontSize: isMobile ? 10 : 12,
    bottomMargin: isMobile ? 40 : 24,
  };
}
