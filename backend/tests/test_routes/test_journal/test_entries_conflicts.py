"""Optimistic concurrency on entry PATCH (F2): stale writes from another device are rejected, not applied."""

import datetime as dt
import uuid

from tests.conftest import AuthenticatedClient


def _create(client: AuthenticatedClient, user_id: str, content: str) -> dict:
    response = client.post(
        "/api/latest/entries/with-thread",
        json={"id": str(uuid.uuid4()), "user_id": user_id, "date": str(dt.date.today()), "raw_markdown": content},
    )
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _patch(client: AuthenticatedClient, entry_id: str, content: str, expected_updated_at: str | None):
    payload: dict = {"id": entry_id, "raw_markdown": content}
    if expected_updated_at is not None:
        payload["expected_updated_at"] = expected_updated_at
    return client.patch("/api/latest/entries", json=[payload])


class TestEntryPatchConflicts:
    def test_patch_with_current_version_succeeds_and_returns_new_version(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        entry = _create(client, user_id=str(authenticated_user["id"]), content="v1")

        response = _patch(client, entry_id=entry["id"], content="v2", expected_updated_at=entry["updated_at"])
        assert response.status_code == 200, response.text
        updated = response.json()["data"][0]
        assert updated["raw_markdown"] == "v2"
        assert updated["updated_at"] != entry["updated_at"]

        # the returned version is usable as the base for the next write
        again = _patch(client, entry_id=entry["id"], content="v3", expected_updated_at=updated["updated_at"])
        assert again.status_code == 200, again.text

        client.delete(f"/api/latest/entries/{entry['id']}")

    def test_patch_with_stale_version_is_rejected_and_not_applied(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        entry = _create(client, user_id=str(authenticated_user["id"]), content="original")

        # device A writes first
        first = _patch(client, entry_id=entry["id"], content="device A", expected_updated_at=entry["updated_at"])
        assert first.status_code == 200, first.text

        # device B still holds the original version
        stale = _patch(client, entry_id=entry["id"], content="device B", expected_updated_at=entry["updated_at"])
        assert stale.status_code == 409

        current = client.get(f"/api/latest/entries/by_user_id/{entry['id']}").json()["data"]
        assert current["raw_markdown"] == "device A"

        client.delete(f"/api/latest/entries/{entry['id']}")

    def test_patch_without_expected_version_keeps_last_write_wins(
        self, client: AuthenticatedClient, authenticated_user: dict
    ):
        entry = _create(client, user_id=str(authenticated_user["id"]), content="a")
        assert _patch(client, entry_id=entry["id"], content="b", expected_updated_at=None).status_code == 200
        assert _patch(client, entry_id=entry["id"], content="c", expected_updated_at=None).status_code == 200

        current = client.get(f"/api/latest/entries/by_user_id/{entry['id']}").json()["data"]
        assert current["raw_markdown"] == "c"

        client.delete(f"/api/latest/entries/{entry['id']}")
