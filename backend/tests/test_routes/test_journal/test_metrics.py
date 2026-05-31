"""Tests for /api/latest/metrics endpoints."""

import datetime as dt
import uuid

import httpx
import pytest
from tests.conftest import AuthenticatedClient, _create_test_user_in_db


class TestMetricsEndpoints:
    """Tests for /api/latest/metrics endpoints."""

    def test_get_metrics_empty(self, client: AuthenticatedClient):
        """Test GET /api/latest/metrics returns empty list initially."""
        response = client.get("/api/latest/metrics")
        assert response.status_code == 200

        data = response.json()
        assert "data" in data
        assert "total_records" in data
        assert len(data["data"]) == 0
        assert data["total_records"] == 0

    def test_create_metrics_valid(self, client: AuthenticatedClient, test_thread: dict):
        """Test POST /api/latest/metrics with valid data."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 6,
                "physical_activity": 6,
                "overall_mood": 7,
                "paid_productivity": 8.0,
                "personal_productivity": 2.0,
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200

        result = response.json()
        assert "data" in result
        assert len(result["data"]) == 1

        created_metric = result["data"][0]
        assert created_metric["thread_id"] == str(test_thread["id"])
        assert created_metric["sleep_quality"] == 6
        assert created_metric["physical_activity"] == 6
        assert "id" in created_metric

        # Cleanup
        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_create_metrics_invalid_thread_id(
        self, client: AuthenticatedClient, load_test_data
    ):
        """Test POST /api/latest/metrics with non-existent thread_id."""
        test_data = load_test_data("journal/metrics/invalid_thread_id.json")

        response = client.post("/api/latest/metrics", json=test_data)
        # Should fail validation or return error
        assert response.status_code in [400, 404, 422]

    def test_create_metrics_with_additional_metrics(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test POST /api/latest/metrics with additional_metrics JSONB field."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 7,
                "additional_metrics": {
                    "water_intake": 8,
                    "steps": 10_000,
                    "meditation_minutes": 15,
                },
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200

        result = response.json()
        created_metric = result["data"][0]

        assert created_metric["additional_metrics"] is not None
        assert created_metric["additional_metrics"]["water_intake"] == 8
        assert created_metric["additional_metrics"]["steps"] == 10000

        # Cleanup
        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_get_metrics_by_ids(self, client: AuthenticatedClient, test_metric: dict):
        """Test GET /api/latest/metrics with specific IDs."""
        metric_id = test_metric["id"]

        response = client.get("/api/latest/metrics", params={"ids": [str(metric_id)]})
        assert response.status_code == 200

        data = response.json()
        assert len(data["data"]) == 1
        assert data["data"][0]["id"] == metric_id

    def test_patch_metrics(self, client: AuthenticatedClient, test_metric: dict):
        """Test PATCH /api/latest/metrics."""
        patch_data = [
            {"id": str(test_metric["id"]), "sleep_quality": 5, "overall_mood": 3}
        ]

        response = client.patch("/api/latest/metrics", json=patch_data)
        assert response.status_code == 200

        result = response.json()
        assert result["data"][0]["sleep_quality"] == 5
        assert result["data"][0]["overall_mood"] == 3

    def test_upsert_metrics(self, client: AuthenticatedClient, test_thread: dict):
        """Test POST /api/latest/metrics/upsert."""
        upsert_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 3,
                "physical_activity": 1,
            }
        ]

        # First upsert (create)
        response1 = client.post("/api/latest/metrics/upsert", json=upsert_data)
        assert response1.status_code == 200
        created_metric = response1.json()["data"][0]
        metric_id = created_metric["id"]

        try:
            # Second upsert with same thread_id (should update based on thread_id, not ID)
            upsert_data_2 = [
                {
                    "thread_id": str(test_thread["id"]),
                    "sleep_quality": 5,
                }
            ]

            response2 = client.post("/api/latest/metrics/upsert", json=upsert_data_2)
            assert response2.status_code == 200
            result2 = response2.json()
            assert result2["data"][0]["sleep_quality"] == 5
            # Should be the same metric (same ID)
            assert result2["data"][0]["id"] == metric_id
        finally:
            # Cleanup
            client.delete("/api/latest/metrics", params={"ids": [metric_id]})

    def test_delete_metrics(self, client: AuthenticatedClient, test_metric: dict):
        """Test DELETE /api/latest/metrics."""
        metric_id = test_metric["id"]

        response = client.delete(
            "/api/latest/metrics", params={"ids": [str(metric_id)]}
        )
        assert response.status_code == 204

        # Verify metric is deleted
        get_response = client.get(
            "/api/latest/metrics", params={"ids": [str(metric_id)]}
        )
        assert get_response.status_code == 200
        data = get_response.json()
        assert len(data["data"]) == 0

    def test_create_metrics_with_datetime_fields(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test POST /api/latest/metrics with datetime fields (asleep_by, awoke_at)."""
        import datetime as dt

        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "asleep_by": "2024-01-15T22:30:00Z",
                "awoke_at": "2024-01-16T07:00:00Z",
                "sleep_quality": 6,
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200

        result = response.json()
        created_metric = result["data"][0]

        assert created_metric["asleep_by"] is not None
        assert created_metric["awoke_at"] is not None

        # Cleanup
        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_metrics_unique_constraint(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test that metrics have unique constraint on thread_id."""
        metric_data = [{"thread_id": str(test_thread["id"]), "sleep_quality": 6}]

        # Create first metric
        response1 = client.post("/api/latest/metrics", json=metric_data)
        assert response1.status_code == 200
        created_metric = response1.json()["data"][0]
        metric_id = created_metric["id"]

        try:
            # Try to create second metric with same thread_id
            response2 = client.post("/api/latest/metrics", json=metric_data)
            # Should fail due to unique constraint on thread_id
            assert response2.status_code in [400, 409, 422]
        finally:
            # Cleanup
            client.delete("/api/latest/metrics", params={"ids": [metric_id]})

    def test_create_metrics_with_naps(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test POST /api/latest/metrics with naps."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 6,
                "naps": [
                    {
                        "asleep_at": "2024-01-16T14:00:00Z",
                        "awoke_at": "2024-01-16T15:30:00Z",
                        "quality": 5,
                    },
                    {
                        "asleep_at": "2024-01-16T18:00:00Z",
                        "awoke_at": "2024-01-16T18:20:00Z",
                        "quality": 4,
                    },
                ],
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200

        result = response.json()
        assert "data" in result
        assert len(result["data"]) == 1
        created_metric = result["data"][0]
        assert "naps" in created_metric
        assert created_metric["naps"] is not None
        assert len(created_metric["naps"]) == 2
        assert created_metric["naps"][0]["quality"] == 5
        assert created_metric["naps"][1]["quality"] == 4
        assert "asleep_at" in created_metric["naps"][0]
        assert "awoke_at" in created_metric["naps"][0]

        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_create_metrics_without_naps(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test POST /api/latest/metrics with no naps or null naps."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 6,
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200
        result = response.json()
        created_metric = result["data"][0]
        assert created_metric.get("naps") is None or created_metric.get("naps") == []

        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_upsert_metrics_with_naps(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test POST /api/latest/metrics/upsert with naps."""
        naps_v1 = [
            {
                "asleep_at": "2024-01-16T14:00:00Z",
                "awoke_at": "2024-01-16T14:45:00Z",
                "quality": 6,
            }
        ]
        upsert_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 5,
                "naps": naps_v1,
            }
        ]

        response1 = client.post("/api/latest/metrics/upsert", json=upsert_data)
        assert response1.status_code == 200
        created_metric = response1.json()["data"][0]
        assert created_metric["naps"] is not None
        assert len(created_metric["naps"]) == 1
        assert created_metric["naps"][0]["quality"] == 6

        naps_v2 = [
            {
                "asleep_at": "2024-01-16T14:00:00Z",
                "awoke_at": "2024-01-16T14:45:00Z",
                "quality": 6,
            },
            {
                "asleep_at": "2024-01-16T19:00:00Z",
                "awoke_at": "2024-01-16T19:15:00Z",
                "quality": 5,
            },
        ]
        upsert_data_2 = [
            {
                "thread_id": str(test_thread["id"]),
                "naps": naps_v2,
            }
        ]
        response2 = client.post("/api/latest/metrics/upsert", json=upsert_data_2)
        assert response2.status_code == 200
        updated = response2.json()["data"][0]
        assert len(updated["naps"]) == 2
        assert updated["naps"][1]["quality"] == 5

        client.delete("/api/latest/metrics", params={"ids": [created_metric["id"]]})

    def test_patch_metrics_with_naps(
        self, client: AuthenticatedClient, test_metric: dict
    ):
        """Test PATCH /api/latest/metrics to set or change naps."""
        patch_data = [
            {
                "id": str(test_metric["id"]),
                "naps": [
                    {
                        "asleep_at": "2024-01-16T13:00:00Z",
                        "awoke_at": "2024-01-16T13:30:00Z",
                        "quality": 4,
                    }
                ],
            }
        ]

        response = client.patch("/api/latest/metrics", json=patch_data)
        assert response.status_code == 200
        result = response.json()
        assert result["data"][0]["naps"] is not None
        assert len(result["data"][0]["naps"]) == 1
        assert result["data"][0]["naps"][0]["quality"] == 4

    def test_get_metrics_returns_naps(
        self, client: AuthenticatedClient, test_thread: dict
    ):
        """Test GET /api/latest/metrics returns naps when present."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 6,
                "naps": [
                    {
                        "asleep_at": "2024-01-16T12:00:00Z",
                        "awoke_at": "2024-01-16T12:20:00Z",
                        "quality": 5,
                    }
                ],
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 200
        created_metric = response.json()["data"][0]
        metric_id = created_metric["id"]

        get_response = client.get(
            "/api/latest/metrics", params={"ids": [str(metric_id)]}
        )
        assert get_response.status_code == 200
        data = get_response.json()
        assert len(data["data"]) == 1
        assert data["data"][0]["naps"] is not None
        assert len(data["data"][0]["naps"]) == 1
        assert data["data"][0]["naps"][0]["asleep_at"] is not None
        assert data["data"][0]["naps"][0]["awoke_at"] is not None
        assert data["data"][0]["naps"][0]["quality"] == 5

        client.delete("/api/latest/metrics", params={"ids": [metric_id]})

    def test_get_metrics_sort_by_date_desc(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        """Test GET /api/latest/metrics sorted by thread date descending."""
        dates = [
            dt.date.today() - dt.timedelta(days=2),
            dt.date.today() - dt.timedelta(days=1),
            dt.date.today(),
        ]
        metric_ids: list[str] = []
        thread_ids: list[str] = []

        try:
            for day in dates:
                thread_resp = client.post(
                    "/api/latest/threads",
                    json=[
                        {
                            "user_id": str(authenticated_user["id"]),
                            "date": str(day),
                        }
                    ],
                )
                assert thread_resp.status_code == 200
                thread = thread_resp.json()["data"][0]
                thread_ids.append(thread["id"])

                metric_resp = client.post(
                    "/api/latest/metrics",
                    json=[{"thread_id": thread["id"], "sleep_quality": 5}],
                )
                assert metric_resp.status_code == 200
                metric_ids.append(metric_resp.json()["data"][0]["id"])

            response = client.get(
                "/api/latest/metrics",
                params={
                    "sort_by": "date",
                    "sort_direction": "desc",
                    "page_size": 100,
                },
            )
            assert response.status_code == 200

            data = response.json()["data"]
            our_metrics = [m for m in data if m["id"] in metric_ids]
            assert len(our_metrics) == 3
            returned_dates = [m["date"] for m in our_metrics]
            assert returned_dates == sorted(returned_dates, reverse=True)
        finally:
            for metric_id in metric_ids:
                client.delete("/api/latest/metrics", params={"ids": [metric_id]})
            for thread_id in thread_ids:
                client.delete("/api/latest/threads", params={"ids": [thread_id]})

    def test_get_metrics_date_range_filter(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        """Test GET /api/latest/metrics filtered by thread date range."""
        start = dt.date.today() - dt.timedelta(days=10)
        middle = dt.date.today() - dt.timedelta(days=5)
        end = dt.date.today() - dt.timedelta(days=1)

        metric_ids: list[str] = []
        thread_ids: list[str] = []

        try:
            for day in (start, middle, end):
                thread_resp = client.post(
                    "/api/latest/threads",
                    json=[
                        {
                            "user_id": str(authenticated_user["id"]),
                            "date": str(day),
                        }
                    ],
                )
                assert thread_resp.status_code == 200
                thread = thread_resp.json()["data"][0]
                thread_ids.append(thread["id"])

                metric_resp = client.post(
                    "/api/latest/metrics",
                    json=[{"thread_id": thread["id"], "sleep_quality": 6}],
                )
                assert metric_resp.status_code == 200
                metric_ids.append(metric_resp.json()["data"][0]["id"])

            response = client.get(
                "/api/latest/metrics",
                params={
                    "start_date": str(middle),
                    "end_date": str(end),
                    "sort_by": "date",
                    "sort_direction": "asc",
                },
            )
            assert response.status_code == 200

            data = response.json()["data"]
            returned_dates = {m["date"] for m in data if m["id"] in metric_ids}
            assert returned_dates == {str(middle), str(end)}
            assert str(start) not in returned_dates
        finally:
            for metric_id in metric_ids:
                client.delete("/api/latest/metrics", params={"ids": [metric_id]})
            for thread_id in thread_ids:
                client.delete("/api/latest/threads", params={"ids": [thread_id]})

    def test_get_metrics_user_scoping(
        self,
        client: AuthenticatedClient,
        authenticated_user: dict,
        test_metric: dict,
        test_database: str,
    ):
        """Test GET /api/latest/metrics excludes other users' metrics."""
        other_user = _create_test_user_in_db(test_database)
        other_thread_id = uuid.uuid4()
        other_metric_id = uuid.uuid4()
        other_date = dt.date.today() - dt.timedelta(days=30)
        now = dt.datetime.now(dt.timezone.utc)

        import psycopg2
        from api import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD

        conn = psycopg2.connect(
            host=DB_HOST,
            port=DB_PORT,
            user=DB_USER,
            password=DB_PASSWORD,
            database=test_database,
        )
        try:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO journal.threads (id, user_id, date, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (
                    str(other_thread_id),
                    other_user["id"],
                    other_date,
                    now,
                    now,
                ),
            )
            cursor.execute(
                """
                INSERT INTO journal.metrics (id, thread_id, sleep_quality, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (str(other_metric_id), str(other_thread_id), 4, now, now),
            )
            conn.commit()
        finally:
            conn.close()

        try:
            response = client.get("/api/latest/metrics", params={"page_size": 1000})
            assert response.status_code == 200
            returned_ids = {m["id"] for m in response.json()["data"]}
            assert str(other_metric_id) not in returned_ids
            assert test_metric["id"] in returned_ids

            by_id_response = client.get(
                "/api/latest/metrics",
                params={"ids": [str(other_metric_id)]},
            )
            assert by_id_response.status_code == 200
            assert len(by_id_response.json()["data"]) == 0
        finally:
            conn = psycopg2.connect(
                host=DB_HOST,
                port=DB_PORT,
                user=DB_USER,
                password=DB_PASSWORD,
                database=test_database,
            )
            try:
                cursor = conn.cursor()
                cursor.execute(
                    "DELETE FROM journal.metrics WHERE id = %s",
                    (str(other_metric_id),),
                )
                cursor.execute(
                    "DELETE FROM journal.threads WHERE id = %s",
                    (str(other_thread_id),),
                )
                conn.commit()
            finally:
                conn.close()
            from tests.conftest import _delete_test_user_from_db

            _delete_test_user_from_db(test_database, other_user["id"])

    @pytest.mark.parametrize(
        "invalid_naps",
        [
            [{"awoke_at": "2024-01-16T15:00:00Z", "quality": 5}],  # missing asleep_at
            [{"asleep_at": "2024-01-16T14:00:00Z", "quality": 5}],  # missing awoke_at
            [
                {
                    "asleep_at": "2024-01-16T14:00:00Z",
                    "awoke_at": "2024-01-16T15:00:00Z",
                    "quality": 0,
                }
            ],  # quality too low
            [
                {
                    "asleep_at": "2024-01-16T14:00:00Z",
                    "awoke_at": "2024-01-16T15:00:00Z",
                    "quality": 8,
                }
            ],  # quality too high
            [
                {
                    "asleep_at": "2024-01-16T14:00:00Z",
                    "awoke_at": "2024-01-16T15:00:00Z",
                    "quality": "good",
                }
            ],  # wrong type for quality
        ],
    )
    def test_create_metrics_invalid_naps_returns_422(
        self, client: AuthenticatedClient, test_thread: dict, invalid_naps: list
    ):
        """Test POST /api/latest/metrics with invalid nap payloads returns 422."""
        metric_data = [
            {
                "thread_id": str(test_thread["id"]),
                "sleep_quality": 6,
                "naps": invalid_naps,
            }
        ]

        response = client.post("/api/latest/metrics", json=metric_data)
        assert response.status_code == 422
