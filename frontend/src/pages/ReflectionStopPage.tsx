import { Navigate, useParams } from 'react-router-dom';
import { DateHeader } from '../components/layout/DateHeader';
import { CompactReflection } from '../components/reflections/CompactReflection';
import { monthStop, weekStop, type MonthStop, type WeekStop } from '../utils/journalSequence';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function StopPage({ stop }: { stop: WeekStop | MonthStop }) {
  return (
    <div className="fixed inset-0 bg-white">
      <div className="w-full max-w-3xl mx-auto px-4 pt-5 pb-8 h-full overflow-auto">
        <DateHeader stop={stop} />
        <CompactReflection
          // One mount per period, so nothing from the last stop shows while the next one loads.
          key={stop.startDate}
          type={stop.kind === 'week' ? 'weekly' : 'monthly'}
          startDate={stop.startDate}
          endDate={stop.endDate}
          variant="page"
        />
      </div>
    </div>
  );
}

/** Route `/week/:start`: a weekly reflection read back between its Sunday and the next Monday. */
export function WeekStopPage() {
  const { start = '' } = useParams<{ start: string }>();
  if (!DATE.test(start)) return <Navigate to="/" replace />;
  const stop = weekStop(start);
  // Any day of the week is accepted; the address always names its Monday.
  if (stop.startDate !== start) return <Navigate to={`/week/${stop.startDate}`} replace />;
  return <StopPage stop={stop} />;
}

/** Route `/month/:month` (YYYY-MM): a monthly reflection read back after the week holding its last day. */
export function MonthStopPage() {
  const { month = '' } = useParams<{ month: string }>();
  if (!MONTH.test(month)) return <Navigate to="/" replace />;
  return <StopPage stop={monthStop(`${month}-01`)} />;
}
