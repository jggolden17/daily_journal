// The two sleep charts. Sleep windows: a floating bar per night from asleep to awake, with lying awake (outlines
// from going to bed to asleep, and from waking to out of bed) and naps on the same clock axis. Hours of sleep: a bar per night of hours asleep.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SleepOptions } from './sleepOptions';
import { AWAKE_OUTLINE, JADE, NOT_RATED, QUALITY_BINS, QUALITY_BIN_LABELS, QUALITY_EDGE, qualityBin } from '../../theme';
import { median, type MetricDay } from '../../utils/metricDays';
import { Toggle } from '../metrics/overview/ChartCard';
import { EmptyChart, RefLine, TipBody, XDateTicks, YGrid } from '../metrics/overview/chartKit';
import { X_AXIS_SPACE, dayScale, linear, type Margins } from '../metrics/overview/chartGeometry';
import { useDayPointer } from '../metrics/overview/useDayPointer';
import { clockFromEvening, formatDayDate, formatHours, sleepDomain } from '../metrics/overview/overviewMaths';
import { ChartTooltip } from './ChartTooltip';
import { useElementWidth } from './useElementWidth';

const M: Margins = { l: 40, r: 50, t: 8, b: X_AXIS_SPACE };
// The base height fits 21:00-09:00; a longer axis (naps) grows the chart, up to this much.
const BASE_SPAN = 12;
const MAX_GROWTH = 1.6;

function qualityFill(quality: number | null | undefined, byQuality: boolean): string {
  if (!byQuality) return JADE.accent;
  return quality == null ? NOT_RATED : QUALITY_BINS[qualityBin(quality)];
}

function edgeFor(fill: string): string | undefined {
  return fill === QUALITY_BINS[0] ? QUALITY_EDGE : undefined;
}

const hm = (w: { start: number; end: number }) => `${clockFromEvening(w.start)} – ${clockFromEvening(w.end)}`;

/** Floating bars from asleep to awake for each night, with naps and getting up as `options` say. */
export function SleepWindowsChart({ days, options, height = 240 }: { days: MetricDay[]; options: SleepOptions; height?: number }): JSX.Element {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const windows = days.map((d) => d.window);
  const extents = [...windows, ...(options.outOfBed ? days.flatMap((d) => [d.toBed, d.outOfBed]) : []), ...(options.naps ? days.flatMap((d) => d.naps) : [])];
  const [lo, hi] = sleepDomain(extents);
  const plotH = (height - 20 - M.t) * Math.min(MAX_GROWTH, Math.max(1, (hi - lo) / BASE_SPAN));
  const axisY = M.t + plotH;
  const fullH = axisY + M.b;
  const scale = dayScale(days.length, width, M);
  const y = linear(lo, hi, M.t, M.t + plotH);
  const dates = days.map((d) => d.date);
  const { active, overlay, highlight, hint } = useDayPointer(dates, scale, M.t, axisY);
  const bw = scale.step >= 4 ? Math.max(2, Math.min(14, scale.step - 2)) : Math.max(0.8, scale.step);
  const napW = Math.max(1, bw * 0.7);
  const ticks: number[] = [];
  for (let h = lo; h <= hi; h += 3) ticks.push(h);
  const medStart = median(windows.map((w) => w?.start));
  const medEnd = median(windows.map((w) => w?.end));

  if (medStart == null || medEnd == null) {
    return (
      <div ref={ref}>
        <EmptyChart text="No sleep times logged in this range." height={height * 0.7} />
      </div>
    );
  }

  const a = active != null ? days[active] : null;
  const rows: Array<[string, string | number]> = a
    ? [
        ...(options.outOfBed && a.toBed ? [['To bed', `${clockFromEvening(a.toBed.start)} (${formatHours(a.toBed.end - a.toBed.start)} to sleep)`] as [string, string]] : []),
        ['Asleep', a.window ? hm(a.window) : 'not logged'],
        ['Hours asleep', a.hoursAsleep != null ? formatHours(a.hoursAsleep) : '–'],
        ...a.awake.map((p) => ['Awake', hm(p)] as [string, string]),
        ['Quality', a.metrics?.sleep_quality ?? 'not rated'],
        ...(options.outOfBed && a.outOfBed ? [['Out of bed', clockFromEvening(a.outOfBed.end)] as [string, string]] : []),
        ...(options.naps ? a.naps.map((n, k) => [a.naps.length > 1 ? `Nap ${k + 1}` : 'Nap', hm(n)] as [string, string]) : []),
      ]
    : [];
  const tip =
    active != null && a
      ? { x: scale.cx(active), y: a.window ? y(a.window.start) : M.t + 20, content: <TipBody title={formatDayDate(a.date)} hint={hint} rows={rows} /> }
      : null;

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={fullH} className="block overflow-visible select-none">
        {highlight}
        <YGrid ticks={ticks} y={y} x0={scale.x0} x1={scale.x1} fmt={clockFromEvening} />
        <XDateTicks dates={dates} cx={scale.cx} step={scale.step} y={axisY} />
        {days.map((d, i) => {
          const x = scale.cx(i);
          const fill = qualityFill(d.metrics?.sleep_quality, options.byQuality);
          return (
            <g key={d.date}>
              {options.outOfBed && d.toBed && (
                <rect
                  x={x - bw / 2 + 0.5}
                  y={y(d.toBed.start)}
                  width={bw - 1}
                  height={Math.max(1, y(d.toBed.end) - y(d.toBed.start) + 2)}
                  rx={Math.min(3, bw / 2)}
                  fill="#fff"
                  stroke={AWAKE_OUTLINE}
                  strokeWidth={1}
                />
              )}
              {options.outOfBed && d.outOfBed && (
                <rect
                  x={x - bw / 2 + 0.5}
                  y={y(d.outOfBed.start) - 2}
                  width={bw - 1}
                  height={Math.max(1, y(d.outOfBed.end) - y(d.outOfBed.start) + 2)}
                  rx={Math.min(3, bw / 2)}
                  fill="#fff"
                  stroke={AWAKE_OUTLINE}
                  strokeWidth={1}
                />
              )}
              {d.window && (
                <rect
                  x={x - bw / 2}
                  y={y(d.window.start)}
                  width={bw}
                  height={Math.max(1, y(d.window.end) - y(d.window.start))}
                  rx={Math.min(4, bw / 2)}
                  fill={fill}
                  stroke={edgeFor(fill)}
                  strokeWidth={edgeFor(fill) ? 1 : undefined}
                />
              )}
              {d.awake.map((p) => (
                <rect
                  key={`awake-${p.start}`}
                  x={x - bw / 2 + 0.5}
                  y={y(p.start)}
                  width={Math.max(0.5, bw - 1)}
                  height={Math.max(1, y(p.end) - y(p.start))}
                  fill="#fff"
                  stroke={AWAKE_OUTLINE}
                  strokeWidth={bw >= 4 ? 1 : 0}
                />
              ))}
              {options.naps &&
                d.naps.map((n) => {
                  const nf = qualityFill(n.quality, options.byQuality);
                  return (
                    <rect
                      key={n.start}
                      x={x - napW / 2}
                      y={y(n.start)}
                      width={napW}
                      height={Math.max(2, y(n.end) - y(n.start))}
                      rx={Math.min(3, napW / 2)}
                      fill={nf}
                      stroke={edgeFor(nf)}
                      strokeWidth={edgeFor(nf) ? 1 : undefined}
                    />
                  );
                })}
            </g>
          );
        })}
        <RefLine y={y(medStart)} x0={scale.x0} x1={scale.x1} label="asleep" sub={clockFromEvening(medStart)} />
        <RefLine y={y(medEnd)} x0={scale.x0} x1={scale.x1} label="awake" sub={clockFromEvening(medEnd)} />
        {overlay}
      </svg>
      <ChartTooltip tip={tip} width={width} />
    </div>
  );
}

