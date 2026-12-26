"""Rules for Fitbit-fillable metrics (G1): fills never touch the user's values; saves keep track of the source."""

import asyncio
import datetime as dt
from zoneinfo import ZoneInfo

from api.services.health.nights import HOME_ZONE, SleepStage, minutes_asleep
from api.services.health.reader import HealthDay, HealthNap, HealthReader, build_engine
from api.services.health.sources import apply_user_save, google_values, night_and_naps, plan_fill

_T1 = dt.datetime(2000, 7, 2, 22, 15, tzinfo=dt.timezone.utc)
_T2 = dt.datetime(2000, 7, 2, 22, 45, tzinfo=dt.timezone.utc)


def test_fill_sets_an_empty_field():
    update = plan_fill(stored={"asleep_by": None}, sources=None, google={"asleep_by": _T1})
    assert update is not None
    assert update.values == {"asleep_by": _T1}
    assert update.field_sources == {"asleep_by": "google"}


def test_fill_refreshes_a_fitbit_value_that_fitbit_revised():
    update = plan_fill(stored={"asleep_by": _T1}, sources={"asleep_by": "google"}, google={"asleep_by": _T2})
    assert update is not None and update.values == {"asleep_by": _T2}


def test_fill_leaves_the_users_value_and_untracked_values():
    assert plan_fill(stored={"asleep_by": _T1}, sources={"asleep_by": "manual"}, google={"asleep_by": _T2}) is None
    assert plan_fill(stored={"asleep_by": _T1}, sources=None, google={"asleep_by": _T2}) is None


def test_fill_fills_a_field_the_user_cleared_back_to_empty():
    # Clearing one's own value drops its marker, so Fitbit may fill the gap again.
    update = apply_user_save(stored={"asleep_by": _T1}, sources={"asleep_by": "manual"}, incoming={"asleep_by": None})
    assert update.field_sources == {}
    assert plan_fill(stored=update.values, sources=update.field_sources, google={"asleep_by": _T2}) is not None


def test_fill_never_clears_a_value_fitbit_no_longer_has():
    assert plan_fill(stored={"asleep_by": _T1}, sources={"asleep_by": "google"}, google={}) is None


def _night(
    end: dt.datetime,
    last_asleep: dt.datetime | None,
    onset: dt.datetime = _T1,
    stages: tuple[SleepStage, ...] = (),
    naps: tuple[HealthNap, ...] = (),
    start: dt.datetime | None = None,
) -> HealthDay:
    return HealthDay(
        date=end.date(), sleep_start=start or onset, sleep_onset=onset, sleep_end=end, sleep_last_asleep_end=last_asleep, sleep_minutes_asleep=None,
        sleep_deep_minutes=None, sleep_light_minutes=None, sleep_rem_minutes=None, steps=None,
        active_zone_minutes=None, exercise_sessions=None, exercise_minutes=None, resting_heart_rate=None,
        hrv_avg_ms=None, naps=naps, stages=stages, from_oura=False,
    )


_END = dt.datetime(2000, 7, 3, 6, 0, tzinfo=dt.timezone.utc)


def test_a_night_ending_awake_in_bed_gives_wake_and_out_of_bed_times():
    values = google_values(day=_night(end=_END, last_asleep=_END - dt.timedelta(minutes=12)), zone=HOME_ZONE)
    assert values["awoke_at"] == _END - dt.timedelta(minutes=12)
    assert values["out_of_bed_at"] == _END


def test_a_night_ending_asleep_gives_no_out_of_bed_time():
    for last_asleep in (_END, _END - dt.timedelta(seconds=30), None):
        values = google_values(day=_night(end=_END, last_asleep=last_asleep), zone=HOME_ZONE)
        assert values["awoke_at"] == _END
        assert "out_of_bed_at" not in values


def test_fill_skips_an_out_of_bed_time_before_the_users_wake_time():
    google = {"awoke_at": _T1, "out_of_bed_at": _T2}
    late_wake = _T2 + dt.timedelta(minutes=30)
    update = plan_fill(stored={"awoke_at": late_wake}, sources={"awoke_at": "manual"}, google=google)
    assert update is None
    update = plan_fill(stored={"awoke_at": _T1}, sources={"awoke_at": "manual"}, google=google)
    assert update is not None and update.values == {"out_of_bed_at": _T2}


def test_fill_moves_a_fitbit_wake_time_back_when_the_night_ended_awake():
    # Earlier fills used the sleep log's end as the wake time; a refresh moves it to the last asleep stage.
    update = plan_fill(stored={"awoke_at": _T2}, sources={"awoke_at": "google"}, google={"awoke_at": _T1, "out_of_bed_at": _T2})
    assert update is not None
    assert update.values == {"awoke_at": _T1, "out_of_bed_at": _T2}
    assert update.field_sources == {"awoke_at": "google", "out_of_bed_at": "google"}


