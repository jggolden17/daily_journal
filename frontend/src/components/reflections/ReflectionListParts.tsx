import { Link } from 'react-router-dom';
import { scaleColour, scaleTextColour } from '../../theme';
import { formatMonthName, formatShortRange } from '../../utils/reflectionDates';
import { reflectionPath, type ReflectionPeriod } from '../../utils/reflectionStatus';
import type { LookBack, StripWeek, TimelineItem } from '../../utils/reflectionTimeline';
import { ReflectIcon } from '../ui/icons';
import { SatisfactionBadge } from './Satisfaction';

const CURRENT_YEAR = new Date().getFullYear();

/** "14–20 Dec" for a week, "November" for a month (years added when not this year). */
function periodTitle(period: ReflectionPeriod): string {
  return period.type === 'weekly'
    ? formatShortRange(period.startDate, period.endDate, CURRENT_YEAR)
    : formatMonthName(period.startDate, CURRENT_YEAR);
}

const secondaryButton =
  'inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 hover:bg-gray-50 whitespace-nowrap';

export function DueCard({ period }: { period: ReflectionPeriod }) {
  const isWeekly = period.type === 'weekly';
  return (
    <section className="rounded-xl border border-jade-200 bg-jade-100 px-4 py-4 flex items-start gap-3">
      <ReflectIcon className="w-5 h-5 mt-0.5 shrink-0 text-jade-600" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold text-gray-900">
          {isWeekly ? `Week ${periodTitle(period)}` : periodTitle(period)} is ready
        </h2>
        <p className="text-sm text-gray-600 mt-0.5">
          {isWeekly
            ? "Your week's entries and ratings are laid out beside the page. About 5 minutes."
            : "The month's weekly reflections are laid out beside the page. About 10 minutes."}
        </p>
      </div>
      <Link
        to={reflectionPath(period)}
        className="shrink-0 inline-flex items-center min-h-[40px] px-4 rounded-lg bg-jade-600 text-white text-sm font-medium hover:bg-jade-700"
      >
        Write
      </Link>
    </section>
  );
}

export function LookBackCard({ lookBack }: { lookBack: LookBack }) {
  const r = lookBack.reflection;
  const what = r.type === 'weekly' ? `Week ${formatShortRange(r.startDate, r.endDate)} ${r.endDate.slice(0, 4)}` : formatMonthName(r.startDate, -1);
  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-4">
      <h2 className="text-base font-semibold text-gray-900">Look back</h2>
      <p className="text-sm text-gray-500">One older reflection to re-read; a different one each visit.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-500">
        <span>
          {lookBack.label} · {what}
        </span>
        <SatisfactionBadge value={r.satisfaction} />
      </div>
      <p className="mt-1.5 text-[15px] leading-relaxed text-gray-900 line-clamp-4">&ldquo;{lookBack.firstLine}&rdquo;</p>
      <div className="mt-3 flex justify-end">
        <Link to={reflectionPath(r)} className={secondaryButton}>
          Open
        </Link>
      </div>
    </section>
  );
}

export function SatisfactionStrip({ weeks }: { weeks: StripWeek[] }) {
  const written = weeks.filter((w) => w.written).length;
  const first = weeks[0];
  return (
    <section className="rounded-xl border border-gray-200 bg-white px-4 py-4">
      <h2 className="text-base font-semibold text-gray-900">Last 12 weeks</h2>
      <p className="text-sm text-gray-500">Weekly satisfaction; empty = not rated</p>
      <div className="mt-3 grid grid-cols-12 gap-1" role="list" aria-label="Weekly satisfaction, last 12 weeks">
        {weeks.map((w) => {
          const v = w.satisfaction == null ? null : Math.round(w.satisfaction);
          const label = `${formatShortRange(w.startDate, w.endDate)}: ${v == null ? 'not rated' : `satisfaction ${v} of 7`}${w.written ? '' : ', not written'}`;
          return (
            <Link
              key={w.startDate}
              to={reflectionPath(w)}
              role="listitem"
              aria-label={label}
              title={label}
              className={`aspect-square rounded-[5px] flex items-center justify-center text-[11px] font-semibold tabular-nums ${
                v == null ? 'border border-dashed border-gray-300 bg-white' : ''
              }`}
              style={v == null ? undefined : { backgroundColor: scaleColour(v), color: scaleTextColour(v) }}
            >
              {v ?? ''}
            </Link>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-xs text-gray-400">
        <span>{first ? formatShortRange(first.startDate, first.endDate) : ''}</span>
        <span>latest</span>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        {written} of {weeks.length} written
      </p>
    </section>
  );
}

export function TimelineRow({ item }: { item: TimelineItem }) {
  const kindLabel = item.type === 'weekly' ? 'Week' : 'Month';
  if (item.kind === 'missing') {
    return (
      <div className="rounded-xl border border-dashed border-gray-300 px-4 py-3 flex items-center gap-3">
        <span className="w-14 shrink-0 text-[11px] uppercase tracking-wider text-gray-500">{kindLabel}</span>
        <span className="min-w-0 flex-1 text-[15px] text-gray-500">
          {periodTitle(item)} · not written
        </span>
        <Link to={reflectionPath(item)} className={secondaryButton}>
          Write late
        </Link>
      </div>
    );
  }
  return (
    <Link
      to={reflectionPath(item)}
      className={`block rounded-xl border border-gray-200 bg-white px-4 py-3 hover:bg-gray-50 transition-colors ${
        item.type === 'monthly' ? 'border-l-4 border-l-jade-600' : ''
      }`}
    >
      <div className="flex gap-3">
        <span className="w-14 shrink-0 pt-0.5 text-[11px] uppercase tracking-wider text-gray-500">{kindLabel}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-gray-900">{periodTitle(item)}</span>
            <SatisfactionBadge value={item.satisfaction} className="ml-auto" />
          </div>
          <p className={`mt-0.5 text-sm leading-relaxed line-clamp-2 ${item.firstLine ? 'text-gray-600' : 'text-gray-400'}`}>
            {item.firstLine || 'Only headings so far'}
          </p>
        </div>
      </div>
    </Link>
  );
}
