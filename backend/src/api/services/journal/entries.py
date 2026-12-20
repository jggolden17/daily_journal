import datetime as dt
import uuid
from typing import TYPE_CHECKING, Protocol, Sequence
from api.db.data_managers.journal.entries import EntriesDataManager
from api.db.models.journal.entries import EntriesModel
from api.api_schemas.journal.entries import (
    EntryCreateSchema,
    EntryPatchSchema,
    EncryptedPatchSchema,
)
from api.services.base_service import BaseService
from api.services.journal.threads import ThreadsService
from api.api_schemas.journal.threads import ThreadUpsertSchema
from api.utils.encryption import get_encryption_service
from api.db.base_data_manager import DataValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from api.utils.logger import log

if TYPE_CHECKING:
    # avoids a circular import only used for type checking threads..
    from api.db.models.journal.threads import ThreadsModel
    from api.api_schemas.generic import PageParams, SortParams


class DecryptedEntryModel(Protocol):
    """EntriesModel with decrypted raw_markdown attribute"""

    id: uuid.UUID
    thread_id: uuid.UUID
    encrypted_markdown: str | None
    raw_markdown: str | None
    written_at: dt.datetime
    created_at: dt.datetime
    updated_at: dt.datetime


def populate_create_model(
    schema: EntryCreateSchema,
    current_time: dt.datetime,
):
    """Convert EntryCreateSchema to EntriesModel instance."""
    encryption_service = get_encryption_service()
    schema_dict = schema.model_dump()

    # don't store raw md, encrypt it first
    raw_markdown = schema_dict.pop("raw_markdown", None)
    if raw_markdown is not None:
        try:
            encrypted_markdown = encryption_service.encrypt(raw_markdown)
            if encrypted_markdown is None:
                log.error("populate_create_model() - encryption returned None")
                raise ValueError(
                    "Encryption returned None - data would be stored unencrypted"
                )
            schema_dict["encrypted_markdown"] = encrypted_markdown
        except Exception as e:

            raise ValueError(
                f"Encryption failed - cannot store unencrypted data: {e}"
            ) from e

    # omit a missing id so the model's uuid4 default applies
    if schema_dict.get("id") is None:
        schema_dict.pop("id", None)
    written_at = schema_dict.pop("written_at", None) or current_time
    schema_dict.update(
        {
            "created_at": current_time,
            "updated_at": current_time,
            "written_at": written_at,
        }
    )

    return EntriesModel(**schema_dict)


