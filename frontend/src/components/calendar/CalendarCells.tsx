import { Link } from 'react-router-dom';
import { DONE_KIND_COLOURS, JADE } from '../../theme';
import type { ReflectionPeriod } from '../../utils/reflectionStatus';
import { reflectionPath } from '../../utils/reflectionStatus';
import { ReflectIcon } from '../ui/icons';
import { SHORT_MONTHS, type BarState, type DayCell, type DayMarks, type DoneKind, type ReflectionState } from './calendarModel';

const KINDS: DoneKind[] = ['written', 'ratings', 'sleep'];

const LEGEND: { kind: DoneKind; label: string }[] = [
  { kind: 'written', label: 'Written' },
  { kind: 'ratings', label: 'Ratings' },
  { kind: 'sleep', label: 'Sleep known' },
];

function barStyle(kind: DoneKind, state: BarState) {
  const colour = DONE_KIND_COLOURS[kind];
  if (state === 'done') return { background: colour };
  // Partial: the left half filled, so "some ratings" reads as half done.
  if (state === 'partial') return { background: `linear-gradient(to right, ${colour} 50%, ${JADE.empty} 50%)` };
  return { background: JADE.empty };
}

/** The three bars (written, ratings, sleep known), always in that order top to bottom. */
export function DoneBars({ marks }: { marks: DayMarks }) {
  return (
    <div className="flex flex-col gap-[3px] w-full">
      {KINDS.map((kind) => (
        <i key={kind} className="block h-[3px] sm:h-1 rounded-full" style={barStyle(kind, marks[kind])} />
      ))}
    </div>
  );
}

/** Key for the bars: a short swatch and label per kind, plus how partial ratings look. */
export function DoneLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-500">
      {LEGEND.map(({ kind, label }) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <i className="block w-4 h-1 rounded-full" style={{ background: DONE_KIND_COLOURS[kind] }} />
          {label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <i className="block w-4 h-1 rounded-full" style={barStyle('ratings', 'partial')} />
        Some ratings
      </span>
    </div>
  );
}

const DAY_LABEL = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** One day: its date and bars; links to the day page. Future days are blank. */
export function DayCellView({ day, marks }: { day: DayCell; marks: DayMarks }) {
  const n = day.date.getDate();
  const label = n === 1 ? `1 ${SHORT_MONTHS[day.date.getMonth()]}` : String(n);
  const base = 'h-14 sm:h-[76px] rounded-lg flex flex-col justify-between px-1 sm:px-2 pt-1 pb-1.5 sm:pt-1.5 sm:pb-2';
  if (day.isFuture) {
    return (
      <div className={`${base} border border-gray-100`} aria-hidden="true">
        <span className="text-[11px] sm:text-xs text-gray-300">{label}</span>
      </div>
    );
  }
  return (
    <Link
      to={`/day/${day.key}`}
      aria-label={DAY_LABEL.format(day.date)}
      aria-current={day.isToday ? 'date' : undefined}
      className={`${base} border transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-jade-400 ${
        day.isToday ? 'border-jade-600 border-[1.5px]' : 'border-gray-200'
      }`}
    >
      <span className={`text-[11px] sm:text-xs whitespace-nowrap ${day.isToday ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
        {label}
      </span>
      <DoneBars marks={marks} />
    </Link>
  );
}

const ACTION_TEXT: Record<'read' | 'due' | 'missed', string> = { read: 'Read', due: 'Write', missed: 'Write late' };

interface ReflectionCellProps {
  period: ReflectionPeriod;
  state: ReflectionState | null;
  /** Accessible name of the reflection, e.g. "Weekly reflection, 7 to 13 Dec". */
  name: string;
  /** Visible label before the action, for the month row. */
  label?: string;
  /** Week column on a phone: the icon above a one-word action. */
  compact?: boolean;
}

/** A reflection's cell: Read when written, Write when due, Write late when missed, a dash before then. */
export function ReflectionCell({ period, state, name, label, compact = false }: ReflectionCellProps) {
  if (state === null) return <div className="h-full" aria-hidden="true" />;
  if (state === 'notYet') {
    return (
      <div
        className={`h-full rounded-lg flex items-center justify-center gap-2 text-sm text-gray-300 ${label ? 'bg-gray-50' : ''}`}
        title={`${name}: not finished yet`}
      >
        {label && <span className="text-gray-400">{label}</span>}
        <span aria-label="not finished yet">–</span>
      </div>
    );
  }
  const action = ACTION_TEXT[state];
  // On a phone the Week column has room for one short word.
  const shortAction = compact && state === 'missed' ? 'Late' : action;
  const tone =
    state === 'read'
      ? `text-gray-600 ${label ? 'bg-gray-50 hover:bg-gray-100' : 'hover:bg-gray-50'}`
      : state === 'due'
        ? 'border border-dashed border-jade-400 bg-jade-100 text-jade-700 font-medium hover:bg-jade-200'
        : 'border border-dashed border-gray-300 text-gray-600 hover:bg-gray-50';
  return (
    <Link
      to={reflectionPath(period)}
      aria-label={`${action}: ${name}`}
      className={`h-full w-full rounded-lg flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-jade-400 ${tone} ${
        compact ? 'flex-col gap-0.5 text-[10px] leading-tight' : 'gap-1.5 text-sm'
      }`}
    >
      <ReflectIcon className={compact ? 'w-4 h-4' : 'w-4 h-4 shrink-0'} />
      {label && <span>{label}</span>}
      {label && <span className="text-gray-300">·</span>}
      <span>{shortAction}</span>
    </Link>
  );
}
