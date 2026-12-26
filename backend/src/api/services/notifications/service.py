import asyncio
import datetime as dt
import os
import uuid
from dataclasses import dataclass
from typing import Protocol

from py_vapid import Vapid
from sqlalchemy.ext.asyncio import AsyncSession

from api import APP_BASE_URL, HEALTH_DATA_USER_EMAIL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, VAPID_PRIVATE_KEY
from api.api_schemas.notifications.notifications import (
    Channel,
    ChannelStatus,
    NotificationLogSchema,
    NotificationRules,
    NotificationSettingsSchema,
    NotificationSettingsUpdateSchema,
    PushSubscriptionCreateSchema,
    SendResultSchema,
    TelegramChatSchema,
)
from api.db.base_data_manager import DataValidationError, SessionMixin
from api.db.data_managers.notifications.notifications import NotificationsDataManager
from api.db.models.notifications.notifications import NotificationLogModel
from api.services.base_service import get_utc_now
from api.services.health.reader import HealthReader
from api.services.notifications import channels as senders
from api.services.ops.backups import GcsBackupStatusSource, get_backup_status
from api.services.notifications.rules import (
    TZ,
    DueSlot,
    Message,
    Reminder,
    afternoon_start,
    backup_problem,
    combine,
    due_slots,
    evening_message,
    fitbit_problem,
    group_by_channel,
    metrics_message,
    monthly_message,
    monthly_period,
    problems_message,
    weekly_message,
    weekly_period,
    writing_message,
)
from api.utils.logger import log

_DETAIL_MAX = 500


@dataclass(frozen=True, slots=True)
class ChannelConfig:
    """What the server can send with; empty values switch a channel off."""

    telegram_bot_token: str
    # the owner's chat until they choose one in the app; never used for any other account
    default_telegram_chat_id: str
    owner_email: str
    vapid: Vapid | None
    vapid_error: str | None
    base_url: str

    @classmethod
    def from_env(cls) -> "ChannelConfig":
        """Build from APP_BASE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, HEALTH_DATA_USER_EMAIL and VAPID_PRIVATE_KEY."""
        vapid: Vapid | None = None
        vapid_error: str | None = None
        if VAPID_PRIVATE_KEY:
            try:
                vapid = senders.load_vapid(private_key=VAPID_PRIVATE_KEY)
            except senders.ChannelError as err:
                vapid_error = str(err)
        return cls(
            telegram_bot_token=TELEGRAM_BOT_TOKEN,
            default_telegram_chat_id=TELEGRAM_CHAT_ID,
            owner_email=HEALTH_DATA_USER_EMAIL,
            vapid=vapid,
            vapid_error=vapid_error,
            base_url=APP_BASE_URL,
        )

    @property
    def vapid_subject(self) -> str:
        # push services want a contact: the app's own https origin, so no email address is shared
        return self.base_url if self.base_url.startswith("https://") else "https://localhost"


class ProblemChecks(Protocol):
    """Lookups for the problems rule; each returns a line describing a problem, or None."""

    async def backups(self, now: dt.datetime) -> str | None: ...

    async def fitbit_sync(self) -> str | None: ...


class LiveProblemChecks:
    """Check the real backup bucket and health store."""

    async def backups(self, now: dt.datetime) -> str | None:
        """A line if the latest backup failed, warned, is stale or missing, or the bucket can't be read."""
        bucket = os.environ.get("BACKUP_BUCKET", "")
        source = GcsBackupStatusSource(bucket_name=bucket) if bucket else None
        status = await get_backup_status(source=source, now=now)
        return backup_problem(state=status.state, message=status.message)

    async def fitbit_sync(self) -> str | None:
        """A line if the health store is unreachable or its sync is stale; None when it is not configured."""
        reader = HealthReader()
        if not reader.configured:
            return None
        sync = await reader.sync_health()
        if sync is None:
            return fitbit_problem(reachable=False, is_stale=True, last_success_at=None)
        return fitbit_problem(reachable=True, is_stale=sync.is_stale, last_success_at=sync.last_success_at)


@dataclass(frozen=True, slots=True)
class RunOutcome:
    """What one scheduled run did for one user."""

    due: list[DueSlot]
    sent: list[tuple[str, str]]
    failed: list[tuple[str, str]]


