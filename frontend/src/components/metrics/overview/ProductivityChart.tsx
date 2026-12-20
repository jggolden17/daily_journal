// Paid (accent) at the base, personal (sage) on top, out of 14; or one of them alone, out of 7.
import { useState } from 'react';
import { JADE, SECOND_SERIES } from '../../../theme';
import { mean, type MetricDay } from '../../../utils/metricDays';
import { ChartTooltip } from '../../charts/ChartTooltip';
import { useElementWidth } from '../../charts/useElementWidth';
import { ChartCard, LegendItem, Segmented, SquareSwatch } from './ChartCard';
import { EmptyChart, RefLine, TipBody, XDateTicks, YGrid } from './chartKit';
import { X_AXIS_SPACE, dayScale, linear, type Margins } from './chartGeometry';
import { useDayPointer } from './useDayPointer';
import { formatDayDate, labelAnchor, stackProductivity } from './overviewMaths';

const M: Margins = { l: 24, r: 60, t: 10, b: X_AXIS_SPACE };

type Show = 'both' | 'paid' | 'personal';
const SHOW: ReadonlyArray<readonly [Show, string]> = [
  ['both', 'Both'],
  ['paid', 'Paid'],
  ['personal', 'Personal'],
];
const GAP = 2;

// Bar with rounded top corners only, from y=top down to y=bottom.
function topRounded(x: number, w: number, top: number, bottom: number, radius: number): string {
  const r = Math.min(radius, w / 2, Math.max(0, bottom - top));
  return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bottom}Z`;
}

// Right-end series labels at the middle of each part of the anchor bar, kept 13px apart.
function endLabels(paid: number, personal: number, y: (v: number) => number): Array<{ text: string; y: number }> {
  const out: Array<{ text: string; y: number }> = [];
  if (paid > 0) out.push({ text: 'Paid', y: y(paid / 2) });
  if (personal > 0) out.push({ text: 'Personal', y: y(paid + personal / 2) });
  if (out.length === 2 && out[0].y - out[1].y < 13) {
    const mid = (out[0].y + out[1].y) / 2;
    out[0].y = mid + 6.5;
    out[1].y = mid - 6.5;
  }
  return out;
}

/** The "Productivity" card. */
export function ProductivityChart({ days }: { days: MetricDay[] }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [show, setShow] = useState<Show>('both');
  const height = (width < 500 ? 220 : 240) + X_AXIS_SPACE - 20;
  // Hiding one part leaves the other drawn alone on a 0-7 scale.
  const full = stackProductivity(days);
  const stacks = full.map((st) => {
    if (show === 'both') return st;
    const paid = show === 'paid' ? st.paid : 0;
    const personal = show === 'personal' ? st.personal : 0;
    return { ...st, paid, personal, total: paid || personal ? paid + personal : null };
  });
  const avg = mean(stacks.map((s) => s.total));
  const top = show === 'both' ? 14 : 7;
  const scale = dayScale(days.length, width, M);
  const y = linear(0, top, height - M.b, M.t);
  const dates = days.map((d) => d.date);
  const { active, overlay, highlight, hint } = useDayPointer(dates, scale, M.t, height - M.b);
  const bw = scale.step >= 4 ? Math.max(2, Math.min(14, scale.step - 3)) : Math.max(0.8, scale.step);
  const gap = bw >= 4 ? GAP : 0;
  const anchor = labelAnchor(stacks);
  const labels = anchor == null || show !== 'both' ? [] : endLabels(stacks[anchor].paid, stacks[anchor].personal, y);

  const s = active != null ? stacks[active] : null;
  const tip =
    active != null && s
      ? {
          x: scale.cx(active),
          y: y(s.total ?? 0),
          content: (
            <TipBody
              title={formatDayDate(s.date)}
              hint={hint}
              rows={[
                ['Paid', days[active].metrics?.paid_productivity ?? '–'],
                ['Personal', days[active].metrics?.personal_productivity ?? '–'],
                ['Overall', full[active].total != null ? `${full[active].total} / 14` : '–'],
              ]}
            />
          ),
        }
      : null;

  return (
    <ChartCard
      title="Productivity"
      right={<Segmented label="Show" options={SHOW} value={show} onChange={setShow} />}
      details={
        show === 'both'
          ? `Paid and personal stacked, so the bar is overall out of 14. Dashed: your average${avg != null ? ` (${avg.toFixed(1)})` : ''}. Tap a day for its values.`
          : `Your ${show} productivity, 1–7. Dashed: your average${avg != null ? ` (${avg.toFixed(1)})` : ''}. Tap a day for its values.`
      }
      legend={
        avg != null ? (
          <>
            {show !== 'personal' && <LegendItem swatch={<SquareSwatch colour={JADE.accent} />}>Paid</LegendItem>}
            {show !== 'paid' && <LegendItem swatch={<SquareSwatch colour={SECOND_SERIES} />}>Personal</LegendItem>}
          </>
        ) : undefined
      }
    >
      <div ref={ref} className="relative">
        {avg == null ? (
          <EmptyChart text={show === 'both' ? 'No productivity logged in this range.' : `No ${show} productivity logged in this range.`} />
        ) : (
          <svg width={width} height={height} className="block overflow-visible select-none">
            {highlight}
            <YGrid ticks={show === 'both' ? [0, 7, 14] : [0, 4, 7]} y={y} x0={scale.x0} x1={scale.x1} baseline={0} />
            <XDateTicks dates={dates} cx={scale.cx} step={scale.step} y={height - M.b} />
            {stacks.map((st, i) => {
              if (st.total == null) return null;
              const x = scale.cx(i) - bw / 2;
              const rad = bw >= 6 ? 3 : 0;
              return (
                <g key={st.date}>
                  {st.paid > 0 &&
                    (st.personal > 0 ? (
                      <rect x={x} y={y(st.paid)} width={bw} height={y(0) - y(st.paid)} fill={JADE.accent} />
                    ) : (
                      <path d={topRounded(x, bw, y(st.paid), y(0), rad)} fill={JADE.accent} />
                    ))}
                  {st.personal > 0 && <path d={topRounded(x, bw, y(st.paid + st.personal), y(st.paid) - (st.paid ? gap : 0), rad)} fill={SECOND_SERIES} />}
                </g>
              );
            })}
            <RefLine y={y(avg)} x0={scale.x0} x1={scale.x1} label="" />
            {labels.map((l) => (
              <text key={l.text} x={scale.x1 + 6} y={l.y + 3.5} className="text-[11px] fill-gray-600">
                {l.text}
              </text>
            ))}
            {overlay}
          </svg>
        )}
        <ChartTooltip tip={tip} width={width} />
      </div>
    </ChartCard>
  );
}
