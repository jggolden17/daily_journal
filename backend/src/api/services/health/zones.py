"""Which time zone the user was in on a day."""

import datetime as dt
import uuid
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models.journal.metrics import MetricsModel
from api.db.models.journal.threads import ThreadsModel


async def day_zones(*, session: AsyncSession, user_id: uuid.UUID, start: dt.date, end: dt.date) -> dict[dt.date, ZoneInfo]:
    """Return the zone of each day in [start, end] that has one set; the rest are at home (HOME_ZONE)."""
    rows = await session.execute(
        select(ThreadsModel.date, MetricsModel.timezone)
        .join(MetricsModel, MetricsModel.thread_id == ThreadsModel.id)
        .where(ThreadsModel.user_id == user_id, ThreadsModel.date.between(start, end), MetricsModel.timezone.is_not(None))
    )
    return {date: ZoneInfo(name) for date, name in rows.all()}
