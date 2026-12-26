"""Fitbit data in the journal (G1, G2, F6): fill empty sleep fields, never overwrite the user's, display-only figures.

The health store is the synthetic seed (tests/test_data/health_data): on 2000-07-03 a main sleep from 22:00Z (15 min to
fall asleep) to 06:00Z, its last asleep stage ending 05:50Z, and a nap 13:00-13:40Z; on 2000-07-04 steps but no sleep.
"""

import psycopg2

from tests.conftest import (
    DB_HOST,
    DB_PASSWORD,
    DB_PORT,
    DB_USER,
    TEST_DB_NAME,
    AuthenticatedClient,
)

_DAY = "2000-07-03"
_TO_BED = "2000-07-02T22:00:00Z"
_ONSET = "2000-07-02T22:15:00Z"
_WAKE = "2000-07-03T05:50:00Z"
_UP = "2000-07-03T06:00:00Z"
_RANGE = {"start_date": "2000-07-01", "end_date": "2000-07-05"}


def _fill(client: AuthenticatedClient, **extra) -> dict:
    response = client.post("/api/latest/health-data/fill", params={**_RANGE, **extra})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _metric_for(client: AuthenticatedClient, day: str) -> dict | None:
    response = client.get("/api/latest/metrics", params={"start_date": day, "end_date": day})
    assert response.status_code == 200
    data = response.json()["data"]
    return data[0] if data else None


def _thread(client: AuthenticatedClient, user: dict, day: str) -> str:
    response = client.post("/api/latest/threads", json=[{"user_id": user["id"], "date": day}])
    response.raise_for_status()
    return response.json()["data"][0]["id"]


def _upsert(client: AuthenticatedClient, thread_id: str, **fields) -> dict:
    body = {
        "thread_id": thread_id,
        "asleep_by": None,
        "awoke_at": None,
        "out_of_bed_at": None,
        "sleep_quality": None,
        "physical_activity": None,
        "overall_mood": None,
        "mood_volatility": None,
        "paid_productivity": None,
        "personal_productivity": None,
        "additional_metrics": None,
        "naps": None,
        **fields,
    }
    response = client.post("/api/latest/metrics/upsert", json=[body])
    assert response.status_code == 200, response.text
    return response.json()["data"][0]


def _same_instant(left: str | None, right: str) -> bool:
    import datetime as dt

    assert left is not None
    parse = lambda s: dt.datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731
    return parse(left) == parse(right)


