"""Tests for metric input ranges: productivity 1–7 and optional nap quality."""

import pytest
from tests.conftest import AuthenticatedClient

_NAP_TIMES = {
    "asleep_at": "2024-01-16T14:00:00Z",
    "awoke_at": "2024-01-16T14:45:00Z",
}


def _upsert(client: AuthenticatedClient, thread_id: str, **fields):
    return client.post(
        "/api/latest/metrics/upsert", json=[{"thread_id": thread_id, **fields}]
    )


def _delete(client: AuthenticatedClient, metric_id: str) -> None:
    client.delete("/api/latest/metrics", params={"ids": [metric_id]})


class TestProductivityRange:
    @pytest.mark.parametrize("field", ["paid_productivity", "personal_productivity"])
    @pytest.mark.parametrize("value", [0, 8, 0.5, 7.5])
    def test_out_of_range_rejected_on_upsert(
        self, client: AuthenticatedClient, test_thread: dict, field: str, value: float
    ):
        response = _upsert(client, str(test_thread["id"]), **{field: value})
        assert response.status_code == 422

    @pytest.mark.parametrize("field", ["paid_productivity", "personal_productivity"])
    @pytest.mark.parametrize("value", [1, 7, 6.5])
    def test_in_range_accepted_on_upsert(
        self, client: AuthenticatedClient, test_thread: dict, field: str, value: float
    ):
        response = _upsert(client, str(test_thread["id"]), **{field: value})
        assert response.status_code == 200
        metric = response.json()["data"][0]
        try:
            assert metric[field] == value
        finally:
            _delete(client, metric["id"])

    @pytest.mark.parametrize("value", [0, 8])
    def test_out_of_range_rejected_on_create(
        self, client: AuthenticatedClient, test_thread: dict, value: float
    ):
        response = client.post(
            "/api/latest/metrics",
            json=[{"thread_id": str(test_thread["id"]), "paid_productivity": value}],
        )
        assert response.status_code == 422

    @pytest.mark.parametrize("value", [0, 8])
    def test_out_of_range_rejected_on_patch(
        self, client: AuthenticatedClient, test_metric: dict, value: float
    ):
        response = client.patch(
            "/api/latest/metrics",
            json=[{"id": str(test_metric["id"]), "personal_productivity": value}],
        )
        assert response.status_code == 422


class TestOptionalNapQuality:
    @pytest.mark.parametrize(
        "nap", [_NAP_TIMES, {**_NAP_TIMES, "quality": None}], ids=["omitted", "null"]
    )
    def test_nap_without_quality_reads_back_null(
        self, client: AuthenticatedClient, test_thread: dict, nap: dict
    ):
        response = _upsert(client, str(test_thread["id"]), naps=[nap])
        assert response.status_code == 200
        metric_id = response.json()["data"][0]["id"]
        try:
            stored = client.get("/api/latest/metrics", params={"ids": [metric_id]})
            assert stored.status_code == 200
            (metric,) = stored.json()["data"]
            assert len(metric["naps"]) == 1
            assert metric["naps"][0]["quality"] is None
        finally:
            _delete(client, metric_id)

    @pytest.mark.parametrize("quality", [0, 8])
    def test_nap_quality_out_of_range_rejected(
        self, client: AuthenticatedClient, test_thread: dict, quality: int
    ):
        response = _upsert(
            client, str(test_thread["id"]), naps=[{**_NAP_TIMES, "quality": quality}]
        )
        assert response.status_code == 422


class TestUnknownFields:
    """A field this backend doesn't know is rejected, never dropped silently."""

    def test_unknown_field_rejected_on_upsert(self, client: AuthenticatedClient, test_thread: dict):
        response = _upsert(client, str(test_thread["id"]), overall_mood=5, not_a_metric=3)
        assert response.status_code == 422

    def test_unknown_field_rejected_on_create(self, client: AuthenticatedClient, test_thread: dict):
        response = client.post(
            "/api/latest/metrics",
            json=[{"thread_id": str(test_thread["id"]), "not_a_metric": 3}],
        )
        assert response.status_code == 422

    def test_unknown_field_rejected_on_patch(self, client: AuthenticatedClient, test_metric: dict):
        response = client.patch(
            "/api/latest/metrics",
            json=[{"id": str(test_metric["id"]), "not_a_metric": 3}],
        )
        assert response.status_code == 422

    def test_unknown_nap_field_rejected(self, client: AuthenticatedClient, test_thread: dict):
        response = _upsert(client, str(test_thread["id"]), naps=[{**_NAP_TIMES, "quality": 4, "mood": 2}])
        assert response.status_code == 422

    def test_mood_volatility_round_trips(self, client: AuthenticatedClient, test_thread: dict):
        response = _upsert(client, str(test_thread["id"]), overall_mood=5, mood_volatility=3)
        assert response.status_code == 200
        metric = response.json()["data"][0]
        try:
            assert metric["mood_volatility"] == 3
            fetched = client.get("/api/latest/metrics", params={"ids": [metric["id"]]}).json()["data"]
            assert fetched[0]["mood_volatility"] == 3
        finally:
            _delete(client, metric["id"])
