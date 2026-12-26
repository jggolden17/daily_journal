"""Copy Fitbit sleep times (asleep, awake, out of bed) and naps into the journal's metrics where the user has none (G1)."""

import datetime as dt
import uuid
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.db.models.journal.metrics import MetricsModel
from api.db.models.journal.threads import ThreadsModel
from api.services.health.nights import HOME_ZONE
from api.services.health.reader import HealthReader
from api.services.health.sources import FILLABLE_FIELDS, GOOGLE, OURA, google_values, plan_fill
from api.services.health.zones import day_zones
from api.utils.logger import log


@dataclass(slots=True)
class FillResult:
    available: bool
    dry_run: bool
    filled_dates: list[dt.date] = field(default_factory=list)
    fields_filled: int = 0


class HealthFillService:
    """Fill a user's empty sleep fields from the health store."""

    def __init__(self, session: AsyncSession, reader: HealthReader) -> None:
        self.session = session
        self.reader = reader

    async def fill(self, *, user_id: uuid.UUID, start: dt.date, end: dt.date, dry_run: bool) -> FillResult:
        """Fill the user's metrics for days in [start, end] from the health store.

        Caller must check the user owns the health data. With dry_run, nothing is written. Returns available=False
        (and changes nothing) when the store cannot be read. Does not commit: the session's owner does.
        """
        days = await self.reader.daily(start, end)
        if days is None:
            return FillResult(available=False, dry_run=dry_run)

        zones = await day_zones(session=self.session, user_id=user_id, start=start, end=end)
        wanted = {date: google_values(day=day, zone=zones.get(date, HOME_ZONE)) for date, day in days.items()}
        wanted = {date: values for date, values in wanted.items() if values}
        result = FillResult(available=True, dry_run=dry_run)
        if not wanted:
            return result

        threads = (
            await self.session.execute(
                select(ThreadsModel).where(ThreadsModel.user_id == user_id, ThreadsModel.date.in_(wanted.keys()))
            )
        ).scalars().all()
        thread_by_date = {thread.date: thread for thread in threads}
        metrics = (
            await self.session.execute(
                select(MetricsModel).where(MetricsModel.thread_id.in_([thread.id for thread in threads]))
            )
        ).scalars().all() if threads else []
        metrics_by_thread = {metric.thread_id: metric for metric in metrics}

        for date in sorted(wanted):
            thread = thread_by_date.get(date)
            metric = metrics_by_thread.get(thread.id) if thread is not None else None
            stored = {} if metric is None else {name: getattr(metric, name) for name in FILLABLE_FIELDS}
            update = plan_fill(
                stored=stored,
                sources=None if metric is None else metric.field_sources,
                google=wanted[date],
                source=OURA if days[date].from_oura else GOOGLE,
            )
            if update is None:
                continue
            # A change of source alone (Oura nights first marked as Fitbit's) is written but not counted.
            if update.values:
                result.filled_dates.append(date)
                result.fields_filled += len(update.values)
            if dry_run:
                continue
            if thread is None:
                thread = ThreadsModel(user_id=user_id, date=date)
                self.session.add(thread)
                await self.session.flush()
            if metric is None:
                metric = MetricsModel(thread_id=thread.id)
                self.session.add(metric)
            for name, value in update.values.items():
                setattr(metric, name, value)
            metric.field_sources = update.field_sources or None

        await self.session.flush()
        verb = "Would fill" if dry_run else "Filled"
        log.info(f"{verb} {result.fields_filled} fields on {len(result.filled_dates)} days from health data ({start} to {end})")
        return result
