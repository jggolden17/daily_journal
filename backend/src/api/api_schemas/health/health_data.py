import datetime as dt

from pydantic import BaseModel


class NightSchema(BaseModel):
    """Sleep in the night by the user's rules: awake periods and naps left out."""

    sleep_minutes_asleep: int
    sleep_deep_minutes: int | None
    sleep_light_minutes: int | None
    sleep_rem_minutes: int | None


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
    # Set when it differs from the main record above (a nap within the record, or a night in two records).
    night: NightSchema | None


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


class HealthRefreshSchema(BaseModel):
    """A re-fetch of one day's sleep: what the store already had, and whether a new sync is on its way.

    When sync_started, fill the day again until it changes or the store's last_success_at passes previous_success_at.
    """

    enabled: bool
    available: bool
    fields_filled: int
    sync_started: bool
    # why no sync started, when one should have
    sync_error: str | None
    previous_success_at: dt.datetime | None
