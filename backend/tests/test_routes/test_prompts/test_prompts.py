"""Prompts (H3): lazy built-in seeding, own prompts, edit/star/hide, delete rules, restore, mark used, isolation, encryption."""

import uuid
from typing import Generator

import httpx
import psycopg2
import pytest

from api import DB_HOST, DB_PASSWORD, DB_PORT, DB_USER
from api.services.prompts.builtins import BUILTIN_PROMPTS
from tests.conftest import (
    TEST_API_BASE_URL,
    AuthenticatedClient,
    _create_test_refresh_token_record,
    _create_test_token,
    _create_test_user_in_db,
    _delete_test_user_from_db,
)

PROMPTS = "/api/latest/prompts"


def _list(client: AuthenticatedClient) -> list[dict]:
    response = client.get(PROMPTS)
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _create(client: AuthenticatedClient, text: str, category: str = "daily") -> dict:
    response = client.post(PROMPTS, json={"text": text, "category": category})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _patch(client: AuthenticatedClient, prompt_id: str, **changes) -> dict:
    response = client.patch(f"{PROMPTS}/{prompt_id}", json=changes)
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _builtin(prompts: list[dict], key: str) -> dict:
    return next(p for p in prompts if p["builtin_key"] == key)


def _db(test_database: str):
    return psycopg2.connect(host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASSWORD, database=test_database)


@pytest.fixture
def other_client(test_database: str) -> Generator[AuthenticatedClient, None, None]:
    user = _create_test_user_in_db(test_database)
    access_token, refresh_token = _create_test_token(uuid.UUID(user["id"]))
    _create_test_refresh_token_record(test_database, uuid.UUID(user["id"]), refresh_token)
    with AuthenticatedClient(
        TEST_API_BASE_URL, access_token, refresh_token, httpx.Timeout(10.0, connect=5.0)
    ) as http_client:
        yield http_client
    _delete_test_user_from_db(test_database, user["id"])


class TestLazySeeding:
    def test_first_list_seeds_every_builtin(self, client: AuthenticatedClient):
        prompts = _list(client)
        assert {p["builtin_key"] for p in prompts} == {b.key for b in BUILTIN_PROMPTS}
        assert all(p["builtin"] and not p["hidden"] and not p["starred"] for p in prompts)
        assert all(p["use_count"] == 0 and p["last_used_at"] is None for p in prompts)

        evening = [p for p in prompts if p["category"] == "evening"]
        assert [p["text"] for p in evening] == [
            "What went well today?",
            "What took energy today?",
            "What's one thing for tomorrow?",
        ]
        assert [p["position"] for p in evening] == [0, 1, 2]

    def test_second_list_does_not_duplicate(self, client: AuthenticatedClient):
        first = _list(client)
        second = _list(client)
        assert [p["id"] for p in second] == [p["id"] for p in first]

    def test_missing_builtin_is_reseeded_after_existing_prompts(
        self, client: AuthenticatedClient, test_database: str
    ):
        prompts = _list(client)
        own = _create(client, text="My own evening question", category="evening")
        dropped = _builtin(prompts, "evening-1")

        conn = _db(test_database)
        try:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM prompts.prompts WHERE id = %s", (dropped["id"],))
            conn.commit()
        finally:
            conn.close()

        reseeded = _builtin(_list(client), "evening-1")
        assert reseeded["id"] != dropped["id"]
        assert reseeded["position"] == own["position"] + 1


class TestOwnPrompts:
    def test_create_appends_to_its_category(self, client: AuthenticatedClient):
        _list(client)
        prompt = _create(client, text="  What would I do with a free weekend?  ", category="essay")
        assert prompt["text"] == "What would I do with a free weekend?"
        assert prompt["builtin"] is False and prompt["builtin_key"] is None
        assert prompt["position"] == 64

    def test_create_before_first_list_still_seeds_later(self, client: AuthenticatedClient):
        own = _create(client, text="Mine first", category="daily")
        assert own["position"] == 0
        prompts = _list(client)
        assert len(prompts) == len(BUILTIN_PROMPTS) + 1

    @pytest.mark.parametrize(
        "payload",
        [
            {"text": "", "category": "daily"},
            {"text": "   ", "category": "daily"},
            {"text": "x" * 1001, "category": "daily"},
            {"text": "ok", "category": "weekly"},
            {"text": "ok"},
            {"text": "ok", "category": "daily", "builtin_key": "daily-0"},
        ],
    )
    def test_invalid_create_is_rejected(self, client: AuthenticatedClient, payload: dict):
        assert client.post(PROMPTS, json=payload).status_code == 422


