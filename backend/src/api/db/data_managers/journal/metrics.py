"""Data manager for journal metrics with thread-date join queries."""

import datetime as dt
import uuid
from typing import Sequence

from sqlalchemy import select

from api.api_schemas.generic import PageParams, SortParams
from api.db.base_data_manager import BaseDataManager, DataValidationError
from api.db.models.journal.metrics import MetricsModel
from api.db.models.journal.threads import ThreadsModel


class MetricsDataManager(BaseDataManager[MetricsModel]):
    """Data manager for metrics with thread-date join queries."""

    async def get_all_paginated_with_thread(
        self,
        user_id: uuid.UUID,
        ids: Sequence[uuid.UUID] | None,
        page_params: PageParams,
        sort_params: SortParams,
        start_date: dt.date | None = None,
        end_date: dt.date | None = None,
    ) -> tuple[list[tuple[MetricsModel, dt.date]], int]:
        stmt = (
            select(MetricsModel, ThreadsModel.date)
            .join(ThreadsModel, MetricsModel.thread_id == ThreadsModel.id)
            .where(ThreadsModel.user_id == user_id)
        )

        if ids:
            stmt = stmt.where(MetricsModel.id.in_(ids))

        if start_date is not None:
            stmt = stmt.where(ThreadsModel.date >= start_date)
        if end_date is not None:
            stmt = stmt.where(ThreadsModel.date <= end_date)

        sort_by = sort_params.sort_by
        direction = sort_params.sort_direction.lower()

        if sort_by == "date":
            sort_col = ThreadsModel.date
        else:
            sort_col = MetricsModel.__table__.c.get(sort_by)
            if sort_col is None:
                valid_cols = list(MetricsModel.__table__.c.keys()) + ["date"]
                raise DataValidationError(
                    f"Invalid sort column '{sort_by}'. Valid columns: {valid_cols}",
                )

        if direction not in {"asc", "desc"}:
            raise DataValidationError(
                f"sort_direction must be 'asc' or 'desc', but got '{direction}'",
            )

        stmt = stmt.order_by(sort_col.desc() if direction == "desc" else sort_col)

        total = await self.get_count(stmt)

        stmt_paged = stmt.limit(page_params.page_size).offset(
            (page_params.current_page - 1) * page_params.page_size
        )
        result = await self.session.execute(stmt_paged)
        rows = [(row[0], row[1]) for row in result.all()]

        return rows, total
