import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BulbIcon, ChartIcon, MoonIcon, PlusIcon, ReflectIcon, SunIcon } from '../ui/icons';

// The + button. Tapping it opens labelled actions, and the + itself turns into "Metrics", so
// + then a second tap in the same spot always adds metrics (the muscle-memory double tap).
// The time-of-day check-in (morning / end of day) is one of the extra actions.

export type FabCheckIn = 'morning' | 'evening';

interface ActionFABProps {
  checkIn: FabCheckIn;
  onOpenMetrics: () => void;
  onOpenCheckIn: () => void;
  onOpenPrompt: () => void;
  onOpenReflection: () => void;
}

function Child({ label, onClick, expanded, order, children }: { label: string; onClick: () => void; expanded: boolean; order: number; children: ReactNode }) {
  return (
    <div
      className={`flex items-center justify-end gap-3 transition-all duration-200 ease-out ${
        expanded ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      style={{ transform: expanded ? undefined : `translateY(${(order + 1) * 1.5}rem) scale(0.6)`, transitionDelay: expanded ? `${order * 25}ms` : '0ms' }}
    >
      <span className="px-2.5 py-1 rounded-md bg-white shadow-sm border border-gray-100 text-sm text-gray-800 whitespace-nowrap">{label}</span>
      <button
        type="button"
        onClick={onClick}
        tabIndex={expanded ? 0 : -1}
        aria-label={label}
        className="w-12 h-12 mr-1 rounded-full bg-white text-jade-600 border border-jade-200 shadow-md flex items-center justify-center hover:bg-jade-50"
      >
        {children}
      </button>
    </div>
  );
}

export function ActionFAB({ checkIn, onOpenMetrics, onOpenCheckIn, onOpenPrompt, onOpenReflection }: ActionFABProps) {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setExpanded(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  const run = (action: () => void) => () => {
    setExpanded(false);
    action();
  };

  const CheckInIcon = checkIn === 'morning' ? SunIcon : MoonIcon;

  return (
    <div ref={rootRef} className="fixed bottom-6 right-6 z-30 flex flex-col items-end gap-3">
      <Child label="Reflection" onClick={run(onOpenReflection)} expanded={expanded} order={3}>
        <ReflectIcon className="w-5 h-5" />
      </Child>
      <Child label="Prompt" onClick={run(onOpenPrompt)} expanded={expanded} order={2}>
        <BulbIcon className="w-5 h-5" />
      </Child>
      <Child label={checkIn === 'morning' ? 'Morning check-in' : 'End of day'} onClick={run(onOpenCheckIn)} expanded={expanded} order={1}>
        <CheckInIcon className="w-5 h-5" />
      </Child>
      <div className="flex items-center gap-3">
        <span
          className={`px-2.5 py-1 rounded-md bg-white shadow-sm border border-gray-100 text-sm font-medium text-gray-900 whitespace-nowrap transition-opacity duration-200 ${
            expanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          Metrics <span className="font-normal text-gray-400">tap again</span>
        </span>
        <button
          type="button"
          onClick={expanded ? run(onOpenMetrics) : () => setExpanded(true)}
          aria-label={expanded ? 'Add metrics' : 'Open actions'}
          aria-expanded={expanded}
          className={`w-14 h-14 rounded-full shadow-lg flex items-center justify-center text-white transition-colors duration-200 ${
            expanded ? 'bg-pebble hover:brightness-95' : 'bg-jade-600 hover:bg-jade-700'
          }`}
        >
          {expanded ? <ChartIcon className="w-6 h-6" /> : <PlusIcon className="w-6 h-6" />}
        </button>
      </div>
    </div>
  );
}