class NotificationsService(SessionMixin):
    """Notification settings, subscriptions, test sends and the scheduled run, for one user at a time."""

    def __init__(self, session: AsyncSession, config: ChannelConfig, checks: ProblemChecks | None = None) -> None:
        super().__init__(session)
        self._data = NotificationsDataManager(session)
        self._config = config
        self._checks: ProblemChecks = checks or LiveProblemChecks()

    # ---- settings -------------------------------------------------------------------------

    async def _rules_and_chat(self, user_id: uuid.UUID) -> tuple[NotificationRules, str | None]:
        """The rules and the chat id saved in the app (None if none is saved)."""
        model = await self._data.get_settings(user_id=user_id)
        if model is None:
            # store defaults on first read so the scheduled run starts checking this user
            rules = NotificationRules()
            await self._data.upsert_settings(user_id=user_id, rules=rules.model_dump(), telegram_chat_id=None)
            return rules, None
        return NotificationRules.model_validate(model.rules), model.telegram_chat_id

    async def _effective_chat(self, user_id: uuid.UUID, saved_chat_id: str | None) -> str | None:
        if saved_chat_id or not self._config.default_telegram_chat_id or not self._config.owner_email:
            return saved_chat_id
        email = await self._data.user_email(user_id=user_id)
        return self._config.default_telegram_chat_id if email == self._config.owner_email else None

    def _telegram_status(self, chat_id: str | None) -> ChannelStatus:
        if not self._config.telegram_bot_token:
            return ChannelStatus(configured=False, detail="No bot token on the server")
        if not chat_id:
            return ChannelStatus(configured=False, detail="Choose your chat below")
        return ChannelStatus(configured=True)

    def _webpush_status(self, subscriptions: int) -> ChannelStatus:
        if self._config.vapid is None:
            return ChannelStatus(configured=False, detail=self._config.vapid_error or "No VAPID key on the server")
        if subscriptions == 0:
            return ChannelStatus(configured=False, detail="No device has notifications turned on")
        return ChannelStatus(configured=True)

    async def get_settings(self, user_id: uuid.UUID) -> NotificationSettingsSchema:
        """The user's rules and Telegram chat, with each channel's state; defaults are stored on first read."""
        rules, saved_chat_id = await self._rules_and_chat(user_id=user_id)
        chat_id = await self._effective_chat(user_id=user_id, saved_chat_id=saved_chat_id)
        subscriptions = await self._data.count_subscriptions(user_id=user_id)
        return NotificationSettingsSchema(
            rules=rules,
            telegram_chat_id=saved_chat_id,
            telegram_uses_default_chat=saved_chat_id is None and chat_id is not None,
            telegram=self._telegram_status(chat_id=chat_id),
            webpush=self._webpush_status(subscriptions=subscriptions),
            webpush_public_key=senders.vapid_public_key(self._config.vapid) if self._config.vapid else None,
            push_subscription_count=subscriptions,
            timezone=str(TZ),
        )

    async def update_settings(
        self, user_id: uuid.UUID, schema: NotificationSettingsUpdateSchema
    ) -> NotificationSettingsSchema:
        """Replace the user's rules and Telegram chat."""
        await self._data.upsert_settings(
            user_id=user_id, rules=schema.rules.model_dump(), telegram_chat_id=schema.telegram_chat_id
        )
        return await self.get_settings(user_id=user_id)

    # ---- push subscriptions ---------------------------------------------------------------

    async def subscribe(self, user_id: uuid.UUID, schema: PushSubscriptionCreateSchema, user_agent: str | None) -> None:
        """Save this browser's push subscription."""
        await self._data.upsert_subscription(
            user_id=user_id,
            endpoint=schema.endpoint,
            p256dh=schema.keys.p256dh,
            auth=schema.keys.auth,
            user_agent=(user_agent or "")[:300] or None,
        )

    async def unsubscribe(self, user_id: uuid.UUID, endpoint: str) -> None:
        """Forget this browser's push subscription; unknown endpoints are ignored."""
        await self._data.delete_subscription(user_id=user_id, endpoint=endpoint)

    # ---- Telegram -------------------------------------------------------------------------

    async def telegram_chats(self) -> list[TelegramChatSchema]:
        """Private chats that messaged the bot recently, to pick the user's own.

        Raises DataValidationError (409) without a bot token, (502) if Telegram fails.
        """
        if not self._config.telegram_bot_token:
            raise DataValidationError("No Telegram bot token on the server", code=409)
        try:
            chats = await asyncio.to_thread(
                senders.recent_telegram_chats, token=self._config.telegram_bot_token
            )
        except senders.ChannelError as err:
            raise DataValidationError(str(err), code=502) from err
        return [
            TelegramChatSchema(
                chat_id=c.chat_id, name=c.name, last_message=c.last_message, last_message_at=c.last_message_at
            )
            for c in chats
        ]

    # ---- sending --------------------------------------------------------------------------

    async def _send(self, user_id: uuid.UUID, channel: Channel, messages: list[Message], chat_id: str | None) -> str:
        """Send on one channel and return a detail line. Raises ChannelError; a channel that is off raises too."""
        if channel == "telegram":
            if not self._config.telegram_bot_token or not chat_id:
                raise senders.ChannelError("Telegram is not set up")
            await asyncio.to_thread(
                senders.send_telegram,
                token=self._config.telegram_bot_token,
                chat_id=chat_id,
                messages=messages,
                base_url=self._config.base_url,
            )
            return "sent to Telegram"

        vapid = self._config.vapid
        if vapid is None:
            raise senders.ChannelError(self._config.vapid_error or "Web Push is not set up")
        subscriptions = await self._data.list_subscriptions(user_id=user_id)
        if not subscriptions:
            raise senders.ChannelError("No device has notifications turned on")
        message = combine(messages)
        delivered = 0
        errors: list[str] = []
        now = get_utc_now()
        for subscription in subscriptions:
            target = senders.PushTarget(endpoint=subscription.endpoint, p256dh=subscription.p256dh, auth=subscription.auth)
            try:
                await asyncio.to_thread(
                    senders.send_webpush,
                    target=target,
                    message=message,
                    vapid=vapid,
                    subject=self._config.vapid_subject,
                )
            except senders.SubscriptionGone as err:
                log.info(f"Removing expired push subscription {subscription.id}: {err}")
                await self._data.delete_subscription_by_id(subscription_id=subscription.id)
                errors.append(str(err))
                continue
            except senders.ChannelError as err:
                subscription.last_failure_at = now
                subscription.last_error = str(err)[:_DETAIL_MAX]
                errors.append(str(err))
                continue
            subscription.last_success_at = now
            subscription.last_error = None
            delivered += 1
        await self.session.flush()
        if delivered == 0:
            raise senders.ChannelError("; ".join(errors) or "No device accepted the push")
        detail = f"pushed to {delivered} of {len(subscriptions)} device(s)"
        return f"{detail}; {'; '.join(errors)}" if errors else detail

    async def _channel_ready(self, user_id: uuid.UUID, channel: str, chat_id: str | None) -> bool:
        if channel == "telegram":
            return self._telegram_status(chat_id=chat_id).configured
        subscriptions = await self._data.count_subscriptions(user_id=user_id)
        return self._webpush_status(subscriptions=subscriptions).configured

    def _log_row(
        self, user_id: uuid.UUID, rule: str, slot: str, channel: str, title: str, error: str | None, detail: str
    ) -> NotificationLogModel:
        return NotificationLogModel(
            user_id=user_id,
            rule=rule,
            slot=slot,
            channel=channel,
            status="failed" if error else "sent",
            title=title,
            detail=(error or detail)[:_DETAIL_MAX],
        )

    async def send_test(self, user_id: uuid.UUID, channel: Channel) -> SendResultSchema:
        """Send a test notification on one channel and log it."""
        _, saved_chat_id = await self._rules_and_chat(user_id=user_id)
        chat_id = await self._effective_chat(user_id=user_id, saved_chat_id=saved_chat_id)
        now_local = get_utc_now().astimezone(TZ)
        message = Message(
            rule="test",
            title="Test notification",
            body=f"Sent {now_local:%H:%M} from the journal's settings.",
            path="/settings/notifications",
        )
        error: str | None = None
        detail = ""
        try:
            detail = await self._send(user_id=user_id, channel=channel, messages=[message], chat_id=chat_id)
        except senders.ChannelError as err:
            error = str(err)
        await self._data.add_log(
            [
                self._log_row(
                    user_id=user_id,
                    rule="test",
                    slot=now_local.strftime("%Y-%m-%dT%H:%M:%S"),
                    channel=channel,
                    title=message.title,
                    error=error,
                    detail=detail,
                )
            ]
        )
        return SendResultSchema(channel=channel, sent=error is None, detail=error or detail)

    async def recent_log(self, user_id: uuid.UUID, limit: int) -> list[NotificationLogSchema]:
        """The user's most recent sends and failures, newest first."""
        rows = await self._data.recent_log(user_id=user_id, limit=limit)
        return [NotificationLogSchema.model_validate(row, from_attributes=True) for row in rows]

    # ---- scheduled run --------------------------------------------------------------------

    async def _problems_message(self, user_id: uuid.UUID, rules: NotificationRules, now: dt.datetime) -> Message | None:
        problems: list[str] = []
        if rules.problems.check_backups:
            line = await self._checks.backups(now=now)
            if line:
                problems.append(line)
        if rules.problems.check_fitbit_sync and self._config.owner_email:
            # the Fitbit data is the owner's, so only the owner hears about its sync
            if await self._data.user_email(user_id=user_id) == self._config.owner_email:
                line = await self._checks.fitbit_sync()
                if line:
                    problems.append(line)
        return problems_message(problems=problems)

    async def _message_for(
        self, user_id: uuid.UUID, slot: DueSlot, rules: NotificationRules, now: dt.datetime
    ) -> Message | None:
        today = now.astimezone(TZ).date()
        if slot.rule == "metrics":
            yesterday = today - dt.timedelta(days=1)
            values = await self._data.metric_values(user_id=user_id, dates=[today, yesterday])
            return metrics_message(
                rule=rules.metrics, today_values=values.get(today), yesterday_values=values.get(yesterday), today=today
            )
        if slot.rule == "writing":
            return writing_message(written_today=await self._data.has_entry(user_id=user_id, date=today), today=today)
        if slot.rule == "evening":
            written = await self._data.has_writing_since(user_id=user_id, date=today, since=afternoon_start(today=today))
            return evening_message(written_since_noon=written, today=today)
        if slot.rule == "problems":
            return await self._problems_message(user_id=user_id, rules=rules, now=now)
        if slot.rule == "weekly_reflection":
            period = weekly_period(rule=rules.weekly_reflection, today=today)
            written = await self._data.has_weekly_reflection(user_id=user_id, start=period.start, end=period.end)
            return weekly_message(period=period, written=written)
        period = monthly_period(rule=rules.monthly_reflection, today=today)
        written = await self._data.has_monthly_reflection(user_id=user_id, start=period.start, end=period.end)
        return monthly_message(period=period, written=written)

    async def run_due(self, user_id: uuid.UUID, now: dt.datetime, dry_run: bool) -> RunOutcome:
        """Send every reminder due for the user at `now` that has not been sent on its channel yet.

        A failed channel is retried by later runs until the slot's catch-up window ends.
        """
        rules, saved_chat_id = await self._rules_and_chat(user_id=user_id)
        slots = due_slots(rules=rules, now=now)
        if not slots:
            return RunOutcome(due=[], sent=[], failed=[])
        chat_id = await self._effective_chat(user_id=user_id, saved_chat_id=saved_chat_id)
        already_sent = await self._data.sent_keys(user_id=user_id, slots=[s.slot for s in slots])
        reminders: list[Reminder] = []
        for slot in slots:
            message = await self._message_for(user_id=user_id, slot=slot, rules=rules, now=now)
            if message is not None:
                reminders.append(Reminder(slot=slot, message=message))

        sent: list[tuple[str, str]] = []
        failed: list[tuple[str, str]] = []
        log_rows: list[NotificationLogModel] = []
        for channel, channel_reminders in group_by_channel(
            reminders=reminders, rules=rules, already_sent=already_sent
        ).items():
            names = ", ".join(r.slot.rule for r in channel_reminders)
            if not await self._channel_ready(user_id=user_id, channel=channel, chat_id=chat_id):
                # not set up (yet): skip quietly rather than log a failure every run
                log.info(f"Skipping {channel} for {names}: not set up")
                continue
            if dry_run:
                log.info(f"Would send on {channel}: {names}")
                continue
            error: str | None = None
            detail = ""
            try:
                detail = await self._send(
                    user_id=user_id,
                    channel=channel,  # type: ignore[arg-type]  # keys come from validated rules
                    messages=[r.message for r in channel_reminders],
                    chat_id=chat_id,
                )
            except senders.ChannelError as err:
                error = str(err)
                log.warning(f"Notification on {channel} failed for {names}: {error}")
            for reminder in channel_reminders:
                (failed if error else sent).append((reminder.slot.rule, channel))
                log_rows.append(
                    self._log_row(
                        user_id=user_id,
                        rule=reminder.slot.rule,
                        slot=reminder.slot.slot,
                        channel=channel,
                        title=reminder.message.title,
                        error=error,
                        detail=detail,
                    )
                )
        if log_rows:
            await self._data.add_log(log_rows)
        return RunOutcome(due=slots, sent=sent, failed=failed)
