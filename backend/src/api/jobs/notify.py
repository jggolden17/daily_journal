"""Send the notification reminders that are due, for every user with notification settings.

Runs every 15 minutes from Cloud Scheduler; each rule's slot fires on the first run after its time and is
retried for two hours if a channel fails.

Usage: python -m api.jobs.notify [--now 2026-12-20T12:05] [--dry-run]
       python -m api.jobs.notify --generate-vapid-key   (prints a new private key for VAPID_PRIVATE_KEY)
Exit codes: 0 nothing failed, 1 bad arguments, 3 at least one send failed (retried by later runs).
"""

import argparse
import asyncio
import datetime as dt
import sys

from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat
from py_vapid import Vapid
from py_vapid.utils import b64urlencode

from api.db.database import sessionmanager
from api.db.data_managers.notifications.notifications import NotificationsDataManager
from api.services.notifications.rules import TZ
from api.services.notifications.service import ChannelConfig, NotificationsService
from api.utils.logger import log


def _parse_now(value: str) -> dt.datetime:
    parsed = dt.datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=TZ)


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Send due notification reminders")
    parser.add_argument("--now", type=_parse_now, help="pretend it is this local time (Europe/London unless given)")
    parser.add_argument("--dry-run", action="store_true", help="report what would be sent, send and record nothing")
    parser.add_argument("--generate-vapid-key", action="store_true", help="print a new VAPID private key and exit")
    return parser.parse_args(argv)


async def _run(args: argparse.Namespace) -> int:
    now = args.now or dt.datetime.now(dt.timezone.utc)
    config = ChannelConfig.from_env()
    if config.vapid_error:
        log.error(config.vapid_error)

    async with sessionmanager.session() as session:
        user_ids = await NotificationsDataManager(session).user_ids_with_settings()

    failures = 0
    for user_id in user_ids:
        # one transaction per user, so one user's failure never loses another's log rows
        async with sessionmanager.session() as session:
            outcome = await NotificationsService(session=session, config=config).run_due(
                user_id=user_id, now=now, dry_run=args.dry_run
            )
        if outcome.due:
            log.info(
                f"User {user_id}: due {[s.rule for s in outcome.due]}, sent {outcome.sent}, failed {outcome.failed}"
            )
        failures += len(outcome.failed)

    local = now.astimezone(TZ)
    log.info(f"Notification run at {local:%Y-%m-%d %H:%M %Z} for {len(user_ids)} user(s): {failures} failed send(s)")
    return 3 if failures else 0


def _generate_vapid_key() -> str:
    vapid = Vapid()
    vapid.generate_keys()
    der = vapid.private_key.private_bytes(
        encoding=Encoding.DER, format=PrivateFormat.PKCS8, encryption_algorithm=NoEncryption()
    )
    return b64urlencode(der)


def main() -> None:
    args = _parse_args(sys.argv[1:])
    if args.generate_vapid_key:
        # stdout only, so it can be piped straight into Secret Manager
        sys.stdout.write(_generate_vapid_key())
        sys.exit(0)
    sys.exit(asyncio.run(_run(args)))


if __name__ == "__main__":
    main()
