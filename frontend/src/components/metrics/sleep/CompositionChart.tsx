import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AWAKE_OUTLINE, GRID, STAGE_COLOURS } from '../../../theme';
import { mean, type MetricDay } from '../../../utils/metricDays';
import { ChartTooltip, type TooltipState } from '../../charts/ChartTooltip';
import { useElementWidth } from '../../charts/useElementWidth';
import { XDateTicks } from '../overview/chartKit';
import { X_AXIS_SPACE } from '../overview/chartGeometry';
import { composition, formatAwake, formatDay, formatHM, type CompositionBar } from './sleepModel';

const AXIS = '#d1d5db';
const INK2 = '#6b7280';
const M = { l: 30, r: 46, t: 8, b: X_AXIS_SPACE };

function TipContent({ bar }: { bar: CompositionBar }) {
  const { stages } = bar;
  const title = bar.nights > 1 || bar.endDate !== bar.date ? `${formatDay(bar.date)} – ${formatDay(bar.endDate)} · average of ${bar.nights}` : formatDay(bar.date);
  return (
    <div className="space-y-0.5">
      <div className="font-medium text-gray-900">{title}</div>
      <div>Asleep {formatHM(stages.deep + stages.light + stages.rem)}</div>
      <div className="text-gray-500">Deep {formatHM(stages.deep)}</div>
      <div className="text-gray-500">Light {formatHM(stages.light)}</div>
      <div className="text-gray-500">REM {formatHM(stages.rem)}</div>
      <div className="text-gray-500">Awake {stages.awake == null ? 'not known' : formatAwake(stages.awake)}</div>
    </div>
  );
}

/** "How you slept": minutes in each stage per night (weekly averages for long ranges), awake as an outline on top. */
export function CompositionChart({ days, height: plotHeight = 190 }: { days: MetricDay[]; height?: number }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const height = plotHeight + X_AXIS_SPACE - 20;
  const navigate = useNavigate();
  const [tip, setTip] = useState<(TooltipState & { key: string }) | null>(null);
  const bars = composition(days);
  const weekly = bars.some((b) => b.endDate !== b.date);
  // Slots follow the calendar, so nights without stage data leave a gap.
  const slots = weekly ? Math.ceil(days.length / 7) : days.length;
  const slotOf = new Map(days.map((d, i) => [d.date, weekly ? Math.floor(i / 7) : i]));

  const x0 = M.l;
  const x1 = width - M.r;
  const step = (x1 - x0) / Math.max(1, slots);
  const bw = Math.max(1.5, Math.min(14, step - (step > 4 ? 2 : 0.5)));
  const maxMin = Math.max(600, ...bars.map((b) => b.stages.deep + b.stages.light + b.stages.rem + (b.stages.awake ?? 0)));
  // At least 10h, as the mockup; gridlines stay at whole multiples of 4h below the top.
  const topHour = Math.ceil(maxMin / 60);
  const y = (min: number) => height - M.b - (min / (topHour * 60)) * (height - M.b - M.t);
  const hourTicks = Array.from({ length: Math.floor(topHour / 4) + 1 }, (_, i) => i * 4);
  const avg = mean(days.map((d) => d.health?.sleep_minutes_asleep));

  const slotDates = weekly ? days.filter((_, i) => i % 7 === 0).map((d) => d.date) : days.map((d) => d.date);

  const show = (bar: CompositionBar, cx: number) => setTip({ key: bar.date, x: cx, y: y(maxMin * 0.9), content: <TipContent bar={bar} /> });

  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      <svg width={width} height={height} role="img" aria-label="Minutes in each sleep stage per night">
        {hourTicks.map((hr) => (
          <g key={hr}>
            <line x1={x0} x2={x1} y1={y(hr * 60)} y2={y(hr * 60)} stroke={hr ? GRID : AXIS} />
            <text x={x0 - 6} y={y(hr * 60) + 3.5} textAnchor="end" fontSize={11} fill={INK2}>
              {hr}h
            </text>
          </g>
        ))}
        <XDateTicks dates={slotDates} cx={(i) => x0 + step * (i + 0.5)} step={step} y={height - M.b} />
        {bars.map((bar) => {
          const cx = x0 + step * ((slotOf.get(bar.date) ?? 0) + 0.5);
          const gap = bw >= 4 ? 2 : 0;
          let acc = 0;
          const rects = (['deep', 'light', 'rem'] as const).map((k) => {
            const v = bar.stages[k];
            const top = y(acc + v);
            const bot = y(acc) - (acc && gap ? gap : 0);
            acc += v;
            return <rect key={k} x={cx - bw / 2} y={top} width={bw} height={Math.max(0, bot - top)} fill={STAGE_COLOURS[k]} />;
          });
          const awake = bar.stages.awake;
          const awakeTop = awake ? y(acc + awake) : 0;
          const awakeBot = y(acc) - gap;
          return (
            <g key={bar.date}>
              {rects}
              {awake != null && awake > 0 && awakeBot - awakeTop > 1 && (
                <rect
                  x={cx - bw / 2 + 0.5}
                  y={awakeTop + 0.5}
                  width={Math.max(0.5, bw - 1)}
                  height={Math.max(0, awakeBot - awakeTop - 1)}
                  rx={bw < 8 ? 0.5 : 2}
                  fill="#fff"
                  stroke={AWAKE_OUTLINE}
                />
              )}
              {tip?.key === bar.date && <rect x={cx - bw / 2 - 1.5} y={M.t} width={bw + 3} height={height - M.b - M.t} fill="none" stroke={AXIS} rx={2} />}
              <rect
                x={cx - step / 2}
                y={M.t}
                width={step}
                height={height - M.b - M.t}
                fill="transparent"
                onMouseEnter={() => show(bar, cx)}
                onClick={() => {
                  // First tap shows the values; a second tap on the same night opens that day.
                  if (tip?.key === bar.date && bar.date === bar.endDate) navigate(`/day/${bar.date}`);
                  else show(bar, cx);
                }}
                style={{ cursor: 'pointer' }}
              />
            </g>
          );
        })}
        {avg != null && (
          <g pointerEvents="none">
            <line x1={x0} x2={x1} y1={y(avg)} y2={y(avg)} stroke={INK2} strokeWidth={1.5} strokeDasharray="4 3" />
            <text x={x1 + 4} y={y(avg) - 1} fontSize={11} fill={INK2}>
              avg
            </text>
            <text x={x1 + 4} y={y(avg) + 11} fontSize={11} fill={INK2}>
              asleep
            </text>
          </g>
        )}
      </svg>
      <ChartTooltip tip={tip} width={width} />
    </div>
  );
}
