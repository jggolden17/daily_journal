import { useState } from 'react';
import { DIVERGING_1_7, GRID, JADE, NOT_RATED } from '../../../theme';
import { useElementWidth } from '../../charts/useElementWidth';
import { formatDelta, formatValue, type MetricKind } from './patternsLogic';

const BETTER = DIVERGING_1_7[5];
const WORSE = DIVERGING_1_7[0];
const LINK = '#9ca3af';

interface MiniDumbbellProps {
  label: string;
  kind: MetricKind;
  before: { value: number | null; n: number; label: string };
  now: { value: number | null; n: number; label: string };
  lo: number;
  hi: number;
}

function days(n: number): string {
  return `${n} day${n === 1 ? '' : 's'}`;
}

/** One comparison row on its own labelled scale: before (grey) to now (accent), the change on the right. */
export function MiniDumbbell({ label, kind, before, now, lo, hi }: MiniDumbbellProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(340);
  const [open, setOpen] = useState(false);
  // Narrow: the label sits above the track so long labels ("Quality-adjusted") never clip.
  const stacked = width < 420;
  const m = { l: stacked ? 4 : 116, r: 60 };
  const cy = stacked ? 30 : 12;
  const h = cy + 26;
  const x = (v: number) => m.l + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (width - m.l - m.r);
  const fmt = (v: number) => formatValue(v, kind);
  const scaleFmt = (v: number) => (kind === 'rating' ? String(v) : kind === 'hours' ? `${v}h` : `${v / 1000}k`);

  const both = before.value != null && now.value != null;
  const delta = both ? now.value! - before.value! : null;
  // Higher is better for every metric on this page; a change under 1% of the scale reads as no change.
  const small = delta != null && Math.abs(delta) < (hi - lo) * 0.01;
  const deltaColour = delta == null || small ? '#6b7280' : delta > 0 ? BETTER : WORSE;
  const deltaText = delta == null ? 'no data' : `${delta >= 0 ? '+' : '−'}${formatDelta(Math.abs(delta), kind)}`;
  const summary = `${label}: ${before.label} ${before.value != null ? fmt(before.value) : 'no data'}, ${now.label} ${
    now.value != null ? fmt(now.value) : 'no data'
  }${delta != null && !small ? (delta > 0 ? ' (better)' : ' (worse)') : ''}`;

  return (
    <div ref={ref} className={`relative min-w-0 overflow-hidden ${stacked ? 'mb-2' : ''}`}>
      <button type="button" className="block w-full text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={summary}>
        <svg width={width} height={h} className="block" aria-hidden="true">
          <line x1={m.l} x2={width - m.r} y1={cy} y2={cy} stroke={GRID} strokeWidth={6} strokeLinecap="round" />
          <text x={stacked ? 0 : m.l - 10} y={stacked ? 14 : cy + 4} textAnchor={stacked ? 'start' : 'end'} fontSize={13} className="fill-gray-700">
            {label}
          </text>
          <text x={m.l} y={h - 2} fontSize={11} className="fill-gray-500">
            {scaleFmt(lo)}
          </text>
          <text x={width - m.r} y={h - 2} fontSize={11} textAnchor="end" className="fill-gray-500">
            {scaleFmt(hi)}
          </text>
          {both && <line x1={x(before.value!)} x2={x(now.value!)} y1={cy} y2={cy} stroke={LINK} strokeWidth={2} />}
          {before.value != null && <circle cx={x(before.value)} cy={cy} r={5} fill={NOT_RATED} stroke="#fff" strokeWidth={2} />}
          {now.value != null && <circle cx={x(now.value)} cy={cy} r={5} fill={JADE.accent} stroke="#fff" strokeWidth={2} />}
          <text x={width - m.r + 8} y={cy + 4} fontSize={delta == null ? 11 : 12} fontWeight={delta == null ? 400 : 500} style={{ fill: deltaColour }}>
            {deltaText}
          </text>
        </svg>
      </button>
      {open && (
        <p className="-mt-0.5 mb-1 text-xs text-gray-600" style={{ paddingLeft: m.l }}>
          {before.label}: {before.value != null ? `${fmt(before.value)} (${days(before.n)})` : 'no data'} · {now.label}:{' '}
          {now.value != null ? `${fmt(now.value)} (${days(now.n)})` : 'no data'}
        </p>
      )}
    </div>
  );
}
