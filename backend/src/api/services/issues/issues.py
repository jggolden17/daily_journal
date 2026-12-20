import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from api.api_schemas.generic import PageParams
from api.api_schemas.issues.issues import (
    IssueCountsSchema,
    IssueCreateSchema,
    IssuePatchSchema,
    IssueSchema,
    IssueState,
)
from api.db.base_data_manager import DataValidationError, SessionMixin
from api.db.data_managers.issues.issues import IssuesDataManager
from api.db.models.issues.issues import IssuesModel
from api.services.base_service import get_utc_now
from api.utils.encryption import get_encryption_service

_STATE_FILTER: dict[str, bool | None] = {"open": True, "closed": False, "all": None}


class IssuesService(SessionMixin):
    """Create, list and update the current user's issues, encrypting title and body at rest."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session)
        self._data_manager = IssuesDataManager(session, IssuesModel)
        self._encryption = get_encryption_service()

    def _encrypt(self, plaintext: str) -> str:
        encrypted = self._encryption.encrypt(plaintext)
        # never fall back to storing plaintext
        if encrypted is None:
            raise ValueError("Encryption returned None for issue content")
        return encrypted

    def _to_schema(self, model: IssuesModel) -> IssueSchema:
        # build a fresh schema so decrypted text is never set on the ORM object
        return IssueSchema(
            id=model.id,
            title=self._encryption.decrypt(model.encrypted_title) or "",
            body=self._encryption.decrypt(model.encrypted_body) or "",
            is_open=model.is_open,
            closed_at=model.closed_at,
            created_at=model.created_at,
            updated_at=model.updated_at,
        )

    async def _get_owned(self, user_id: uuid.UUID, issue_id: uuid.UUID) -> IssuesModel:
        model = await self._data_manager.get_for_user(user_id=user_id, issue_id=issue_id)
        if model is None:
            raise DataValidationError(f"Issue not found: {issue_id}", code=404)
        return model

    async def list_issues(
        self,
        user_id: uuid.UUID,
        state: IssueState,
        page_params: PageParams,
    ) -> tuple[list[IssueSchema], int]:
        """List the user's issues in the given state, newest first."""
        models, total = await self._data_manager.list_for_user(
            user_id=user_id,
            is_open=_STATE_FILTER[state],
            page_params=page_params,
        )
        return [self._to_schema(model) for model in models], total

    async def counts(self, user_id: uuid.UUID) -> IssueCountsSchema:
        """Count the user's open and closed issues."""
        counts = await self._data_manager.count_by_state(user_id=user_id)
        return IssueCountsSchema(open=counts.get(True, 0), closed=counts.get(False, 0))

    async def get_issue(self, user_id: uuid.UUID, issue_id: uuid.UUID) -> IssueSchema:
        """Get one of the user's issues.

        Raises DataValidationError (404) if it doesn't exist or belongs to another user.
        """
        return self._to_schema(await self._get_owned(user_id=user_id, issue_id=issue_id))

    async def create(self, user_id: uuid.UUID, schema: IssueCreateSchema) -> IssueSchema:
        """Create an open issue for the user."""
        now = get_utc_now()
        model = IssuesModel(
            user_id=user_id,
            encrypted_title=self._encrypt(schema.title),
            encrypted_body=self._encrypt(schema.body),
            is_open=True,
            created_at=now,
            updated_at=now,
        )
        await self._data_manager.add_rows([model])
        return self._to_schema(model)

    async def patch(
        self,
        user_id: uuid.UUID,
        issue_id: uuid.UUID,
        schema: IssuePatchSchema,
    ) -> IssueSchema:
        """Update title, body or open/closed state; omitted or null fields are left unchanged.

        Raises DataValidationError (404) if the issue doesn't exist or belongs to another user.
        """
        model = await self._get_owned(user_id=user_id, issue_id=issue_id)
        now = get_utc_now()
        changed = False

        if schema.title is not None:
            model.encrypted_title = self._encrypt(schema.title)
            changed = True
        if schema.body is not None:
            model.encrypted_body = self._encrypt(schema.body)
            changed = True
        if schema.is_open is not None and schema.is_open != model.is_open:
            model.is_open = schema.is_open
            model.closed_at = None if schema.is_open else now
            changed = True

        if changed:
            model.updated_at = now
            await self.session.flush()
        return self._to_schema(model)

    async def delete(self, user_id: uuid.UUID, issue_id: uuid.UUID) -> None:
        """Permanently delete one of the user's issues.

        Raises DataValidationError (404) if the issue doesn't exist or belongs to another user.
        """
        model = await self._get_owned(user_id=user_id, issue_id=issue_id)
        await self._data_manager.delete_rows([model])
