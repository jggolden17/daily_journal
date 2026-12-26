"""Notifications (N1/N2): settings defaults and validation, push subscriptions, test sends, isolation, and the job."""

import datetime as dt
import os
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Generator

import httpx
import psycopg2
import pytest

from api.services.notifications.channels import load_vapid, vapid_public_key
from api.services.notifications.rules import TZ
from tests.conftest import (
    DB_HOST,
    DB_PASSWORD,
    DB_PORT,
    DB_USER,
    TEST_API_BASE_URL,
    AuthenticatedClient,
    _create_test_refresh_token_record,
    _create_test_token,
    _create_test_user_in_db,
    _delete_test_user_from_db,
)

BASE = "/api/latest/notifications"
SUBSCRIPTION = {
    "endpoint": "https://fcm.googleapis.com/fcm/send/test-endpoint",
    "expirationTime": None,
    "keys": {"p256dh": "BPublicKey", "auth": "authsecret"},
}
_BACKEND_DIR = Path(__file__).resolve().parents[3]


def _settings(client: AuthenticatedClient) -> dict:
    response = client.get(f"{BASE}/settings")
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


def test_first_read_returns_the_default_rules(client: AuthenticatedClient):
    data = _settings(client)
    assert data["rules"]["metrics"]["times"] == ["12:00"]
    assert data["rules"]["writing"]["times"] == ["16:00"]
    assert data["rules"]["weekly_reflection"]["weekday"] == 6
    assert data["rules"]["problems"]["times"] == ["09:00"]
    assert data["telegram_chat_id"] is None
    assert data["telegram_uses_default_chat"] is False
    assert data["timezone"] == "Europe/London"
    # the test server has no bot token or VAPID key
    assert data["telegram"]["configured"] is False
    assert data["webpush"]["configured"] is False
    assert data["webpush_public_key"] is None


def test_put_replaces_rules_and_chat(client: AuthenticatedClient):
    rules = _settings(client)["rules"]
    rules["writing"]["times"] = ["20:00", "16:00"]
    rules["writing"]["channels"] = ["telegram"]
    rules["metrics"]["enabled"] = False
    response = client.put(f"{BASE}/settings", json={"rules": rules, "telegram_chat_id": " 12345 "})
    assert response.status_code == 200, response.text
    data = _settings(client)
    assert data["rules"]["writing"]["times"] == ["16:00", "20:00"]
    assert data["rules"]["writing"]["channels"] == ["telegram"]
    assert data["rules"]["metrics"]["enabled"] is False
    assert data["telegram_chat_id"] == "12345"


def test_put_rejects_bad_rules(client: AuthenticatedClient):
    rules = _settings(client)["rules"]
    rules["metrics"]["times"] = ["noon"]
    assert client.put(f"{BASE}/settings", json={"rules": rules}).status_code == 422
    rules["metrics"]["times"] = ["12:00"]
    rules["metrics"]["channels"] = ["pigeon"]
    assert client.put(f"{BASE}/settings", json={"rules": rules}).status_code == 422


def test_subscriptions_are_counted_and_removed(client: AuthenticatedClient):
    response = client.post(f"{BASE}/webpush/subscriptions", json=SUBSCRIPTION)
    assert response.status_code == 204, response.text
    # subscribing again (same endpoint, new keys) does not add a second one
    again = {**SUBSCRIPTION, "keys": {"p256dh": "BOther", "auth": "other"}}
    assert client.post(f"{BASE}/webpush/subscriptions", json=again).status_code == 204
    assert _settings(client)["push_subscription_count"] == 1
    response = client.post(f"{BASE}/webpush/unsubscribe", json={"endpoint": SUBSCRIPTION["endpoint"]})
    assert response.status_code == 204
    assert _settings(client)["push_subscription_count"] == 0


def test_subscription_endpoint_must_be_https(client: AuthenticatedClient):
    bad = {**SUBSCRIPTION, "endpoint": "http://push.example/abc"}
    assert client.post(f"{BASE}/webpush/subscriptions", json=bad).status_code == 422


def test_another_user_cannot_unsubscribe_my_device(client: AuthenticatedClient, other_client: AuthenticatedClient):
    endpoint = f"https://fcm.googleapis.com/fcm/send/{uuid.uuid4()}"
    assert client.post(f"{BASE}/webpush/subscriptions", json={**SUBSCRIPTION, "endpoint": endpoint}).status_code == 204
    assert other_client.post(f"{BASE}/webpush/unsubscribe", json={"endpoint": endpoint}).status_code == 204
    assert _settings(client)["push_subscription_count"] == 1
    assert _settings(other_client)["push_subscription_count"] == 0
    client.post(f"{BASE}/webpush/unsubscribe", json={"endpoint": endpoint})


def test_test_send_without_a_channel_set_up_reports_why_and_is_logged(client: AuthenticatedClient):
    response = client.post(f"{BASE}/test", json={"channel": "telegram"})
    assert response.status_code == 200, response.text
    result = response.json()["data"]
    assert result == {"channel": "telegram", "sent": False, "detail": "Telegram is not set up"}
    log = client.get(f"{BASE}/log").json()["data"]
    assert log[0]["rule"] == "test" and log[0]["status"] == "failed" and log[0]["channel"] == "telegram"


def test_telegram_chats_without_a_token_is_a_conflict(client: AuthenticatedClient):
    assert client.get(f"{BASE}/telegram/chats").status_code == 409


def test_unauthenticated_requests_are_refused(test_database: str):
    with httpx.Client(base_url=TEST_API_BASE_URL) as anonymous:
        assert anonymous.get(f"{BASE}/settings").status_code == 401


