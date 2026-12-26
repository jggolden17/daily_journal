"""Tests that an explicit null clears a stored metric (F4: clearing a metric from the pop-up)."""

from tests.conftest import AuthenticatedClient

_NAP = {
    "asleep_at": "2024-01-16T14:00:00Z",
    "awoke_at": "2024-01-16T14:45:00Z",
    "quality": 6,
}

_FILLED = {
    "asleep_by": "2024-01-15T23:00:00Z",
    "awoke_at": "2024-01-16T07:00:00Z",
    "out_of_bed_at": "2024-01-16T07:30:00Z",
    "sleep_quality": 5,
    "physical_activity": 4,
    "overall_mood": 6,
    "mood_volatility": 2,
    "paid_productivity": 3,
    "personal_productivity": 7,
    "naps": [_NAP],
}


def _get_metric(client: AuthenticatedClient, metric_id: str) -> dict:
    response = client.get("/api/latest/metrics", params={"ids": [metric_id]})
    assert response.status_code == 200
    (metric,) = response.json()["data"]
    return metric


class TestClearMetrics:
    """Null must remove a stored value, not leave it unchanged."""

    def test_upsert_with_nulls_clears_every_metric(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        thread_id = str(test_thread["id"])
        created = client.post(
            "/api/latest/metrics/upsert", json=[{"thread_id": thread_id, **_FILLED}]
        )
        assert created.status_code == 200
        metric_id = created.json()["data"][0]["id"]

        try:
            cleared = client.post(
                "/api/latest/metrics/upsert",
                json=[{"thread_id": thread_id, **{key: None for key in _FILLED}}],
            )
            assert cleared.status_code == 200

            stored = _get_metric(client, metric_id)
            for key in _FILLED:
                assert stored[key] is None, key
        finally:
            client.delete("/api/latest/metrics", params={"ids": [metric_id]})

    def test_upsert_clears_one_metric_and_keeps_the_rest(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        thread_id = str(test_thread["id"])
        created = client.post(
            "/api/latest/metrics/upsert", json=[{"thread_id": thread_id, **_FILLED}]
        )
        assert created.status_code == 200
        metric_id = created.json()["data"][0]["id"]

        try:
            payload = {**_FILLED, "sleep_quality": None, "awoke_at": None}
            response = client.post(
                "/api/latest/metrics/upsert",
                json=[{"thread_id": thread_id, **payload}],
            )
            assert response.status_code == 200

            stored = _get_metric(client, metric_id)
            assert stored["sleep_quality"] is None
            assert stored["awoke_at"] is None
            assert stored["overall_mood"] == 6
            assert len(stored["naps"]) == 1
        finally:
            client.delete("/api/latest/metrics", params={"ids": [metric_id]})

    def test_patch_null_clears_but_omitted_field_is_unchanged(
        self, client: AuthenticatedClient, test_metric: dict
    ):
        metric_id = str(test_metric["id"])
        response = client.patch(
            "/api/latest/metrics",
            json=[{"id": metric_id, "sleep_quality": None}],
        )
        assert response.status_code == 200

        stored = _get_metric(client, metric_id)
        assert stored["sleep_quality"] is None
        assert stored["physical_activity"] == test_metric["physical_activity"]

    def test_awake_periods_and_timezone_are_kept_by_a_save_that_omits_them(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        thread_id = str(test_thread["id"])
        spell = {"awake_from": "2025-01-02T03:00:00Z", "awake_to": "2025-01-02T04:00:00Z"}
        url = "/api/latest/metrics/upsert"
        created = client.post(url, json=[{"thread_id": thread_id, "awake_periods": [spell], "timezone": "Europe/Madrid", "went_to_bed_at": "2000-07-02T21:00:00Z"}])
        assert created.status_code == 200, created.text
        metric_id = created.json()["data"][0]["id"]
        try:
            assert created.json()["data"][0]["field_sources"] == {"went_to_bed_at": "manual", "awake_periods": "manual"}
            # An older cached page knows neither field.
            assert client.post(url, json=[{"thread_id": thread_id, "sleep_quality": 5}]).status_code == 200
            stored = _get_metric(client, metric_id)
            assert len(stored["awake_periods"]) == 1 and stored["timezone"] == "Europe/Madrid"
            assert stored["went_to_bed_at"].startswith("2000-07-02T21:00")
            assert client.post(url, json=[{"thread_id": thread_id, "timezone": None}]).status_code == 200
            assert _get_metric(client, metric_id)["timezone"] is None
            for bad in ({"timezone": "Europe/Nowhere"}, {"awake_periods": [{**spell, "awake_to": spell["awake_from"]}]}):
                assert client.post(url, json=[{"thread_id": thread_id, **bad}]).status_code == 422
        finally:
            client.delete("/api/latest/metrics", params={"ids": [metric_id]})
