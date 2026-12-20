import datetime as dt
import os

from fastapi import APIRouter

from api.api_schemas.generic import SingleItemResponse
from api.api_schemas.ops.backups import BackupStatusSchema
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import BACKUPS_URL
from api.services.ops.backups import GcsBackupStatusSource, get_backup_status
from api.utils.utils import create_response

router = APIRouter(prefix="/" + BACKUPS_URL)


@router.get("/status", response_model=SingleItemResponse[BackupStatusSchema])
async def backup_status(current_user: CurrentUser) -> SingleItemResponse[BackupStatusSchema]:
    """Report when the last off-site backup was taken and whether the last run succeeded."""
    bucket = os.environ.get("BACKUP_BUCKET", "")
    source = GcsBackupStatusSource(bucket_name=bucket) if bucket else None
    status = await get_backup_status(source=source, now=dt.datetime.now(dt.timezone.utc))
    return create_response(status)
