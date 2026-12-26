"""
Data manager for notifications, always scoped to one user.
"""

import datetime as dt
import uuid
from typing import Any

from sqlalchemy import delete, exists, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from api.db.base_data_manager import SessionMixin
from api.db.models.core.users import UsersModel
from api.db.models.journal.entries import EntriesModel
from api.db.models.journal.metrics import MetricsModel
from api.db.models.journal.threads import ThreadsModel
from api.db.models.notifications.notifications import (
    NotificationLogModel,
    NotificationSettingsModel,
    PushSubscriptionsModel,
)
from api.db.models.reflections.reflections import MonthlyReflectionsModel, WeeklyReflectionsModel

# Metric columns a rule may watch.
WATCHED_METRIC_COLUMNS = (
    "sleep_quality",
    "asleep_by",
    "awoke_at",
    "out_of_bed_at",
    "overall_mood",
    "mood_volatility",
    "physical_activity",
    "paid_productivity",
    "personal_productivity",
)


class NotificationsDataManager(SessionMixin):
    """Data manager for a user's notification settings, push subscriptions, send log and the facts rules check."""

    # ---- settings -------------------------------------------------------------------------

    async def get_settings(self, user_id: uuid.UUID) -> NotificationSettingsModel | None:
        """Get the user's settings row, or None before they first save or read settings."""
        stmt = select(NotificationSettingsModel).where(NotificationSettingsModel.user_id == user_id)
        return (await self.session.execute(stmt)).scalar_one_or_none()

    async def upsert_settings(
        self, user_id: uuid.UUID, rules: dict[str, Any], telegram_chat_id: str | None
    ) -> NotificationSettingsModel:
        """Create or replace the user's settings row."""
        stmt = (
            pg_insert(NotificationSettingsModel)
            .values(id=uuid.uuid4(), user_id=user_id, rules=rules, telegram_chat_id=telegram_chat_id)
            .on_conflict_do_update(
                index_elements=["user_id"],
                set_={"rules": rules, "telegram_chat_id": telegram_chat_id, "updated_at": func.now()},
            )
            .returning(NotificationSettingsModel)
        )
        model = (await self.session.execute(stmt)).scalar_one()
        await self.session.flush()
        return model

    async def user_email(self, user_id: uuid.UUID) -> str | None:
        """The user's login email, lower-cased."""
        email = (await self.session.execute(select(UsersModel.email).where(UsersModel.id == user_id))).scalar_one_or_none()
        return email.lower() if email else None

    async def user_ids_with_settings(self) -> list[uuid.UUID]:
        """Users who have notification settings, i.e. have opened them at least once."""
        result = await self.session.scalars(select(NotificationSettingsModel.user_id))
        return list(result.all())

    # ---- push subscriptions ---------------------------------------------------------------

    async def list_subscriptions(self, user_id: uuid.UUID) -> list[PushSubscriptionsModel]:
        """List the user's push subscriptions, oldest first."""
        stmt = (
            select(PushSubscriptionsModel)
            .where(PushSubscriptionsModel.user_id == user_id)
            .order_by(PushSubscriptionsModel.created_at)
        )
        return list((await self.session.scalars(stmt)).all())

    async def count_subscriptions(self, user_id: uuid.UUID) -> int:
        """Count the user's push subscriptions."""
        stmt = select(func.count()).select_from(PushSubscriptionsModel).where(PushSubscriptionsModel.user_id == user_id)
        return int((await self.session.execute(stmt)).scalar_one())

    async def upsert_subscription(
        self, user_id: uuid.UUID, endpoint: str, p256dh: str, auth: str, user_agent: str | None
    ) -> None:
        """Save a browser's subscription; an endpoint seen before is taken over by this user with fresh keys."""
        stmt = (
            pg_insert(PushSubscriptionsModel)
            .values(
                id=uuid.uuid4(), user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth, user_agent=user_agent
            )
            .on_conflict_do_update(
                index_elements=["endpoint"],
                set_={
                    "user_id": user_id,
                    "p256dh": p256dh,
                    "auth": auth,
                    "user_agent": user_agent,
                    "last_error": None,
                    "updated_at": func.now(),
                },
            )
        )
        await self.session.execute(stmt)
        await self.session.flush()

    async def delete_subscription(self, user_id: uuid.UUID, endpoint: str) -> bool:
        """Delete one of the user's subscriptions; False if it wasn't theirs or didn't exist."""
        stmt = delete(PushSubscriptionsModel).where(
            PushSubscriptionsModel.user_id == user_id, PushSubscriptionsModel.endpoint == endpoint
        )
        result = await self.session.execute(stmt)
        await self.session.flush()
        return bool(result.rowcount)  # type: ignore[attr-defined]

    async def delete_subscription_by_id(self, subscription_id: uuid.UUID) -> None:
        """Delete a subscription the push service says is gone."""
        await self.session.execute(delete(PushSubscriptionsModel).where(PushSubscriptionsModel.id == subscription_id))
        await self.session.flush()

    # ---- send log -------------------------------------------------------------------------

    async def sent_keys(self, user_id: uuid.UUID, slots: list[str]) -> set[tuple[str, str, str]]:
        """(rule, slot, channel) for every successful send in the given slots."""
        if not slots:
            return set()
        stmt = select(NotificationLogModel.rule, NotificationLogModel.slot, NotificationLogModel.channel).where(
            NotificationLogModel.user_id == user_id,
            NotificationLogModel.slot.in_(slots),
            NotificationLogModel.status == "sent",
        )
        return {(rule, slot, channel) for rule, slot, channel in (await self.session.execute(stmt)).all()}

    async def add_log(self, rows: list[NotificationLogModel]) -> None:
        """Record sends and failures."""
        self.session.add_all(rows)
        await self.session.flush()

    async def recent_log(self, user_id: uuid.UUID, limit: int) -> list[NotificationLogModel]:
        """The user's most recent sends and failures, newest first."""
        stmt = (
            select(NotificationLogModel)
            .where(NotificationLogModel.user_id == user_id)
            .order_by(NotificationLogModel.created_at.desc(), NotificationLogModel.id)
            .limit(limit)
        )
        return list((await self.session.scalars(stmt)).all())

    # ---- facts the rules check ------------------------------------------------------------

    async def metric_values(self, user_id: uuid.UUID, dates: list[dt.date]) -> dict[dt.date, dict[str, Any]]:
        """Watched metric values per date; a date with no metrics row is left out."""
        columns = [getattr(MetricsModel, name) for name in WATCHED_METRIC_COLUMNS]
        stmt = (
            select(ThreadsModel.date, *columns)
            .join(MetricsModel, MetricsModel.thread_id == ThreadsModel.id)
            .where(ThreadsModel.user_id == user_id, ThreadsModel.date.in_(dates))
        )
        return {
            row.date: {name: getattr(row, name) for name in WATCHED_METRIC_COLUMNS}
            for row in (await self.session.execute(stmt)).all()
        }

    async def has_entry(self, user_id: uuid.UUID, date: dt.date) -> bool:
        """Whether any entry exists on the date (the calendar's "written")."""
        stmt = select(
            exists()
            .where(EntriesModel.thread_id == ThreadsModel.id)
            .where(ThreadsModel.user_id == user_id, ThreadsModel.date == date)
        )
        return bool((await self.session.execute(stmt)).scalar_one())

    async def has_writing_since(self, user_id: uuid.UUID, date: dt.date, since: dt.datetime) -> bool:
        """Whether an entry on the date was started at or after `since`; later edits to an earlier one don't count."""
        stmt = select(
            exists()
            .where(EntriesModel.thread_id == ThreadsModel.id)
            .where(ThreadsModel.user_id == user_id, ThreadsModel.date == date)
            .where(EntriesModel.written_at >= since)
        )
        return bool((await self.session.execute(stmt)).scalar_one())

    async def has_weekly_reflection(self, user_id: uuid.UUID, start: dt.date, end: dt.date) -> bool:
        """Whether the weekly reflection for exactly this period exists."""
        stmt = select(
            exists().where(
                WeeklyReflectionsModel.user_id == user_id,
                WeeklyReflectionsModel.start_date == start,
                WeeklyReflectionsModel.end_date == end,
            )
        )
        return bool((await self.session.execute(stmt)).scalar_one())

    async def has_monthly_reflection(self, user_id: uuid.UUID, start: dt.date, end: dt.date) -> bool:
        """Whether the monthly reflection for exactly this period exists."""
        stmt = select(
            exists().where(
                MonthlyReflectionsModel.user_id == user_id,
                MonthlyReflectionsModel.start_date == start,
                MonthlyReflectionsModel.end_date == end,
            )
        )
        return bool((await self.session.execute(stmt)).scalar_one())
