"""Fill empty sleep fields from Fitbit for the health data user, for a scheduled job or a one-off history fill.

Usage: python -m api.jobs.health_fill [--lookback-days 3 | --start YYYY-MM-DD [--end YYYY-MM-DD]] [--dry-run]
Exit codes: 0 filled (or nothing to fill), 1 bad config or arguments, 2 the health store could not be read.
"""

import argparse
import asyncio
import datetime as dt
import sys
from zoneinfo import ZoneInfo

from sqlalchemy import func, select

from api import HEALTH_DATA_USER_EMAIL, HEALTH_DATABASE_URL
from api.db.database import sessionmanager
from api.db.models.core.users import UsersModel
from api.services.health.fill import HealthFillService
from api.services.health.reader import HealthReader
from api.utils.logger import log

# The health store's civil dates are Europe/London days.
_TZ = ZoneInfo("Europe/London")
# Keeps one transaction (and one health-store read) small during a history fill.
_CHUNK_DAYS = 92


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fill empty sleep fields from Fitbit")
    parser.add_argument("--lookback-days", type=int, default=3, help="days back from today, today included")
    parser.add_argument("--start", type=dt.date.fromisoformat, help="first day; overrides --lookback-days")
    parser.add_argument("--end", type=dt.date.fromisoformat, help="last day (default today)")
    parser.add_argument("--dry-run", action="store_true", help="report what would be filled, write nothing")
    return parser.parse_args(argv)


async def _run(args: argparse.Namespace) -> int:
    if not HEALTH_DATABASE_URL or not HEALTH_DATA_USER_EMAIL:
        log.error("HEALTH_DATABASE_URL and HEALTH_DATA_USER_EMAIL must both be set")
        return 1
    today = dt.datetime.now(_TZ).date()
    end = args.end or today
    start = args.start or end - dt.timedelta(days=args.lookback_days - 1)
    if start > end:
        log.error(f"start {start} is after end {end}")
        return 1

    async with sessionmanager.session() as session:
        user = (await session.execute(select(UsersModel).where(func.lower(UsersModel.email) == HEALTH_DATA_USER_EMAIL))).scalar_one_or_none()
    if user is None:
        log.error("No journal user matches HEALTH_DATA_USER_EMAIL")
        return 1

    reader = HealthReader()
    days_filled = 0
    fields_filled = 0
    chunk_start = start
    while chunk_start <= end:
        chunk_end = min(end, chunk_start + dt.timedelta(days=_CHUNK_DAYS - 1))
        async with sessionmanager.session() as session:
            result = await HealthFillService(session=session, reader=reader).fill(
                user_id=user.id, start=chunk_start, end=chunk_end, dry_run=args.dry_run
            )
        if not result.available:
            log.error(f"Health store could not be read for {chunk_start} to {chunk_end}")
            return 2
        days_filled += len(result.filled_dates)
        fields_filled += result.fields_filled
        chunk_start = chunk_end + dt.timedelta(days=1)

    verb = "Would fill" if args.dry_run else "Filled"
    log.info(f"{verb} {fields_filled} fields on {days_filled} days, {start} to {end}")
    return 0


def main() -> None:
    sys.exit(asyncio.run(_run(_parse_args(sys.argv[1:]))))


if __name__ == "__main__":
    main()
