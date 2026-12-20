import datetime as dt
import uuid

from sqlalchemy import DateTime, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from api.db.models.base import Base, TimestampMixin

NOTIFICATION_CHANNELS = ("webpush", "telegram")


class NotificationSettingsModel(Base, TimestampMixin):
    __tablename__ = "settings"
    __table_args__ = {"schema": "notifications"}

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    # validated by api_schemas.notifications.NotificationRules; missing keys take their defaults
    rules: Mapped[dict] = mapped_column(JSONB, nullable=False)
    telegram_chat_id: Mapped[str | None] = mapped_column(String, nullable=True)


class PushSubscriptionsModel(Base, TimestampMixin):
    __tablename__ = "push_subscriptions"
    __table_args__ = {"schema": "notifications"}

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    endpoint: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    p256dh: Mapped[str] = mapped_column(String, nullable=False)
    auth: Mapped[str] = mapped_column(String, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(String, nullable=True)
    last_success_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_failure_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String, nullable=True)


class NotificationLogModel(Base, TimestampMixin):
    __tablename__ = "log"
    __table_args__ = (
        Index("ix_notifications_log_user_rule_slot", "user_id", "rule", "slot"),
        {"schema": "notifications"},
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("core.users.id", name="core_user_fk", ondelete="CASCADE"),
        nullable=False,
    )
    # rule name ("metrics", "writing", ...) or "test"
    rule: Mapped[str] = mapped_column(String, nullable=False)
    # the local date and time the rule was due, e.g. "2026-12-20T12:00"; one successful send per channel
    slot: Mapped[str] = mapped_column(String, nullable=False)
    channel: Mapped[str] = mapped_column(String, nullable=False)
    # "sent" or "failed"
    status: Mapped[str] = mapped_column(String, nullable=False)
    title: Mapped[str] = mapped_column(String, nullable=False)
    detail: Mapped[str | None] = mapped_column(String, nullable=True)
