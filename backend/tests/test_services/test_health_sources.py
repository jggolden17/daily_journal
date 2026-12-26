"""Rules for Fitbit-fillable metrics (G1): fills never touch the user's values; saves keep track of the source."""

import asyncio
import datetime as dt

from api.services.health.reader import HealthDay, HealthReader, build_engine
from api.services.health.sources import apply_user_save, google_values, plan_fill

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


def _night(end: dt.datetime, last_asleep: dt.datetime | None) -> HealthDay:
    return HealthDay(
        date=end.date(), sleep_onset=_T1, sleep_end=end, sleep_last_asleep_end=last_asleep, sleep_minutes_asleep=None,
        sleep_deep_minutes=None, sleep_light_minutes=None, sleep_rem_minutes=None, steps=None,
        active_zone_minutes=None, exercise_sessions=None, exercise_minutes=None, resting_heart_rate=None,
        hrv_avg_ms=None, naps=(),
    )


_END = dt.datetime(2000, 7, 3, 6, 0, tzinfo=dt.timezone.utc)


def test_a_night_ending_awake_in_bed_gives_wake_and_out_of_bed_times():
    values = google_values(_night(end=_END, last_asleep=_END - dt.timedelta(minutes=12)))
    assert values["awoke_at"] == _END - dt.timedelta(minutes=12)
    assert values["out_of_bed_at"] == _END


def test_a_night_ending_asleep_gives_no_out_of_bed_time():
    for last_asleep in (_END, _END - dt.timedelta(seconds=30), None):
        values = google_values(_night(end=_END, last_asleep=last_asleep))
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
