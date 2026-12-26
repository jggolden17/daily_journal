"""Read-only access to the health_data store's views (Fitbit data via the Google Health API).

The store is a separate Neon database owned by the health_data repo. Only its `v_*` views are a stable interface.
Every call fails soft: when the store is not configured, slow or unreachable, callers get None and carry on without it.
"""

import asyncio
import datetime as dt
from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from api import HEALTH_DATA_USER_EMAIL, HEALTH_DATABASE_URL
from api.services.health.nights import SleepStage
from api.utils.logger import log

# Neon scales to zero; waking it takes about a second, so leave room before giving up.
_CONNECT_TIMEOUT_SECONDS = 5
_CALL_TIMEOUT_SECONDS = 8


@dataclass(frozen=True, slots=True)
class HealthNap:
    asleep_at: dt.datetime
    awoke_at: dt.datetime
    minutes_asleep: int | None


@dataclass(frozen=True, slots=True)
class HealthDay:
    date: dt.date
    # Start of the main record: lying still and trying to sleep, as far as the device can tell.
    sleep_start: dt.datetime | None
    sleep_onset: dt.datetime | None
    sleep_end: dt.datetime | None
    # End of the night's last asleep stage; before sleep_end when the night ends awake in bed.
    sleep_last_asleep_end: dt.datetime | None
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
    # Sleep logged apart from the main record.
    naps: tuple[HealthNap, ...]
    # Every stage of the day's sleep, naps included; empty when there are none.
    stages: tuple[SleepStage, ...]
    # Recorded by the Oura ring and passed on by Google, not by Fitbit.
    from_oura: bool


@dataclass(frozen=True, slots=True)
class SyncHealth:
    last_success_at: dt.datetime | None
    last_status: str | None
    is_stale: bool


def is_health_user(email: str | None) -> bool:
    """Say whether the health data belongs to the user with this email (and the integration is configured)."""
    return bool(HEALTH_DATABASE_URL and HEALTH_DATA_USER_EMAIL and email and email.strip().lower() == HEALTH_DATA_USER_EMAIL)


def build_engine(url: str) -> AsyncEngine:
    """Create an async engine for a health store URL as Neon gives it (postgresql://...?sslmode=require).

    Pooled Neon URLs go through PgBouncer in transaction mode, so prepared statements are turned off.
    """
    parsed = make_url(url)
    ssl_required = parsed.query.get("sslmode") in ("require", "verify-ca", "verify-full")
    parsed = parsed.set(drivername="postgresql+asyncpg", query={"prepared_statement_cache_size": "0"})
    connect_args: dict[str, Any] = {"statement_cache_size": 0, "timeout": _CONNECT_TIMEOUT_SECONDS}
    if ssl_required:
        connect_args["ssl"] = "require"
    return create_async_engine(parsed, pool_size=2, max_overflow=2, pool_pre_ping=True, connect_args=connect_args)


_engine: AsyncEngine | None = None


def _get_engine() -> AsyncEngine | None:
    global _engine
    if not HEALTH_DATABASE_URL:
        return None
    if _engine is None:
        _engine = build_engine(url=HEALTH_DATABASE_URL)
    return _engine


_DAILY_SQL = text(
    """
    select civil_date, sleep_start, coalesce(sleep_onset, sleep_start) as sleep_onset, sleep_end, sleep_last_asleep_end,
           sleep_minutes_asleep,
           sleep_deep_minutes, sleep_light_minutes, sleep_rem_minutes, steps, active_zone_minutes,
           exercise_sessions, exercise_minutes, resting_heart_rate, hrv_avg_ms,
           coalesce(sleep_from_other_app, false) as from_oura
    from v_daily_summary
    where civil_date between :start and :end
    order by civil_date
    """
)

_NAPS_SQL = text(
    """
    select wake_date, start_time, end_time, minutes_asleep
    from v_sleep_nights
    where not main_sleep and wake_date between :start and :end
    order by start_time
    """
)

_STAGES_SQL = text(
    """
    select wake_date, segment_type, start_time, end_time
    from v_sleep_segments
    where wake_date between :start and :end
    order by start_time
    """
)

_SYNC_SQL = text("select last_success_at, last_daily_status, is_stale from v_sync_health")


def _int(value: Any) -> int | None:
    return None if value is None else int(value)


def _float(value: Any) -> float | None:
    return None if value is None else float(value)