class EntriesService(
    BaseService[
        EntriesDataManager,
        EntriesModel,
        EntryCreateSchema,
        EntryPatchSchema,
    ]
):
    """service for managing journal entries."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(
            session,
            data_manager=EntriesDataManager,
            model=EntriesModel,
            create_schema=EntryCreateSchema,
            patch_schema=EntryPatchSchema,
            to_create_model=populate_create_model,
        )
        self._encryption_service = get_encryption_service()

    def _decrypt_entry(self, entry: EntriesModel) -> DecryptedEntryModel:
        """Decrypt encrypted_markdown field in an entry model and set as raw_markdown."""
        if entry.encrypted_markdown is not None:
            encrypted_value = entry.encrypted_markdown
            decrypted = self._encryption_service.decrypt(encrypted_value)
            # seen issues w type checker & SQLAlchemy mapped columns, so use setattr here
            setattr(entry, "raw_markdown", decrypted)
        return entry  # type: ignore[return-value]

    def _decrypt_entries(
        self, entries: list[EntriesModel]
    ) -> list[DecryptedEntryModel]:
        """Decrypt encrypted_markdown field in a list of entry models."""
        for entry in entries:
            self._decrypt_entry(entry)
        return entries  # type: ignore[return-value]

    async def _prevent_sqlalch_tracking_entries_further(
        self, entries: list[EntriesModel]
    ) -> None:
        """without this, when decrypting, sqlalch will overwrite the encrypted data with the decrypted data on commit,
        which makes the entire encryption process pointless. This works, tells sqlalch to ignore enries.
        Call before decrypyting
        """
        # Ensure encrypted data is flushed to database before expunging
        await self.session.flush()
        for entry in entries:
            try:
                self.session.expunge(entry)
            except Exception as e:
                log.warning(f"Failed to expunge entry {entry.id}: {e}")

    async def create_with_encryption(
        self,
        schemas: list[EntryCreateSchema],
    ) -> list[DecryptedEntryModel]:
        """Create entries with encrypted markdown and return decrypted."""
        entries = await super().create(schemas=schemas)
        await self._prevent_sqlalch_tracking_entries_further(entries)
        return self._decrypt_entries(entries)

    async def _check_expected_versions(self, schemas: list[EntryPatchSchema]) -> None:
        expected = {
            schema.id: schema.expected_updated_at
            for schema in schemas
            if schema.expected_updated_at is not None
        }
        if not expected:
            return
        data_manager_inst = self.data_manager(self.session, self.model)
        for entry in await data_manager_inst.get_many_by_ids(list(expected)):
            if entry.updated_at != expected[entry.id]:
                raise DataValidationError(
                    f"Entry {entry.id} was changed elsewhere since {expected[entry.id].isoformat()}",
                    code=409,
                )

    async def patch_with_encryption(
        self,
        schemas: list[EntryPatchSchema],
    ) -> list[DecryptedEntryModel]:
        """
        Patch entries with encrypted markdown and return decrypted.

        Raises DataValidationError(409) if any schema's expected_updated_at no longer matches.
        """
        await self._check_expected_versions(schemas)

        # encrypt md before patching
        encrypted_schemas: list[EncryptedPatchSchema] = []
        for schema in schemas:
            schema_dict = schema.model_dump(exclude_unset=True)
            schema_dict.pop("expected_updated_at", None)
            raw_markdown = schema_dict.pop("raw_markdown", None)
            if raw_markdown is not None:
                try:
                    encrypted_markdown = self._encryption_service.encrypt(raw_markdown)
                    if encrypted_markdown is None:
                        raise ValueError("Encryption returned None during patch")
                    schema_dict["encrypted_markdown"] = encrypted_markdown
                except Exception as e:
                    raise ValueError(f"Encryption failed during patch: {e}") from e
            encrypted_schemas.append(EncryptedPatchSchema(**schema_dict))

        entries = await super().patch(schemas=encrypted_schemas)  # type: ignore[arg-type]
        await self._prevent_sqlalch_tracking_entries_further(entries)
        return self._decrypt_entries(entries)

    async def get_one_or_none_by_id_with_decryption(
        self,
        id: uuid.UUID,
    ) -> DecryptedEntryModel | None:
        """Get entry by ID and decrypt encrypted_markdown."""
        entry = await super().get_one_or_none_by_id(id)
        if entry:
            return self._decrypt_entry(entry)
        return None

    async def get_all_paginated_with_decryption(
        self,
        ids: Sequence[uuid.UUID] | None,
        page_params: "PageParams",
        sort_params: "SortParams",
    ) -> tuple[list[DecryptedEntryModel], int]:
        """Get paginated entries and decrypt encrypted_markdown."""
        entries, total = await super().get_all_paginated(
            ids=ids,
            page_params=page_params,
            sort_params=sort_params,
        )
        return (self._decrypt_entries(entries), total)

    async def get_entries_by_date(
        self, user_id: uuid.UUID, date: dt.date
    ) -> list[tuple[DecryptedEntryModel, "ThreadsModel"]]:
        """get all entries for a specific date with their threads."""
        data_manager_inst = self.data_manager(self.session, self.model)
        entries_with_threads = await data_manager_inst.get_entries_by_date(
            user_id, date
        )
        # Decrypt encrypted_markdown for all entries
        # expunge entries before decrypting to prevent SQLAlchemy from writing decrypted values back
        entries_list = [entry for entry, _ in entries_with_threads]
        await self._prevent_sqlalch_tracking_entries_further(entries_list)
        decrypted_results = [
            (self._decrypt_entry(entry), thread)
            for entry, thread in zip(
                entries_list, [thread for _, thread in entries_with_threads]
            )
        ]
        return decrypted_results

    async def get_days_with_entries(
        self, user_id: uuid.UUID, start_date: dt.date, end_date: dt.date
    ) -> set[dt.date]:
        """
        get all dates in a range that have at least one entry.
        """
        data_manager_inst = self.data_manager(self.session, self.model)
        return await data_manager_inst.get_dates_with_entries(
            user_id, start_date, end_date
        )

    async def get_calendar_data(
        self, user_id: uuid.UUID, start_date: dt.date, end_date: dt.date
    ) -> dict[dt.date, dict[str, bool]]:
        """
        Get calendar data with entry and metrics status flags for each date in range.
        Returns a dict mapping date -> status flags.
        """
        from sqlalchemy import select, func
        from api.db.models.journal.threads import ThreadsModel
        from api.db.models.journal.metrics import MetricsModel

        # Query threads with left join to metrics
        threads_with_metrics_stmt = (
            select(
                ThreadsModel.id,
                ThreadsModel.date,
                MetricsModel.id.label("metrics_id"),
                MetricsModel.awoke_at,
                MetricsModel.asleep_by,
                MetricsModel.sleep_quality,
                MetricsModel.overall_mood,
            )
            .outerjoin(MetricsModel, ThreadsModel.id == MetricsModel.thread_id)
            .where(ThreadsModel.user_id == user_id)
            .where(ThreadsModel.date >= start_date)
            .where(ThreadsModel.date <= end_date)
        )

        result = await self.session.execute(threads_with_metrics_stmt)
        threads_data = result.all()

        # Get entry counts for all threads
        thread_ids = [row.id for row in threads_data]
        entry_counts: dict[uuid.UUID, int] = {}
        if thread_ids:
            entry_count_stmt = (
                select(
                    EntriesModel.thread_id, func.count(EntriesModel.id).label("count")
                )
                .where(EntriesModel.thread_id.in_(thread_ids))
                .group_by(EntriesModel.thread_id)
            )
            entry_count_result = await self.session.execute(entry_count_stmt)
            entry_counts = {
                row.thread_id: int(row.count)  # type: ignore[call-overload]
                for row in entry_count_result.all()
            }

        calendar_data: dict[dt.date, dict[str, bool]] = {}

        for row in threads_data:
            date = row.date
            thread_id = row.id
            entry_count = entry_counts.get(thread_id, 0)
            has_entry = entry_count > 0
            has_metrics = row.metrics_id is not None

            # Check if sleep metrics are present (all three fields)
            has_sleep_metrics = (
                has_metrics
                and row.awoke_at is not None
                and row.asleep_by is not None
                and row.sleep_quality is not None
            )

            # Check if metrics are complete (sleep metrics + overall_mood)
            has_complete_metrics = has_sleep_metrics and row.overall_mood is not None

            calendar_data[date] = {
                "has_entry": has_entry,
                "has_metrics": has_metrics,
                "has_sleep_metrics": has_sleep_metrics,
                "has_complete_metrics": has_complete_metrics,
            }

        return calendar_data

    async def get_entry_by_id_with_thread(
        self, entry_id: uuid.UUID
    ) -> tuple[DecryptedEntryModel, "ThreadsModel"] | None:
        """
        Get entry by ID with its thread and decrypt encrypted_markdown.
        """
        data_manager_inst = self.data_manager(self.session, self.model)
        result = await data_manager_inst.get_entry_with_thread(entry_id)

        if not result:
            return None

        entry, thread = result
        # Decrypt the entry
        await self._prevent_sqlalch_tracking_entries_further([entry])
        decrypted_entry = self._decrypt_entry(entry)
        return (decrypted_entry, thread)

    async def _get_existing_for_idempotent_create(
        self, entry_id: uuid.UUID, user_id: uuid.UUID, date: dt.date
    ) -> DecryptedEntryModel | None:
        result = await self.get_entry_by_id_with_thread(entry_id)
        if result is None:
            return None
        entry, thread = result
        # same message for both so a foreign id reveals nothing about its owner
        if thread.user_id != user_id or thread.date != date:
            raise DataValidationError(
                f"Entry id {entry_id} is already in use", code=409
            )
        return entry

    async def create_entry_with_thread(
        self,
        user_id: uuid.UUID,
        date: dt.date,
        raw_markdown: str | None = None,
        entry_id: uuid.UUID | None = None,
        written_at: dt.datetime | None = None,
    ) -> DecryptedEntryModel:
        """
        Create an entry and upsert the thread for the given date.

        With entry_id, creation is idempotent: if that entry already exists for this user and
        date it is returned unchanged (content is never overwritten by a repeated create).
        Raises DataValidationError(409) if the id belongs to another user or date.
        """
        if entry_id is not None:
            existing = await self._get_existing_for_idempotent_create(
                entry_id=entry_id, user_id=user_id, date=date
            )
            if existing is not None:
                log.info(f"Idempotent create: entry {entry_id} already exists")
                return existing

        try:
            return await self._create_entry_and_thread(
                user_id=user_id,
                date=date,
                raw_markdown=raw_markdown,
                entry_id=entry_id,
                written_at=written_at,
            )
        except DataValidationError as err:
            # a concurrent create with the same id won the insert race (add_rows has rolled back)
            if entry_id is None or err.code != 409:
                raise
            existing = await self._get_existing_for_idempotent_create(
                entry_id=entry_id, user_id=user_id, date=date
            )
            if existing is None:
                raise
            log.info(f"Idempotent create: entry {entry_id} created concurrently")
            return existing

    async def _create_entry_and_thread(
        self,
        user_id: uuid.UUID,
        date: dt.date,
        raw_markdown: str | None,
        entry_id: uuid.UUID | None,
        written_at: dt.datetime | None,
    ) -> DecryptedEntryModel:
        threads_service = ThreadsService(self.session)
        thread_schema = ThreadUpsertSchema(user_id=user_id, date=date)
        threads = await threads_service.upsert(
            schemas=[thread_schema],
            unique_constr_cols=("user_id", "date"),
            blocked_update_fields=["id", "created_at"],
        )

        if not threads:
            raise ValueError("Failed to create or retrieve thread")
        if len(threads) != 1:
            raise ValueError(f"Expected exactly one thread, but got {len(threads)}")
        thread = threads[0]

        entry_schema = EntryCreateSchema(
            thread_id=thread.id,
            raw_markdown=raw_markdown,
            id=entry_id,
            written_at=written_at,
        )
        entries = await self.create_with_encryption(schemas=[entry_schema])

        if not entries:
            raise ValueError("Failed to create entry")

        if len(entries) != 1:
            raise ValueError(f"Expected exactly one entry, but got {len(entries)}")
        return entries[0]

    async def delete_entry_with_thread_cleanup(self, entry_id: uuid.UUID) -> None:
        """
        delete an entry and its thread if it's the last entry in the thread.
        """
        data_manager_inst = self.data_manager(self.session, self.model)
        result = await data_manager_inst.get_entry_with_thread(entry_id)

        if not result:
            raise DataValidationError(
                f"Entry not found for id {entry_id}",
                code=404,
            )

        entry, _ = result
        thread_id = entry.thread_id

        await self.delete(ids=[entry_id])

        entry_count = await data_manager_inst.count_entries_in_thread(thread_id)

        # If no other entries exist, delete the thread
        if entry_count == 0:
            threads_service = ThreadsService(self.session)
            await threads_service.delete(ids=[thread_id])
