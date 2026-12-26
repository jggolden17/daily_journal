"""When each notification rule is due, and what it says. Pure: no database or network."""

import datetime as dt
from dataclasses import dataclass
from typing import Any, Mapping
from zoneinfo import ZoneInfo

from api.api_schemas.notifications.notifications import (
    SUNDAY,
    MetricsRule,
    MonthlyReflectionRule,
    NotificationRules,
    RuleName,
    WeeklyReflectionRule,
)

# Journal days are Europe/London days, as for the health fill.
TZ = ZoneInfo("Europe/London")
# A slot still fires this long after its time, so a missed or slow scheduler run catches up.
CATCH_UP = dt.timedelta(hours=2)
SATURDAY = 5
# The evening rule counts writing from this time on as reflecting on the day.
AFTERNOON_START = dt.time(12, 0)

FIELD_LABELS: Mapping[str, str] = {
    "sleep_quality": "sleep quality",
    "asleep_by": "time asleep",
    "awoke_at": "wake time",
    "out_of_bed_at": "time out of bed",
    "overall_mood": "mood",
    "mood_volatility": "mood volatility",
    "physical_activity": "activity",
    "paid_productivity": "paid productivity",
    "personal_productivity": "personal productivity",
}


@dataclass(frozen=True, slots=True)
class DueSlot:
    rule: RuleName
    # local date and time the rule was due, e.g. "2026-12-20T12:00"
    slot: str


@dataclass(frozen=True, slots=True)
class Message:
    rule: str
    title: str
    body: str
    # app-relative link, e.g. "/day/2026-12-20?checkin=morning"
    path: str


@dataclass(frozen=True, slots=True)
class Period:
    start: dt.date
    end: dt.date


def _applies_on(rule_name: RuleName, rules: NotificationRules, day: dt.date) -> bool:
    if rule_name == "metrics":
        return day.weekday() in rules.metrics.days
    if rule_name == "writing":
        return day.weekday() in rules.writing.days
    if rule_name == "evening":
        return day.weekday() in rules.evening.days
    if rule_name == "weekly_reflection":
        return day.weekday() == rules.weekly_reflection.weekday
    if rule_name == "problems":
        return True
    # the first such weekday after a month ends falls on the 1st to the 7th
    return day.weekday() == rules.monthly_reflection.weekday and day.day <= 7


def due_slots(rules: NotificationRules, now: dt.datetime) -> list[DueSlot]:
    """Slots whose time has passed today, within the catch-up window, for enabled rules with a channel.

    `now` must be timezone-aware; it is read in Europe/London.
    """
    local_now = now.astimezone(TZ)
    today = local_now.date()
    due: list[DueSlot] = []
    rule_names: tuple[RuleName, ...] = (
        "metrics", "writing", "evening", "weekly_reflection", "monthly_reflection", "problems"
    )
    for name in rule_names:
        rule = getattr(rules, name)
        if not rule.enabled or not rule.channels or not _applies_on(name, rules, today):
            continue
        for time in rule.times:
            hour, minute = (int(part) for part in time.split(":"))
            slot_at = dt.datetime.combine(today, dt.time(hour, minute), tzinfo=TZ)
            if slot_at <= local_now < slot_at + CATCH_UP:
                due.append(DueSlot(rule=name, slot=f"{today.isoformat()}T{time}"))
    return due


def _is_weekend(day: dt.date) -> bool:
    return day.weekday() >= SATURDAY


def _labels(fields: list[str]) -> str:
    return ", ".join(FIELD_LABELS[field] for field in fields)


def _short_date(day: dt.date) -> str:
    return f"{day:%a} {day.day} {day:%b}"


def missing_fields(
    rule: MetricsRule,
    today_values: Mapping[str, Any] | None,
    yesterday_values: Mapping[str, Any] | None,
    today: dt.date,
) -> tuple[list[str], list[str]]:
    """Today's morning fields and yesterday's day ratings that are still empty."""
    today_values = today_values or {}
    yesterday_values = yesterday_values or {}
    yesterday = today - dt.timedelta(days=1)
    morning = [field for field in rule.morning_fields if today_values.get(field) is None]
    previous = [
        field
        for field in rule.previous_day_fields
        if yesterday_values.get(field) is None
        and not (field == "paid_productivity" and rule.skip_paid_at_weekends and _is_weekend(yesterday))
    ]
    return morning, previous


def metrics_message(
    rule: MetricsRule,
    today_values: Mapping[str, Any] | None,
    yesterday_values: Mapping[str, Any] | None,
    today: dt.date,
) -> Message | None:
    """The metrics reminder, or None when nothing the rule watches is missing."""
    morning, previous = missing_fields(
        rule=rule, today_values=today_values, yesterday_values=yesterday_values, today=today
    )
    if not morning and not previous:
        return None
    parts = []
    if morning:
        parts.append(f"Today: {_labels(morning)}.")
    if previous:
        parts.append(f"Yesterday ({_short_date(today - dt.timedelta(days=1))}): {_labels(previous)}.")
    return Message(
        rule="metrics",
        title="Metrics to fill in",
        body=" ".join(parts),
        path=f"/day/{today.isoformat()}?checkin=morning",
    )


