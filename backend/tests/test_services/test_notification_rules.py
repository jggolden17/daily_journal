"""Notification rules (N1/N2): when each is due, what it says, and which channels still need it."""

import datetime as dt

import pytest
from pydantic import ValidationError
from py_vapid import Vapid
from pywebpush import WebPushException

from api.api_schemas.notifications.notifications import NotificationRules
from api.services.notifications import channels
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

# Sunday 20 Dec 2026 (GMT); Sunday 3 Jan 2027 is the first Sunday after December ends.
SUNDAY = dt.date(2026, 12, 20)
FIRST_SUNDAY_OF_JANUARY = dt.date(2027, 1, 3)


def _at(day: dt.date, hour: int, minute: int = 0) -> dt.datetime:
    return dt.datetime.combine(day, dt.time(hour, minute), tzinfo=TZ)


def _rules(**overrides: dict) -> NotificationRules:
    return NotificationRules.model_validate(overrides)


def test_defaults_match_the_agreed_rules():
    rules = NotificationRules()
    assert rules.metrics.times == ["12:00"]
    assert rules.writing.times == ["16:00"]
    assert rules.evening.enabled and rules.evening.times == ["21:00"]
    assert rules.weekly_reflection.times == ["16:00"] and rules.weekly_reflection.weekday == 6
    assert rules.monthly_reflection.times == ["16:00"] and rules.monthly_reflection.weekday == 6
    assert rules.metrics.channels == ["webpush", "telegram"]


def test_rules_reject_bad_times_and_unknown_keys():
    with pytest.raises(ValidationError):
        _rules(metrics={"times": ["25:00"]})
    with pytest.raises(ValidationError):
        _rules(metrics={"times": []})
    with pytest.raises(ValidationError):
        _rules(sometimes={})


def test_times_are_sorted_and_deduplicated():
    assert _rules(writing={"times": ["20:00", "16:00", "16:00"]}).writing.times == ["16:00", "20:00"]


def test_nothing_is_due_before_the_first_slot():
    assert due_slots(rules=NotificationRules(), now=_at(SUNDAY, 11, 59)) == []


def test_slot_fires_from_its_time_until_the_catch_up_window_ends():
    rules = NotificationRules()
    assert due_slots(rules=rules, now=_at(dt.date(2026, 12, 21), 12, 0)) == [
        DueSlot(rule="metrics", slot="2026-12-21T12:00")
    ]
    assert due_slots(rules=rules, now=_at(dt.date(2026, 12, 21), 13, 59))[0].rule == "metrics"
    assert due_slots(rules=rules, now=_at(dt.date(2026, 12, 21), 14, 0)) == []


def test_sunday_afternoon_has_writing_and_weekly_but_not_monthly_mid_month():
    names = [s.rule for s in due_slots(rules=NotificationRules(), now=_at(SUNDAY, 16, 5))]
    assert names == ["writing", "weekly_reflection"]


def test_first_sunday_of_a_month_adds_the_monthly_reminder():
    names = [s.rule for s in due_slots(rules=NotificationRules(), now=_at(FIRST_SUNDAY_OF_JANUARY, 16, 5))]
    assert names == ["writing", "weekly_reflection", "monthly_reflection"]


def test_disabled_rule_no_channel_or_excluded_day_is_never_due():
    monday = dt.date(2026, 12, 21)
    assert due_slots(rules=_rules(metrics={"enabled": False}), now=_at(monday, 12, 5)) == []
    assert due_slots(rules=_rules(metrics={"channels": []}), now=_at(monday, 12, 5)) == []
    assert due_slots(rules=_rules(metrics={"days": [1, 2, 3, 4]}), now=_at(monday, 12, 5)) == []


def test_utc_now_is_read_in_london_time():
    # 11:30 UTC in summer is 12:30 BST, so the noon slot is due
    summer = dt.datetime(2026, 7, 1, 11, 30, tzinfo=dt.timezone.utc)
    assert [s.slot for s in due_slots(rules=NotificationRules(), now=summer)] == ["2026-07-01T12:00"]


