import { apiClient } from './client';

export type BackupState = 'ok' | 'stale' | 'warning' | 'failed' | 'missing' | 'not_configured' | 'unavailable';

export interface BackupStatus {
  state: BackupState;
  message: string;
  staleAfterHours: number;
  lastBackupAt: string | null;
  lastBackupObject: string | null;
  lastBackupSizeBytes: number | null;
  backupCount: number;
  totalSizeBytes: number;
  monthlyCount: number;
  oldestMonthlyMonth: string | null;
  lastRunStatus: string | null;
  lastRunAt: string | null;
  lastRunMessage: string | null;
}

interface BackupStatusResponse {
  data: {
    state: BackupState;
    message: string;
    stale_after_hours: number;
    last_backup_at: string | null;
    last_backup_object: string | null;
    last_backup_size_bytes: number | null;
    backup_count: number;
    total_size_bytes: number;
    monthly_count: number;
    oldest_monthly_month: string | null;
    last_run_status: string | null;
    last_run_at: string | null;
    last_run_message: string | null;
  };
}

export const backupsApi = {
  async getStatus(): Promise<BackupStatus> {
    const { data } = await apiClient.get<BackupStatusResponse>('/latest/backups/status');
    return {
      state: data.state,
      message: data.message,
      staleAfterHours: data.stale_after_hours,
      lastBackupAt: data.last_backup_at,
      lastBackupObject: data.last_backup_object,
      lastBackupSizeBytes: data.last_backup_size_bytes,
      backupCount: data.backup_count,
      totalSizeBytes: data.total_size_bytes,
      monthlyCount: data.monthly_count,
      oldestMonthlyMonth: data.oldest_monthly_month,
      lastRunStatus: data.last_run_status,
      lastRunAt: data.last_run_at,
      lastRunMessage: data.last_run_message,
    };
  },
};
