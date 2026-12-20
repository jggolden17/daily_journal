import ReactMarkdown from 'react-markdown';
import { scaleColour, scaleTextColour } from '../../theme';
import { volatilityParts, type PeriodVolatility } from '../../utils/periodVolatility';
import { ENTRY_MARKER_PREFIX, ENTRY_MARKER_SUFFIX } from '../../utils/entryMarkers';

interface StatProps {
  label: string;
  value?: number | null;
  previous?: number | null;
  unit: string;
  sub?: string;
  /** Show only the arrow and amount ("▼ 0.6"), for tight rows with a shared caption. */
  compact?: boolean;
}

/** A period figure with its change against the previous period. */
export function Stat({ label, value, previous, unit, sub, compact = false }: StatProps) {
  const delta = value != null && previous != null ? value - previous : undefined;
  return (
    <div className="min-w-0">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-semibold text-gray-900 tabular-nums">{value == null ? '–' : value.toFixed(1)}</div>
      <div className="text-xs text-gray-500 tabular-nums">
        {delta === undefined
          ? '\u00a0'
          : Math.abs(delta) < 0.05
            ? compact
              ? 'same'
              : `same as last ${unit}`
            : `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(1)}${compact ? '' : ` vs last ${unit}`}`}
      </div>
      {sub && <div className="text-xs text-gray-400 tabular-nums">{sub}</div>}
    </div>
  );
}

/** The volatility stat, with how it is made up as a tooltip. */
export function VolatilityStat({
  value,
  previous,
  unit,
  compact = false,
}: {
  value: PeriodVolatility;
  previous: PeriodVolatility;
  unit: string;
  compact?: boolean;
}) {
  return (
    <div title="Mean of in-day volatility (what you recorded each day) and day-to-day swing in mood">
      <Stat label="Volatility" value={value.combined} previous={previous.combined} unit={unit} sub={volatilityParts(value)} compact={compact} />
    </div>
  );
}

export function MoodSquare({ value, size = 'md' }: { value: number | null; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'w-6 h-6 text-xs' : 'w-7 h-7 text-sm';
  if (value == null) {
    return (
      <span className={`${box} shrink-0 rounded-md bg-gray-100 text-gray-400 flex items-center justify-center`} title="No mood rating">
        –
      </span>
    );
  }
  const v = Math.round(value);
  return (
    <span
      className={`${box} shrink-0 rounded-md font-semibold flex items-center justify-center tabular-nums`}
      style={{ backgroundColor: scaleColour(v), color: scaleTextColour(v) }}
      title={`Mood ${v} of 7`}
    >
      {v}
    </span>
  );
}

const MARKERS = new RegExp(`${ENTRY_MARKER_PREFIX}.*?${ENTRY_MARKER_SUFFIX}`, 'g');

/** Markdown shown read-only, without the journal's hidden entry markers. */
export function ReadOnlyMarkdown({ content, small = false }: { content: string; small?: boolean }) {
  const clean = content.replace(MARKERS, '').replace(/<span data-entry-marker="[^"]*"[^>]*><\/span>/g, '');
  return (
    <div
      className={`prose ${small ? 'prose-sm' : 'prose-sm sm:prose-base'} max-w-none prose-headings:font-semibold prose-h2:text-lg prose-h2:mt-5 prose-h2:mb-1.5 prose-h3:text-base prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 [&>*:first-child]:mt-0`}
    >
      <ReactMarkdown>{clean}</ReactMarkdown>
    </div>
  );
}
