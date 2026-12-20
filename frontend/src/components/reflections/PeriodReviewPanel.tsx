import { Link } from 'react-router-dom';
import { scaleColour, scaleTextColour } from '../../theme';
import type { PeriodReview } from '../../hooks/useReflections';
import type { MetricsSummary } from '../../types/metrics';
import type { ReflectionType } from '../../types/reflections';
import { formatDayParts, formatShortRange } from '../../utils/reflectionDates';
import { reflectionPath } from '../../utils/reflectionStatus';
import { InlineLoading } from '../loading/TreeLoader';
import { SatisfactionBadge } from './Satisfaction';

type Averages = MetricsSummary['averages'];

// Productivity is the mean of the paid and personal ratings that exist.
function productivity(a: Averages): number | undefined {
  const values = [a.paid_productivity, a.personal_productivity].filter((v): v is number => typeof v === 'number');
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : undefined;
}

const STATS: Array<{ label: string; pick: (a: Averages) => number | undefined }> = [
  { label: 'Mood', pick: (a) => a.overall_mood },
  { label: 'Sleep quality', pick: (a) => a.sleep_quality },
  { label: 'Activity', pick: (a) => a.physical_activity },
  { label: 'Productivity', pick: productivity },
];

function Stat({ label, value, previous, unit }: { label: string; value?: number; previous?: number; unit: string }) {
  const delta = value !== undefined && previous !== undefined ? value - previous : undefined;
  return (
    <div className="min-w-0">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-semibold text-gray-900 tabular-nums">{value === undefined ? '–' : value.toFixed(1)}</div>
      <div className="text-xs text-gray-500 tabular-nums">
        {delta === undefined
          ? '\u00a0'
          : Math.abs(delta) < 0.05
            ? `same as last ${unit}`
            : `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(1)} vs last ${unit}`}
      </div>
    </div>
  );
}

function MoodSquare({ value }: { value: number | null }) {
  if (value == null) {
    return (
      <span className="w-7 h-7 shrink-0 rounded-md bg-gray-100 text-gray-400 text-sm flex items-center justify-center" title="No mood rating">
        –
      </span>
    );
  }
  const v = Math.round(value);
  return (
    <span
      className="w-7 h-7 shrink-0 rounded-md text-sm font-semibold flex items-center justify-center tabular-nums"
      style={{ backgroundColor: scaleColour(v), color: scaleTextColour(v) }}
      title={`Mood ${v} of 7`}
    >
      {v}
    </span>
  );
}

interface PeriodReviewPanelProps {
  type: ReflectionType;
  title: string;
  review: PeriodReview;
}

/** "Your week" / "Your month": averages against the previous period, then days or weekly reflections. */
export function PeriodReviewPanel({ type, title, review }: PeriodReviewPanelProps) {
  const unit = type === 'weekly' ? 'wk' : 'month';
  const currentYear = new Date().getFullYear();
  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-4">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <span className="text-xs text-gray-400">{type === 'weekly' ? 'tap a day to open it' : 'tap a week to open it'}</span>
      </div>

      {review.loading ? (
        <InlineLoading text={type === 'weekly' ? 'Gathering your week' : 'Gathering your month'} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-3 mb-4">
            {STATS.map((s) => (
              <Stat key={s.label} label={s.label} value={s.pick(review.current)} previous={s.pick(review.previous)} unit={unit} />
            ))}
          </div>

          {type === 'weekly' ? (
            <>
              <div className="text-xs text-gray-500 mb-1">Mood · first line of each day</div>
              <ul className="divide-y divide-gray-100">
                {review.days.map((d) => {
                  const [weekday, day] = formatDayParts(d.date);
                  return (
                    <li key={d.date}>
                      <Link to={`/day/${d.date}`} className="flex items-center gap-3 py-2 -mx-2 px-2 rounded-md hover:bg-gray-50">
                        <span className="w-14 shrink-0 text-sm">
                          <span className="font-semibold text-gray-900">{weekday}</span> <span className="text-gray-500">{day}</span>
                        </span>
                        <MoodSquare value={d.mood} />
                        <span className={`min-w-0 truncate text-sm ${d.firstLine ? 'text-gray-800' : 'text-gray-400'}`}>
                          {d.firstLine || 'Nothing written'}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <div className="text-xs text-gray-500 mb-1">Weekly reflections</div>
              <ul className="divide-y divide-gray-100">
                {review.weeks.map((w) => (
                  <li key={w.startDate}>
                    <Link
                      to={reflectionPath({ type: 'weekly', startDate: w.startDate, endDate: w.endDate })}
                      className="block py-2 -mx-2 px-2 rounded-md hover:bg-gray-50"
                    >
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-medium ${w.written ? 'text-gray-900' : 'text-gray-500'}`}>
                          {formatShortRange(w.startDate, w.endDate, currentYear)}
                          {!w.written && <span className="font-normal"> · not written</span>}
                        </span>
                        <SatisfactionBadge value={w.satisfaction} className="ml-auto" />
                      </div>
                      {w.firstLine && <div className="text-sm text-gray-600 truncate">{w.firstLine}</div>}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
