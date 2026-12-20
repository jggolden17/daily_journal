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
