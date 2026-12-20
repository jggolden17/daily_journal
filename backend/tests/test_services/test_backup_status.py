"""Backup status summary (F3): what the app shows for each bucket state."""

import asyncio
import datetime as dt

from google.api_core.exceptions import Forbidden

from api.services.ops.backups import (
    BackupObject,
    LastRun,
    get_backup_status,
    parse_last_run,
    summarise_backups,
)

NOW = dt.datetime(2026, 12, 20, 12, 0, tzinfo=dt.timezone.utc)


def _backup(hours_ago: float, size: int = 1000) -> BackupObject:
    updated = NOW - dt.timedelta(hours=hours_ago)
    return BackupObject(name=f"backup-{updated:%Y-%m-%d-%H%M%S}.sql.gz", size_bytes=size, updated=updated)


def test_recent_successful_backup_is_ok():
    status = summarise_backups(
        backups=[_backup(hours_ago=34, size=900), _backup(hours_ago=10, size=1000)],
        monthly=[],
        last_run=LastRun(status="success", finished_at=NOW - dt.timedelta(hours=10), message="Backup completed"),
        now=NOW,
    )
    assert status.state == "ok"
    assert status.backup_count == 2
    assert status.total_size_bytes == 1900
    assert status.last_backup_size_bytes == 1000
    assert status.last_backup_at == NOW - dt.timedelta(hours=10)


def test_backup_older_than_threshold_is_stale():
    status = summarise_backups(backups=[_backup(hours_ago=50)], monthly=[], last_run=None, now=NOW)
    assert status.state == "stale"
    assert "50 hours" in status.message


def test_failed_run_after_last_backup_is_reported():
    status = summarise_backups(
        backups=[_backup(hours_ago=30)],
        monthly=[],
        last_run=LastRun(status="failed", finished_at=NOW - dt.timedelta(hours=6), message="pg_dump failed"),
        now=NOW,
    )
    assert status.state == "failed"
    assert status.message == "pg_dump failed"


def test_shrink_warning_is_reported_even_though_a_backup_was_saved():
    status = summarise_backups(
        backups=[_backup(hours_ago=6)],
        monthly=[],
        last_run=LastRun(status="warning", finished_at=NOW - dt.timedelta(hours=6), message="over 50% smaller"),
        now=NOW,
    )
    assert status.state == "warning"


def test_old_failure_superseded_by_later_success_is_ok():
    status = summarise_backups(
        backups=[_backup(hours_ago=2)],
        monthly=[],
        last_run=LastRun(status="failed", finished_at=NOW - dt.timedelta(hours=26), message="old failure"),
        now=NOW,
    )
    assert status.state == "ok"


def test_empty_bucket_is_missing():
    assert summarise_backups(backups=[], monthly=[], last_run=None, now=NOW).state == "missing"


def test_parse_last_run_handles_job_output_and_garbage():
    parsed = parse_last_run(
        raw='{"status":"success","finished_at":"2026-12-20T02:00:05Z","object":"backup-x","size_bytes":10,"message":"ok"}'
    )
    assert parsed == LastRun(
        status="success", finished_at=dt.datetime(2026, 12, 20, 2, 0, 5, tzinfo=dt.timezone.utc), message="ok"
    )
    assert parse_last_run(raw="not json") is None


class _ForbiddenSource:
    def list_backups(self) -> list[BackupObject]:
        raise Forbidden("no access")

    def list_monthly_backups(self) -> list[BackupObject]:
        raise Forbidden("no access")

    def read_last_run(self) -> LastRun | None:
        return None


def test_storage_errors_become_unavailable_not_500():
    status = asyncio.run(get_backup_status(source=_ForbiddenSource(), now=NOW))
    assert status.state == "unavailable"


def test_missing_bucket_config_is_not_configured():
    assert asyncio.run(get_backup_status(source=None, now=NOW)).state == "not_configured"


def test_monthly_copies_are_counted_and_oldest_month_reported():
    monthly = [
        BackupObject(name="monthly/backup-2026-03.sql.gz", size_bytes=50, updated=NOW - dt.timedelta(days=200)),
        BackupObject(name="monthly/backup-2025-12.sql.gz", size_bytes=40, updated=NOW - dt.timedelta(days=1)),
    ]
    status = summarise_backups(backups=[_backup(hours_ago=2, size=1000)], monthly=monthly, last_run=None, now=NOW)
    assert status.state == "ok"
    assert status.monthly_count == 2
    assert status.oldest_monthly_month == "2025-12"
    assert status.backup_count == 1
    assert status.total_size_bytes == 1090
