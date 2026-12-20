import datetime as dt

from pydantic import BaseModel


class HealthDaySchema(BaseModel):
    """Display-only Fitbit figures for one day (G2, M2)."""

    date: dt.date
    sleep_minutes_asleep: int | None
    sleep_deep_minutes: int | None
    sleep_light_minutes: int | None
    sleep_rem_minutes: int | None
    steps: int | None
    active_zone_minutes: int | None
    exercise_sessions: int | None
    exercise_minutes: float | None
    resting_heart_rate: int | None
    hrv_avg_ms: float | None


class HealthSyncSchema(BaseModel):
    """Whether the Fitbit backup is current."""

    last_success_at: dt.datetime | None
    last_status: str | None
    is_stale: bool


class HealthDailySchema(BaseModel):
    """Fitbit figures for a date range. enabled: the user has health data; available: it could be read just now."""

    enabled: bool
    available: bool
    days: list[HealthDaySchema]
    sync: HealthSyncSchema | None


class HealthFillSchema(BaseModel):
    """Outcome of filling sleep fields from Fitbit."""

    enabled: bool
    available: bool
    dry_run: bool
    filled_dates: list[dt.date]
    fields_filled: int
