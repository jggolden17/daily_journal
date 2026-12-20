// One metric as a small chart: raw daily values recede in grey, the 7-day mean carries the accent.
import { JADE } from '../../../theme';
import { mean, type MetricDay } from '../../../utils/metricDays';
import { ChartTooltip } from '../../charts/ChartTooltip';
import { useElementWidth } from '../../charts/useElementWidth';
import { EmptyChart, RefLine, TipBody, XDateTicks, YGrid } from './chartKit';
import { AXIS, X_AXIS_SPACE, dayScale, linePath, linear, type Margins } from './chartGeometry';
import { useDayPointer } from './useDayPointer';
import { formatDayDate, niceDomain, rollingMean } from './overviewMaths';

const M: Margins = { l: 32, r: 34, t: 10, b: X_AXIS_SPACE };
const RAW = '#b9bec5';

interface Props {
  days: MetricDay[];
  lead: MetricDay[];
  get: (d: MetricDay) => number | null | undefined;
  /** Name in the tooltip, e.g. "Steps". */
  label: string;
  /** Fixed domain (1-7 ratings); otherwise padded around the data. */
  domain?: [number, number];
  ticks?: number[];
  /** Axis tick text. */
  fmt?: (v: number) => string;
  /** Tooltip value text. */
  fmtValue?: (v: number) => string;
  kind?: 'dots' | 'bars';
  /** Start a free domain at zero (counts such as steps). */
  zero?: boolean;
  height?: number;
  empty: string;
}

/** Daily values with a 7-day line and a dashed average. */
export function DailyTrendChart({ days, lead, get, label, domain, ticks, fmt = String, fmtValue = String, kind = 'dots', zero = false, height: plotHeight = 130, empty }: Props) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  // `height` sizes the plot as before the angled date labels; their room is added below.
  const height = plotHeight + X_AXIS_SPACE - 20;
  const values = days.map((d) => get(d) ?? null);
  const roll = rollingMean([...lead, ...days].map((d) => get(d) ?? null)).slice(lead.length);
  const avg = mean(values);
  const free = niceDomain(values, { zero });
  const [lo, hi] = domain ?? free.domain;
  const tickList = ticks ?? (domain ? [lo, hi] : free.ticks);
  const scale = dayScale(days.length, width, M);
  const y = linear(lo, hi, height - M.b, M.t);
  const dates = days.map((d) => d.date);
  const { active, overlay, highlight, hint } = useDayPointer(dates, scale, M.t, height - M.b);
  const bw = Math.max(0.8, Math.min(6, scale.step - 1.5));
  const lastRoll = roll.reduce<number | null>((acc, v, i) => (v != null ? i : acc), null);

  const tip =
    active != null
      ? {
          x: scale.cx(active),
          y: y(values[active] ?? roll[active] ?? lo),
          content: (
            <TipBody
              title={formatDayDate(dates[active])}
              hint={hint}
              rows={[
                [label, values[active] != null ? fmtValue(values[active]!) : 'not logged'],
                ['7-day average', roll[active] != null ? fmtValue(roll[active]!) : '–'],
              ]}
            />
          ),
        }
      : null;

  return (
    <div ref={ref} className="relative">
      {avg == null ? (
        <EmptyChart text={empty} height={height * 0.8} />
      ) : (
        <svg width={width} height={height} className="block overflow-visible select-none">
          {highlight}
          <YGrid ticks={tickList} y={y} x0={scale.x0} x1={scale.x1} fmt={fmt} />
          <XDateTicks dates={dates} cx={scale.cx} step={scale.step} y={height - M.b} />
          {values.map((v, i) =>
            v == null ? null : kind === 'bars' ? (
              <rect key={dates[i]} x={scale.cx(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, y(lo) - y(v))} rx={bw >= 4 ? 1.5 : 0} fill={RAW} />
            ) : (
              <circle key={dates[i]} cx={scale.cx(i)} cy={y(v)} r={active === i ? 3.5 : 2} fill={active === i ? JADE.accent : RAW} />
            ),
          )}
          <RefLine y={y(avg)} x0={scale.x0} x1={scale.x1} label="avg" />
          <path d={linePath(roll.map((v, i) => (v == null ? null : [scale.cx(i), y(v)])))} fill="none" stroke={JADE.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {lastRoll != null && <circle cx={scale.cx(lastRoll)} cy={y(roll[lastRoll]!)} r={4} fill={JADE.accent} stroke="#fff" strokeWidth={2} />}
          <line x1={scale.x0} x2={scale.x1} y1={height - M.b} y2={height - M.b} stroke={AXIS} />
          {overlay}
        </svg>
      )}
      <ChartTooltip tip={tip} width={width} />
    </div>
  );
}
