import datetime as dt
import uuid
from typing import TypeVar

from sqlalchemy import select
from sqlalchemy.orm import DeclarativeBase

from api.db.base_data_manager import BaseDataManager

TModel = TypeVar("TModel", bound=DeclarativeBase)


class ReflectionPeriodDataManager(BaseDataManager[TModel]):
    """Data manager for reflection tables using start/end period fields."""

    async def get_by_period(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
        end_date: dt.date,
    ) -> TModel | None:
        stmt = (
            select(self.model)
            .where(self.model.user_id == user_id)
            .where(self.model.start_date == start_date)
            .where(self.model.end_date == end_date)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_in_range(
        self,
        user_id: uuid.UUID,
        start_date: dt.date | None,
        end_date: dt.date | None,
    ) -> list[TModel]:
        stmt = select(self.model).where(self.model.user_id == user_id)
        if start_date is not None:
            stmt = stmt.where(self.model.start_date >= start_date)
        if end_date is not None:
            stmt = stmt.where(self.model.end_date <= end_date)
        stmt = stmt.order_by(self.model.start_date.asc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_next_prev(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
    ) -> tuple[TModel | None, TModel | None]:
        prev_stmt = (
            select(self.model)
            .where(self.model.user_id == user_id)
            .where(self.model.start_date < start_date)
            .order_by(self.model.start_date.desc())
            .limit(1)
        )
        next_stmt = (
            select(self.model)
            .where(self.model.user_id == user_id)
            .where(self.model.start_date > start_date)
            .order_by(self.model.start_date.asc())
            .limit(1)
        )
        prev_result = await self.session.execute(prev_stmt)
        next_result = await self.session.execute(next_stmt)
        return prev_result.scalar_one_or_none(), next_result.scalar_one_or_none()
