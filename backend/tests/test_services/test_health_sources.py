"""Rules for Fitbit-fillable metrics (G1): fills never touch the user's values; saves keep track of the source."""

import asyncio
import datetime as dt

from api.services.health.reader import HealthReader, build_engine
from api.services.health.sources import apply_user_save, plan_fill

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
