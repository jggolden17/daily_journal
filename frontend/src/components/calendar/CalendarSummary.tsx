import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCalendarRange } from '../../hooks/useCalendarRange';
import { DONE_KIND_COLOURS } from '../../theme';
import { localDateKey, reflectionPath, useReflectionStatus } from '../../utils/reflectionStatus';
import { InlineLoading } from '../loading/TreeLoader';
import { ChevronRightIcon } from '../ui/icons';
import { countLastDays, currentStreak, dayMarks, indexEntries, parseDateKey, shortRange, type DoneKind } from './calendarModel';

const WINDOW_DAYS = 30;
// Streaks are counted within this much history.
const HISTORY_DAYS = 400;

const ROWS: { kind: DoneKind; label: string; streak: boolean }[] = [
  { kind: 'written', label: 'Written', streak: true },
  { kind: 'ratings', label: 'Ratings', streak: true },
  { kind: 'sleep', label: 'Sleep known', streak: false },
];

function streakText(days: number): string {
  if (days === 0) return 'no streak';
  return days === 1 ? '1-day streak' : `${days}-day streak`;
}


interface UpNextItem {
  to: string;
  title: string;
  note: string;
}

function UpNextRow({ item }: { item: UpNextItem }) {
  return (
    <li>
      <Link to={item.to} className="flex items-center gap-3 py-2.5 -mx-2 px-2 rounded-lg hover:bg-gray-50">
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-gray-900">{item.title}</span>
          <span className="block text-xs text-gray-500">{item.note}</span>
        </span>
        <ChevronRightIcon className="w-4 h-4 text-gray-400 shrink-0" />
      </Link>
    </li>
  );
}

/** The last 30 days (counts and streaks of what was done) and a short "Up next" list. */
export function CalendarSummary({ today }: { today: Date }) {
  const todayKey = localDateKey(today);
  const fromKey = useMemo(() => {
    const from = new Date(today);
    from.setDate(today.getDate() - HISTORY_DAYS);
    return localDateKey(from);
  }, [today]);
  const { entries } = useCalendarRange(fromKey, todayKey);
  const reflections = useReflectionStatus(today);
  const byDate = useMemo(() => indexEntries(entries ?? []), [entries]);

  const upNext: UpNextItem[] = [];
  const { weekly, monthly } = reflections;
  if (weekly && !weekly.written) {
    const fresh = weekly.endDate === todayKey;
    upNext.push({ to: reflectionPath(weekly), title: `Weekly reflection, ${shortRange(weekly)}`, note: fresh ? 'Ready since today' : 'Due by Saturday' });
  }
  if (monthly && !monthly.written) {
    const month = parseDateKey(monthly.startDate).toLocaleString('en-GB', { month: 'long' });
    upNext.push({ to: reflectionPath(monthly), title: `${month} reflection`, note: 'Not written yet' });
  }
  if (entries && dayMarks(byDate.get(todayKey)).ratings !== 'done') {
    upNext.push({ to: '/', title: "Today's ratings", note: 'Mood and sleep quality' });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-gray-200 px-4 py-3" aria-labelledby="cal-last-30">
        <h2 id="cal-last-30" className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 mb-1">
          Last {WINDOW_DAYS} days
        </h2>
        {entries === null ? (
          <InlineLoading text="Counting" />
        ) : (
          <ul className="divide-y divide-gray-100">
            {ROWS.map(({ kind, label, streak }) => (
              <li key={kind} className="flex items-center gap-3 py-2 text-sm">
                <i className="block w-3.5 h-1 rounded-full shrink-0" style={{ background: DONE_KIND_COLOURS[kind] }} />
                <span className="flex-1 text-gray-800">{label}</span>
                <span className="tabular-nums text-gray-500">
                  <span className="font-semibold text-gray-900">{countLastDays(byDate, todayKey, kind, WINDOW_DAYS)}</span> of {WINDOW_DAYS}
                </span>
                <span className="w-24 text-right text-xs text-gray-500">
                  {streak ? streakText(currentStreak(byDate, todayKey, kind)) : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 px-4 py-3" aria-labelledby="cal-up-next">
        <h2 id="cal-up-next" className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 mb-1">
          Up next
        </h2>
        {reflections.loading || entries === null ? (
          <InlineLoading text="Looking ahead" />
        ) : upNext.length === 0 ? (
          <p className="py-2.5 text-sm text-gray-500">All caught up.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {upNext.map((item) => (
              <UpNextRow key={item.title} item={item} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
