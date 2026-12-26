"""Start health_data's Cloud Run sync job on demand, so a re-fetch reads new data from Google and not the last sync."""

import re

import google.auth
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import AuthorizedSession
from requests import RequestException

from api.utils.logger import log

_JOB_PATTERN = re.compile(r"projects/[^/]+/locations/[^/]+/jobs/[^/]+")
_RUN_API_BASE = "https://run.googleapis.com/v2"
_SCOPE = "https://www.googleapis.com/auth/cloud-platform"
_REQUEST_TIMEOUT_SECONDS = 15
# As health_data's early-morning runs: today and yesterday, every data type. Sleep is the first type it writes.
_SYNC_ARGS = ("sync", "--lookback-days", "1")


class SyncStartError(Exception):
    """The sync job could not be started."""


def _describe(err: Exception) -> str:
    status = getattr(getattr(err, "response", None), "status_code", None)
    if status == 403:
        return "the journal isn't allowed to run the sync job"
    if status == 404:
        return "the sync job wasn't found"
    return f"Cloud Run answered {status}" if status is not None else type(err).__name__


def start_sync(*, job: str) -> None:
    """Run the job (projects/<project>/locations/<region>/jobs/<job>) once, without waiting for it. Blocking.

    Uses the application default credentials, which need run.jobs.runWithOverrides on the job.
    Raises SyncStartError if the name is malformed or Cloud Run refuses or can't be reached.
    """
    if not _JOB_PATTERN.fullmatch(job):
        raise SyncStartError("HEALTH_SYNC_JOB is not a full job name")
    body = {"overrides": {"containerOverrides": [{"args": list(_SYNC_ARGS)}]}}
    try:
        credentials, _ = google.auth.default(scopes=[_SCOPE])
        with AuthorizedSession(credentials) as session:
            response = session.post(f"{_RUN_API_BASE}/{job}:run", json=body, timeout=_REQUEST_TIMEOUT_SECONDS)
            response.raise_for_status()
    except (GoogleAuthError, RequestException) as err:
        reason = _describe(err=err)
        log.warning(f"Health sync job did not start: {reason}")
        raise SyncStartError(reason) from err
    log.info("Health sync job started")
