"""Prompts API schemas"""

from api.api_schemas.prompts.prompts import (  # noqa: F401
    PromptCategory,
    PromptCreateSchema,
    PromptPatchSchema,
    PromptSchema,
)

__all__ = ["PromptCategory", "PromptCreateSchema", "PromptPatchSchema", "PromptSchema"]
