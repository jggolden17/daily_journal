// Shared SVG pieces for the Overview charts: axes, reference lines, tooltip body, empty state.
import type { ReactNode } from 'react';
import { GRID } from '../../../theme';
import { AXIS, INK2, TICK_CLASS } from './chartGeometry';
import { dateTicks } from './overviewMaths';

export function YGrid({ ticks, y, x0, x1, fmt = String, baseline }: { ticks: number[]; y: (v: number) => number; x0: number; x1: number; fmt?: (v: number) => string; baseline?: number }) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x0} x2={x1} y1={y(t)} y2={y(t)} stroke={t === baseline ? AXIS : GRID} />
          <text x={x0 - 6} y={y(t) + 3.5} textAnchor="end" className={TICK_CLASS}>
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Date labels at 45° under the plot; `y` is the plot's bottom edge. Leave X_AXIS_SPACE below it. */
export function XDateTicks({ dates, cx, step, y }: { dates: readonly string[]; cx: (i: number) => number; step: number; y: number }) {
  return (
    <g>
      {dateTicks(dates, step).map((t) => {
        const x = cx(t.index);
        return (
          <g key={t.index}>
            <line x1={x} x2={x} y1={y} y2={y + 3} stroke={AXIS} />
            <text x={x + 3} y={y + 12} transform={`rotate(-45 ${x + 3} ${y + 12})`} textAnchor="end" className={TICK_CLASS}>
              {t.label}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Dashed reference line for your own average or median, labelled at the right end. */
export function RefLine({ y, x0, x1, label, sub }: { y: number; x0: number; x1: number; label: string; sub?: string }) {
  return (
    <g>
      <line x1={x0} x2={x1} y1={y} y2={y} stroke={INK2} strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={x1 + 4} y={sub ? y - 1 : y + 3.5} className={TICK_CLASS}>
        {label}
      </text>
      {sub && (
        <text x={x1 + 4} y={y + 10} className={TICK_CLASS}>
          {sub}
        </text>
      )}
    </g>
  );
}

/** Tooltip body: a bold date line, then label/value rows. */
export function TipBody({ title, rows, hint }: { title: string; rows: Array<[string, ReactNode]>; hint?: string }) {
  return (
    <div>
      <div className="font-medium text-gray-900">{title}</div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <span className="text-gray-500">{k}</span>
          <span className="tabular-nums">{v}</span>
        </div>
      ))}
      {hint && <div className="mt-1 text-[11px] text-gray-400">{hint}</div>}
    </div>
  );
}

/** Plain-words empty state inside a chart card. */
export function EmptyChart({ text, height = 160 }: { text: string; height?: number }) {
  return (
    <div className="flex items-center justify-center text-sm text-gray-500 text-center px-6" style={{ height }}>
      {text}
    </div>
  );
}