def _run_job(test_database: str, now: dt.datetime, extra_env: dict[str, str] | None = None) -> str:
    env = {
        **os.environ,
        "DB_NAME": test_database,
        "PYTHONPATH": str(_BACKEND_DIR / "src"),
        # a token makes Telegram count as set up; --dry-run means nothing is sent
        "TELEGRAM_BOT_TOKEN": "123:test-token",
        "VAPID_PRIVATE_KEY": "",
        "TELEGRAM_CHAT_ID": "",
        **(extra_env or {}),
    }
    result = subprocess.run(
        [sys.executable, "-m", "api.jobs.notify", "--dry-run", "--now", now.isoformat()],
        env=env,
        cwd=_BACKEND_DIR,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout + result.stderr


def test_job_finds_due_reminders_from_the_database(
    client: AuthenticatedClient, test_database: str, test_thread: dict
):
    rules = _settings(client)["rules"]
    for name in rules:
        rules[name]["channels"] = ["telegram"]
    assert client.put(f"{BASE}/settings", json={"rules": rules, "telegram_chat_id": "42"}).status_code == 200

    # test_thread is today's (local) date, with no entry and no metrics
    today = dt.date.fromisoformat(test_thread["date"])
    noon = dt.datetime.combine(today, dt.time(12, 5), tzinfo=TZ)
    assert "Would send on telegram: metrics" in _run_job(test_database=test_database, now=noon)

    afternoon = dt.datetime.combine(today, dt.time(16, 5), tzinfo=TZ)
    output = _run_job(test_database=test_database, now=afternoon)
    assert "Would send on telegram: writing" in output

    entry = client.post(
        "/api/latest/entries", json=[{"thread_id": str(test_thread["id"]), "raw_markdown": "Wrote something"}]
    )
    assert entry.status_code == 200, entry.text
    output = _run_job(test_database=test_database, now=afternoon)
    assert "Would send on telegram: writing" not in output
    client.delete(f"/api/latest/entries/{entry.json()['data'][0]['id']}")


def _set_entry_times(test_database: str, entry_id: str, written: dt.datetime, created: dt.datetime, updated: dt.datetime) -> None:
    conn = psycopg2.connect(host=DB_HOST, port=DB_PORT, user=DB_USER, password=DB_PASSWORD, database=test_database)
    try:
        with conn, conn.cursor() as cursor:
            cursor.execute(
                "UPDATE journal.entries SET written_at = %s, created_at = %s, updated_at = %s WHERE id = %s",
                (written, created, updated, entry_id),
            )
    finally:
        conn.close()


def test_evening_reminder_ignores_a_morning_note_until_something_is_written_after_noon(
    client: AuthenticatedClient, test_database: str, test_thread: dict
):
    rules = _settings(client)["rules"]
    rules["evening"]["channels"] = ["telegram"]
    assert client.put(f"{BASE}/settings", json={"rules": rules, "telegram_chat_id": "42"}).status_code == 200
    today = dt.date.fromisoformat(test_thread["date"])

    def at(hour: int) -> dt.datetime:
        return dt.datetime.combine(today, dt.time(hour, 5), tzinfo=TZ)

    def reminded() -> bool:
        return "Would send on telegram: evening" in _run_job(test_database=test_database, now=at(21))

    assert reminded()
    response = client.post(
        "/api/latest/entries", json=[{"thread_id": str(test_thread["id"]), "raw_markdown": "Morning note"}]
    )
    entry_id = response.json()["data"][0]["id"]
    _set_entry_times(test_database, entry_id, written=at(8), created=at(8), updated=at(8))
    assert reminded()
    # written offline in the morning, reached the server in the afternoon
    _set_entry_times(test_database, entry_id, written=at(8), created=at(14), updated=at(14))
    assert reminded()
    # the morning note edited in the evening
    _set_entry_times(test_database, entry_id, written=at(8), created=at(8), updated=at(20))
    assert reminded()
    _set_entry_times(test_database, entry_id, written=at(18), created=at(18), updated=at(18))
    assert not reminded()

    rules["evening"]["enabled"] = False
    assert client.put(f"{BASE}/settings", json={"rules": rules, "telegram_chat_id": "42"}).status_code == 200
    _set_entry_times(test_database, entry_id, written=at(8), created=at(8), updated=at(8))
    assert not reminded()
    client.delete(f"/api/latest/entries/{entry_id}")


def test_owner_without_a_saved_chat_uses_the_default_chat_and_others_do_not(
    client: AuthenticatedClient, authenticated_user: dict, test_database: str, test_thread: dict
):
    rules = _settings(client)["rules"]
    for name in rules:
        rules[name]["channels"] = ["telegram"]
    assert client.put(f"{BASE}/settings", json={"rules": rules, "telegram_chat_id": None}).status_code == 200
    noon = dt.datetime.combine(dt.date.fromisoformat(test_thread["date"]), dt.time(12, 5), tzinfo=TZ)
    owner = {"TELEGRAM_CHAT_ID": "42", "HEALTH_DATA_USER_EMAIL": authenticated_user["email"].upper()}
    assert "Would send on telegram: metrics" in _run_job(test_database=test_database, now=noon, extra_env=owner)
    someone_else = {"TELEGRAM_CHAT_ID": "42", "HEALTH_DATA_USER_EMAIL": "someone-else@example.com"}
    output = _run_job(test_database=test_database, now=noon, extra_env=someone_else)
    assert "Would send on telegram: metrics" not in output


def test_generated_vapid_key_loads_and_is_printed_alone():
    result = subprocess.run(
        [sys.executable, "-m", "api.jobs.notify", "--generate-vapid-key"],
        env={**os.environ, "PYTHONPATH": str(_BACKEND_DIR / "src")},
        cwd=_BACKEND_DIR,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr
    assert len(vapid_public_key(load_vapid(private_key=result.stdout))) == 87
