import { Fragment, useMemo } from 'react';
import { useCalendarRange, useWrittenReflections } from '../../hooks/useCalendarRange';
import { getMonthStartEnd } from '../../utils/reflectionDates';
import { localDateKey, type ReflectionPeriod } from '../../utils/reflectionStatus';
import { InlineLoading } from '../loading/TreeLoader';
import { ChevronLeftIcon, ChevronRightIcon } from '../ui/icons';
import { DayCellView, DoneLegend, ReflectionCell } from './CalendarCells';
import {
  buildGrid,
  dayMarks,
  gridRange,
  indexEntries,
  rangeLabel,
  reflectionState,
  shortRange,
} from './calendarModel';

const DAY_HEADS = [
  ['Mon', 'M'],
  ['Tue', 'T'],
  ['Wed', 'W'],
  ['Thu', 'T'],
  ['Fri', 'F'],
  ['Sat', 'S'],
  ['Sun', 'S'],
] as const;

// Seven equal day columns and a Week column that never gets narrower than its contents.
const COLUMNS = 'grid grid-cols-[repeat(7,minmax(0,1fr))_minmax(2.75rem,1fr)] sm:grid-cols-[repeat(7,minmax(0,1fr))_minmax(6rem,1.1fr)]';

function weekName(period: ReflectionPeriod): string {
  return `Weekly reflection, ${shortRange(period)}`;
}

interface WeekGridProps {
  today: Date;
  /** 0 = the six weeks ending this week; 1 = the six before that, and so on. */
  page: number;
  onPageChange: (page: number) => void;
}

/** Six Monday-start weeks of "done" bars, with a weekly reflection cell per row and monthly rows. */
export function WeekGrid({ today, page, onPageChange }: WeekGridProps) {
  const todayKey = localDateKey(today);
  const rows = useMemo(() => buildGrid(today, page), [today, page]);
  const { start, end } = gridRange(today, page);
  const startKey = localDateKey(start);
  const endKey = localDateKey(end);
  const monthsStart = getMonthStartEnd(start.getFullYear(), start.getMonth()).start;
  const monthsEnd = getMonthStartEnd(end.getFullYear(), end.getMonth()).end;

  const { entries, error } = useCalendarRange(startKey, endKey);
  const weekly = useWrittenReflections('weekly', startKey, endKey);
  const monthly = useWrittenReflections('monthly', monthsStart, monthsEnd);
  const byDate = useMemo(() => indexEntries(entries ?? []), [entries]);
  const loading = entries === null;

  return (
    <section aria-label="Calendar">
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2 py-1.5 -ml-2 rounded-md text-sm text-gray-600 hover:bg-gray-100"
        >
          <ChevronLeftIcon className="w-4 h-4" />
          Earlier
        </button>
        <h2 className="text-[15px] font-semibold text-gray-900 tabular-nums">{page === 0 ? 'Last 6 weeks' : rangeLabel(today, page)}</h2>
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 0}
          className="inline-flex items-center gap-1 px-2 py-1.5 -mr-2 rounded-md text-sm text-gray-600 hover:bg-gray-100 disabled:invisible"
        >
          Later
          <ChevronRightIcon className="w-4 h-4" />
        </button>
      </div>

      <div className={`${COLUMNS} gap-1 sm:gap-2 mb-1.5`} aria-hidden="true">
        {DAY_HEADS.map(([long, short], i) => (
          <div key={i} className="text-center text-xs text-gray-500">
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{long}</span>
          </div>
        ))}
        <div className="text-center text-xs text-gray-500">Week</div>
      </div>

      {loading ? (
        <InlineLoading text="Gathering your weeks" />
      ) : (
        <div className={`${COLUMNS} gap-1 sm:gap-2`}>
          {rows.map((row) => {
            if (row.kind === 'month') {
              const state = monthly ? reflectionState(row.period, monthly, todayKey) : null;
              return (
                <div key={`m-${row.period.startDate}`} className="col-span-8 h-10">
                  <ReflectionCell period={row.period} state={state} name={row.label} label={row.label} />
                </div>
              );
            }
            const state = weekly ? reflectionState(row.period, weekly, todayKey) : null;
            const name = weekName(row.period);
            return (
              <Fragment key={row.period.startDate}>
                {row.days.map((day) => (
                  <DayCellView key={day.key} day={day} marks={dayMarks(byDate.get(day.key))} />
                ))}
                <div className="sm:hidden h-14">
                  <ReflectionCell period={row.period} state={state} name={name} compact />
                </div>
                <div className="hidden sm:block h-[76px]">
                  <ReflectionCell period={row.period} state={state} name={name} />
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-gray-500">Couldn't reach the server, so the bars may be missing.</p>}

      <div className="mt-4">
        <DoneLegend />
      </div>
    </section>
  );
}
