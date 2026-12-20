import { Link } from 'react-router-dom';
import { CheckIcon, ChartIcon, MoonIcon, ReflectIcon, SunIcon } from '../ui/icons';
import { DONE_KIND_COLOURS } from '../../theme';
import type { CheckInKind } from '../../utils/settings';
import type { DueReflection } from '../../utils/reflectionStatus';
import { reflectionPath } from '../../utils/reflectionStatus';
import { formatMonthLabel } from '../../utils/reflectionDates';

export interface ShelfSummary {
  kind: CheckInKind;
  /** Items the time-of-day check-in would ask for. */
  toDo: number;
  sleepDone: boolean;
  ratingsDone: boolean;
  writtenDone: boolean;
  writtenStreak: number;
  writtenOf7: number;
  ratingsOf7: number;
  weekly: DueReflection | null;
  monthly: DueReflection | null;
}

interface TodayShelfProps {
  summary: ShelfSummary;
  onCheckIn: () => void;
}

function Chip({ done, colour, label }: { done: boolean; colour: string; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
        done ? 'border-gray-200 text-gray-700' : 'border-dashed border-gray-300 text-gray-500'
      }`}
    >
      <i className="w-2 h-2 rounded-full" style={done ? { backgroundColor: colour } : { border: `1.5px solid ${colour}` }} />
      {label}
    </span>
  );
}

function ReflectionChip({ reflection, label }: { reflection: DueReflection; label: string }) {
  if (reflection.written) {
    return (
      <Link to={reflectionPath(reflection)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-gray-200 text-gray-600">
        <CheckIcon className="w-3.5 h-3.5 text-jade-600" />
        {label} written
      </Link>
    );
  }
  return (
    <Link
      to={reflectionPath(reflection)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-jade-100 border border-jade-200 text-jade-700 hover:bg-jade-200"
    >
      <ReflectIcon className="w-3.5 h-3.5" />
      {label} to write
    </Link>
  );
}

const PILL = {
  morning: { label: 'Morning check-in', Icon: SunIcon },
  day: { label: 'Add metrics', Icon: ChartIcon },
  evening: { label: 'End of day', Icon: MoonIcon },
} as const;

/** The collapsible shelf under the date on today's page: the next action, what's done, streaks, reflections. */
export function TodayShelf({ summary, onCheckIn }: TodayShelfProps) {
  const pill = PILL[summary.kind];
  const monthLabel = summary.monthly
    ? formatMonthLabel(Number(summary.monthly.startDate.slice(0, 4)), Number(summary.monthly.startDate.slice(5, 7)) - 1).split(' ')[0]
    : '';

  return (
    <div className="mb-5 -mt-3 pb-4 border-b border-gray-100" id="today-shelf">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCheckIn}
          className={`inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full text-sm font-medium ${
            summary.toDo > 0 ? 'bg-jade-600 text-white hover:bg-jade-700' : 'bg-white text-jade-700 border border-jade-300 hover:bg-jade-50'
          }`}
        >
          <pill.Icon className="w-4 h-4" />
          {pill.label}
          {summary.toDo > 0 && <span className="text-xs font-normal opacity-80">{summary.toDo} to do</span>}
        </button>
        <Chip done={summary.sleepDone} colour={DONE_KIND_COLOURS.sleep} label="Sleep" />
        <Chip done={summary.ratingsDone} colour={DONE_KIND_COLOURS.ratings} label="Ratings" />
        <Chip done={summary.writtenDone} colour={DONE_KIND_COLOURS.written} label="Written" />
        {summary.weekly && <ReflectionChip reflection={summary.weekly} label="Weekly reflection" />}
        {summary.monthly && <ReflectionChip reflection={summary.monthly} label={`${monthLabel} reflection`} />}
      </div>
      <p className="mt-2.5 text-xs text-gray-500">
        Written <b className="font-semibold text-gray-700">{summary.writtenOf7} of 7</b> days
        {summary.writtenStreak > 1 && (
          <>
            {' '}
            · <b className="font-semibold text-gray-700">{summary.writtenStreak >= 30 ? '30+' : summary.writtenStreak}-day</b> streak
          </>
        )}{' '}
        · ratings <b className="font-semibold text-gray-700">{summary.ratingsOf7} of 7</b>
      </p>
    </div>
  );
}
