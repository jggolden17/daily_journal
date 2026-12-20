"""Tests for the health check: deploy-backend.sh reads its version to confirm the new image is live."""

from tests.conftest import AuthenticatedClient


def test_health_reports_a_version(client: AuthenticatedClient):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    # "unknown" when the image wasn't built by build-backend.sh (local dev, tests)
    assert isinstance(body["version"], str) and body["version"]