class TestPatch:
    def test_edit_star_hide_and_move(self, client: AuthenticatedClient):
        prompt = _builtin(_list(client), "daily-2")
        updated = _patch(client, prompt["id"], text="Edited text", starred=True, hidden=True, position=9)
        assert (updated["text"], updated["starred"], updated["hidden"], updated["position"]) == (
            "Edited text",
            True,
            True,
            9,
        )
        assert updated["builtin_key"] == "daily-2"

        # hidden prompts are still listed
        listed = _builtin(_list(client), "daily-2")
        assert listed["hidden"] is True and listed["text"] == "Edited text"

    def test_omitted_fields_are_unchanged(self, client: AuthenticatedClient):
        prompt = _create(client, text="keep")
        updated = _patch(client, prompt["id"], starred=True)
        assert (updated["text"], updated["hidden"], updated["starred"]) == ("keep", False, True)

    @pytest.mark.parametrize("payload", [{"text": " "}, {"position": -1}, {"use_count": 5}, {"category": "essay"}])
    def test_invalid_patch_is_rejected(self, client: AuthenticatedClient, payload: dict):
        prompt = _create(client, text="keep")
        assert client.patch(f"{PROMPTS}/{prompt['id']}", json=payload).status_code == 422

    def test_missing_prompt_is_404(self, client: AuthenticatedClient):
        missing = uuid.uuid4()
        assert client.patch(f"{PROMPTS}/{missing}", json={"starred": True}).status_code == 404
        assert client.post(f"{PROMPTS}/{missing}/use").status_code == 404
        assert client.delete(f"{PROMPTS}/{missing}").status_code == 404


class TestDelete:
    def test_delete_own_prompt(self, client: AuthenticatedClient):
        prompt = _create(client, text="gone soon")
        assert client.delete(f"{PROMPTS}/{prompt['id']}").status_code == 204
        assert prompt["id"] not in {p["id"] for p in _list(client)}
        assert client.delete(f"{PROMPTS}/{prompt['id']}").status_code == 404

    def test_builtin_delete_is_rejected(self, client: AuthenticatedClient):
        prompt = _builtin(_list(client), "essay-0")
        response = client.delete(f"{PROMPTS}/{prompt['id']}")
        assert response.status_code == 409
        assert "hide" in response.json()["detail"]["message"]
        assert prompt["id"] in {p["id"] for p in _list(client)}


class TestRestoreBuiltins:
    def test_restore_unhides_and_resets_text_only(self, client: AuthenticatedClient):
        prompts = _list(client)
        edited = _builtin(prompts, "daily-0")
        hidden = _builtin(prompts, "evening-0")
        _patch(client, edited["id"], text="Rewritten", starred=True, position=5)
        _patch(client, hidden["id"], hidden=True)
        client.post(f"{PROMPTS}/{edited['id']}/use")
        own = _create(client, text="Mine, hidden")
        _patch(client, own["id"], hidden=True)

        response = client.post(f"{PROMPTS}/restore-builtins")
        assert response.status_code == 200, response.text
        restored = response.json()["data"]

        restored_edit = _builtin(restored, "daily-0")
        assert restored_edit["text"] == edited["text"]
        assert (restored_edit["starred"], restored_edit["position"], restored_edit["use_count"]) == (True, 5, 1)
        assert _builtin(restored, "evening-0")["hidden"] is False
        assert all(not p["hidden"] for p in restored if p["builtin"])
        # own prompts are untouched
        assert next(p for p in restored if p["id"] == own["id"])["hidden"] is True


class TestMarkUsed:
    def test_mark_used_counts_and_timestamps(self, client: AuthenticatedClient):
        prompt = _builtin(_list(client), "essay-5")
        first = client.post(f"{PROMPTS}/{prompt['id']}/use")
        assert first.status_code == 200, first.text
        first_data = first.json()["data"]
        assert first_data["use_count"] == 1 and first_data["last_used_at"] is not None

        second = client.post(f"{PROMPTS}/{prompt['id']}/use").json()["data"]
        assert second["use_count"] == 2
        assert second["last_used_at"] >= first_data["last_used_at"]


class TestIsolationAndEncryption:
    def test_users_cannot_see_or_change_each_others_prompts(
        self, client: AuthenticatedClient, other_client: AuthenticatedClient
    ):
        mine = _create(client, text="mine")
        my_builtin = _builtin(_list(client), "daily-1")

        theirs = _list(other_client)
        assert mine["id"] not in {p["id"] for p in theirs}
        assert my_builtin["id"] not in {p["id"] for p in theirs}
        assert len(theirs) == len(BUILTIN_PROMPTS)

        for prompt_id in (mine["id"], my_builtin["id"]):
            assert other_client.patch(f"{PROMPTS}/{prompt_id}", json={"hidden": True}).status_code == 404
            assert other_client.post(f"{PROMPTS}/{prompt_id}/use").status_code == 404
        assert other_client.delete(f"{PROMPTS}/{mine['id']}").status_code == 404

        # restoring theirs leaves mine alone
        _patch(client, my_builtin["id"], hidden=True)
        other_client.post(f"{PROMPTS}/restore-builtins")
        assert _builtin(_list(client), "daily-1")["hidden"] is True

    def test_text_is_encrypted_at_rest(self, client: AuthenticatedClient, test_database: str):
        marker = "plaintext-prompt-marker"
        prompt = _create(client, text=marker)
        builtin = _builtin(_list(client), "evening-0")

        conn = _db(test_database)
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id::text, encrypted_text FROM prompts.prompts WHERE id IN (%s, %s)",
                (prompt["id"], builtin["id"]),
            )
            stored = dict(cursor.fetchall())
        finally:
            conn.close()

        assert marker not in stored[prompt["id"]]
        assert "What went well" not in stored[builtin["id"]]
        # Fernet tokens are url-safe base64 starting with version byte 0x80
        assert all(value.startswith("gAAAAA") for value in stored.values())
