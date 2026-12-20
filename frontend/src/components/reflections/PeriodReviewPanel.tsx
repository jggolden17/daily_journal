import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { PeriodReview } from '../../hooks/useReflections';
import type { MetricsSummary } from '../../types/metrics';
import type { ReflectionType } from '../../types/reflections';
import { formatDayParts, formatShortRange } from '../../utils/reflectionDates';
import { reflectionPath } from '../../utils/reflectionStatus';
import { InlineLoading } from '../loading/TreeLoader';
import { ChevronDownIcon, OpenIcon } from '../ui/icons';
import { CompactReflection } from './CompactReflection';
import { DayPeek } from './DayPeek';
import { MoodSquare, Stat, VolatilityStat } from './ReviewParts';
import { SatisfactionBadge } from './Satisfaction';

type Averages = MetricsSummary['averages'];

// Productivity is the mean of the paid and personal ratings that exist.
function productivity(a: Averages): number | undefined {
  const values = [a.paid_productivity, a.personal_productivity].filter((v): v is number => typeof v === 'number');
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : undefined;
}

const AFTER_VOLATILITY: Array<{ label: string; pick: (a: Averages) => number | undefined }> = [
  { label: 'Sleep quality', pick: (a) => a.sleep_quality },
  { label: 'Activity', pick: (a) => a.physical_activity },
  { label: 'Productivity', pick: productivity },
];

interface ExpandingRowProps {
  id: string;
  open: boolean;
  /** Whether the window has been opened before: its content stays mounted so closing can animate. */
  mounted: boolean;
  onToggle: () => void;
  summary: ReactNode;
  openLink: { to: string; label: string };
  children: ReactNode;
}

/** A one-line row that opens, in place, into a window that scrolls by itself. */
function ExpandingRow({ id, open, mounted, onToggle, summary, openLink, children }: ExpandingRowProps) {
  const panelId = `peek-${id}`;
  return (
    <li className={open ? 'my-1 -mx-2 rounded-lg border border-jade-200 shadow-sm' : ''}>
      <div className={`flex items-center rounded-md ${open ? 'bg-jade-100 rounded-b-none border-b border-jade-200' : '-mx-2 hover:bg-gray-50'}`}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex flex-1 min-w-0 items-center gap-3 py-2 px-2 text-left"
        >
          {summary}
        </button>
        {open && (
          <Link to={openLink.to} className="inline-flex shrink-0 items-center gap-1 px-1 text-sm text-jade-600 hover:text-jade-800 whitespace-nowrap">
            <OpenIcon className="w-3.5 h-3.5" />
            {openLink.label}
          </Link>
        )}
        <button type="button" onClick={onToggle} tabIndex={-1} aria-hidden="true" className={`shrink-0 p-2 ${open ? 'text-jade-600' : 'text-gray-400'}`}>
          <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-[240ms] ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
      >
        <div className="min-h-0 overflow-hidden">
          {mounted && <div className="max-h-[26rem] lg:max-h-[35rem] overflow-y-auto overscroll-contain">{children}</div>}
        </div>
      </div>
    </li>
  );
}

interface PeriodReviewPanelProps {
  type: ReflectionType;
  title: string;
  review: PeriodReview;
}

/** "Your week" / "Your month": figures against the previous period, then days or weeks that open in place. */
export function PeriodReviewPanel({ type, title, review }: PeriodReviewPanelProps) {
  const unit = type === 'weekly' ? 'wk' : 'month';
  const currentYear = new Date().getFullYear();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [mounted, setMounted] = useState<Set<string>>(() => new Set());

  const toggle = (key: string) => {
    setMounted((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
    setOpenKey((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    if (!openKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenKey(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openKey]);

  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-4">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <span className="text-xs text-gray-400">{type === 'weekly' ? 'tap a day to look inside' : 'tap a week to look inside'}</span>
      </div>

      {review.loading ? (
        <InlineLoading text={type === 'weekly' ? 'Gathering your week' : 'Gathering your month'} />
      ) : (
        <>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-x-3 gap-y-3">
            <Stat label="Mood" value={review.current.overall_mood} previous={review.previous.overall_mood} unit={unit} compact />
            <VolatilityStat value={review.volatility} previous={review.previousVolatility} unit={unit} compact />
            {AFTER_VOLATILITY.map((s) => (
              <Stat key={s.label} label={s.label} value={s.pick(review.current)} previous={s.pick(review.previous)} unit={unit} compact />
            ))}
          </div>
          <div className="text-[11px] text-gray-400 mt-1 mb-4">▲▼ against last {type === 'weekly' ? 'week' : 'month'}</div>

          {type === 'weekly' ? (
            <>
              <div className="text-xs text-gray-500 mb-1">Mood · first line of each day</div>
              <ul className="divide-y divide-gray-100">
                {review.days.map((d) => {
                  const [weekday, day] = formatDayParts(d.date);
                  return (
                    <ExpandingRow
                      key={d.date}
                      id={d.date}
                      open={openKey === d.date}
                      mounted={mounted.has(d.date)}
                      onToggle={() => toggle(d.date)}
                      openLink={{ to: `/day/${d.date}`, label: 'Open day' }}
                      summary={
                        <>
                          <span className="w-14 shrink-0 text-sm">
                            <span className="font-semibold text-gray-900">{weekday}</span> <span className="text-gray-500">{day}</span>
                          </span>
                          <MoodSquare value={d.mood} />
                          <span className={`min-w-0 truncate text-sm ${d.firstLine ? 'text-gray-800' : 'text-gray-400'}`}>
                            {d.firstLine || 'Nothing written'}
                          </span>
                        </>
                      }
                    >
                      <DayPeek date={d.date} metrics={review.dayMetrics.get(d.date)} />
                    </ExpandingRow>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <div className="text-xs text-gray-500 mb-1">Weekly reflections</div>
              <ul className="divide-y divide-gray-100">
                {review.weeks.map((w) => (
                  <ExpandingRow
                    key={w.startDate}
                    id={w.startDate}
                    open={openKey === w.startDate}
                    mounted={mounted.has(w.startDate)}
                    onToggle={() => toggle(w.startDate)}
                    openLink={{ to: reflectionPath({ type: 'weekly', startDate: w.startDate, endDate: w.endDate }), label: 'Open week' }}
                    summary={
                      <>
                        <span className={`w-28 shrink-0 text-sm font-medium tabular-nums ${w.written ? 'text-gray-900' : 'text-gray-500'}`}>
                          {formatShortRange(w.startDate, w.endDate, currentYear)}
                        </span>
                        <span className="w-10 shrink-0">
                          {w.satisfaction != null ? <SatisfactionBadge value={w.satisfaction} /> : <span className="text-xs text-gray-400">–</span>}
                        </span>
                        <span className={`min-w-0 truncate text-sm ${w.written ? 'text-gray-800' : 'text-gray-400'}`}>
                          {w.written ? w.firstLine : 'not written'}
                        </span>
                      </>
                    }
                  >
                    <div className="px-3.5 py-3">
                      <CompactReflection type="weekly" startDate={w.startDate} endDate={w.endDate} variant="peek" />
                    </div>
                  </ExpandingRow>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
