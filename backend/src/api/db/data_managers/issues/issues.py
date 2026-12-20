"""
Data manager for issues, always scoped to one user.
"""

import uuid

from sqlalchemy import func, select

from api.api_schemas.generic import PageParams
from api.db.base_data_manager import BaseDataManager
from api.db.models.issues.issues import IssuesModel


class IssuesDataManager(BaseDataManager[IssuesModel]):
    """Data manager for a user's issues."""

    async def get_for_user(self, user_id: uuid.UUID, issue_id: uuid.UUID) -> IssuesModel | None:
        """Get one of the user's issues, or None if it doesn't exist or isn't theirs."""
        stmt = select(IssuesModel).where(IssuesModel.id == issue_id, IssuesModel.user_id == user_id)
        return await self.get_one_or_none(stmt)

    async def list_for_user(
        self,
        user_id: uuid.UUID,
        is_open: bool | None,
        page_params: PageParams,
    ) -> tuple[list[IssuesModel], int]:
        """List the user's issues, newest first, optionally filtered by open/closed."""
        stmt = select(IssuesModel).where(IssuesModel.user_id == user_id)
        if is_open is not None:
            stmt = stmt.where(IssuesModel.is_open == is_open)
        stmt = stmt.order_by(IssuesModel.created_at.desc(), IssuesModel.id.desc())
        return (
            await self.get_page(stmt, page_params),
            await self.get_count(stmt),
        )

    async def count_by_state(self, user_id: uuid.UUID) -> dict[bool, int]:
        """Count the user's issues keyed by is_open."""
        stmt = (
            select(IssuesModel.is_open, func.count(IssuesModel.id))
            .where(IssuesModel.user_id == user_id)
            .group_by(IssuesModel.is_open)
        )
        result = await self.session.execute(stmt)
        return {is_open: count for is_open, count in result.all()}
