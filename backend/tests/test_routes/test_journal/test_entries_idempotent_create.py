"""Regression tests for duplicate entries (F1): creates carrying a client id must be idempotent."""

import datetime as dt
import uuid
from concurrent.futures import ThreadPoolExecutor

from tests.conftest import AuthenticatedClient

CREATE_URL = "/api/latest/entries/with-thread"


def _create(
    client: AuthenticatedClient,
    user_id: str,
    entry_id: str,
    date: dt.date,
    raw_markdown: str,
    written_at: str | None = None,
):
    payload = {
        "id": entry_id,
        "user_id": user_id,
        "date": str(date),
        "raw_markdown": raw_markdown,
    }
    if written_at is not None:
        payload["written_at"] = written_at
    return client.post(CREATE_URL, json=payload)


def _entries_for_date(client: AuthenticatedClient, user_id: str, date: dt.date) -> list[dict]:
    response = client.get(f"/api/latest/entries/date/{date}", params={"user_id": user_id})
    assert response.status_code == 200
    return response.json()["data"]


class TestIdempotentEntryCreate:
    def test_repeated_create_returns_existing_without_duplicating(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        user_id = str(authenticated_user["id"])
        entry_id = str(uuid.uuid4())
        date = dt.date.today()

        first = _create(client, user_id=user_id, entry_id=entry_id, date=date, raw_markdown="first")
        assert first.status_code == 200, first.text
        assert first.json()["data"]["id"] == entry_id

        # a retry with different content must not create a second entry or overwrite the first
        second = _create(client, user_id=user_id, entry_id=entry_id, date=date, raw_markdown="retry")
        assert second.status_code == 200, second.text
        assert second.json()["data"]["id"] == entry_id
        assert second.json()["data"]["raw_markdown"] == "first"

        entries = _entries_for_date(client, user_id=user_id, date=date)
        assert [e["id"] for e in entries] == [entry_id]

        client.delete(f"/api/latest/entries/{entry_id}")

    def test_concurrent_creates_with_same_id_produce_one_entry(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        user_id = str(authenticated_user["id"])
        entry_id = str(uuid.uuid4())
        date = dt.date.today() - dt.timedelta(days=1)

        with ThreadPoolExecutor(max_workers=6) as pool:
            responses = list(
                pool.map(
                    lambda i: _create(
                        client, user_id=user_id, entry_id=entry_id, date=date, raw_markdown=f"race {i}"
                    ),
                    range(6),
                )
            )

        assert all(r.status_code == 200 for r in responses), [r.text for r in responses]
        assert {r.json()["data"]["id"] for r in responses} == {entry_id}

        entries = _entries_for_date(client, user_id=user_id, date=date)
        assert [e["id"] for e in entries] == [entry_id]

        client.delete(f"/api/latest/entries/{entry_id}")

    def test_create_with_id_used_on_another_date_conflicts(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        user_id = str(authenticated_user["id"])
        entry_id = str(uuid.uuid4())
        date = dt.date.today()

        assert _create(client, user_id=user_id, entry_id=entry_id, date=date, raw_markdown="a").status_code == 200
        other_day = _create(
            client, user_id=user_id, entry_id=entry_id, date=date - dt.timedelta(days=2), raw_markdown="b"
        )
        assert other_day.status_code == 409

        client.delete(f"/api/latest/entries/{entry_id}")

    def test_create_honours_client_written_at(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        user_id = str(authenticated_user["id"])
        entry_id = str(uuid.uuid4())
        written_at = "2026-01-02T07:30:00+00:00"

        response = _create(
            client,
            user_id=user_id,
            entry_id=entry_id,
            date=dt.date(2026, 1, 2),
            raw_markdown="early",
            written_at=written_at,
        )
        assert response.status_code == 200, response.text
        returned = dt.datetime.fromisoformat(response.json()["data"]["written_at"])
        assert returned == dt.datetime.fromisoformat(written_at)

        client.delete(f"/api/latest/entries/{entry_id}")

    def test_create_without_id_still_generates_one(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        response = client.post(
            CREATE_URL,
            json={"user_id": str(authenticated_user["id"]), "date": str(dt.date.today()), "raw_markdown": "x"},
        )
        assert response.status_code == 200, response.text
        entry_id = response.json()["data"]["id"]
        assert uuid.UUID(entry_id)

        client.delete(f"/api/latest/entries/{entry_id}")
