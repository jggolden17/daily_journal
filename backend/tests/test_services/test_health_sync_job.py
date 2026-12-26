"""Starting health_data's sync job: the request it makes, and what a refusal says."""

import pytest
from google.auth.exceptions import DefaultCredentialsError
from requests import HTTPError, Response

from api.services.health import sync_job
from api.services.health.sync_job import SyncStartError, start_sync

_JOB = "projects/synthetic/locations/europe-west2/jobs/synthetic-sync"


class _FakeSession:
    calls: list[tuple[str, dict]] = []
    status = 200

    def __init__(self, credentials: object) -> None:
        pass

    def __enter__(self) -> "_FakeSession":
        return self

    def __exit__(self, *args: object) -> None:
        pass

    def post(self, url: str, json: dict, timeout: float) -> Response:
        self.calls.append((url, json))
        response = Response()
        response.status_code = self.status
        return response


@pytest.fixture
def run_api(monkeypatch: pytest.MonkeyPatch) -> type[_FakeSession]:
    monkeypatch.setattr(sync_job.google.auth, "default", lambda scopes: (object(), None))
    monkeypatch.setattr(sync_job, "AuthorizedSession", _FakeSession)
    monkeypatch.setattr(_FakeSession, "calls", [])
    return _FakeSession


def test_runs_the_job_with_a_one_day_lookback(run_api: type[_FakeSession]):
    start_sync(job=_JOB)
    body = {"overrides": {"containerOverrides": [{"args": ["sync", "--lookback-days", "1"]}]}}
    assert run_api.calls == [(f"https://run.googleapis.com/v2/{_JOB}:run", body)]


def test_a_missing_grant_is_explained(run_api: type[_FakeSession], monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(run_api, "status", 403)
    with pytest.raises(SyncStartError, match="isn't allowed") as raised:
        start_sync(job=_JOB)
    assert isinstance(raised.value.__cause__, HTTPError)


def test_no_credentials_is_a_start_error(run_api: type[_FakeSession], monkeypatch: pytest.MonkeyPatch):
    def no_credentials(scopes: list[str]) -> None:
        raise DefaultCredentialsError("none")

    monkeypatch.setattr(sync_job.google.auth, "default", no_credentials)
    with pytest.raises(SyncStartError):
        start_sync(job=_JOB)


def test_a_short_job_name_is_refused_without_a_request(run_api: type[_FakeSession]):
    with pytest.raises(SyncStartError):
        start_sync(job="health-data-sync")
    assert run_api.calls == []
