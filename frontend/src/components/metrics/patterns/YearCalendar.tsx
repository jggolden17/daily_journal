import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MetricDay } from '../../../utils/metricDays';
import { useElementWidth } from '../../charts/useElementWidth';
import { ChartTooltip, type TooltipState } from '../../charts/ChartTooltip';
import { EMPTY_CELL, formatValue, weekdayMon, type CellStyle, type PatternMetric } from './patternsLogic';

const GAP = 3;
const MONTH_LABEL_H = 16;
const DAY_LABEL_W = 26;
const MIN_CELL = 13;
const MAX_CELL = 16;
const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface YearCalendarProps {
  days: readonly MetricDay[];
  metric: PatternMetric;
  cellStyle: (value: number) => CellStyle;
}

interface Cell {
  day: MetricDay;
  col: number;
  row: number;
  value: number | null;
}

function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function valueText(metric: PatternMetric, day: MetricDay, value: number | null): string {
  if (value == null) return metric.kind === 'rating' ? 'Not rated' : 'No data';
  if (metric.id === 'overall') {
    const paid = day.metrics?.paid_productivity;
    const personal = day.metrics?.personal_productivity;
    const bits = [paid != null ? `paid ${paid}` : null, personal != null ? `personal ${personal}` : null].filter(Boolean).join(', ');
    return `Overall ${formatValue(value, 'rating')} (${bits})`;
  }
  if (metric.kind === 'steps') return `${Math.round(value).toLocaleString('en-GB')} steps`;
  if (metric.kind === 'hours') return `${metric.label === 'Amount' ? 'Asleep' : metric.label} ${formatValue(value, 'hours')}`;
  return `${metric.label} ${formatValue(value, 'rating')}`;
}

/** A year of one metric, GitHub-style: weeks as columns, Monday to Sunday as rows. Tap a day to open it. */
export function YearCalendar({ days, metric, cellStyle }: YearCalendarProps) {
  const navigate = useNavigate();
  const { ref: outerRef, width } = useElementWidth<HTMLDivElement>(340);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<(TooltipState & { date: string }) | null>(null);
  const lastPointer = useRef<string>('mouse');
  const tipScroll = useRef(0);

  const { cells, weeks, monthLabels } = useMemo(() => {
    if (!days.length) return { cells: [] as Cell[], weeks: 0, monthLabels: [] as Array<{ col: number; label: string }> };
    // Days are consecutive, so a day's column is its index plus the first day's weekday, in whole weeks.
    const offset = weekdayMon(days[0].date);
    const cs: Cell[] = [];
    const labels: Array<{ col: number; label: string }> = [];
    let lastLabelCol = -10;
    days.forEach((day, i) => {
      const col = Math.floor((i + offset) / 7);
      const row = (i + offset) % 7;
      if (day.date.endsWith('-01') && col - lastLabelCol >= 3) {
        labels.push({ col, label: MONTHS[Number(day.date.slice(5, 7)) - 1] });
        lastLabelCol = col;
      }
      cs.push({ day, col, row, value: metric.value(day) });
    });
    return { cells: cs, weeks: cs[cs.length - 1].col + 1, monthLabels: labels };
  }, [days, metric]);

  const available = width - DAY_LABEL_W;
  const cell = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(available / Math.max(1, weeks)) - GAP));
  const step = cell + GAP;
  const svgW = weeks * step;
  const svgH = MONTH_LABEL_H + 7 * step;

  // Latest month first on a phone: start scrolled to the right end.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [svgW]);

  // A tap anywhere but a day closes the tip.
  const hasTip = tip != null;
  useEffect(() => {
    if (!hasTip) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element && scrollRef.current?.contains(e.target) && e.target.tagName === 'rect')) setTip(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [hasTip]);

  const showTip = (c: Cell) => {
    const el = scrollRef.current;
    tipScroll.current = el?.scrollLeft ?? 0;
    const x = DAY_LABEL_W + c.col * step - (el?.scrollLeft ?? 0) + cell;
    const y = MONTH_LABEL_H + c.row * step;
    const touch = lastPointer.current !== 'mouse';
    setTip({
      date: c.day.date,
      x,
      y,
      content: (
        <>
          <div className="font-medium text-gray-900">{longDate(c.day.date)}</div>
          <div>{valueText(metric, c.day, c.value)}</div>
          {touch && <div className="mt-0.5 text-gray-500">Tap again to open the day</div>}
        </>
      ),
    });
  };

  const onClick = (c: Cell) => {
    // Touch: the first tap shows the value, a second tap on the same day opens it. Mouse: hover shows, click opens.
    if (lastPointer.current !== 'mouse' && tip?.date !== c.day.date) {
      showTip(c);
      return;
    }
    navigate(`/day/${c.day.date}`);
  };

  return (
    <div ref={outerRef} className="relative" onMouseLeave={() => {
        // After a tap the tip stays until the next tap; only a real mouse hover ends on leaving.
        if (lastPointer.current === 'mouse') setTip(null);
      }}>
      <div className="flex">
        <svg width={DAY_LABEL_W} height={svgH} className="flex-none" aria-hidden="true">
          {DAY_LABELS.map((l, i) =>
            l ? (
              <text key={l} x={0} y={MONTH_LABEL_H + i * step + cell - 3} className="fill-gray-500" fontSize={10}>
                {l}
              </text>
            ) : null,
          )}
        </svg>
        <div ref={scrollRef} className="overflow-x-auto" onScroll={(e) => {
            // Ignore the small scroll a tap can cause when the browser brings the cell into view.
            if (Math.abs(e.currentTarget.scrollLeft - tipScroll.current) > 8) setTip(null);
          }}>
          <svg width={svgW} height={svgH} role="img" aria-label={`${metric.title}, last 12 months`}>
            {monthLabels.map((m) => (
              <text key={`${m.col}-${m.label}`} x={m.col * step} y={11} className="fill-gray-500" fontSize={11}>
                {m.label}
              </text>
            ))}
            {cells.map((c) => {
              const style = c.value == null ? { fill: EMPTY_CELL, stroke: null } : cellStyle(c.value);
              const selected = tip?.date === c.day.date;
              return (
                <rect
                  key={c.day.date}
                  x={c.col * step + 0.5}
                  y={MONTH_LABEL_H + c.row * step + 0.5}
                  width={cell - 1}
                  height={cell - 1}
                  rx={2.5}
                  fill={style.fill}
                  stroke={selected ? '#1f2937' : style.stroke ?? 'none'}
                  strokeWidth={selected ? 1.5 : 1}
                  className="cursor-pointer"
                  onPointerDown={(e: ReactPointerEvent) => {
                    lastPointer.current = e.pointerType;
                  }}
                  onPointerEnter={(e: ReactPointerEvent) => {
                    if (e.pointerType === 'mouse') {
                      lastPointer.current = 'mouse';
                      showTip(c);
                    }
                  }}
                  onClick={() => onClick(c)}
                />
              );
            })}
          </svg>
        </div>
      </div>
      <ChartTooltip tip={tip} width={width} />
    </div>
  );
}
