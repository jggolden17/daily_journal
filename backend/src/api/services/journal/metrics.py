import datetime as dt
import uuid
from typing import Sequence

from api.api_schemas.generic import PageParams, SortParams
from api.db.data_managers.journal.metrics import MetricsDataManager
from api.db.models.journal.metrics import MetricsModel
from api.api_schemas.journal.metrics import (
    MetricCreateSchema,
    MetricPatchSchema,
)
from api.services.base_service import BaseService
from sqlalchemy.ext.asyncio import AsyncSession


def populate_create_model(
    schema: MetricCreateSchema,
    current_time: dt.datetime,
):
    """convert MetricCreateSchema to MetricsModel instance."""
    schema_dict = schema.model_dump()
    schema_dict.update(
        {
            "created_at": current_time,
            "updated_at": current_time,
        }
    )

    # if awoke at set but out of bed not, default to awoke at time
    awoke_at = schema_dict.get("awoke_at")
    out_of_bed_at = schema_dict.get("out_of_bed_at")
    if awoke_at and not out_of_bed_at:
        schema_dict.update({"out_of_bed_at": awoke_at})

    return MetricsModel(**schema_dict)


class MetricsService(
    BaseService[
        MetricsDataManager,
        MetricsModel,
        MetricCreateSchema,
        MetricPatchSchema,
    ]
):
    """service for managing journal metrics."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            data_manager=MetricsDataManager,
            model=MetricsModel,
            create_schema=MetricCreateSchema,
            patch_schema=MetricPatchSchema,
            to_create_model=populate_create_model,
        )

    async def get_all_paginated_with_thread(
        self,
        user_id: uuid.UUID,
        ids: Sequence[uuid.UUID] | None,
        page_params: PageParams,
        sort_params: SortParams,
        start_date: dt.date | None = None,
        end_date: dt.date | None = None,
    ) -> tuple[list[tuple[MetricsModel, dt.date]], int]:
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_all_paginated_with_thread(
            user_id,
            ids,
            page_params,
            sort_params,
            start_date=start_date,
            end_date=end_date,
        )
