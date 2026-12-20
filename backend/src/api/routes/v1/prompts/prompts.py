"""Prompts routes"""
import uuid

from fastapi import APIRouter, HTTPException, status

from api.api_schemas.generic import SingleItemResponse
from api.api_schemas.prompts.prompts import PromptCreateSchema, PromptPatchSchema, PromptSchema
from api.db.base_data_manager import DataValidationError
from api.db.database import DBSessionDep
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import PROMPTS_URL
from api.services.prompts.prompts import PromptsService
from api.utils.utils import create_response

router = APIRouter(prefix="/" + PROMPTS_URL)


def _http_error(error: DataValidationError) -> HTTPException:
    return HTTPException(
        status_code=error.code,
        detail={"error": "Data validation error", "message": str(error)},
    )


# not paginated: a user's prompt set is ~100 rows and the app filters it client-side
@router.get("", response_model=SingleItemResponse[list[PromptSchema]])
async def list_prompts(
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[PromptSchema]]:
    """List all the current user's prompts, hidden included; built-ins are seeded on first call."""
    return create_response(await PromptsService(session).list_prompts(user_id=current_user.id))


@router.post("", response_model=SingleItemResponse[PromptSchema])
async def create_prompt(
    prompt: PromptCreateSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[PromptSchema]:
    """Create one of the current user's own prompts."""
    try:
        return create_response(await PromptsService(session).create(user_id=current_user.id, schema=prompt))
    except DataValidationError as e:
        raise _http_error(e) from e


@router.post("/restore-builtins", response_model=SingleItemResponse[list[PromptSchema]])
async def restore_builtins(
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[PromptSchema]]:
    """Unhide all built-in prompts and reset their text to the original."""
    return create_response(await PromptsService(session).restore_builtins(user_id=current_user.id))


@router.patch("/{prompt_id}", response_model=SingleItemResponse[PromptSchema])
async def patch_prompt(
    prompt_id: uuid.UUID,
    prompt: PromptPatchSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[PromptSchema]:
    """Edit a prompt's text, star or hide it, or move it within its category."""
    try:
        return create_response(
            await PromptsService(session).patch(user_id=current_user.id, prompt_id=prompt_id, schema=prompt)
        )
    except DataValidationError as e:
        raise _http_error(e) from e


@router.post("/{prompt_id}/use", response_model=SingleItemResponse[PromptSchema])
async def mark_prompt_used(
    prompt_id: uuid.UUID,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[PromptSchema]:
    """Record that the current user wrote about a prompt."""
    try:
        return create_response(
            await PromptsService(session).mark_used(user_id=current_user.id, prompt_id=prompt_id)
        )
    except DataValidationError as e:
        raise _http_error(e) from e


@router.delete("/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_prompt(
    prompt_id: uuid.UUID,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    """Permanently delete one of the current user's own prompts (built-ins are hidden instead)."""
    try:
        await PromptsService(session).delete(user_id=current_user.id, prompt_id=prompt_id)
    except DataValidationError as e:
        raise _http_error(e) from e
