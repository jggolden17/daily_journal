// Mood dot per day in a shaded swing band: each day's own swing, or from BAND_FROM_DAYS days the 7-day trend.
import { JADE, WHISKER } from '../../../theme';
import { mean, type MetricDay } from '../../../utils/metricDays';
import { ChartTooltip } from '../../charts/ChartTooltip';
import { useElementWidth } from '../../charts/useElementWidth';
import { MetricInfoButton } from '../MetricInfoButton';
import { ChartCard, LegendItem } from './ChartCard';
import { EmptyChart, RefLine, TipBody, XDateTicks, YGrid } from './chartKit';
import { AXIS, INK2, TICK_CLASS, X_AXIS_SPACE, bandPath, dayScale, linePath, linear, type Margins } from './chartGeometry';
import { useDayPointer } from './useDayPointer';
import { BAND_FROM_DAYS, formatDayDate, formatShortDate, moodBand, moodVolPoints, rollingMean } from './overviewMaths';

const M: Margins = { l: 24, r: 46, t: 22, b: X_AXIS_SPACE };

function DashSwatch() {
  return <i className="inline-block w-[2px] h-3" style={{ background: `repeating-linear-gradient(${INK2} 0 2px, transparent 2px 4px)` }} />;
}

interface Props {
  /** Days shown. */
  days: MetricDay[];
  /** Up to six days before the range, so the first 7-day means are complete. */
  lead: MetricDay[];
  /** First date with a logged volatility. */
  volStart: string | null;
}

/** The "Mood & volatility" card. */
export function MoodVolatilityChart({ days, lead, volStart }: Props) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const height = (width < 500 ? 240 : 270) + X_AXIS_SPACE - 20;
  const all = [...lead, ...days];
  const points = moodVolPoints(all, volStart);
  const roll = rollingMean(points.map((p) => p.mood)).slice(lead.length);
  const shown = points.slice(lead.length);
  // Short ranges shade each day's own swing; long ranges the 7-day trend.
  const trend = days.length >= BAND_FROM_DAYS;
  const band = trend ? moodBand(points).slice(lead.length) : shown.map((p) => (p.lo != null && p.hi != null ? { lo: p.lo, hi: p.hi } : null));
  const avg = mean(shown.map((p) => p.mood));
  const anyAssumed = !trend && shown.some((p) => p.assumed);

  const scale = dayScale(days.length, width, M);
  const y = linear(1, 7, height - M.b, M.t);
  const dates = days.map((d) => d.date);
  const { active, overlay, highlight, hint } = useDayPointer(dates, scale, M.t - 6, height - M.b);
  const r = Math.max(1.8, Math.min(4, scale.step * 0.38));

  const si = volStart ? dates.findIndex((d) => d >= volStart) : -1;
  // Mark the start only when the range shows moods from before it.
  const moodBefore = si > 0 && shown.slice(0, si).some((p) => p.mood != null);
  const vx = moodBefore ? scale.x0 + scale.step * si : null;
  const vLabelLeft = vx != null && vx > scale.x1 - 130;

  const tipPoint = active != null ? shown[active] : null;
  const tip =
    active != null && tipPoint
      ? {
          x: scale.cx(active),
          y: y(tipPoint.hi ?? tipPoint.mood ?? 4),
          content: (
            <TipBody
              title={formatDayDate(tipPoint.date)}
              hint={hint}
              rows={[
                ['Mood', tipPoint.mood ?? 'not logged'],
                [
                  'Volatility',
                  tipPoint.assumed ? 'not logged, shown as 4' : (tipPoint.volatility ?? (volStart && tipPoint.date >= volStart ? 'not logged' : 'not tracked yet')),
                ],
                ['7-day mood', roll[active] != null ? roll[active]!.toFixed(1) : '–'],
              ]}
            />
          ),
        }
      : null;

  const hasMood = avg != null;
  const legend = (
    <>
      <LegendItem swatch={<i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: JADE.accent }} />}>
        Mood <MetricInfoButton metric="overall_mood" />
      </LegendItem>
      <LegendItem swatch={<i className="inline-block w-3 h-2.5 rounded-sm" style={{ background: WHISKER, opacity: 0.45 }} />}>
        {trend ? 'Swing, 7-day average' : 'Swing'} <MetricInfoButton metric="mood_volatility" />
      </LegendItem>
      {anyAssumed && <LegendItem swatch={<DashSwatch />}>Swing not logged, shown as 4</LegendItem>}
    </>
  );

  const details = (
    <>
      Dot: your mood. Shading: {trend ? '7-day average mood ± your average swing' : 'how far it swung that day'}. Grey line: 7-day average;
      dashed: your average. {vx != null && 'No shading before you began logging swing. '}Tap a day for its values, tap again to open it.
    </>
  );

  return (
    <ChartCard
      title="Mood & volatility"
      details={details}
      legend={hasMood ? legend : undefined}
    >
      <div ref={ref} className="relative">
        {!hasMood ? (
          <EmptyChart text="No mood logged in this range." />
        ) : (
          <svg width={width} height={height} className="block overflow-visible select-none">
            {highlight}
            <YGrid ticks={[1, 2, 3, 4, 5, 6, 7]} y={y} x0={scale.x0} x1={scale.x1} baseline={1} />
            <XDateTicks dates={dates} cx={scale.cx} step={scale.step} y={height - M.b} />
            {vx != null && volStart && (
              <g>
                <line x1={vx} x2={vx} y1={M.t - 14} y2={height - M.b} stroke={AXIS} strokeDasharray="2 3" />
                <text x={vLabelLeft ? vx - 4 : vx + 4} y={M.t - 8} textAnchor={vLabelLeft ? 'end' : 'start'} className={TICK_CLASS}>
                  swing from {formatShortDate(volStart)} →
                </text>
              </g>
            )}
            <path
              d={bandPath(
                band.map((b, i) => (b ? { x: scale.cx(i), lo: y(b.lo), hi: y(b.hi) } : null)),
                Math.max(1.5, Math.min(4, scale.step * 0.3)),
              )}
              fill={WHISKER}
              opacity={0.35}
            />
            <RefLine y={y(avg)} x0={scale.x0} x1={scale.x1} label={`avg ${avg.toFixed(1)}`} />
            <path
              d={linePath(roll.map((v, i) => (v == null ? null : [scale.cx(i), y(v)])))}
              fill="none"
              stroke={INK2}
              strokeWidth={1.5}
              strokeLinejoin="round"
              opacity={0.75}
            />
            {anyAssumed &&
              shown.map((p, i) =>
                p.assumed && p.lo != null && p.hi != null ? (
                  <line key={`a${p.date}`} x1={scale.cx(i)} x2={scale.cx(i)} y1={y(p.lo)} y2={y(p.hi)} stroke={INK2} strokeWidth={1} strokeDasharray="2 2" />
                ) : null,
              )}
            {shown.map((p, i) =>
              p.mood != null ? (
                <circle
                  key={`d${p.date}`}
                  cx={scale.cx(i)}
                  cy={y(p.mood)}
                  r={active === i ? r + 1.5 : r}
                  fill={JADE.accent}
                  stroke="#fff"
                  strokeWidth={trend ? 0.75 : 1.5}
                  opacity={trend && active !== i ? 0.8 : 1}
                />
              ) : null,
            )}
            {overlay}
          </svg>
        )}
        <ChartTooltip tip={tip} width={width} />
      </div>
    </ChartCard>
  );
}