def test_fill_clears_a_fitbit_out_of_bed_time_left_from_a_half_synced_night():
    # First synced as woke 22:15, up 22:45; the full night then ends asleep at 06:00, so Fitbit has no out-of-bed time.
    stored = {"awoke_at": _T1, "out_of_bed_at": _T2}
    update = plan_fill(stored=stored, sources={"awoke_at": "google", "out_of_bed_at": "google"}, google={"awoke_at": _END})
    assert update is not None
    assert update.values == {"awoke_at": _END, "out_of_bed_at": None}
    assert update.field_sources == {"awoke_at": "google"}
    # The user's own out-of-bed time stays.
    update = plan_fill(stored=stored, sources={"awoke_at": "google", "out_of_bed_at": "manual"}, google={"awoke_at": _END})
    assert update is not None and update.values == {"awoke_at": _END}


def test_typing_a_wake_time_after_fitbits_out_of_bed_time_clears_it():
    stored = {"awoke_at": _T1, "out_of_bed_at": _T2}
    sources = {"awoke_at": "google", "out_of_bed_at": "google"}
    late_wake = _T2 + dt.timedelta(minutes=10)
    update = apply_user_save(stored=stored, sources=sources, incoming={"awoke_at": late_wake})
    assert update.values == {"awoke_at": late_wake, "out_of_bed_at": None}
    assert update.field_sources == {"awoke_at": "manual"}
    # A whole-day save resending Fitbit's out-of-bed time clears it too.
    update = apply_user_save(stored=stored, sources=sources, incoming={"awoke_at": late_wake, "out_of_bed_at": _T2})
    assert update.values["out_of_bed_at"] is None


def test_typing_an_earlier_wake_time_keeps_fitbits_out_of_bed_time():
    stored = {"awoke_at": _T1, "out_of_bed_at": _T2}
    sources = {"awoke_at": "google", "out_of_bed_at": "google"}
    early_wake = _T1 - dt.timedelta(minutes=10)
    update = apply_user_save(stored=stored, sources=sources, incoming={"awoke_at": early_wake})
    assert update.values == {"awoke_at": early_wake}
    assert update.field_sources == {"awoke_at": "manual", "out_of_bed_at": "google"}


def test_save_compares_to_the_minute():
    resent = (_T1 + dt.timedelta(seconds=20)).isoformat()
    update = apply_user_save(stored={"asleep_by": _T1}, sources={"asleep_by": "google"}, incoming={"asleep_by": resent})
    assert update.field_sources == {"asleep_by": "google"}
    assert update.values == {"asleep_by": _T1}


def test_save_of_a_new_value_marks_it_manual():
    update = apply_user_save(stored=None, sources=None, incoming={"asleep_by": _T1, "naps": None})
    assert update.field_sources == {"asleep_by": "manual"}


def test_unchanged_naps_keep_their_source():
    naps = [{"asleep_at": "2000-07-03T13:00:00+00:00", "awoke_at": "2000-07-03T13:40:00+00:00", "quality": None}]
    resent = [{"asleep_at": "2000-07-03T13:00:00Z", "awoke_at": "2000-07-03T13:40:00Z", "quality": None}]
    update = apply_user_save(stored={"naps": naps}, sources={"naps": "google"}, incoming={"naps": resent})
    assert update.field_sources == {"naps": "google"}
    rated = [{**resent[0], "quality": 5}]
    assert apply_user_save(stored={"naps": naps}, sources={"naps": "google"}, incoming={"naps": rated}).field_sources == {"naps": "manual"}


def test_reader_fails_soft_when_the_store_is_unreachable():
    engine = build_engine(url="postgresql://nobody:nothing@127.0.0.1:1/none")
    reader = HealthReader(engine=engine)
    assert asyncio.run(reader.daily(dt.date(2000, 7, 1), dt.date(2000, 7, 5))) is None
    assert asyncio.run(reader.sync_health()) is None


# 3 July 2000 is in summer time: 11:00 UTC is noon in London, 10:00 UTC is noon in Madrid.
def _at(clock: str) -> dt.datetime:
    hour, minute = map(int, clock.split(":"))
    return dt.datetime(2000, 7, 3, hour, minute, tzinfo=dt.timezone.utc)


def _asleep(*spans: tuple[str, str]) -> tuple[SleepStage, ...]:
    return tuple(SleepStage(kind="LIGHT", start=_at(start), end=_at(end)) for start, end in spans)


