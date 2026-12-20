# Backups

Daily off-site backups of the Neon database to Cloud Storage, with an in-app status view and a tested restore.

## What runs

- Cloud Scheduler triggers the Cloud Run job `daily-journal-backup` daily at 02:00 UTC (`deployment/backup/backup-job.sh`).
- The job runs `pg_dump`, checks the dump contains the journal tables and that the gzip is intact, then writes to `gs://daily-journal-backups-<project>/`:
  - `backup-YYYY-MM-DD-HHMMSS.sql.gz`: always uploaded; deleted after 90 days by the bucket lifecycle rule (which matches only the `backup-` prefix).
  - `monthly/backup-YYYY-MM.sql.gz`: the first good backup of each month, copied after the shrink check and never overwritten. Not matched by the lifecycle rule, so kept indefinitely (about 0.5 MB a month).
  - `latest-backup.sql.gz`: copy of the newest dump. Not replaced if the new dump is over 50% smaller (`MAX_SHRINK_PERCENT`); the run then ends with status `warning` and exit code 2 so it shows as failed in Cloud Run, while the new dump is still kept as a timestamped copy.
  - `status/last-run.json`: outcome of every run (`success`, `warning` or `failed`), read by the app.
- Entry text in the dump is still Fernet-encrypted (ADR-003). Metrics are not.

## Permissions

- The job runs as `daily-journal-backup-sa`, with `objectAdmin` on the backup bucket only.
- The app (`daily-journal-sa`) has `objectViewer` on the backup bucket only, so a compromised app cannot delete backups.
- `setup-backup.sh` first runs `deployment/backup/seed-monthly-backups.sh`, which copies the earliest existing backup of each month into `monthly/` (copy-only, idempotent; `--dry-run` to preview), and only then applies the lifecycle rule, so older months keep a copy. It also applies all of this, including removing the app's old project-wide `storage.objectAdmin`. Re-run it after changing the job or lifecycle rule.

## Status in the app

Menu → Backups (`GET /api/latest/backups/status`). States: up to date, stale (no backup for 36 h), warning, failed, missing, not configured (no `BACKUP_BUCKET`, e.g. locally), unavailable (bucket unreadable). `deploy-backend.sh` sets `BACKUP_BUCKET`.

## Test restore (local only)

```bash
# needs docker, gsutil authenticated, and backend/.venv
export GCP_PROJECT_ID=<project>
export ENCRYPTION_KEY=<production key>   # optional: checks every entry decrypts; no text is printed
deployment/backup/restore-local.sh                     # latest-backup.sql.gz
deployment/backup/restore-local.sh --object backup-2026-12-20-020005.sql.gz
deployment/backup/restore-local.sh --object monthly/backup-2026-03.sql.gz
deployment/backup/restore-local.sh --file ./some-dump.sql.gz --keep
```

The script restores into a throwaway `postgres:17-alpine` container bound to 127.0.0.1, prints row counts, the latest day and edit, the Alembic revision and the decryption result, then removes the container (unless `--keep`).

## The encryption key

Backups are useless without `ENCRYPTION_KEY`. It lives in Secret Manager in the same GCP project as the backups, so losing the project loses both. Keep a copy outside GCP (e.g. a password manager) and check it matches with `restore-local.sh` (decryption check).

## Restoring production (disaster recovery)

Not automated on purpose. Outline: restore with `restore-local.sh --keep` and verify; create a fresh Neon branch or database; `gunzip -c dump.sql.gz | psql <new-connection-string>`; point the `db-*` secrets at it; redeploy the backend.
