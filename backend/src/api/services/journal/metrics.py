import datetime as dt
import uuid
from typing import Any, Iterable, Sequence

from api.api_schemas.generic import PageParams, SortParams
from api.db.data_managers.journal.metrics import MetricsDataManager
from api.db.models.journal.metrics import MetricsModel
from api.api_schemas.journal.metrics import (
    MetricCreateSchema,
    MetricPatchSchema,
)
from api.api_schemas.journal.metrics import MetricUpsertSchema
from api.services.base_service import BaseService
from api.services.health.sources import FILLABLE_FIELDS, MANUAL, apply_user_save
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

# A page cached from before these existed saves the whole day without them: keep what is stored.
_NEWER_FIELDS = frozenset({"went_to_bed_at", "awake_periods", "timezone"})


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
            "field_sources": {
                name: MANUAL for name in FILLABLE_FIELDS if schema_dict.get(name) not in (None, [])
            }
            or None,
        }
    )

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

    async def _stored_fillable(self, *, column: str, keys: Iterable[Any]) -> dict[Any, dict[str, Any]]:
        # Plain rows, not ORM objects: cached objects would be handed back stale by the upsert's RETURNING.
        keys = list(keys)
        if not keys:
            return {}
        columns = [getattr(MetricsModel, name) for name in (column, *FILLABLE_FIELDS, "timezone", "field_sources")]
        rows = (await self.session.execute(select(*columns).where(columns[0].in_(keys)))).mappings().all()
        return {row[column]: dict(row) for row in rows}

    async def upsert(
        self,
        schemas: list[MetricUpsertSchema],
        *,
        unique_constr_cols: Iterable[str],
        blocked_update_fields: Iterable[str] = ("id", "created_at"),
    ) -> list[MetricsModel]:
        """Upsert by thread, keeping track of which sleep values are the user's and which were imported."""
        if not schemas:
            return []
        stored_by_thread = await self._stored_fillable(column="thread_id", keys=[s.thread_id for s in schemas])
        rows: list[dict[str, Any]] = []
        for schema in schemas:
            row = schema.model_dump()
            stored = stored_by_thread.get(schema.thread_id)
            update = apply_user_save(
                stored=stored,
                sources=None if stored is None else stored["field_sources"],
                incoming={name: row[name] for name in FILLABLE_FIELDS if name not in _NEWER_FIELDS - schema.model_fields_set},
            )
            for name in _NEWER_FIELDS - schema.model_fields_set:
                row[name] = None if stored is None else stored[name]
            row.update(update.values)
            row["field_sources"] = update.field_sources or None
            rows.append(row)
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.upsert_rows(
            rows, unique_constr_cols=unique_constr_cols, blocked_update_fields=blocked_update_fields
        )

    async def patch(self, schemas: list[MetricPatchSchema]) -> list[MetricsModel]:
        """Patch by id, keeping track of which sleep values are the user's and which came from Fitbit."""
        stored_by_id = await self._stored_fillable(column="id", keys=[s.id for s in schemas])
        adjusted: list[MetricPatchSchema] = []
        sources_by_id: dict[uuid.UUID, dict[str, str]] = {}
        for schema in schemas:
            stored = stored_by_id.get(schema.id)
            dumped = schema.model_dump()
            incoming = {name: dumped[name] for name in FILLABLE_FIELDS if name in schema.model_fields_set}
            if stored is None or not incoming:
                adjusted.append(schema)
                continue
            update = apply_user_save(
                stored=stored,
                sources=stored["field_sources"],
                incoming=incoming,
            )
            adjusted.append(schema.model_copy(update=update.values))
            sources_by_id[schema.id] = update.field_sources
        patched = await super().patch(schemas=adjusted)
        for model in patched:
            if model.id in sources_by_id:
                model.field_sources = sources_by_id[model.id] or None
        await self.session.flush()
        return patched