class TestFill:
    def test_fills_an_empty_day_and_marks_it_as_fitbit(self, health_client: AuthenticatedClient):
        result = _fill(health_client)
        assert result["enabled"] and result["available"]
        assert result["filled_dates"] == [_DAY]
        assert result["fields_filled"] == 5

        metric = _metric_for(health_client, _DAY)
        assert metric is not None
        assert _same_instant(metric["asleep_by"], _ONSET)
        assert _same_instant(metric["awoke_at"], _WAKE)
        assert _same_instant(metric["out_of_bed_at"], _UP)
        assert len(metric["naps"]) == 1
        assert _same_instant(metric["went_to_bed_at"], _TO_BED)
        assert metric["field_sources"] == {"went_to_bed_at": "google", "asleep_by": "google", "awoke_at": "google", "out_of_bed_at": "google", "naps": "google"}

    def test_second_fill_changes_nothing(self, health_client: AuthenticatedClient):
        _fill(health_client)
        assert _fill(health_client)["filled_dates"] == []

    def test_dry_run_writes_nothing(self, health_client: AuthenticatedClient):
        result = _fill(health_client, dry_run="true")
        assert result["filled_dates"] == [_DAY]
        assert _metric_for(health_client, _DAY) is None

    def test_never_overwrites_a_value_the_user_typed(self, health_client: AuthenticatedClient, health_user: dict):
        thread_id = _thread(health_client, health_user, _DAY)
        _upsert(health_client, thread_id, asleep_by="2000-07-02T23:30:00Z")

        _fill(health_client)

        metric = _metric_for(health_client, _DAY)
        assert _same_instant(metric["asleep_by"], "2000-07-02T23:30:00Z")
        assert _same_instant(metric["awoke_at"], _WAKE)
        assert _same_instant(metric["went_to_bed_at"], _TO_BED)
        assert metric["field_sources"] == {"went_to_bed_at": "google", "asleep_by": "manual", "awoke_at": "google", "out_of_bed_at": "google", "naps": "google"}

    def test_never_overwrites_a_value_from_before_tracking(self, health_client: AuthenticatedClient, health_user: dict):
        thread_id = _thread(health_client, health_user, _DAY)
        conn = psycopg2.connect(host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASSWORD, database=TEST_DB_NAME)
        try:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO journal.metrics (id, thread_id, awoke_at) VALUES (gen_random_uuid(), %s, %s)",
                (thread_id, "2000-07-03T07:45:00Z"),
            )
            conn.commit()
        finally:
            conn.close()

        _fill(health_client)

        metric = _metric_for(health_client, _DAY)
        assert _same_instant(metric["awoke_at"], "2000-07-03T07:45:00Z")
        assert "awoke_at" not in metric["field_sources"]
        assert metric["field_sources"]["asleep_by"] == "google"
        # Fitbit's 06:00 would be out of bed before the 07:45 wake-up, so it is left empty.
        assert metric["out_of_bed_at"] is None
        assert "out_of_bed_at" not in metric["field_sources"]

    def test_never_overwrites_an_out_of_bed_time_the_user_typed(self, health_client: AuthenticatedClient, health_user: dict):
        thread_id = _thread(health_client, health_user, _DAY)
        _upsert(health_client, thread_id, out_of_bed_at="2000-07-03T06:40:00Z")

        _fill(health_client)

        metric = _metric_for(health_client, _DAY)
        assert _same_instant(metric["out_of_bed_at"], "2000-07-03T06:40:00Z")
        assert metric["field_sources"]["out_of_bed_at"] == "manual"
        assert metric["field_sources"]["awoke_at"] == "google"


class TestRefresh:
    # the test server has no HEALTH_SYNC_JOB, so no sync is ever started
    def test_fills_from_the_store_and_reports_the_last_sync(self, health_client: AuthenticatedClient):
        response = health_client.post("/api/latest/health-data/refresh", params={"date": _DAY})
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["enabled"] and data["available"]
        assert data["fields_filled"] == 5
        assert data["sync_started"] is False and data["sync_error"] is None
        assert _same_instant(_metric_for(health_client, _DAY)["awoke_at"], _WAKE)
        sync = health_client.get("/api/latest/health-data/daily", params=_RANGE).json()["data"]["sync"]
        assert data["previous_success_at"] == sync["last_success_at"]

    def test_is_off_for_another_user(self, client: AuthenticatedClient):
        data = client.post("/api/latest/health-data/refresh", params={"date": _DAY}).json()["data"]
        assert data["enabled"] is False and data["sync_started"] is False


class TestSavesAfterFill:
    def test_whole_day_save_of_unchanged_values_keeps_fitbit_markers(self, health_client: AuthenticatedClient):
        _fill(health_client)
        metric = _metric_for(health_client, _DAY)

        saved = _upsert(
            health_client,
            metric["thread_id"],
            asleep_by=metric["asleep_by"],
            awoke_at=metric["awoke_at"],
            out_of_bed_at=metric["out_of_bed_at"],
            naps=metric["naps"],
            sleep_quality=5,
        )

        assert saved["sleep_quality"] == 5
        assert saved["field_sources"] == {"went_to_bed_at": "google", "asleep_by": "google", "awoke_at": "google", "out_of_bed_at": "google", "naps": "google"}

    def test_save_from_a_stale_page_does_not_wipe_fitbit_values(self, health_client: AuthenticatedClient):
        _fill(health_client)
        metric = _metric_for(health_client, _DAY)

        saved = _upsert(health_client, metric["thread_id"], overall_mood=6)

        assert _same_instant(saved["asleep_by"], _ONSET)
        assert _same_instant(saved["awoke_at"], _WAKE)
        assert _same_instant(saved["out_of_bed_at"], _UP)
        assert len(saved["naps"]) == 1
        assert saved["field_sources"]["asleep_by"] == "google"

    def test_editing_a_fitbit_value_makes_it_the_users_and_later_fills_leave_it(self, health_client: AuthenticatedClient):
        _fill(health_client)
        metric = _metric_for(health_client, _DAY)

        saved = _upsert(
            health_client,
            metric["thread_id"],
            asleep_by=metric["asleep_by"],
            awoke_at="2000-07-03T05:40:00Z",
            out_of_bed_at=metric["out_of_bed_at"],
            naps=metric["naps"],
        )
        assert saved["field_sources"]["awoke_at"] == "manual"

        assert _fill(health_client)["filled_dates"] == []
        assert _same_instant(_metric_for(health_client, _DAY)["awoke_at"], "2000-07-03T05:40:00Z")


    def test_typing_a_wake_time_after_fitbits_out_of_bed_time_clears_it(self, health_client: AuthenticatedClient):
        _fill(health_client)
        metric = _metric_for(health_client, _DAY)

        response = health_client.patch("/api/latest/metrics", json=[{"id": metric["id"], "awoke_at": "2000-07-03T06:20:00Z"}])
        assert response.status_code == 200, response.text

        metric = _metric_for(health_client, _DAY)
        assert _same_instant(metric["awoke_at"], "2000-07-03T06:20:00Z")
        assert metric["out_of_bed_at"] is None
        assert "out_of_bed_at" not in metric["field_sources"]


