import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from api.api_schemas.prompts.prompts import PromptCreateSchema, PromptPatchSchema, PromptSchema
from api.db.base_data_manager import DataValidationError, SessionMixin
from api.db.data_managers.prompts.prompts import PromptsDataManager
from api.db.models.prompts.prompts import PromptsModel
from api.services.base_service import get_utc_now
from api.services.prompts.builtins import BUILTIN_BY_KEY, BUILTIN_PROMPTS
from api.utils.encryption import get_encryption_service


class PromptsService(SessionMixin):
    """Manage the current user's prompts (built-ins seeded lazily), encrypting text at rest."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(session)
        self._data_manager = PromptsDataManager(session, PromptsModel)
        self._encryption = get_encryption_service()

    def _encrypt(self, plaintext: str) -> str:
        encrypted = self._encryption.encrypt(plaintext)
        # never fall back to storing plaintext
        if encrypted is None:
            raise ValueError("Encryption returned None for prompt text")
        return encrypted

    def _to_schema(self, model: PromptsModel) -> PromptSchema:
        # build a fresh schema so decrypted text is never set on the ORM object
        return PromptSchema(
            id=model.id,
            text=self._encryption.decrypt(model.encrypted_text) or "",
            category=model.category,  # type: ignore[arg-type]  # enforced by a check constraint
            builtin_key=model.builtin_key,
            builtin=model.builtin_key is not None,
            starred=model.starred,
            hidden=model.hidden,
            position=model.position,
            use_count=model.use_count,
            last_used_at=model.last_used_at,
            created_at=model.created_at,
            updated_at=model.updated_at,
        )

    async def _get_owned(self, user_id: uuid.UUID, prompt_id: uuid.UUID) -> PromptsModel:
        model = await self._data_manager.get_for_user(user_id=user_id, prompt_id=prompt_id)
        if model is None:
            raise DataValidationError(f"Prompt not found: {prompt_id}", code=404)
        return model

    async def _seed_missing_builtins(self, user_id: uuid.UUID) -> None:
        existing = await self._data_manager.builtin_keys_for_user(user_id=user_id)
        missing = [prompt for prompt in BUILTIN_PROMPTS if prompt.key not in existing]
        if not missing:
            return
        # new built-ins go after whatever the user already has in that category
        next_position = {
            category: position + 1
            for category, position in (await self._data_manager.max_positions(user_id=user_id)).items()
        }
        now = get_utc_now()
        rows = []
        for prompt in missing:
            position = next_position.get(prompt.category, 0)
            next_position[prompt.category] = position + 1
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "user_id": user_id,
                    "encrypted_text": self._encrypt(prompt.text),
                    "category": prompt.category,
                    "builtin_key": prompt.key,
                    "position": position,
                    "created_at": now,
                    "updated_at": now,
                }
            )
        await self._data_manager.insert_builtins(rows)

    async def list_prompts(self, user_id: uuid.UUID) -> list[PromptSchema]:
        """List all the user's prompts, hidden included, seeding any missing built-ins first."""
        await self._seed_missing_builtins(user_id=user_id)
        models = await self._data_manager.list_for_user(user_id=user_id)
        return [self._to_schema(model) for model in models]

    async def create(self, user_id: uuid.UUID, schema: PromptCreateSchema) -> PromptSchema:
        """Create one of the user's own prompts at the end of its category."""
        max_positions = await self._data_manager.max_positions(user_id=user_id)
        now = get_utc_now()
        model = PromptsModel(
            user_id=user_id,
            encrypted_text=self._encrypt(schema.text),
            category=schema.category,
            builtin_key=None,
            starred=False,
            hidden=False,
            position=max_positions.get(schema.category, -1) + 1,
            use_count=0,
            created_at=now,
            updated_at=now,
        )
        await self._data_manager.add_rows([model])
        return self._to_schema(model)

    async def patch(
        self,
        user_id: uuid.UUID,
        prompt_id: uuid.UUID,
        schema: PromptPatchSchema,
    ) -> PromptSchema:
        """Update text, starred, hidden or position; omitted or null fields are left unchanged.

        Raises DataValidationError (404) if the prompt doesn't exist or belongs to another user.
        """
        model = await self._get_owned(user_id=user_id, prompt_id=prompt_id)
        changed = False

        if schema.text is not None:
            model.encrypted_text = self._encrypt(schema.text)
            changed = True
        if schema.starred is not None:
            model.starred = schema.starred
            changed = True
        if schema.hidden is not None:
            model.hidden = schema.hidden
            changed = True
        if schema.position is not None:
            model.position = schema.position
            changed = True

        if changed:
            model.updated_at = get_utc_now()
            await self.session.flush()
        return self._to_schema(model)

    async def delete(self, user_id: uuid.UUID, prompt_id: uuid.UUID) -> None:
        """Permanently delete one of the user's own prompts.

        Raises DataValidationError: 404 if the prompt doesn't exist or belongs to another user,
        409 if it is a built-in (hide those instead).
        """
        model = await self._get_owned(user_id=user_id, prompt_id=prompt_id)
        if model.builtin_key is not None:
            raise DataValidationError("Built-in prompts can't be deleted; hide them instead", code=409)
        await self._data_manager.delete_rows([model])

    async def restore_builtins(self, user_id: uuid.UUID) -> list[PromptSchema]:
        """Unhide every built-in and reset its text to the original; stars, order and use counts are kept."""
        await self._seed_missing_builtins(user_id=user_id)
        now = get_utc_now()
        models = await self._data_manager.list_for_user(user_id=user_id)
        for model in models:
            if model.builtin_key is None:
                continue
            builtin = BUILTIN_BY_KEY.get(model.builtin_key)
            # a key dropped from the constant keeps its row as-is
            if builtin is None:
                continue
            model.hidden = False
            model.encrypted_text = self._encrypt(builtin.text)
            model.updated_at = now
        await self.session.flush()
        return [self._to_schema(model) for model in models]

    async def mark_used(self, user_id: uuid.UUID, prompt_id: uuid.UUID) -> PromptSchema:
        """Record that the user wrote about a prompt.

        Raises DataValidationError (404) if the prompt doesn't exist or belongs to another user.
        """
        model = await self._get_owned(user_id=user_id, prompt_id=prompt_id)
        now = get_utc_now()
        model.use_count = model.use_count + 1
        model.last_used_at = now
        model.updated_at = now
        await self.session.flush()
        return self._to_schema(model)
