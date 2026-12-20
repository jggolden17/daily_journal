import datetime as dt
from typing import Literal

from pydantic import BaseModel

BackupState = Literal["ok", "stale", "warning", "failed", "missing", "not_configured", "unavailable"]


class BackupStatusSchema(BaseModel):
    """Health of the off-site database backups, for the in-app status view."""

    state: BackupState
    message: str
    stale_after_hours: int
    last_backup_at: dt.datetime | None = None
    last_backup_object: str | None = None
    last_backup_size_bytes: int | None = None
    backup_count: int = 0
    total_size_bytes: int = 0
    monthly_count: int = 0
    oldest_monthly_month: str | None = None
    last_run_status: str | None = None
    last_run_at: dt.datetime | None = None
    last_run_message: str | None = None
