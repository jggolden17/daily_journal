"""
Data manager for prompts, always scoped to one user.
"""

import uuid
from typing import Any, Sequence

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from api.db.base_data_manager import BaseDataManager
from api.db.models.prompts.prompts import PromptsModel


class PromptsDataManager(BaseDataManager[PromptsModel]):
    """Data manager for a user's prompts."""

    async def get_for_user(self, user_id: uuid.UUID, prompt_id: uuid.UUID) -> PromptsModel | None:
        """Get one of the user's prompts, or None if it doesn't exist or isn't theirs."""
        stmt = select(PromptsModel).where(PromptsModel.id == prompt_id, PromptsModel.user_id == user_id)
        return await self.get_one_or_none(stmt)

    async def list_for_user(self, user_id: uuid.UUID) -> list[PromptsModel]:
        """List all the user's prompts (hidden included), by category then position."""
        stmt = (
            select(PromptsModel)
            .where(PromptsModel.user_id == user_id)
            .order_by(
                PromptsModel.category,
                PromptsModel.position,
                PromptsModel.created_at,
                PromptsModel.id,
            )
        )
        result = await self.session.scalars(stmt)
        return list(result.all())

    async def builtin_keys_for_user(self, user_id: uuid.UUID) -> set[str]:
        """Get the built-in keys the user already has rows for."""
        stmt = select(PromptsModel.builtin_key).where(
            PromptsModel.user_id == user_id,
            PromptsModel.builtin_key.is_not(None),
        )
        result = await self.session.scalars(stmt)
        return {key for key in result.all() if key is not None}

    async def max_positions(self, user_id: uuid.UUID) -> dict[str, int]:
        """Get the highest position per category for the user."""
        stmt = (
            select(PromptsModel.category, func.max(PromptsModel.position))
            .where(PromptsModel.user_id == user_id)
            .group_by(PromptsModel.category)
        )
        result = await self.session.execute(stmt)
        return {category: position for category, position in result.all()}

    async def insert_builtins(self, rows: Sequence[dict[str, Any]]) -> None:
        """Insert built-in rows, skipping any the user already has.

        Concurrent first lists may both try to seed; the unique (user_id, builtin_key) makes that safe.
        """
        if not rows:
            return
        stmt = (
            pg_insert(PromptsModel)
            .values(list(rows))
            .on_conflict_do_nothing(index_elements=["user_id", "builtin_key"])
        )
        await self.session.execute(stmt)
        await self.session.flush()
