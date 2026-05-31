import datetime as dt
import uuid
from typing import Protocol, Sequence, TypeVar, Generic, Callable, Iterable, TYPE_CHECKING

from sqlalchemy.ext.asyncio import AsyncSession

from api.db.data_managers.reflections.reflections import ReflectionPeriodDataManager
from api.services.base_service import BaseService, get_utc_now
from api.utils.encryption import get_encryption_service
from api.utils.logger import log

from api.db.models.reflections.reflections import (
    WeeklyReflectionsModel,
    MonthlyReflectionsModel,
)
from api.api_schemas.reflections.reflections import (
    WeeklyReflectionCreateSchema,
    WeeklyReflectionPatchSchema,
    WeeklyReflectionEncryptedPatchSchema,
    WeeklyReflectionUpsertSchema,
    MonthlyReflectionCreateSchema,
    MonthlyReflectionPatchSchema,
    MonthlyReflectionEncryptedPatchSchema,
    MonthlyReflectionUpsertSchema,
)

if TYPE_CHECKING:
    from api.api_schemas.generic import PageParams, SortParams

TModel = TypeVar("TModel")
CreateSchemaType = TypeVar("CreateSchemaType")
PatchSchemaType = TypeVar("PatchSchemaType")
UpsertSchemaType = TypeVar("UpsertSchemaType")

ToCreateModelFn = Callable[[CreateSchemaType, "dt.datetime"], TModel]


class DecryptedReflectionModel(Protocol):
    """Reflection model with decrypted raw_markdown attribute."""

    id: uuid.UUID
    user_id: uuid.UUID
    encrypted_markdown: str | None
    raw_markdown: str | None
    written_at: dt.datetime
    start_date: dt.date
    end_date: dt.date
    created_at: dt.datetime
    updated_at: dt.datetime


def build_reflection_create_model(model_cls: type[TModel]) -> ToCreateModelFn:
    def _populate(schema: CreateSchemaType, current_time: dt.datetime):
        encryption_service = get_encryption_service()
        schema_dict = schema.model_dump()

        raw_markdown = schema_dict.pop("raw_markdown", None)
        if raw_markdown is not None:
            encrypted_markdown = encryption_service.encrypt(raw_markdown)
            if encrypted_markdown is None:
                raise ValueError("Encryption returned None - data would be stored unencrypted")
            schema_dict["encrypted_markdown"] = encrypted_markdown

        if schema_dict.get("written_at") is None:
            schema_dict["written_at"] = current_time

        schema_dict.update(
            {
                "created_at": current_time,
                "updated_at": current_time,
            }
        )

        return model_cls(**schema_dict)

    return _populate