/**
 * Bars of hours asleep per night from zero, coloured as the windows chart; naps stack on top (narrower) and the
 * time awake before getting up sits on top as an outline, as `options` say.
 */
export function HoursSleptChart({ days, options, height = 240 }: { days: MetricDay[]; options: SleepOptions; height?: number }): JSX.Element {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const napHours = (d: MetricDay) => (options.naps ? d.naps.reduce((t, n) => t + n.end - n.start, 0) : 0);
  const upHours = (d: MetricDay) => (options.outOfBed && d.outOfBed ? d.outOfBed.end - d.outOfBed.start : 0);
  const totals = days.map((d) => (d.hoursAsleep ?? 0) + napHours(d) + upHours(d));
  const top = Math.max(10, Math.ceil(Math.max(0, ...totals) / 2) * 2);
  const plotH = height - 20 - M.t;
  const axisY = M.t + plotH;
  const scale = dayScale(days.length, width, M);
  const y = linear(0, top, axisY, M.t);
  const dates = days.map((d) => d.date);
  const { active, overlay, highlight, hint } = useDayPointer(dates, scale, M.t, axisY);
  const bw = scale.step >= 4 ? Math.max(2, Math.min(14, scale.step - 2)) : Math.max(0.8, scale.step);
  const napW = Math.max(1, bw * 0.7);
  const gap = bw >= 4 ? 2 : 0;
  const ticks: number[] = [];
  for (let h = 0; h <= top; h += top > 12 ? 4 : 2) ticks.push(h);
  const med = median(days.map((d) => d.hoursAsleep));

  if (med == null) {
    return (
      <div ref={ref}>
        <EmptyChart text="No sleep logged in this range." height={height * 0.7} />
      </div>
    );
  }

  const a = active != null ? days[active] : null;
  const rows: Array<[string, string | number]> = a
    ? [
        ['Hours asleep', a.hoursAsleep != null ? formatHours(a.hoursAsleep) : 'not logged'],
        ['Quality', a.metrics?.sleep_quality ?? 'not rated'],
        ...(options.naps && a.naps.length ? [['Naps', formatHours(napHours(a))] as [string, string]] : []),
        ...(options.outOfBed && a.outOfBed ? [['Awake before up', formatHours(upHours(a))] as [string, string]] : []),
      ]
    : [];
  const tip =
    active != null && a ? { x: scale.cx(active), y: y(totals[active]), content: <TipBody title={formatDayDate(a.date)} hint={hint} rows={rows} /> } : null;

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={axisY + M.b} className="block overflow-visible select-none">
        {highlight}
        <YGrid ticks={ticks} y={y} x0={scale.x0} x1={scale.x1} fmt={(h) => `${h}h`} baseline={0} />
        <XDateTicks dates={dates} cx={scale.cx} step={scale.step} y={axisY} />
        {days.map((d, i) => {
          const x = scale.cx(i);
          const night = d.hoursAsleep ?? 0;
          const fill = qualityFill(d.metrics?.sleep_quality, options.byQuality);
          let acc = night;
          const napRects = options.naps
            ? d.naps.map((n) => {
                const from = acc;
                acc += n.end - n.start;
                const nf = qualityFill(n.quality, options.byQuality);
                return (
                  <rect
                    key={n.start}
                    x={x - napW / 2}
                    y={y(acc)}
                    width={napW}
                    height={Math.max(1, y(from) - y(acc) - (from > 0 ? gap : 0))}
                    rx={Math.min(2, napW / 2)}
                    fill={nf}
                    stroke={edgeFor(nf)}
                    strokeWidth={edgeFor(nf) ? 1 : undefined}
                  />
                );
              })
            : [];
          const up = upHours(d);
          return (
            <g key={d.date}>
              {night > 0 && (
                <rect
                  x={x - bw / 2}
                  y={y(night)}
                  width={bw}
                  height={Math.max(1, y(0) - y(night))}
                  rx={Math.min(3, bw / 2)}
                  fill={fill}
                  stroke={edgeFor(fill)}
                  strokeWidth={edgeFor(fill) ? 1 : undefined}
                />
              )}
              {napRects}
              {up > 0 && (
                <rect
                  x={x - bw / 2 + 0.5}
                  y={y(acc + up)}
                  width={bw - 1}
                  height={Math.max(1, y(acc) - y(acc + up) - gap)}
                  rx={Math.min(3, bw / 2)}
                  fill="#fff"
                  stroke={AWAKE_OUTLINE}
                />
              )}
            </g>
          );
        })}
        <RefLine y={y(med)} x0={scale.x0} x1={scale.x1} label="median" sub={formatHours(med)} />
        {overlay}
      </svg>
      <ChartTooltip tip={tip} width={width} />
    </div>
  );
}

