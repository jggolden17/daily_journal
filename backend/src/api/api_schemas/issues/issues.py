import datetime as dt
import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

IssueState = Literal["open", "closed", "all"]

TITLE_MAX_LENGTH = 200
BODY_MAX_LENGTH = 50_000

IssueTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX_LENGTH)]
IssueBody = Annotated[str, StringConstraints(max_length=BODY_MAX_LENGTH)]


class IssueSchema(BaseModel):
    """Response schema for an issue, with title and body decrypted"""

    id: uuid.UUID
    title: str
    body: str
    is_open: bool
    closed_at: dt.datetime | None
    created_at: dt.datetime
    updated_at: dt.datetime


class IssueCreateSchema(BaseModel):
    """Schema for creating an issue for the current user"""

    model_config = ConfigDict(extra="forbid")

    title: IssueTitle
    body: IssueBody = ""


class IssuePatchSchema(BaseModel):
    """Schema for partially updating an issue; omitted fields are left unchanged"""

    model_config = ConfigDict(extra="forbid")

    title: IssueTitle | None = None
    body: IssueBody | None = None
    is_open: bool | None = None


class IssueCountsSchema(BaseModel):
    """Number of open and closed issues for the current user"""

    open: int
    closed: int
