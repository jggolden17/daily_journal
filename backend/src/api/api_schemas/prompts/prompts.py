import datetime as dt
import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

PromptCategory = Literal["daily", "essay", "evening"]

TEXT_MAX_LENGTH = 1000

PromptText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TEXT_MAX_LENGTH)]


class PromptSchema(BaseModel):
    """Response schema for a prompt, with text decrypted"""

    id: uuid.UUID
    text: str
    category: PromptCategory
    builtin_key: str | None
    builtin: bool
    starred: bool
    hidden: bool
    position: int
    use_count: int
    last_used_at: dt.datetime | None
    created_at: dt.datetime
    updated_at: dt.datetime


class PromptCreateSchema(BaseModel):
    """Schema for creating one of the current user's own prompts"""

    model_config = ConfigDict(extra="forbid")

    text: PromptText
    category: PromptCategory


class PromptPatchSchema(BaseModel):
    """Schema for partially updating a prompt; omitted or null fields are left unchanged"""

    model_config = ConfigDict(extra="forbid")

    text: PromptText | None = None
    starred: bool | None = None
    hidden: bool | None = None
    position: Annotated[int, Field(ge=0)] | None = None
