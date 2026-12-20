import { useEffect, useState } from 'react';
import { backupsApi, type BackupState, type BackupStatus } from '../api/backups';

const STATE_STYLE: Record<BackupState, { label: string; dot: string }> = {
  ok: { label: 'Backups up to date', dot: 'bg-green-500' },
  stale: { label: 'Backups are stale', dot: 'bg-amber-500' },
  warning: { label: 'Last backup needs a look', dot: 'bg-amber-500' },
  failed: { label: 'Last backup failed', dot: 'bg-red-500' },
  missing: { label: 'No backups found', dot: 'bg-red-500' },
  not_configured: { label: 'Backups not configured here', dot: 'bg-gray-300' },
  unavailable: { label: 'Backup status unavailable', dot: 'bg-gray-300' },
};

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '–';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatWhen(iso: string | null): string {
  if (!iso) return '–';
  const date = new Date(iso);
  const hours = Math.round((Date.now() - date.getTime()) / 3_600_000);
  const ago = hours < 1 ? 'under an hour ago' : hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
  return `${date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} (${ago})`;
}

function formatMonth(month: string | null): string {
  if (!month) return '–';
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2 border-b border-gray-100 text-sm">
      <span className="text-gray-500">{label}</span>
      <span className="text-gray-900 text-right break-words min-w-0">{value}</span>
    </div>
  );
}

export function BackupsPage() {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    backupsApi
      .getStatus()
      .then((s) => !cancelled && setStatus(s))
      .catch((e) => !cancelled && setError(e?.message ?? 'Could not load backup status'));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-16 pb-8 bg-white min-h-screen">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Backups</h1>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!status && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {status && (
        <>
          <div className="flex items-center gap-2 mb-1" role="status">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${STATE_STYLE[status.state].dot}`} aria-hidden="true" />
            <span className="font-semibold text-gray-900">{STATE_STYLE[status.state].label}</span>
          </div>
          <p className="text-sm text-gray-600 mb-4">{status.message}</p>
          <Row label="Last backup" value={formatWhen(status.lastBackupAt)} />
          <Row label="Size" value={formatBytes(status.lastBackupSizeBytes)} />
          <Row label="Daily copies" value={`${status.backupCount} (last 90 days)`} />
          <Row label="Monthly copies" value={status.monthlyCount ? `${status.monthlyCount} (since ${formatMonth(status.oldestMonthlyMonth)})` : '–'} />
          <Row label="Total stored" value={formatBytes(status.totalSizeBytes)} />
          <Row label="Last run" value={status.lastRunStatus ? `${status.lastRunStatus}, ${formatWhen(status.lastRunAt)}` : '–'} />
          {status.lastRunMessage && status.lastRunStatus !== 'success' && status.lastRunMessage !== status.message && (
            <Row label="Last run message" value={status.lastRunMessage} />
          )}
          <p className="text-xs text-gray-400 mt-4">
            Daily at 02:00 UTC to Cloud Storage, outside the database provider. Daily copies are kept 90 days, plus the first of each month indefinitely. Stale after {status.staleAfterHours} h.
          </p>
        </>
      )}
    </div>
  );
}