def _day(*spans: tuple[str, str], up: str | None = None, naps: tuple[HealthNap, ...] = ()) -> HealthDay:
    end = _at(spans[-1][1])
    return _night(end=_at(up) if up else end, last_asleep=end, onset=_at(spans[0][0]), stages=_asleep(*spans), naps=naps)


def _clock(value: str) -> str:
    return dt.datetime.fromisoformat(value).strftime("%H:%M")


def _read(day: HealthDay, zone: ZoneInfo = HOME_ZONE) -> tuple[str, str, list[tuple[str, str]], list[tuple[str, str]]]:
    values = google_values(day=day, zone=zone)
    return (
        values["asleep_by"].strftime("%H:%M"),
        values["awoke_at"].strftime("%H:%M"),
        [(_clock(spell["awake_from"]), _clock(spell["awake_to"])) for spell in values["awake_periods"]],
        [(_clock(nap["asleep_at"]), _clock(nap["awoke_at"])) for nap in values["naps"]],
    )


def test_waking_in_the_night_is_one_sleep_with_an_awake_period():
    assert _read(_day(("00:42", "03:39"), ("04:26", "10:50"))) == ("00:42", "10:50", [("03:39", "04:26")], [])


def test_a_stray_minute_of_sleep_while_lying_awake_is_ignored():
    day = _day(("00:32", "05:20"), ("06:35", "06:36"), up="06:41")
    assert _read(day) == ("00:32", "05:20", [], [])
    assert google_values(day=day, zone=HOME_ZONE)["out_of_bed_at"] == _at("06:41")


def test_sleep_from_noon_is_a_nap_and_before_noon_is_not():
    assert _read(_day(("00:00", "08:00"), ("10:00", "11:00")))[2:] == ([("08:00", "10:00")], [])
    assert _read(_day(("00:00", "08:00"), ("10:59", "12:00")))[2:] == ([("08:00", "10:59")], [])
    assert _read(_day(("00:00", "08:00"), ("11:00", "12:00")))[2:] == ([], [("11:00", "12:00")])


def test_noon_is_read_on_the_clock_where_the_user_was():
    day = _day(("00:00", "08:00"), ("10:30", "11:30"))
    assert _read(day)[3] == []
    assert _read(day, zone=ZoneInfo("Europe/Madrid"))[3] == [("10:30", "11:30")]


def test_four_hours_awake_is_counted_from_the_stretch_just_before():
    assert _read(_day(("00:00", "05:00"), ("09:00", "10:00")))[2:] == ([("05:00", "09:00")], [])
    assert _read(_day(("00:00", "05:00"), ("09:01", "10:00")))[2:] == ([], [("09:01", "10:00")])
    # The last stretch starts six hours after the first one ended, but soon after the one before it.
    broken = _day(("00:00", "01:00"), ("02:00", "06:00"), ("07:00", "09:00"))
    assert _read(broken) == ("00:00", "09:00", [("01:00", "02:00"), ("06:00", "07:00")], [])


def test_short_spells_awake_or_asleep_do_not_count():
    assert _read(_day(("00:00", "03:00"), ("03:30", "07:00")))[2] == []
    assert _read(_day(("00:00", "03:00"), ("03:31", "07:00")))[2] == [("03:00", "03:31")]
    assert _read(_day(("00:00", "00:05"), ("01:00", "06:00")))[0] == "01:00"


def test_sleep_logged_on_its_own_follows_the_same_rules():
    morning = HealthNap(asleep_at=_at("08:00"), awoke_at=_at("09:16"), minutes_asleep=60)
    afternoon = HealthNap(asleep_at=_at("15:00"), awoke_at=_at("15:40"), minutes_asleep=35)
    short = HealthNap(asleep_at=_at("17:00"), awoke_at=_at("17:20"), minutes_asleep=14)
    day = _day(("00:00", "06:00"), naps=(morning, afternoon, short))
    assert _read(day) == ("00:00", "09:16", [("06:00", "08:00")], [("15:00", "15:40")])


def test_minutes_asleep_leave_out_awake_periods_and_naps():
    day = _day(("00:00", "03:00"), ("03:50", "03:55"), ("04:30", "08:00"), ("13:00", "14:00"))
    night, naps = night_and_naps(day=day, zone=HOME_ZONE)
    assert minutes_asleep(stages=day.stages, sleep=night) == 390
    assert len(naps) == 1


def test_fill_fits_awake_periods_and_naps_to_a_night_the_user_typed():
    google = google_values(day=_day(("00:42", "03:39"), ("04:26", "08:00"), ("13:00", "14:00")), zone=HOME_ZONE)
    typed = {"asleep_by": "manual", "awoke_at": "manual"}
    update = plan_fill(stored={"asleep_by": _at("00:30"), "awoke_at": _at("08:15")}, sources=typed, google=google)
    assert update is not None and len(update.values["awake_periods"]) == 1 and len(update.values["naps"]) == 1
    # Up for good at 03:30: Fitbit's awake period is not part of that night.
    update = plan_fill(stored={"asleep_by": _at("00:30"), "awoke_at": _at("03:30")}, sources=typed, google=google)
    assert update is not None and "awake_periods" not in update.values


