"""Issues (A1): create, list by state, edit, close/reopen, per-user isolation and encryption at rest."""

import uuid
from typing import Generator

import httpx
import psycopg2
import pytest

from api import DB_HOST, DB_PASSWORD, DB_PORT, DB_USER
from tests.conftest import (
    TEST_API_BASE_URL,
    AuthenticatedClient,
    _create_test_refresh_token_record,
    _create_test_token,
    _create_test_user_in_db,
    _delete_test_user_from_db,
)

ISSUES = "/api/latest/issues"


def _create(client: AuthenticatedClient, title: str, body: str = "") -> dict:
    response = client.post(ISSUES, json={"title": title, "body": body})
    assert response.status_code == 200, response.text
    return response.json()["data"]


def _list(client: AuthenticatedClient, state: str | None = None) -> list[dict]:
    params = {"state": state} if state else {}
    response = client.get(ISSUES, params=params)
    assert response.status_code == 200, response.text
    return response.json()["data"]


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


class TestCreateAndList:
    def test_create_returns_open_issue(self, client: AuthenticatedClient):
        issue = _create(client, title="  Sync spinner never stops  ", body="Seen on **phone**.")
        assert issue["title"] == "Sync spinner never stops"
        assert issue["body"] == "Seen on **phone**."
        assert issue["is_open"] is True
        assert issue["closed_at"] is None
        assert issue["created_at"] and issue["updated_at"]

    def test_body_defaults_to_empty(self, client: AuthenticatedClient):
        assert _create(client, title="No body")["body"] == ""

    @pytest.mark.parametrize("payload", [{"title": ""}, {"title": "   "}, {"title": "x" * 201}, {"body": "no title"}])
    def test_invalid_title_is_rejected(self, client: AuthenticatedClient, payload: dict):
        assert client.post(ISSUES, json=payload).status_code == 422

    def test_unknown_fields_are_rejected(self, client: AuthenticatedClient):
        response = client.post(ISSUES, json={"title": "t", "user_id": str(uuid.uuid4())})
        assert response.status_code == 422

    def test_list_defaults_to_open_newest_first(self, client: AuthenticatedClient):
        first = _create(client, title="first")
        second = _create(client, title="second")
        closed = _create(client, title="closed one")
        client.patch(f"{ISSUES}/{closed['id']}", json={"is_open": False})

        ids = [i["id"] for i in _list(client)]
        assert ids == [second["id"], first["id"]]

        assert [i["id"] for i in _list(client, state="closed")] == [closed["id"]]
        assert {i["id"] for i in _list(client, state="all")} == {first["id"], second["id"], closed["id"]}

        counts = client.get(f"{ISSUES}/counts").json()["data"]
        assert counts == {"open": 2, "closed": 1}

    def test_invalid_state_is_rejected(self, client: AuthenticatedClient):
        assert client.get(ISSUES, params={"state": "pending"}).status_code == 422

    def test_counts_are_zero_without_issues(self, client: AuthenticatedClient):
        assert client.get(f"{ISSUES}/counts").json()["data"] == {"open": 0, "closed": 0}


