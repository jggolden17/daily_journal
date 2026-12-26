"""Record the time zone the health data user was in over a run of days, such as a past trip.

Usage: python -m api.jobs.set_timezone --start YYYY-MM-DD --end YYYY-MM-DD --timezone Europe/Madrid [--dry-run]
Only days that already have metrics are changed. No sleep time moves: a zone sets how times are shown, and which
sleeps count as naps the next time `api.jobs.health_fill` runs over those days.
Exit codes: 0 set (or nothing to set), 1 bad config or arguments.
"""

import argparse
import asyncio
import datetime as dt
import sys
from zoneinfo import ZoneInfo, available_timezones

from sqlalchemy import func, select

from api import HEALTH_DATA_USER_EMAIL
from api.db.database import sessionmanager
from api.db.models.core.users import UsersModel
from api.db.models.journal.metrics import MetricsModel
from api.db.models.journal.threads import ThreadsModel
from api.services.health.nights import HOME_ZONE
from api.utils.logger import log


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Set the time zone of past days")
    parser.add_argument("--start", type=dt.date.fromisoformat, required=True, help="first day (the day woken up on)")
    parser.add_argument("--end", type=dt.date.fromisoformat, required=True, help="last day")
    parser.add_argument("--timezone", required=True, help=f"IANA name; {HOME_ZONE.key} clears it")
    parser.add_argument("--dry-run", action="store_true", help="report the days, write nothing")
    return parser.parse_args(argv)


async def _run(args: argparse.Namespace) -> int:
    if not HEALTH_DATA_USER_EMAIL:
        log.error("HEALTH_DATA_USER_EMAIL must be set")
        return 1
    if args.timezone not in available_timezones():
        log.error(f"Unknown time zone {args.timezone}")
        return 1
    if args.start > args.end:
        log.error(f"start {args.start} is after end {args.end}")
        return 1

    zone = None if ZoneInfo(args.timezone) == HOME_ZONE else args.timezone
    async with sessionmanager.session() as session:
        rows = await session.execute(
            select(ThreadsModel.date, MetricsModel)
            .join(MetricsModel, MetricsModel.thread_id == ThreadsModel.id)
            .join(UsersModel, UsersModel.id == ThreadsModel.user_id)
            .where(func.lower(UsersModel.email) == HEALTH_DATA_USER_EMAIL, ThreadsModel.date.between(args.start, args.end))
            .order_by(ThreadsModel.date)
        )
        changed = [(date, metrics) for date, metrics in rows.all() if metrics.timezone != zone]
        if not args.dry_run:
            for _, metrics in changed:
                metrics.timezone = zone
            await session.commit()

    verb = "Would set" if args.dry_run else "Set"
    log.info(f"{verb} {args.timezone} on {len(changed)} days: {', '.join(str(date) for date, _ in changed)}")
    return 0


def main() -> None:
    sys.exit(asyncio.run(_run(_parse_args(sys.argv[1:]))))


if __name__ == "__main__":
    main()
