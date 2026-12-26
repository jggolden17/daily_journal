import type { SleepRefreshState } from '../../../hooks/useSleepRefresh';
import { RefreshIcon } from '../../ui/icons';

/** "Re-fetch from Fitbit", with its progress and result. Times the user typed are never replaced. */
export function SleepRefreshButton({ refresh }: { refresh: SleepRefreshState }) {
  const { busy, outcome, start } = refresh;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-60"
      >
        <RefreshIcon className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
        {busy ? 'Fetching…' : 'Re-fetch from Fitbit'}
      </button>
      <span role="status" className={`text-xs ${outcome && !outcome.ok ? 'text-red-600' : 'text-gray-500'}`}>
        {busy ? 'Can take up to a minute.' : outcome?.message}
      </span>
    </div>
  );
}