def writing_message(written_today: bool, today: dt.date) -> Message | None:
    """The writing reminder, or None when something is written today."""
    if written_today:
        return None
    return Message(
        rule="writing",
        title="Nothing written today",
        body="A line or two is enough.",
        path=f"/day/{today.isoformat()}",
    )


def afternoon_start(today: dt.date) -> dt.datetime:
    """Noon in London on `today`."""
    return dt.datetime.combine(today, AFTERNOON_START, tzinfo=TZ)


def evening_message(written_since_noon: bool, today: dt.date) -> Message | None:
    """The reminder to reflect on the day, or None when something is written since noon."""
    if written_since_noon:
        return None
    return Message(
        rule="evening",
        title="Reflect on the day",
        body="Nothing written since noon. How did today go?",
        path=f"/day/{today.isoformat()}?checkin=evening",
    )


def weekly_period(rule: WeeklyReflectionRule, today: dt.date) -> Period:
    """The week (Mon-Sun) the weekly rule checks on `today`: this week on a Sunday, otherwise the last full one."""
    if rule.weekday == SUNDAY:
        end = today + dt.timedelta(days=SUNDAY - today.weekday())
    else:
        end = today - dt.timedelta(days=today.weekday() + 1)
    return Period(start=end - dt.timedelta(days=6), end=end)


def monthly_period(rule: MonthlyReflectionRule, today: dt.date) -> Period:
    """The month the monthly rule checks on `today`: the one that last ended."""
    end = today.replace(day=1) - dt.timedelta(days=1)
    return Period(start=end.replace(day=1), end=end)


def _reflection_path(kind: str, period: Period) -> str:
    return f"/reflections/view?type={kind}&start={period.start.isoformat()}&end={period.end.isoformat()}"


def weekly_message(period: Period, written: bool) -> Message | None:
    """The weekly reflection reminder, or None when it is written."""
    if written:
        return None
    return Message(
        rule="weekly_reflection",
        title="Weekly reflection",
        body=f"The reflection for {_short_date(period.start)} to {_short_date(period.end)} isn't written yet.",
        path=_reflection_path(kind="weekly", period=period),
    )


def monthly_message(period: Period, written: bool) -> Message | None:
    """The monthly reflection reminder, or None when it is written."""
    if written:
        return None
    return Message(
        rule="monthly_reflection",
        title="Monthly reflection",
        body=f"The reflection for {period.start:%B %Y} isn't written yet.",
        path=_reflection_path(kind="monthly", period=period),
    )


# Backup states that need no alert: all is well, or backups are not set up here (local dev).
_QUIET_BACKUP_STATES = {"ok", "not_configured"}


def backup_problem(state: str, message: str) -> str | None:
    """A line about the backups if their state needs attention."""
    return None if state in _QUIET_BACKUP_STATES else f"Backups ({state}): {message}"


def fitbit_problem(reachable: bool, is_stale: bool, last_success_at: dt.datetime | None) -> str | None:
    """A line about the Fitbit sync if the health store is unreachable or its sync is stale."""
    if not reachable:
        return "Fitbit sync: the health data store can't be reached."
    if not is_stale:
        return None
    if last_success_at is None:
        return "Fitbit sync: no successful sync recorded."
    last = last_success_at.astimezone(TZ)
    return f"Fitbit sync: no successful sync since {_short_date(last.date())} {last:%H:%M}."


def problems_message(problems: list[str]) -> Message | None:
    """The problems alert, or None when nothing is wrong."""
    if not problems:
        return None
    return Message(
        rule="problems",
        title="Something needs attention",
        body="\n".join(problems),
        path="/settings/backups",
    )


def combine(messages: list[Message]) -> Message:
    """One notification for several reminders due at once; a single message is returned as is."""
    if len(messages) == 1:
        return messages[0]
    return Message(
        rule="combined",
        title=f"{len(messages)} journal reminders",
        body="\n".join(f"{message.title}: {message.body}" for message in messages),
        path=messages[0].path,
    )


@dataclass(frozen=True, slots=True)
class Reminder:
    slot: DueSlot
    message: Message


def group_by_channel(
    reminders: list[Reminder],
    rules: NotificationRules,
    already_sent: set[tuple[str, str, str]],
) -> dict[str, list[Reminder]]:
    """Reminders to send per channel, leaving out any already sent there.

    `already_sent` holds (rule, slot, channel) for every successful send.
    """
    by_channel: dict[str, list[Reminder]] = {}
    for reminder in reminders:
        rule = getattr(rules, reminder.slot.rule)
        for channel in rule.channels:
            if (reminder.slot.rule, reminder.slot.slot, channel) in already_sent:
                continue
            by_channel.setdefault(channel, []).append(reminder)
    return by_channel
