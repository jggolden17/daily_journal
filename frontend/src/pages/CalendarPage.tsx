import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarSummary } from '../components/calendar/CalendarSummary';
import { WeekGrid } from '../components/calendar/WeekGrid';
import { PageHeader } from '../components/layout/PageHeader';
import { localDateKey } from '../utils/reflectionStatus';

const TODAY_LABEL = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

// The desktop home page. Shows only whether things were done, never entry text or rating values,
// so it is safe to leave open on a work screen.
export function CalendarPage() {
  const [page, setPage] = useState(0);
  const todayKey = localDateKey(new Date());
  // One Date per calendar day, so children's memos and fetches stay stable between renders.
  const today = useMemo(() => {
    const [y, m, d] = todayKey.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [todayKey]);

  useEffect(() => {
    const previous = document.title;
    document.title = 'Journal';
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-12 bg-white min-h-screen">
      <PageHeader title="Calendar" />

      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <p className="text-2xl sm:text-3xl font-semibold text-gray-900 tracking-tight">{TODAY_LABEL.format(today)}</p>
        <Link
          to="/"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-jade-600 text-white text-sm font-medium hover:bg-jade-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-jade-400 focus-visible:ring-offset-2"
        >
          Open today's journal <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
        <div className="flex-1 min-w-0">
          <WeekGrid today={today} page={page} onPageChange={setPage} />
        </div>
        <aside className="lg:w-80 shrink-0">
          <CalendarSummary today={today} />
        </aside>
      </div>
    </div>
  );
}
