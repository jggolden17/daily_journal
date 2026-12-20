import { useMemo } from 'react';
import { DIVERGING_1_7 } from '../../../theme';
import type { MetricDay } from '../../../utils/metricDays';
import { MetricInfoButton } from '../MetricInfoButton';
import { YearCalendar } from './YearCalendar';
import {
  binCell,
  binLabels,
  binOf,
  CATEGORIES,
  divergingCell,
  EMPTY_CELL,
  metricsOf,
  quintileEdges,
  type CategoryId,
  type CellStyle,
  type MetricId,
  type PatternMetric,
} from './patternsLogic';

interface YearCardProps {
  days: readonly MetricDay[];
  healthEnabled: boolean;
  category: CategoryId;
  metric: PatternMetric;
  onCategory: (c: CategoryId) => void;
  onMetric: (m: MetricId) => void;
}

const SUBTITLES: Partial<Record<MetricId, string>> = {
  amount: 'Hours asleep from Fitbit, or your asleep-to-awake times when there is no Fitbit night. Darker = more.',
  qualityAdjusted:
    'Hours asleep weighted by your quality rating: a night rated 7 counts almost in full, 4 counts ¾, 1 about half. Darker = more.',
  steps: 'Fitbit steps. Darker = more.',
  overall: 'Mean of paid and personal productivity where logged, or the one that is logged.',
};

function Swatch({ style }: { style: CellStyle }) {
  return (
    <i
      className="inline-block w-3 h-3 rounded-[3px] flex-none"
      style={{ background: style.fill, boxShadow: style.stroke ? `inset 0 0 0 1px ${style.stroke}` : undefined }}
    />
  );
}

function DivergingLegend() {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1 text-xs text-gray-600" aria-label="Colour scale: 1 low, 4 neutral, 7 high">
      {DIVERGING_1_7.map((_, i) => (
        <span key={i} className="inline-flex flex-col items-center">
          <span className="inline-flex items-center gap-1">
            <Swatch style={divergingCell(i + 1)} />
            {i + 1}
          </span>
          <span className="text-[10px] text-gray-500 h-3">{i === 0 ? 'low' : i === 3 ? 'neutral' : i === 6 ? 'high' : ''}</span>
        </span>
      ))}
      <span className="inline-flex items-center gap-1 ml-1">
        <Swatch style={{ fill: EMPTY_CELL, stroke: null }} />
        not rated
      </span>
    </div>
  );
}

function BinLegend({ labels }: { labels: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
      {labels.map((l, i) => (
        <span key={l} className="inline-flex items-center gap-1">
          <Swatch style={binCell(i)} />
          {l}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <Swatch style={{ fill: EMPTY_CELL, stroke: null }} />
        no data
      </span>
    </div>
  );
}

function Chip({ on, onClick, sub, children }: { on: boolean; onClick: () => void; sub?: boolean; children: string }) {
  const base = sub ? 'text-xs px-2.5 py-1' : 'text-[13px] px-3 py-1.5';
  const state = on
    ? sub
      ? 'bg-jade-100 border-jade-600 text-gray-900 font-medium'
      : 'bg-jade-600 border-jade-600 text-white'
    : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300';
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex-none rounded-full border transition-colors ${base} ${state}`}>
      {children}
    </button>
  );
}

/** "Your year": category and sub-option chips, the calendar and its colour legend. */
export function YearCard({ days, healthEnabled, category, metric, onCategory, onMetric }: YearCardProps) {
  const subOptions = metricsOf(category, healthEnabled);

  const { cellStyle, labels } = useMemo(() => {
    if (metric.kind === 'rating') return { cellStyle: (v: number) => divergingCell(v), labels: null };
    const edges = quintileEdges(days.map(metric.value), metric.kind);
    if (!edges) return { cellStyle: () => binCell(0), labels: null };
    return { cellStyle: (v: number) => binCell(binOf(v, edges)), labels: binLabels(edges, metric.kind) };
  }, [days, metric]);

  const logged = days.filter((d) => metric.value(d) != null).length;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Category">
        {CATEGORIES.map((c) => (
          <Chip key={c.id} on={c.id === category} onClick={() => onCategory(c.id)}>
            {c.label}
          </Chip>
        ))}
      </div>
      {subOptions.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto mt-2 pb-0.5" role="group" aria-label="Measure">
          {subOptions.map((m) => (
            <Chip key={m.id} sub on={m.id === metric.id} onClick={() => onMetric(m.id)}>
              {m.label}
            </Chip>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <h3 className="text-[15px] font-semibold text-gray-900">{metric.title}</h3>
        {metric.info && <MetricInfoButton metric={metric.info} />}
      </div>
      <p className="text-xs text-gray-500 mt-0.5">
        Last 12 months · {logged} {metric.kind === 'rating' ? 'days rated' : 'days with data'}
        {SUBTITLES[metric.id] ? ` · ${SUBTITLES[metric.id]}` : ''}
        {metric.kind !== 'rating' && labels ? ' Each colour covers about a fifth of the year’s days.' : ''}
      </p>
      <div className="mt-2.5">{metric.kind === 'rating' ? <DivergingLegend /> : labels && <BinLegend labels={labels} />}</div>
      <div className="mt-3">
        <YearCalendar days={days} metric={metric} cellStyle={cellStyle} />
      </div>
    </div>
  );
}