class BaseReflectionService(
    BaseService[
        ReflectionPeriodDataManager,
        TModel,
        CreateSchemaType,
        PatchSchemaType,
    ],
    Generic[TModel, CreateSchemaType, PatchSchemaType, UpsertSchemaType],
):
    def __init__(
        self,
        session: AsyncSession,
        model: type[TModel],
        create_schema: type[CreateSchemaType],
        patch_schema: type[PatchSchemaType],
        to_create_model: ToCreateModelFn,
    ) -> None:
        super().__init__(
            session,
            data_manager=ReflectionPeriodDataManager,
            model=model,
            create_schema=create_schema,
            patch_schema=patch_schema,
            to_create_model=to_create_model,
        )
        self._encryption_service = get_encryption_service()

    def _decrypt_reflection(self, reflection: TModel) -> DecryptedReflectionModel:
        encrypted_value = getattr(reflection, "encrypted_markdown", None)
        if encrypted_value is not None:
            decrypted = self._encryption_service.decrypt(encrypted_value)
            setattr(reflection, "raw_markdown", decrypted)
        return reflection  # type: ignore[return-value]

    def _decrypt_reflections(self, reflections: list[TModel]) -> list[DecryptedReflectionModel]:
        for reflection in reflections:
            self._decrypt_reflection(reflection)
        return reflections  # type: ignore[return-value]

    async def _prevent_sqlalch_tracking(self, reflections: list[TModel]) -> None:
        await self.session.flush()
        for reflection in reflections:
            try:
                self.session.expunge(reflection)
            except Exception as e:
                log.warning(f"Failed to expunge reflection {getattr(reflection, 'id', None)}: {e}")

    async def create_with_encryption(
        self,
        schemas: list[CreateSchemaType],
    ) -> list[DecryptedReflectionModel]:
        reflections = await super().create(schemas=schemas)
        await self._prevent_sqlalch_tracking(reflections)
        return self._decrypt_reflections(reflections)

    async def patch_with_encryption(
        self,
        schemas: list[PatchSchemaType],
        encrypted_patch_schema: type[PatchSchemaType],
    ) -> list[DecryptedReflectionModel]:
        encrypted_schemas: list[PatchSchemaType] = []
        for schema in schemas:
            schema_dict = schema.model_dump(exclude_unset=True)
            raw_markdown = schema_dict.pop("raw_markdown", None)
            if raw_markdown is not None:
                encrypted_markdown = self._encryption_service.encrypt(raw_markdown)
                if encrypted_markdown is None:
                    raise ValueError("Encryption returned None during patch")
                schema_dict["encrypted_markdown"] = encrypted_markdown
            encrypted_schemas.append(encrypted_patch_schema(**schema_dict))

        reflections = await super().patch(schemas=encrypted_schemas)
        await self._prevent_sqlalch_tracking(reflections)
        return self._decrypt_reflections(reflections)

    async def upsert_with_encryption(
        self,
        schemas: list[UpsertSchemaType],
        *,
        unique_constr_cols: Iterable[str],
        blocked_update_fields: Iterable[str] = ("id", "created_at"),
    ) -> list[DecryptedReflectionModel]:
        current_time = get_utc_now()
        upsert_dicts: list[dict] = []
        for schema in schemas:
            schema_dict = schema.model_dump()
            raw_markdown = schema_dict.pop("raw_markdown", None)
            if raw_markdown is not None:
                encrypted_markdown = self._encryption_service.encrypt(raw_markdown)
                if encrypted_markdown is None:
                    raise ValueError("Encryption returned None during upsert")
                schema_dict["encrypted_markdown"] = encrypted_markdown
            if schema_dict.get("written_at") is None:
                schema_dict["written_at"] = current_time
            schema_dict.update(
                {
                    "created_at": current_time,
                    "updated_at": current_time,
                }
            )
            upsert_dicts.append(schema_dict)

        data_manager_inst = self.data_manager(self.session, self.model)
        reflections = await data_manager_inst.upsert_rows(
            upsert_dicts,
            unique_constr_cols=unique_constr_cols,
            blocked_update_fields=blocked_update_fields,
        )
        await self._prevent_sqlalch_tracking(reflections)
        return self._decrypt_reflections(reflections)

    async def get_all_paginated_with_decryption(
        self,
        ids: Sequence[uuid.UUID] | None,
        page_params: "PageParams",
        sort_params: "SortParams",
    ) -> tuple[list[DecryptedReflectionModel], int]:
        reflections, total = await super().get_all_paginated(
            ids=ids,
            page_params=page_params,
            sort_params=sort_params,
        )
        await self._prevent_sqlalch_tracking(reflections)
        return (self._decrypt_reflections(reflections), total)

    async def get_by_period_with_decryption(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
        end_date: dt.date,
    ) -> DecryptedReflectionModel | None:
        data_manager_inst = self.data_manager(self.session, self.model)
        reflection = await data_manager_inst.get_by_period(user_id, start_date, end_date)
        if reflection:
            await self._prevent_sqlalch_tracking([reflection])
            return self._decrypt_reflection(reflection)
        return None

    async def get_in_range(
        self,
        user_id: uuid.UUID,
        start_date: dt.date | None,
        end_date: dt.date | None,
    ) -> list[TModel]:
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_in_range(user_id, start_date, end_date)

    async def get_next_prev(
        self,
        user_id: uuid.UUID,
        start_date: dt.date,
    ) -> tuple[TModel | None, TModel | None]:
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_next_prev(user_id, start_date)


class WeeklyReflectionsService(
    BaseReflectionService[
        WeeklyReflectionsModel,
        WeeklyReflectionCreateSchema,
        WeeklyReflectionPatchSchema,
        WeeklyReflectionUpsertSchema,
    ]
):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            model=WeeklyReflectionsModel,
            create_schema=WeeklyReflectionCreateSchema,
            patch_schema=WeeklyReflectionPatchSchema,
            to_create_model=build_reflection_create_model(WeeklyReflectionsModel),
        )


class MonthlyReflectionsService(
    BaseReflectionService[
        MonthlyReflectionsModel,
        MonthlyReflectionCreateSchema,
        MonthlyReflectionPatchSchema,
        MonthlyReflectionUpsertSchema,
    ]
):
    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            model=MonthlyReflectionsModel,
            create_schema=MonthlyReflectionCreateSchema,
            patch_schema=MonthlyReflectionPatchSchema,
            to_create_model=build_reflection_create_model(MonthlyReflectionsModel),
        )
