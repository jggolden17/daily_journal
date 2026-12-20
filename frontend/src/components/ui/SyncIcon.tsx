import type { SyncStatus } from '../../sync';

interface SyncIconProps {
  status: SyncStatus;
  /** Typed but not yet saved (still inside the autosave debounce). */
  hasUnsavedChanges: boolean;
}

const waiting = (pending: number) => (pending === 1 ? '1 edit waiting to sync' : `${pending} edits waiting to sync`);

function describe(status: SyncStatus, hasUnsavedChanges: boolean): { colour: string; label: string; text?: string } {
  if (status.state === 'error') {
    const label = `Sync error: ${status.message ?? 'unknown'}; ${waiting(status.pending)}`;
    return { colour: 'text-red-500', label, text: `Not synced · ${status.pending}` };
  }
  if (status.state === 'offline') {
    const label = `Saved on this device; ${waiting(status.pending)}`;
    return { colour: 'text-amber-500', label, text: `Saved on device · ${status.pending}` };
  }
  if (hasUnsavedChanges && status.state !== 'syncing') {
    return { colour: 'text-red-300', label: 'Unsaved changes' };
  }
  if (status.state === 'syncing') {
    return { colour: 'text-gray-300', label: status.pending > 0 ? `Syncing; ${waiting(status.pending)}` : 'Syncing' };
  }
  return { colour: 'text-gray-200', label: 'All changes synced' };
}

export function SyncIcon({ status, hasUnsavedChanges }: SyncIconProps) {
  const { colour, label, text } = describe(status, hasUnsavedChanges);

  return (
    <div className="flex items-center gap-1.5" role="status" aria-label={label} title={label}>
      {text && <span className={`text-[11px] font-medium ${colour}`}>{text}</span>}
      <svg
        className={`w-5 h-5 ${colour} ${status.state === 'syncing' ? 'sync-icon-spin' : ''}`}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
        />
      </svg>
    </div>
  );
}
