"""POST /api/latest/auth/logout signs out only the device that asks."""

import uuid

import httpx
from api.services.core.auth import create_refresh_token

from tests.conftest import (
    TEST_API_BASE_URL,
    AuthenticatedClient,
    _create_test_refresh_token_record,
)


def _refresh(refresh_token: str) -> httpx.Response:
    return httpx.post(
        f"{TEST_API_BASE_URL}/api/latest/auth/refresh",
        cookies={"refresh_token": refresh_token},
        timeout=10.0,
    )


def test_logout_keeps_other_devices_signed_in(
    client: AuthenticatedClient, authenticated_user: dict, test_database: str
):
    other_device_token = create_refresh_token()
    _create_test_refresh_token_record(
        test_database, uuid.UUID(authenticated_user["id"]), other_device_token
    )

    response = client.post("/api/latest/auth/logout")
    assert response.status_code == 204, response.text

    assert _refresh(authenticated_user["refresh_token"]).status_code == 401
    assert _refresh(other_device_token).status_code == 200
