import datetime as dt
import uuid
from typing import TYPE_CHECKING

from sqlalchemy.ext.asyncio import AsyncSession

from api.db.data_managers.reflections.reflections import ReflectionPeriodDataManager
from api.services.base_service import BaseService, get_utc_now
from api.db.models.reflections.metrics import (
    WeeklyReflectionMetricsModel,
    MonthlyReflectionMetricsModel,
)
from api.api_schemas.reflections.metrics import (
    WeeklyReflectionMetricCreateSchema,
    WeeklyReflectionMetricPatchSchema,
    WeeklyReflectionMetricUpsertSchema,
    MonthlyReflectionMetricCreateSchema,
    MonthlyReflectionMetricPatchSchema,
    MonthlyReflectionMetricUpsertSchema,
)

if TYPE_CHECKING:
    from api.api_schemas.generic import PageParams, SortParams


def build_metric_create_model(model_cls):
    def _populate(schema, current_time: dt.datetime):
        schema_dict = schema.model_dump()
        schema_dict.update(
            {
                "created_at": current_time,
                "updated_at": current_time,
            }
        )
        return model_cls(**schema_dict)

    return _populate


class WeeklyReflectionMetricsService(
    BaseService[
        ReflectionPeriodDataManager,
        WeeklyReflectionMetricsModel,
        WeeklyReflectionMetricCreateSchema,
        WeeklyReflectionMetricPatchSchema,
    ]
):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            data_manager=ReflectionPeriodDataManager,
            model=WeeklyReflectionMetricsModel,
            create_schema=WeeklyReflectionMetricCreateSchema,
            patch_schema=WeeklyReflectionMetricPatchSchema,
            to_create_model=build_metric_create_model(WeeklyReflectionMetricsModel),
        )

    async def get_by_period(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
        end_date: dt.date,
    ) -> WeeklyReflectionMetricsModel | None:
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_by_period(user_id, start_date, end_date)

    async def upsert_by_period(
        self,
        schemas: list[WeeklyReflectionMetricUpsertSchema],
    ) -> list[WeeklyReflectionMetricsModel]:
        current_time = get_utc_now()
        upsert_dicts = [schema.model_dump() for schema in schemas]
        for row in upsert_dicts:
            row.update({"updated_at": current_time, "created_at": current_time})
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.upsert_rows(
            upsert_dicts,
            unique_constr_cols=("user_id", "start_date", "end_date"),
            blocked_update_fields=("id", "created_at"),
        )


class MonthlyReflectionMetricsService(
    BaseService[
        ReflectionPeriodDataManager,
        MonthlyReflectionMetricsModel,
        MonthlyReflectionMetricCreateSchema,
        MonthlyReflectionMetricPatchSchema,
    ]
):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            data_manager=ReflectionPeriodDataManager,
            model=MonthlyReflectionMetricsModel,
            create_schema=MonthlyReflectionMetricCreateSchema,
            patch_schema=MonthlyReflectionMetricPatchSchema,
            to_create_model=build_metric_create_model(MonthlyReflectionMetricsModel),
        )

    async def get_by_period(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
        end_date: dt.date,
    ) -> MonthlyReflectionMetricsModel | None:
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_by_period(user_id, start_date, end_date)

    async def upsert_by_period(
        self,
        schemas: list[MonthlyReflectionMetricUpsertSchema],
    ) -> list[MonthlyReflectionMetricsModel]:
        current_time = get_utc_now()
        upsert_dicts = [schema.model_dump() for schema in schemas]
        for row in upsert_dicts:
            row.update({"updated_at": current_time, "created_at": current_time})
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.upsert_rows(
            upsert_dicts,
            unique_constr_cols=("user_id", "start_date", "end_date"),
            blocked_update_fields=("id", "created_at"),
        )
