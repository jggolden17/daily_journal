import datetime as dt
import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Channel = Literal["webpush", "telegram"]
# Fields asked in the morning check-in (sleep belongs to the day you wake up).
MorningField = Literal["sleep_quality", "asleep_by", "awoke_at", "out_of_bed_at"]
# Ratings that describe a whole day (frontend utils/dayStatus.ts DAY_RATINGS).
DayRating = Literal["overall_mood", "mood_volatility", "physical_activity", "paid_productivity", "personal_productivity"]
# Local time of day, 24-hour "HH:MM".
SlotTime = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
# Monday is 0, as in Python's date.weekday().
Weekday = Annotated[int, Field(ge=0, le=6)]

ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
SUNDAY = 6


class _RuleBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool = True
    times: list[SlotTime] = Field(min_length=1, max_length=6)
    channels: list[Channel] = Field(default_factory=lambda: ["webpush", "telegram"])

    @field_validator("times")
    @classmethod
    def _sorted_unique_times(cls, times: list[str]) -> list[str]:
        return sorted(set(times))

    @field_validator("channels")
    @classmethod
    def _unique_channels(cls, channels: list[str]) -> list[str]:
        return list(dict.fromkeys(channels))


class MetricsRule(_RuleBase):
    """Today's morning fields, and yesterday's day ratings, still empty."""

    times: list[SlotTime] = Field(default_factory=lambda: ["12:00"], min_length=1, max_length=6)
    days: list[Weekday] = Field(default_factory=lambda: list(ALL_DAYS))
    morning_fields: list[MorningField] = Field(default_factory=lambda: ["sleep_quality", "asleep_by", "awoke_at"])
    previous_day_fields: list[DayRating] = Field(
        default_factory=lambda: [
            "overall_mood",
            "mood_volatility",
            "physical_activity",
            "paid_productivity",
            "personal_productivity",
        ]
    )
    skip_paid_at_weekends: bool = True


class WritingRule(_RuleBase):
    """Nothing written today."""

    times: list[SlotTime] = Field(default_factory=lambda: ["16:00"], min_length=1, max_length=6)
    days: list[Weekday] = Field(default_factory=lambda: list(ALL_DAYS))


class EveningRule(_RuleBase):
    """No entry started on today's page since noon; a morning note doesn't count, even if edited later."""

    times: list[SlotTime] = Field(default_factory=lambda: ["21:00"], min_length=1, max_length=6)
    days: list[Weekday] = Field(default_factory=lambda: list(ALL_DAYS))


class WeeklyReflectionRule(_RuleBase):
    """On `weekday`, the week's reflection not written: this week on a Sunday, otherwise the last full week."""

    times: list[SlotTime] = Field(default_factory=lambda: ["16:00"], min_length=1, max_length=6)
    weekday: Weekday = SUNDAY


class MonthlyReflectionRule(_RuleBase):
    """On the first `weekday` after a month ends, that month's reflection not written."""

    times: list[SlotTime] = Field(default_factory=lambda: ["16:00"], min_length=1, max_length=6)
    weekday: Weekday = SUNDAY


class ProblemsRule(_RuleBase):
    """Something behind the scenes is broken: a backup, or the Fitbit sync. Silent while all is well."""

    times: list[SlotTime] = Field(default_factory=lambda: ["09:00"], min_length=1, max_length=6)
    check_backups: bool = True
    # owner only: the Fitbit data belongs to HEALTH_DATA_USER_EMAIL
    check_fitbit_sync: bool = True


class NotificationRules(BaseModel):
    """Every rule, each with its own times, days and channels."""

    model_config = ConfigDict(extra="forbid")

    metrics: MetricsRule = Field(default_factory=MetricsRule)
    writing: WritingRule = Field(default_factory=WritingRule)
    evening: EveningRule = Field(default_factory=EveningRule)
    weekly_reflection: WeeklyReflectionRule = Field(default_factory=WeeklyReflectionRule)
    monthly_reflection: MonthlyReflectionRule = Field(default_factory=MonthlyReflectionRule)
    problems: ProblemsRule = Field(default_factory=ProblemsRule)


RuleName = Literal["metrics", "writing", "evening", "weekly_reflection", "monthly_reflection", "problems"]


class ChannelStatus(BaseModel):
    """Whether a channel can send, and why not."""

    configured: bool
    detail: str | None = None


class NotificationSettingsSchema(BaseModel):
    """The user's notification settings, plus what the server can send."""

    rules: NotificationRules
    # the chat saved in the app; None means the server's default (owner only) or no chat
    telegram_chat_id: str | None
    telegram_uses_default_chat: bool
    telegram: ChannelStatus
    webpush: ChannelStatus
    # applicationServerKey for PushManager.subscribe (base64url), or None while Web Push is off
    webpush_public_key: str | None
    push_subscription_count: int
    timezone: str


class NotificationSettingsUpdateSchema(BaseModel):
    """Replace the rules and the Telegram chat."""

    model_config = ConfigDict(extra="forbid")

    rules: NotificationRules
    telegram_chat_id: Annotated[str, StringConstraints(strip_whitespace=True, max_length=64)] | None = None

    @field_validator("telegram_chat_id")
    @classmethod
    def _empty_is_none(cls, chat_id: str | None) -> str | None:
        return chat_id or None


class PushSubscriptionKeys(BaseModel):
    p256dh: Annotated[str, StringConstraints(min_length=1, max_length=256)]
    auth: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class PushSubscriptionCreateSchema(BaseModel):
    """A browser's PushSubscription.toJSON(), as sent by the app."""

    endpoint: Annotated[str, StringConstraints(pattern=r"^https://", max_length=2048)]
    keys: PushSubscriptionKeys
    # sent by browsers; unused
    expirationTime: float | None = None


class PushUnsubscribeSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint: Annotated[str, StringConstraints(max_length=2048)]


class TestSendSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    channel: Channel


class SendResultSchema(BaseModel):
    channel: Channel
    sent: bool
    detail: str | None


class TelegramChatSchema(BaseModel):
    """A chat that recently messaged the bot."""

    chat_id: str
    name: str
    last_message: str | None
    last_message_at: dt.datetime | None


class NotificationLogSchema(BaseModel):
    id: uuid.UUID
    rule: str
    slot: str
    channel: Channel
    status: Literal["sent", "failed"]
    title: str
    detail: str | None
    created_at: dt.datetime