class TestEditAndState:
    def test_edit_title_and_body(self, client: AuthenticatedClient):
        issue = _create(client, title="old", body="old body")
        response = client.patch(f"{ISSUES}/{issue['id']}", json={"title": "new", "body": "new body"})
        assert response.status_code == 200, response.text
        updated = response.json()["data"]
        assert (updated["title"], updated["body"]) == ("new", "new body")
        assert updated["updated_at"] > issue["updated_at"]

        fetched = client.get(f"{ISSUES}/{issue['id']}").json()["data"]
        assert (fetched["title"], fetched["body"]) == ("new", "new body")

    def test_omitted_fields_are_unchanged(self, client: AuthenticatedClient):
        issue = _create(client, title="keep", body="keep body")
        updated = client.patch(f"{ISSUES}/{issue['id']}", json={"body": "changed"}).json()["data"]
        assert (updated["title"], updated["body"], updated["is_open"]) == ("keep", "changed", True)

    def test_empty_title_on_edit_is_rejected(self, client: AuthenticatedClient):
        issue = _create(client, title="keep")
        assert client.patch(f"{ISSUES}/{issue['id']}", json={"title": " "}).status_code == 422
        assert client.get(f"{ISSUES}/{issue['id']}").json()["data"]["title"] == "keep"

    def test_close_and_reopen(self, client: AuthenticatedClient):
        issue = _create(client, title="flaky")

        closed = client.patch(f"{ISSUES}/{issue['id']}", json={"is_open": False}).json()["data"]
        assert closed["is_open"] is False
        assert closed["closed_at"] is not None

        # closing again keeps the original close time
        again = client.patch(f"{ISSUES}/{issue['id']}", json={"is_open": False}).json()["data"]
        assert again["closed_at"] == closed["closed_at"]

        reopened = client.patch(f"{ISSUES}/{issue['id']}", json={"is_open": True}).json()["data"]
        assert reopened["is_open"] is True
        assert reopened["closed_at"] is None

    def test_missing_issue_is_404(self, client: AuthenticatedClient):
        missing = uuid.uuid4()
        assert client.get(f"{ISSUES}/{missing}").status_code == 404
        assert client.patch(f"{ISSUES}/{missing}", json={"title": "x"}).status_code == 404


class TestDelete:
    def test_delete_own_issue_removes_it_from_list_and_counts(self, client: AuthenticatedClient):
        keep = _create(client, title="keep")
        gone = _create(client, title="gone")
        client.patch(f"{ISSUES}/{keep['id']}", json={"is_open": False})

        response = client.delete(f"{ISSUES}/{gone['id']}")
        assert response.status_code == 204, response.text

        assert client.get(f"{ISSUES}/{gone['id']}").status_code == 404
        assert [i["id"] for i in _list(client, state="all")] == [keep["id"]]
        assert client.get(f"{ISSUES}/counts").json()["data"] == {"open": 0, "closed": 1}

    def test_delete_missing_issue_is_404(self, client: AuthenticatedClient):
        assert client.delete(f"{ISSUES}/{uuid.uuid4()}").status_code == 404

    def test_delete_twice_is_404(self, client: AuthenticatedClient):
        issue = _create(client, title="once")
        assert client.delete(f"{ISSUES}/{issue['id']}").status_code == 204
        assert client.delete(f"{ISSUES}/{issue['id']}").status_code == 404

    def test_cannot_delete_another_users_issue(
        self, client: AuthenticatedClient, other_client: AuthenticatedClient
    ):
        mine = _create(client, title="mine")
        assert other_client.delete(f"{ISSUES}/{mine['id']}").status_code == 404
        assert client.get(f"{ISSUES}/{mine['id']}").status_code == 200


class TestIsolationAndEncryption:
    def test_other_users_issues_are_invisible(
        self, client: AuthenticatedClient, other_client: AuthenticatedClient
    ):
        mine = _create(client, title="mine")

        assert _list(other_client, state="all") == []
        assert other_client.get(f"{ISSUES}/{mine['id']}").status_code == 404
        assert other_client.patch(f"{ISSUES}/{mine['id']}", json={"is_open": False}).status_code == 404
        assert client.get(f"{ISSUES}/{mine['id']}").json()["data"]["is_open"] is True

    def test_title_and_body_are_encrypted_at_rest(self, client: AuthenticatedClient, test_database: str):
        title, body = "plaintext-title-marker", "plaintext-body-marker"
        issue = _create(client, title=title, body=body)

        conn = psycopg2.connect(
            host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASSWORD, database=test_database
        )
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT encrypted_title, encrypted_body FROM issues.issues WHERE id = %s", (issue["id"],)
            )
            stored_title, stored_body = cursor.fetchone()
        finally:
            conn.close()

        assert title not in stored_title
        assert body not in stored_body
        # Fernet tokens are url-safe base64 starting with version byte 0x80
        assert stored_title.startswith("gAAAAA") and stored_body.startswith("gAAAAA")