def test_metrics_message_lists_today_and_yesterday_missing_fields():
    monday = dt.date(2026, 12, 21)
    message = metrics_message(
        rule=NotificationRules().metrics,
        today_values={"sleep_quality": None, "asleep_by": "x", "awoke_at": "x"},
        yesterday_values={"overall_mood": 5, "mood_volatility": 3},
        today=monday,
    )
    assert message is not None
    # yesterday was a Sunday, so paid productivity is skipped
    assert message.body == "Today: sleep quality. Yesterday (Sun 20 Dec): activity, personal productivity."
    assert message.path == "/day/2026-12-21?checkin=morning"


def test_metrics_message_is_none_when_everything_watched_is_filled():
    rules = _rules(metrics={"morning_fields": ["sleep_quality"], "previous_day_fields": ["overall_mood"]})
    message = metrics_message(
        rule=rules.metrics,
        today_values={"sleep_quality": 6},
        yesterday_values={"overall_mood": 4},
        today=SUNDAY,
    )
    assert message is None


def test_metrics_message_with_no_rows_at_all_asks_for_everything_watched():
    message = metrics_message(rule=NotificationRules().metrics, today_values=None, yesterday_values=None, today=SUNDAY)
    assert message is not None
    assert "sleep quality, time asleep, wake time" in message.body
    # Saturday: paid productivity skipped
    assert "paid productivity" not in message.body


def test_evening_rule_is_on_for_settings_saved_before_it_existed_and_can_be_switched_off():
    saved_before = NotificationRules().model_dump(exclude={"evening"})
    at_nine = _at(dt.date(2026, 12, 21), 21, 5)
    assert due_slots(rules=NotificationRules.model_validate(saved_before), now=at_nine) == [
        DueSlot(rule="evening", slot="2026-12-21T21:00")
    ]
    assert due_slots(rules=_rules(evening={"enabled": False}), now=at_nine) == []


def test_evening_message():
    assert evening_message(written_since_noon=True, today=SUNDAY) is None
    message = evening_message(written_since_noon=False, today=SUNDAY)
    assert message is not None and message.path == "/day/2026-12-20?checkin=evening"


def test_afternoon_starts_at_noon_in_london():
    assert afternoon_start(today=dt.date(2026, 7, 1)) == dt.datetime(2026, 7, 1, 11, 0, tzinfo=dt.timezone.utc)


def test_writing_message():
    assert writing_message(written_today=True, today=SUNDAY) is None
    message = writing_message(written_today=False, today=SUNDAY)
    assert message is not None and message.path == "/day/2026-12-20"


def test_weekly_period_on_sunday_is_this_week_and_otherwise_the_last_full_week():
    sunday_rule = NotificationRules().weekly_reflection
    period = weekly_period(rule=sunday_rule, today=SUNDAY)
    assert (period.start, period.end) == (dt.date(2026, 12, 14), SUNDAY)
    monday_rule = _rules(weekly_reflection={"weekday": 0}).weekly_reflection
    period = weekly_period(rule=monday_rule, today=dt.date(2026, 12, 21))
    assert (period.start, period.end) == (dt.date(2026, 12, 14), SUNDAY)


def test_monthly_period_is_the_month_that_last_ended():
    period = monthly_period(rule=NotificationRules().monthly_reflection, today=FIRST_SUNDAY_OF_JANUARY)
    assert (period.start, period.end) == (dt.date(2026, 12, 1), dt.date(2026, 12, 31))


def test_reflection_messages_link_to_the_period():
    weekly = weekly_message(period=weekly_period(rule=NotificationRules().weekly_reflection, today=SUNDAY), written=False)
    assert weekly is not None
    assert weekly.path == "/reflections/view?type=weekly&start=2026-12-14&end=2026-12-20"
    monthly = monthly_message(
        period=monthly_period(rule=NotificationRules().monthly_reflection, today=FIRST_SUNDAY_OF_JANUARY), written=False
    )
    assert monthly is not None and "December 2026" in monthly.body
    assert monthly_message(period=monthly_period(rule=NotificationRules().monthly_reflection, today=SUNDAY), written=True) is None