function Swatch({ fill, edge, narrow = false }: { fill: string; edge?: string; narrow?: boolean }) {
  return <i className={`inline-block ${narrow ? 'w-1.5' : 'w-2.5'} h-2.5 rounded-[3px]`} style={{ background: fill, boxShadow: edge ? `inset 0 0 0 1px ${edge}` : undefined }} />;
}

/** Legend: the five quality bins plus "not rated" (when colouring by quality), then naps and getting up if shown. */
export function SleepLegend({ days, options, info }: { days: MetricDay[]; options: SleepOptions; info?: ReactNode }): JSX.Element {
  const items: Array<[string, string]> = options.byQuality ? [...QUALITY_BINS.map((c, i) => [c, QUALITY_BIN_LABELS[i]] as [string, string]), [NOT_RATED, 'not rated']] : [];
  const anyNaps = options.naps && days.some((d) => d.naps.length > 0);
  const anyUp = options.outOfBed && days.some((d) => d.toBed != null || d.outOfBed != null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
      {items.map(([c, label]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <Swatch fill={c} edge={edgeFor(c)} />
          {label}
        </span>
      ))}
      {options.byQuality && info}
      {anyNaps && (
        <span className="inline-flex items-center gap-1.5">
          <Swatch fill={options.byQuality ? QUALITY_BINS[3] : JADE.accent} narrow />
          nap
        </span>
      )}
      {anyUp && (
        <span className="inline-flex items-center gap-1.5">
          <Swatch fill="#fff" edge={AWAKE_OUTLINE} />
          awake in bed
        </span>
      )}
    </div>
  );
}

/** "Options ▾": a small menu of the sleep chart's toggles. */
export function SleepOptionsMenu({ value, onChange }: { value: SleepOptions; onChange: (o: SleepOptions) => void }): JSX.Element {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const set = (k: keyof SleepOptions) => (on: boolean) => onChange({ ...value, [k]: on });
  return (
    <div ref={box} className="relative flex-none">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="text-xs text-gray-600 border border-gray-200 rounded-md px-2 py-1 hover:bg-gray-50 whitespace-nowrap"
      >
        Options
        <svg viewBox="0 0 12 12" className={`inline-block w-2.5 h-2.5 ml-1 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-48 rounded-lg border border-gray-200 bg-white shadow-lg p-2 flex flex-col gap-1">
          <Toggle label="Colour by quality" on={value.byQuality} onChange={set('byQuality')} />
          <Toggle label="Naps" on={value.naps} onChange={set('naps')} />
          <Toggle label="Awake in bed" on={value.outOfBed} onChange={set('outOfBed')} />
        </div>
      )}
    </div>
  );
}
