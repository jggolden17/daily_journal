import uuid

from fastapi import APIRouter, Depends, HTTPException, status

from api.api_schemas.generic import PageParams, PaginatedResponse, SingleItemResponse, SortParams
from api.api_schemas.issues.issues import (
    IssueCountsSchema,
    IssueCreateSchema,
    IssuePatchSchema,
    IssueSchema,
    IssueState,
)
from api.db.base_data_manager import DataValidationError
from api.db.database import DBSessionDep
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import ISSUES_URL
from api.services.issues.issues import IssuesService
from api.utils.utils import create_paged_response, create_response, validate_page_params

router = APIRouter(prefix="/" + ISSUES_URL)

# the list order is fixed (newest first); reported in the paged response for consistency
_LIST_SORT = SortParams(sort_by="created_at", sort_direction="desc")


def _http_error(error: DataValidationError) -> HTTPException:
    return HTTPException(
        status_code=error.code,
        detail={"error": "Data validation error", "message": str(error)},
    )


@router.get("", response_model=PaginatedResponse[IssueSchema])
async def list_issues(
    session: DBSessionDep,
    current_user: CurrentUser,
    state: IssueState = "open",
    page_params: PageParams = Depends(validate_page_params),
) -> PaginatedResponse[IssueSchema]:
    """List the current user's issues, newest first (open only by default)."""
    data, total_records = await IssuesService(session).list_issues(
        user_id=current_user.id,
        state=state,
        page_params=page_params,
    )
    return create_paged_response(page_params, _LIST_SORT, total_records, data)


@router.get("/counts", response_model=SingleItemResponse[IssueCountsSchema])
async def issue_counts(
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[IssueCountsSchema]:
    """Count the current user's open and closed issues."""
    return create_response(await IssuesService(session).counts(user_id=current_user.id))


@router.get("/{issue_id}", response_model=SingleItemResponse[IssueSchema])
async def get_issue(
    issue_id: uuid.UUID,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[IssueSchema]:
    """Get one of the current user's issues."""
    try:
        return create_response(await IssuesService(session).get_issue(user_id=current_user.id, issue_id=issue_id))
    except DataValidationError as e:
        raise _http_error(e) from e


@router.post("", response_model=SingleItemResponse[IssueSchema])
async def create_issue(
    issue: IssueCreateSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[IssueSchema]:
    """Create an open issue for the current user."""
    try:
        return create_response(await IssuesService(session).create(user_id=current_user.id, schema=issue))
    except DataValidationError as e:
        raise _http_error(e) from e


@router.patch("/{issue_id}", response_model=SingleItemResponse[IssueSchema])
async def patch_issue(
    issue_id: uuid.UUID,
    issue: IssuePatchSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[IssueSchema]:
    """Edit an issue's title or body, or close/reopen it."""
    try:
        return create_response(
            await IssuesService(session).patch(user_id=current_user.id, issue_id=issue_id, schema=issue)
        )
    except DataValidationError as e:
        raise _http_error(e) from e


@router.delete("/{issue_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_issue(
    issue_id: uuid.UUID,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    """Permanently delete one of the current user's issues."""
    try:
        await IssuesService(session).delete(user_id=current_user.id, issue_id=issue_id)
    except DataValidationError as e:
        raise _http_error(e) from e