def test_combine_keeps_a_single_message_and_merges_several():
    one = Message(rule="writing", title="A", body="a", path="/a")
    two = Message(rule="weekly_reflection", title="B", body="b", path="/b")
    assert combine([one]) is one
    merged = combine([one, two])
    assert merged.title == "2 journal reminders"
    assert merged.body == "A: a\nB: b"
    assert merged.path == "/a"


def test_group_by_channel_skips_what_was_already_sent_per_channel():
    rules = _rules(writing={"channels": ["telegram"]})
    writing = Reminder(slot=DueSlot(rule="writing", slot="2026-12-20T16:00"), message=Message("writing", "t", "b", "/"))
    weekly = Reminder(
        slot=DueSlot(rule="weekly_reflection", slot="2026-12-20T16:00"), message=Message("weekly_reflection", "t", "b", "/")
    )
    grouped = group_by_channel(
        reminders=[writing, weekly],
        rules=rules,
        already_sent={("weekly_reflection", "2026-12-20T16:00", "webpush")},
    )
    assert grouped == {"telegram": [writing, weekly]}


def test_vapid_public_key_is_a_raw_p256_point():
    vapid = Vapid()
    vapid.generate_keys()
    key = channels.vapid_public_key(vapid)
    # 65 bytes base64url without padding
    assert len(key) == 87


def test_bad_vapid_key_is_reported_without_the_key():
    with pytest.raises(channels.ChannelError) as err:
        channels.load_vapid(private_key="not-a-key")
    assert "not-a-key" not in str(err.value)


class _Response:
    def __init__(self, status_code: int) -> None:
        self.status_code = status_code


def _failing_webpush(status_code: int):
    def _send(**_: object) -> None:
        raise WebPushException("push failed", response=_Response(status_code))

    return _send


def test_gone_subscription_is_reported_so_it_can_be_deleted(monkeypatch: pytest.MonkeyPatch):
    vapid = Vapid()
    vapid.generate_keys()
    target = channels.PushTarget(endpoint="https://push.example/abc", p256dh="k", auth="a")
    message = Message(rule="test", title="t", body="b", path="/")
    monkeypatch.setattr(channels, "webpush", _failing_webpush(410))
    with pytest.raises(channels.SubscriptionGone):
        channels.send_webpush(target=target, message=message, vapid=vapid, subject="https://example.org")
    monkeypatch.setattr(channels, "webpush", _failing_webpush(500))
    with pytest.raises(channels.ChannelError) as err:
        channels.send_webpush(target=target, message=message, vapid=vapid, subject="https://example.org")
    assert not isinstance(err.value, channels.SubscriptionGone)


def test_problems_rule_is_checked_every_morning_by_default():
    rules = NotificationRules()
    assert rules.problems.times == ["09:00"]
    assert [s.rule for s in due_slots(rules=rules, now=_at(dt.date(2026, 12, 22), 9, 10))] == ["problems"]


def test_old_settings_without_problems_get_its_defaults():
    stored = NotificationRules().model_dump()
    del stored["problems"]
    assert NotificationRules.model_validate(stored).problems.enabled is True


def test_backup_problem_is_silent_when_ok_or_not_set_up():
    assert backup_problem(state="ok", message="Backups are up to date") is None
    assert backup_problem(state="not_configured", message="BACKUP_BUCKET is not set") is None
    for state in ("failed", "warning", "stale", "missing", "unavailable"):
        assert backup_problem(state=state, message="x") == f"Backups ({state}): x"


def test_fitbit_problem():
    assert fitbit_problem(reachable=True, is_stale=False, last_success_at=None) is None
    assert "can't be reached" in (fitbit_problem(reachable=False, is_stale=True, last_success_at=None) or "")
    last = dt.datetime(2026, 12, 19, 21, 30, tzinfo=dt.timezone.utc)
    assert fitbit_problem(reachable=True, is_stale=True, last_success_at=last) == (
        "Fitbit sync: no successful sync since Sat 19 Dec 21:30."
    )


def test_problems_message_only_when_something_is_wrong():
    assert problems_message(problems=[]) is None
    message = problems_message(problems=["Backups (stale): Last backup was 40 hours ago", "Fitbit sync: x"])
    assert message is not None
    assert message.body == "Backups (stale): Last backup was 40 hours ago\nFitbit sync: x"
    assert message.path == "/settings/backups"