def test_saying_you_got_up_or_had_no_naps_sticks():
    spell = [{"awake_from": _at("03:39").isoformat(), "awake_to": _at("04:26").isoformat()}]
    stored = {"awoke_at": _at("10:50"), "awake_periods": spell, "naps": None}
    sources = {"awoke_at": "google", "awake_periods": "google"}
    nap = [{"asleep_at": _at("04:26").isoformat(), "awoke_at": _at("10:50").isoformat(), "quality": None}]
    update = apply_user_save(
        stored=stored, sources=sources, incoming={"awoke_at": _at("03:39"), "awake_periods": [], "naps": nap}
    )
    assert update.values == {"awoke_at": _at("03:39"), "awake_periods": [], "naps": nap}
    assert update.field_sources == {"awoke_at": "manual", "awake_periods": "manual", "naps": "manual"}
    google = google_values(day=_day(("00:42", "03:39"), ("04:26", "10:50")), zone=HOME_ZONE)
    later = plan_fill(stored={"asleep_by": _at("00:42"), **update.values}, sources={**update.field_sources, "asleep_by": "google"}, google=google)
    assert later is None
    # A page loaded before the fill sends null, which is not an answer.
    kept = apply_user_save(stored=stored, sources=sources, incoming={"awake_periods": None})
    assert kept.values == {"awake_periods": spell} and kept.field_sources == sources


def test_fill_clears_imported_naps_that_a_revised_night_no_longer_has():
    naps = [{"asleep_at": "2000-07-03T13:00:00+00:00", "awoke_at": "2000-07-03T13:40:00+00:00", "quality": None}]
    google = google_values(day=_day(("00:00", "06:00")), zone=HOME_ZONE)
    update = plan_fill(stored={"naps": naps}, sources={"naps": "google"}, google=google)
    assert update is not None and update.values["naps"] is None and "naps" not in update.field_sources
    update = plan_fill(stored={"naps": naps}, sources={"naps": "manual"}, google=google)
    assert update is not None and "naps" not in update.values


def test_fill_marks_oura_nights_as_oura():
    update = plan_fill(stored={"asleep_by": _T1}, sources={"asleep_by": "google"}, google={"asleep_by": _T1}, source="oura")
    assert update is not None and update.values == {} and update.field_sources == {"asleep_by": "oura"}
    assert plan_fill(stored={"asleep_by": _T1}, sources={"asleep_by": "manual"}, google={"asleep_by": _T2}, source="oura") is None
    kept = apply_user_save(stored={"asleep_by": _T1}, sources={"asleep_by": "oura"}, incoming={"asleep_by": None})
    assert kept.values == {"asleep_by": _T1} and kept.field_sources == {"asleep_by": "oura"}


def test_went_to_bed_is_when_the_record_starts_if_awake_first():
    lying_awake = _night(end=_END, last_asleep=_END, start=_T1 - dt.timedelta(minutes=40))
    values = google_values(day=lying_awake, zone=HOME_ZONE)
    assert values["went_to_bed_at"] == _T1 - dt.timedelta(minutes=40)
    assert values["asleep_by"] == _T1
    assert "went_to_bed_at" not in google_values(day=_night(end=_END, last_asleep=_END), zone=HOME_ZONE)


def test_fill_keeps_the_users_bedtime_and_one_after_falling_asleep_out():
    google = {"asleep_by": _T2, "went_to_bed_at": _T1}
    typed = {"went_to_bed_at": _T1 - dt.timedelta(hours=1)}
    update = plan_fill(stored=typed, sources={"went_to_bed_at": "manual"}, google=google)
    assert update is not None and update.values == {"asleep_by": _T2}
    earlier = {"asleep_by": _T1 - dt.timedelta(minutes=5)}
    assert plan_fill(stored=earlier, sources={"asleep_by": "manual"}, google=google) is None


def test_typing_an_asleep_time_before_the_imported_bedtime_clears_it():
    stored = {"asleep_by": _T2, "went_to_bed_at": _T1}
    sources = {"asleep_by": "google", "went_to_bed_at": "google"}
    update = apply_user_save(stored=stored, sources=sources, incoming={"asleep_by": _T1 - dt.timedelta(minutes=5)})
    assert update.values["went_to_bed_at"] is None
    assert update.field_sources == {"asleep_by": "manual"}
