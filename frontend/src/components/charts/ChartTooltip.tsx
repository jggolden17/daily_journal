import type { ReactNode } from 'react';

export interface TooltipState {
  /** Position within the chart container, in px. */
  x: number;
  y: number;
  content: ReactNode;
}

/** A small tooltip positioned inside a `relative` chart container; flips left near the right edge. */
export function ChartTooltip({ tip, width }: { tip: TooltipState | null; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width - 170;
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-[120px] max-w-[220px] rounded-md bg-white border border-gray-200 shadow-md px-2.5 py-1.5 text-xs text-gray-700"
      style={{ left: flip ? undefined : tip.x + 12, right: flip ? width - tip.x + 12 : undefined, top: Math.max(0, tip.y - 12) }}
      role="status"
    >
      {tip.content}
    </div>
  );
}
