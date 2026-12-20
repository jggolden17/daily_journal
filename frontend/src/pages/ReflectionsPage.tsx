import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../components/layout/PageHeader';
import { InlineLoading } from '../components/loading/TreeLoader';
import { ReflectionPickerModal } from '../components/reflections/ReflectionPickerModal';
import {
  DueCard,
  LookBackCard,
  SatisfactionStrip,
  TimelineRow,
} from '../components/reflections/ReflectionListParts';
import { useAllReflections } from '../hooks/useReflections';
import type { ReflectionType } from '../types/reflections';
import { reflectionPath } from '../utils/reflectionStatus';
import { buildTimeline, pickLookBack, satisfactionStrip, type TimelineItem } from '../utils/reflectionTimeline';

type Filter = 'all' | ReflectionType;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

const PAGE_SIZE = 40;

// Rows are grouped under the month their period ends in.
function groupByMonth(items: TimelineItem[]): Array<{ heading: string; items: TimelineItem[] }> {
  const currentYear = new Date().getFullYear();
  const groups: Array<{ heading: string; items: TimelineItem[] }> = [];
  for (const item of items) {
    const end = new Date(`${item.endDate}T12:00:00`);
    const month = end.toLocaleDateString('en-GB', { month: 'long' });
    const heading = end.getFullYear() === currentYear ? month : `${month} ${end.getFullYear()}`;
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}

export function ReflectionsPage() {
  const navigate = useNavigate();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE_SIZE);
  // One draw per visit, so "Look back" offers a different reflection each time.
  const [lookBackDraw] = useState(() => Math.random());
  const { written, weeklySatisfaction, loading, error } = useAllReflections();

  const today = useMemo(() => new Date(), []);
  const timeline = useMemo(() => buildTimeline(written, today), [written, today]);
  const lookBack = useMemo(() => pickLookBack(written, today, lookBackDraw), [written, today, lookBackDraw]);
  const strip = useMemo(
    () =>
      satisfactionStrip(
        weeklySatisfaction,
        new Set(written.filter((w) => w.type === 'weekly').map((w) => w.startDate)),
        today,
      ),
    [weeklySatisfaction, written, today],
  );

  const dueToWrite = timeline.due.filter((d) => !d.written);
  const filtered = timeline.items.filter((i) => filter === 'all' || i.type === filter);
  const groups = groupByMonth(filtered.slice(0, shown));

  const filterControl = (
    <div className="flex gap-1 p-1 bg-mist/60 rounded-lg w-fit" role="tablist" aria-label="Show">
      {FILTERS.map((f) => (
        <button
          key={f.value}
          type="button"
          role="tab"
          aria-selected={filter === f.value}
          onClick={() => setFilter(f.value)}
          className={`px-3 py-1 rounded-md text-sm transition-colors ${
            filter === f.value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="w-full bg-white min-h-screen">
      <div className="w-full max-w-6xl mx-auto px-4 lg:px-8 pt-5 pb-16">
        <PageHeader title="Reflections">
          <div className="hidden lg:block">{filterControl}</div>
          <button
            type="button"
            onClick={() => setIsPickerOpen(true)}
            className="inline-flex items-center min-h-[36px] px-3 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 hover:bg-gray-50 whitespace-nowrap"
          >
            + Other period
          </button>
        </PageHeader>
        <div className="lg:hidden mb-4">{filterControl}</div>

        {loading ? (
          <InlineLoading text="Gathering your reflections" />
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:items-start">
            <div className={`space-y-3 lg:col-start-1 lg:row-start-1 ${dueToWrite.length || error ? 'mb-4' : ''}`}>
              {error && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Can&apos;t reach the server just now, so your reflections can&apos;t be listed. You can still open
                  one with + Other period.
                </p>
              )}
              {dueToWrite.map((d) => (
                <DueCard key={`${d.type}:${d.startDate}`} period={d} />
              ))}
            </div>

            <aside className="space-y-3 mb-6 lg:mb-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
              {lookBack && <LookBackCard lookBack={lookBack} />}
              <SatisfactionStrip weeks={strip} />
            </aside>

            <div className="lg:col-start-1 lg:row-start-2">
              {groups.length === 0 && !error && (
                <p className="text-sm text-gray-500 py-4">
                  {filter === 'all' ? 'No reflections yet.' : `No ${filter} reflections yet.`}
                </p>
              )}
              {groups.map((g) => (
                <section key={g.heading} className="mt-2 mb-5">
                  <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">{g.heading}</h2>
                  <div className="space-y-2.5">
                    {g.items.map((item) => (
                      <TimelineRow key={`${item.kind}:${item.type}:${item.startDate}`} item={item} />
                    ))}
                  </div>
                </section>
              ))}
              {filtered.length > shown && (
                <button
                  type="button"
                  onClick={() => setShown((n) => n + PAGE_SIZE)}
                  className="w-full min-h-[40px] rounded-lg text-sm text-gray-600 hover:bg-gray-50"
                >
                  Show older
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <ReflectionPickerModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelect={(type, startDate, endDate) => navigate(reflectionPath({ type, startDate, endDate }))}
      />
    </div>
  );
}
