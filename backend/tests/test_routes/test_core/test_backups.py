"""GET /api/latest/backups/status."""

from tests.conftest import AuthenticatedClient


def test_backup_status_without_bucket_reports_not_configured(client: AuthenticatedClient):
    # the test server has no BACKUP_BUCKET, so this must not try to reach GCS
    response = client.get("/api/latest/backups/status")
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["state"] == "not_configured"
    assert data["stale_after_hours"] == 36
