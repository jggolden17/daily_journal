import datetime as dt
import json
from dataclasses import dataclass
from typing import Protocol

from google.api_core.exceptions import GoogleAPIError
from google.auth.exceptions import GoogleAuthError
from google.cloud.storage import Client
from starlette.concurrency import run_in_threadpool

from api.api_schemas.ops.backups import BackupStatusSchema
from api.utils.logger import log

BACKUP_PREFIX = "backup-"
# one per month, kept past the 90-day lifecycle rule on backup-*
MONTHLY_PREFIX = "monthly/backup-"
LAST_RUN_OBJECT = "status/last-run.json"
# the job runs daily at 02:00 UTC; allow one missed run's worth of slack
STALE_AFTER = dt.timedelta(hours=36)


@dataclass(frozen=True, slots=True)
class BackupObject:
    name: str
    size_bytes: int
    updated: dt.datetime


@dataclass(frozen=True, slots=True)
class LastRun:
    status: str
    finished_at: dt.datetime | None
    message: str


class BackupStatusSource(Protocol):
    def list_backups(self) -> list[BackupObject]: ...

    def list_monthly_backups(self) -> list[BackupObject]: ...

    def read_last_run(self) -> LastRun | None: ...


class GcsBackupStatusSource:
    """Read backup metadata from the backup bucket (needs only objectViewer)."""

    def __init__(self, bucket_name: str) -> None:
        self._bucket_name = bucket_name

    def list_backups(self) -> list[BackupObject]:
        return self._list(prefix=BACKUP_PREFIX)

    def list_monthly_backups(self) -> list[BackupObject]:
        return self._list(prefix=MONTHLY_PREFIX)

    def _list(self, *, prefix: str) -> list[BackupObject]:
        return [
            BackupObject(name=blob.name, size_bytes=blob.size or 0, updated=blob.updated)
            for blob in Client().list_blobs(self._bucket_name, prefix=prefix)
        ]

    def read_last_run(self) -> LastRun | None:
        blob = Client().bucket(self._bucket_name).blob(LAST_RUN_OBJECT)
        if not blob.exists():
            return None
        return parse_last_run(raw=blob.download_as_text())


def parse_last_run(raw: str) -> LastRun | None:
    """Parse the job's status object; returns None if it is malformed."""
    try:
        data = json.loads(raw)
        finished_raw = data.get("finished_at")
        finished_at = dt.datetime.fromisoformat(finished_raw.replace("Z", "+00:00")) if finished_raw else None
        return LastRun(status=str(data["status"]), finished_at=finished_at, message=str(data.get("message", "")))
    except (ValueError, KeyError, TypeError, AttributeError) as err:
        log.warning(f"Unreadable backup status object: {err}")
        return None


def summarise_backups(
    *,
    backups: list[BackupObject],
    monthly: list[BackupObject],
    last_run: LastRun | None,
    now: dt.datetime,
) -> BackupStatusSchema:
    """Turn bucket contents into a status for the app."""
    stale_hours = int(STALE_AFTER.total_seconds() // 3600)
    # names sort chronologically: monthly/backup-YYYY-MM.sql.gz
    oldest_monthly = min(monthly, key=lambda b: b.name).name if monthly else None
    run_fields = {
        "monthly_count": len(monthly),
        "oldest_monthly_month": oldest_monthly.removeprefix(MONTHLY_PREFIX)[:7] if oldest_monthly else None,
        "last_run_status": last_run.status if last_run else None,
        "last_run_at": last_run.finished_at if last_run else None,
        "last_run_message": last_run.message if last_run else None,
    }
    if not backups:
        return BackupStatusSchema(
            state="missing", message="No backups found in the bucket", stale_after_hours=stale_hours, **run_fields
        )

    latest = max(backups, key=lambda b: b.updated)
    common = {
        "stale_after_hours": stale_hours,
        "last_backup_at": latest.updated,
        "last_backup_object": latest.name,
        "last_backup_size_bytes": latest.size_bytes,
        "backup_count": len(backups),
        "total_size_bytes": sum(b.size_bytes for b in backups) + sum(b.size_bytes for b in monthly),
        **run_fields,
    }

    # a failed/warning run newer than the last good backup is the most important thing to show
    if last_run and last_run.status in ("failed", "warning") and last_run.finished_at:
        if last_run.finished_at >= latest.updated - dt.timedelta(minutes=5):
            return BackupStatusSchema(state=last_run.status, message=last_run.message, **common)  # type: ignore[arg-type]

    age = now - latest.updated
    if age > STALE_AFTER:
        hours = int(age.total_seconds() // 3600)
        return BackupStatusSchema(state="stale", message=f"Last backup was {hours} hours ago", **common)

    return BackupStatusSchema(state="ok", message="Backups are up to date", **common)


async def get_backup_status(*, source: BackupStatusSource | None, now: dt.datetime) -> BackupStatusSchema:
    """Fetch and summarise backup status; never raises for storage problems."""
    stale_hours = int(STALE_AFTER.total_seconds() // 3600)
    if source is None:
        return BackupStatusSchema(
            state="not_configured", message="BACKUP_BUCKET is not set", stale_after_hours=stale_hours
        )
    try:
        backups = await run_in_threadpool(source.list_backups)
        monthly = await run_in_threadpool(source.list_monthly_backups)
        last_run = await run_in_threadpool(source.read_last_run)
    except (GoogleAPIError, GoogleAuthError) as err:
        log.warning(f"Could not read backup bucket: {type(err).__name__}")
        return BackupStatusSchema(
            state="unavailable", message=f"Could not read backup bucket ({type(err).__name__})", stale_after_hours=stale_hours
        )
    return summarise_backups(backups=backups, monthly=monthly, last_run=last_run, now=now)