class TestDailyAndAccess:
    def test_daily_returns_display_figures_and_backup_health(self, health_client: AuthenticatedClient):
        response = health_client.get("/api/latest/health-data/daily", params=_RANGE)
        assert response.status_code == 200
        data = response.json()["data"]
        assert data["enabled"] and data["available"]
        days = {day["date"]: day for day in data["days"]}
        assert set(days) == {"2000-07-03", "2000-07-04"}
        assert days[_DAY]["steps"] == 10000
        assert days[_DAY]["sleep_minutes_asleep"] == 440
        assert days[_DAY]["resting_heart_rate"] == 55
        assert days[_DAY]["hrv_avg_ms"] == 40.5
        assert days[_DAY]["exercise_sessions"] == 1
        assert days["2000-07-04"]["exercise_sessions"] is None  # its only session was deleted upstream
        assert data["sync"]["last_status"] == "failed"
        assert data["sync"]["is_stale"] is False

    def test_other_users_get_no_health_data(self, client: AuthenticatedClient):
        daily = client.get("/api/latest/health-data/daily", params=_RANGE).json()["data"]
        assert daily == {"enabled": False, "available": False, "days": [], "sync": None}
        fill = client.post("/api/latest/health-data/fill", params=_RANGE).json()["data"]
        assert fill["enabled"] is False and fill["filled_dates"] == []
        assert _metric_for(client, _DAY) is None

    def test_fill_rejects_long_or_backwards_ranges(self, health_client: AuthenticatedClient):
        too_long = health_client.post("/api/latest/health-data/fill", params={"start_date": "2000-01-01", "end_date": "2000-07-01"})
        backwards = health_client.post("/api/latest/health-data/fill", params={"start_date": "2000-07-05", "end_date": "2000-07-01"})
        assert too_long.status_code == 422
        assert backwards.status_code == 422


class TestDoneLevels:
    def test_fitbit_sleep_counts_as_sleep_known_and_rating_completes_the_day(
        self, health_client: AuthenticatedClient, health_user: dict
    ):
        _fill(health_client)

        def calendar_day() -> dict:
            response = health_client.get(
                "/api/latest/entries/calendar",
                params={"user_id": health_user["id"], "start_date": _DAY, "end_date": _DAY},
            )
            assert response.status_code == 200
            (day,) = response.json()["data"]
            return day

        day = calendar_day()
        assert day["hasSleepMetrics"] is True
        assert day["hasRating"] is False
        assert day["hasCompleteMetrics"] is False

        metric = _metric_for(health_client, _DAY)
        _upsert(health_client, metric["thread_id"], sleep_quality=5)
        assert calendar_day()["hasCompleteMetrics"] is False  # mood still missing

        _upsert(health_client, metric["thread_id"], sleep_quality=5, overall_mood=4)
        day = calendar_day()
        assert day["hasRating"] is True
        assert day["hasCompleteMetrics"] is True
