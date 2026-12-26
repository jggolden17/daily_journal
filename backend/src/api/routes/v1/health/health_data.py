import datetime as dt
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Query, status
from starlette.concurrency import run_in_threadpool

from api import HEALTH_SYNC_JOB
from api.api_schemas.generic import SingleItemResponse
from api.api_schemas.health.health_data import (
    HealthDailySchema,
    HealthDaySchema,
    HealthFillSchema,
    HealthRefreshSchema,
    HealthSyncSchema,
    NightSchema,
)
from api.db.database import DBSessionDep
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import HEALTH_DATA_URL
from api.services.health.fill import HealthFillService
from api.services.health.nights import HOME_ZONE, minutes_asleep
from api.services.health.reader import HealthDay, HealthReader, is_health_user
from api.services.health.sources import night_and_naps
from api.services.health.sync_job import SyncStartError, start_sync
from api.services.health.zones import day_zones
from api.utils.utils import create_response

router = APIRouter(prefix="/" + HEALTH_DATA_URL)

# Long ranges are the fill job's work (api.jobs.health_fill), not a request's.
_MAX_FILL_DAYS = 31
_MAX_READ_DAYS = 3660
# The health store's civil dates are Europe/London days.
_TZ = ZoneInfo("Europe/London")


def _check_range(start_date: dt.date, end_date: dt.date, max_days: int) -> None:
    if end_date < start_date or (end_date - start_date).days >= max_days:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": "Invalid range", "message": f"end_date must be on or after start_date, at most {max_days} days"},
        )


# The stages and the record's own total are rounded apart, so a small difference means nothing.
_ROUNDING_MINUTES = 3


def _night_figures(day: HealthDay, zone: ZoneInfo) -> NightSchema | None:
    night, _ = night_and_naps(day=day, zone=zone)
    if night is None or not day.stages or day.sleep_minutes_asleep is None:
        return None
    asleep = minutes_asleep(stages=day.stages, sleep=night)
    if abs(asleep - day.sleep_minutes_asleep) <= _ROUNDING_MINUTES:
        return None

    def of_kind(kind: str, whole_record: int | None) -> int | None:
        return None if whole_record is None else minutes_asleep(stages=day.stages, sleep=night, kinds=(kind,))

    return NightSchema(
        sleep_minutes_asleep=asleep,
        sleep_deep_minutes=of_kind(kind="DEEP", whole_record=day.sleep_deep_minutes),
        sleep_light_minutes=of_kind(kind="LIGHT", whole_record=day.sleep_light_minutes),
        sleep_rem_minutes=of_kind(kind="REM", whole_record=day.sleep_rem_minutes),
    )


@router.get("/daily", response_model=SingleItemResponse[HealthDailySchema])
async def daily(
    session: DBSessionDep,
    current_user: CurrentUser,
    start_date: dt.date = Query(..., description="First day (inclusive)"),
    end_date: dt.date = Query(..., description="Last day (inclusive)"),
) -> SingleItemResponse[HealthDailySchema]:
    """Return display-only Fitbit figures and backup health for a date range (empty for users without health data)."""
    _check_range(start_date, end_date, _MAX_READ_DAYS)
    if not is_health_user(current_user.email):
        return create_response(HealthDailySchema(enabled=False, available=False, days=[], sync=None))
    reader = HealthReader()
    days = await reader.daily(start_date, end_date)
    sync = await reader.sync_health() if days is not None else None
    zones = await day_zones(session=session, user_id=current_user.id, start=start_date, end=end_date)
    return create_response(
        HealthDailySchema(
            enabled=True,
            available=days is not None,
            days=[
                HealthDaySchema(
                    date=day.date,
                    sleep_minutes_asleep=day.sleep_minutes_asleep,
                    sleep_deep_minutes=day.sleep_deep_minutes,
                    sleep_light_minutes=day.sleep_light_minutes,
                    sleep_rem_minutes=day.sleep_rem_minutes,
                    steps=day.steps,
                    active_zone_minutes=day.active_zone_minutes,
                    exercise_sessions=day.exercise_sessions,
                    exercise_minutes=day.exercise_minutes,
                    resting_heart_rate=day.resting_heart_rate,
                    hrv_avg_ms=day.hrv_avg_ms,
                    night=_night_figures(day=day, zone=zones.get(day.date, HOME_ZONE)),
                )
                for day in sorted((days or {}).values(), key=lambda d: d.date)
            ],
            sync=None if sync is None else HealthSyncSchema(last_success_at=sync.last_success_at, last_status=sync.last_status, is_stale=sync.is_stale),
        )
    )


@router.post("/fill", response_model=SingleItemResponse[HealthFillSchema])
async def fill(
    session: DBSessionDep,
    current_user: CurrentUser,
    start_date: dt.date = Query(..., description="First day (inclusive)"),
    end_date: dt.date = Query(..., description="Last day (inclusive)"),
    dry_run: bool = Query(False, description="Report what would be filled without writing"),
) -> SingleItemResponse[HealthFillSchema]:
    """Fill empty sleep times and naps from Fitbit for a short date range; never overwrites the user's own values."""
    _check_range(start_date, end_date, _MAX_FILL_DAYS)
    if not is_health_user(current_user.email):
        return create_response(HealthFillSchema(enabled=False, available=False, dry_run=dry_run, filled_dates=[], fields_filled=0))
    result = await HealthFillService(session=session, reader=HealthReader()).fill(
        user_id=current_user.id, start=start_date, end=end_date, dry_run=dry_run
    )
    return create_response(
        HealthFillSchema(
            enabled=True,
            available=result.available,
            dry_run=result.dry_run,
            filled_dates=result.filled_dates,
            fields_filled=result.fields_filled,
        )
    )


@router.post("/refresh", response_model=SingleItemResponse[HealthRefreshSchema])
async def refresh(
    session: DBSessionDep,
    current_user: CurrentUser,
    date: dt.date = Query(..., description="The day whose sleep to re-fetch"),
) -> SingleItemResponse[HealthRefreshSchema]:
    """Fill a day from the store as it is now, then start a new Fitbit sync without waiting for it to finish.

    The sync covers today and yesterday, so an older day is only filled.
    """
    if not is_health_user(current_user.email):
        return create_response(
            HealthRefreshSchema(
                enabled=False, available=False, fields_filled=0, sync_started=False, sync_error=None, previous_success_at=None
            )
        )
    reader = HealthReader()
    # Filled before the sync starts, so the first change a later fill finds comes from the new sync.
    result = await HealthFillService(session=session, reader=reader).fill(
        user_id=current_user.id, start=date, end=date, dry_run=False
    )
    previous = await reader.sync_health() if result.available else None
    sync_started = False
    sync_error: str | None = None
    covered = date >= dt.datetime.now(_TZ).date() - dt.timedelta(days=1)
    if result.available and covered and HEALTH_SYNC_JOB:
        try:
            await run_in_threadpool(start_sync, job=HEALTH_SYNC_JOB)
            sync_started = True
        except SyncStartError as err:
            sync_error = str(err)
    return create_response(
        HealthRefreshSchema(
            enabled=True,
            available=result.available,
            fields_filled=result.fields_filled,
            sync_started=sync_started,
            sync_error=sync_error,
            previous_success_at=None if previous is None else previous.last_success_at,
        )
    )
