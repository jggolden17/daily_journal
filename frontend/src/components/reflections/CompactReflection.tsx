import { Link } from 'react-router-dom';
import { usePeriodReview, useReflection, useReflectionMetrics } from '../../hooks/useReflections';
import type { ReflectionType } from '../../types/reflections';
import { parseReflection } from '../../utils/reflectionContent';
import { formatDayParts, formatShortRange } from '../../utils/reflectionDates';
import { localDateKey, reflectionPath } from '../../utils/reflectionStatus';
import { reflectionState } from '../calendar/calendarModel';
import { InlineLoading } from '../loading/TreeLoader';
import { OpenIcon, PenIcon } from '../ui/icons';
import { MoodSquare, ReadOnlyMarkdown, Stat, VolatilityStat } from './ReviewParts';
import { SatisfactionBadge } from './Satisfaction';

interface CompactReflectionProps {
  type: ReflectionType;
  startDate: string;
  endDate: string;
  /** "page": a stop between the days, with links to the full view. "peek": inside another reflection. */
  variant: 'page' | 'peek';
}

function longDate(date: string): string {
  const [weekday, day] = formatDayParts(date);
  const month = new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { month: 'short' });
  return `${weekday} ${day} ${month}`;
}

/** A reflection read back: score, mood and volatility, then its text. */
export function CompactReflection({ type, startDate, endDate, variant }: CompactReflectionProps) {
  const isWeekly = type === 'weekly';
  const unit = isWeekly ? 'wk' : 'month';
  const { reflection, loading } = useReflection(type, startDate, endDate);
  const { metrics } = useReflectionMetrics(type, startDate, endDate);
  const review = usePeriodReview(type, startDate, endDate, { withFirstLines: false });
  const fullPath = reflectionPath({ type, startDate, endDate });
  const todayKey = localDateKey(new Date());

  if (loading || review.loading) {
    return <InlineLoading text={isWeekly ? 'Gathering your week' : 'Gathering your month'} />;
  }

  const parsed = parseReflection(reflection?.content ?? '');
  const written = parsed.body.trim() !== '';
  const state = reflectionState({ type, startDate, endDate }, new Set(written ? [startDate] : []), todayKey);
  const satisfaction = metrics?.satisfaction ?? null;
  const openFull = (label: string, primary: boolean) => (
    <Link
      to={fullPath}
      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-sm font-medium border ${
        primary ? 'bg-jade-600 border-jade-600 text-white hover:bg-jade-700' : 'bg-white border-gray-200 text-gray-800 hover:bg-gray-50'
      }`}
    >
      <OpenIcon className="w-3.5 h-3.5" />
      {label}
    </Link>
  );

  return (
    <div>
      {variant === 'page' && <div className="hidden sm:flex justify-end -mt-2 mb-3">{openFull('Open full reflection', false)}</div>}

      {state === 'notYet' && (
        <p className="mb-3 text-gray-600">
          {isWeekly ? 'This week ends on' : 'This month ends on'} {longDate(endDate)}.
        </p>
      )}

      <div className={variant === 'page' ? 'rounded-xl border border-gray-200 px-4 py-4 mb-4' : 'mb-4'}>
        <div className="grid grid-cols-3 gap-3 items-start">
          <div className="min-w-0">
            <div className="text-xs text-gray-500">Satisfaction</div>
            <div className="mt-1">
              {satisfaction == null ? (
                <span className="text-sm text-gray-400">not rated</span>
              ) : (
                <SatisfactionBadge value={satisfaction} className="!text-lg !px-2.5" />
              )}
            </div>
          </div>
          <Stat label="Mood" value={review.current.overall_mood} previous={review.previous.overall_mood} unit={unit} />
          <VolatilityStat value={review.volatility} previous={review.previousVolatility} unit={unit} />
        </div>

        {isWeekly ? (
          <div className="flex gap-1.5 mt-4">
            {review.days.map((d) => {
              const [weekday, day] = formatDayParts(d.date);
              return (
                <div key={d.date} className="flex flex-col items-center gap-0.5">
                  <span className="text-[11px] text-gray-400">{weekday.slice(0, 1)}</span>
                  <MoodSquare value={d.mood} size="sm" />
                  <span className="text-[11px] text-gray-400 tabular-nums">{day}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            <div className="text-xs text-gray-500 mt-4 mb-1">Weekly reflections</div>
            <ul className="divide-y divide-gray-100">
              {review.weeks.map((w) => (
                <li key={w.startDate}>
                  <Link
                    to={`/week/${w.startDate}`}
                    className="flex items-center gap-3 py-2 -mx-2 px-2 rounded-md hover:bg-gray-50 text-sm"
                  >
                    <span className={`w-28 shrink-0 font-medium tabular-nums ${w.written ? 'text-gray-900' : 'text-gray-500'}`}>
                      {formatShortRange(w.startDate, w.endDate)}
                    </span>
                    <span className="w-10 shrink-0">
                      {w.satisfaction != null ? <SatisfactionBadge value={w.satisfaction} /> : <span className="text-xs text-gray-400">–</span>}
                    </span>
                    <span className="shrink-0 text-xs text-gray-500 tabular-nums">
                      mood {w.mood == null ? '–' : w.mood.toFixed(1)} · vol {w.volatility == null ? '–' : w.volatility.toFixed(1)}
                    </span>
                    <span className={`hidden sm:block min-w-0 truncate ml-auto ${w.written ? 'text-gray-700' : 'text-gray-400'}`}>
                      {w.written ? w.firstLine : 'not written'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {parsed.review?.quote && (
        <div className="mb-4 rounded-lg border border-jade-200 bg-jade-100 px-3 py-2 text-sm">
          <span className="text-gray-500">Last {isWeekly ? "week's" : "month's"} carry forward</span>
          {parsed.review.answer && <span className="font-semibold text-gray-900"> · {parsed.review.answer}</span>}
          <div className="mt-0.5 text-gray-800 whitespace-pre-line">“{parsed.review.quote}”</div>
        </div>
      )}

      {written ? (
        <ReadOnlyMarkdown content={parsed.body} small={variant === 'peek'} />
      ) : state !== 'notYet' ? (
        <div className="rounded-lg border border-dashed border-jade-200 bg-jade-100 px-4 py-4 text-center">
          <div className="mb-2 text-gray-800">
            Not written yet{state === 'missed' && <span className="text-sm text-gray-500"> · missed, still writable</span>}
          </div>
          <Link
            to={fullPath}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg text-sm font-medium bg-jade-600 text-white hover:bg-jade-700"
          >
            <PenIcon className="w-3.5 h-3.5" />
            Write it
          </Link>
        </div>
      ) : null}

      {variant === 'page' && written && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {openFull('Open full reflection', true)}
          <span className="text-sm text-gray-400">to edit, rate, and look back {isWeekly ? 'day by day' : 'week by week'}</span>
        </div>
      )}
    </div>
  );
}