class HealthReader:
    """Read daily health data from the health store's views."""

    def __init__(self, engine: AsyncEngine | None = None) -> None:
        self._engine = engine if engine is not None else _get_engine()

    @property
    def configured(self) -> bool:
        return self._engine is not None

    async def daily(self, start: dt.date, end: dt.date) -> dict[dt.date, HealthDay] | None:
        """Return one HealthDay per date with any data in [start, end], or None if the store is unavailable."""
        return await self._run(_read_daily, start, end)

    async def sync_health(self) -> SyncHealth | None:
        """Return the store's backup health, or None if the store is unavailable."""
        return await self._run(_read_sync_health)

    async def _run(self, func, *args):
        if self._engine is None:
            return None
        try:
            return await asyncio.wait_for(func(self._engine, *args), timeout=_CALL_TIMEOUT_SECONDS)
        except (SQLAlchemyError, OSError, asyncio.TimeoutError) as err:
            log.warning(f"Health store unavailable, carrying on without it: {type(err).__name__}")
            return None


async def _read_daily(engine: AsyncEngine, start: dt.date, end: dt.date) -> dict[dt.date, HealthDay]:
    async with engine.connect() as conn:
        day_rows = (await conn.execute(_DAILY_SQL, {"start": start, "end": end})).mappings().all()
        nap_rows = (await conn.execute(_NAPS_SQL, {"start": start, "end": end})).mappings().all()
        stage_rows = (await conn.execute(_STAGES_SQL, {"start": start, "end": end})).mappings().all()

    naps: dict[dt.date, list[HealthNap]] = {}
    for row in nap_rows:
        naps.setdefault(row["wake_date"], []).append(
            HealthNap(asleep_at=row["start_time"], awoke_at=row["end_time"], minutes_asleep=_int(row["minutes_asleep"]))
        )
    stages: dict[dt.date, list[SleepStage]] = {}
    for row in stage_rows:
        stages.setdefault(row["wake_date"], []).append(
            SleepStage(kind=row["segment_type"], start=row["start_time"], end=row["end_time"])
        )

    days: dict[dt.date, HealthDay] = {}
    for row in day_rows:
        date = row["civil_date"]
        days[date] = HealthDay(
            date=date,
            sleep_start=row["sleep_start"],
            sleep_onset=row["sleep_onset"],
            sleep_end=row["sleep_end"],
            sleep_last_asleep_end=row["sleep_last_asleep_end"],
            sleep_minutes_asleep=_int(row["sleep_minutes_asleep"]),
            sleep_deep_minutes=_int(row["sleep_deep_minutes"]),
            sleep_light_minutes=_int(row["sleep_light_minutes"]),
            sleep_rem_minutes=_int(row["sleep_rem_minutes"]),
            steps=_int(row["steps"]),
            active_zone_minutes=_int(row["active_zone_minutes"]),
            exercise_sessions=_int(row["exercise_sessions"]),
            exercise_minutes=_float(row["exercise_minutes"]),
            resting_heart_rate=_int(row["resting_heart_rate"]),
            hrv_avg_ms=_float(row["hrv_avg_ms"]),
            naps=tuple(naps.get(date, [])),
            stages=tuple(stages.get(date, [])),
            from_oura=row["from_oura"],
        )
    # A nap on a day with no other data still belongs to that day.
    for date, day_naps in naps.items():
        if date not in days:
            days[date] = HealthDay(
                date=date, sleep_start=None, sleep_onset=None, sleep_end=None, sleep_last_asleep_end=None, sleep_minutes_asleep=None,
                sleep_deep_minutes=None, sleep_light_minutes=None, sleep_rem_minutes=None, steps=None,
                active_zone_minutes=None, exercise_sessions=None, exercise_minutes=None,
                resting_heart_rate=None, hrv_avg_ms=None, naps=tuple(day_naps),
                stages=tuple(stages.get(date, [])), from_oura=False,
            )
    return days

async def _read_sync_health(engine: AsyncEngine) -> SyncHealth:
    async with engine.connect() as conn:
        row = (await conn.execute(_SYNC_SQL)).mappings().first()
    if row is None:
        return SyncHealth(last_success_at=None, last_status=None, is_stale=True)
    return SyncHealth(last_success_at=row["last_success_at"], last_status=row["last_daily_status"], is_stale=bool(row["is_stale"]))
