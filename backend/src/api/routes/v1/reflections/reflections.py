import datetime as dt
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.api_schemas.generic import (
    PageParams,
    PaginatedResponse,
    SingleItemResponse,
    SortParams,
)
from api.api_schemas.reflections.reflections import (
    WeeklyReflectionSchema,
    WeeklyReflectionCreateSchema,
    WeeklyReflectionPatchSchema,
    WeeklyReflectionEncryptedPatchSchema,
    WeeklyReflectionUpsertSchema,
    MonthlyReflectionSchema,
    MonthlyReflectionCreateSchema,
    MonthlyReflectionPatchSchema,
    MonthlyReflectionEncryptedPatchSchema,
    MonthlyReflectionUpsertSchema,
    ReflectionAvailabilitySchema,
    ReflectionAvailabilityPeriodSchema,
    ReflectionNavigationSchema,
    ReflectionNavItemSchema,
)
from api.api_schemas.reflections.metrics import (
    WeeklyReflectionMetricSchema,
    WeeklyReflectionMetricCreateSchema,
    WeeklyReflectionMetricPatchSchema,
    WeeklyReflectionMetricUpsertSchema,
    MonthlyReflectionMetricSchema,
    MonthlyReflectionMetricCreateSchema,
    MonthlyReflectionMetricPatchSchema,
    MonthlyReflectionMetricUpsertSchema,
)
from api.db.base_data_manager import DataValidationError
from api.db.database import DBSessionDep
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import REFLECTIONS_URL
from api.routes.route_types import OptionalUUIDList, RequiredUUIDList
from api.services.reflections.reflections import (
    WeeklyReflectionsService,
    MonthlyReflectionsService,
)
from api.services.reflections.metrics import (
    WeeklyReflectionMetricsService,
    MonthlyReflectionMetricsService,
)
from api.utils.utils import (
    create_paged_response,
    create_response,
    validate_page_params,
    validate_sort_params,
    validate_user_id_authorization,
    validate_user_ids_authorization,
)

router = APIRouter(prefix="/" + REFLECTIONS_URL)


@router.get("/weekly", response_model=PaginatedResponse[WeeklyReflectionSchema])
async def get_weekly_reflections(
    session: DBSessionDep,
    current_user: CurrentUser,
    ids: OptionalUUIDList = None,
    page_params: PageParams = Depends(validate_page_params),
    sort_params: SortParams = Depends(validate_sort_params),
) -> PaginatedResponse[list[WeeklyReflectionSchema]]:
    try:
        data, total_records = await WeeklyReflectionsService(
            session
        ).get_all_paginated_with_decryption(
            ids,
            page_params,
            sort_params,
        )
        return create_paged_response(page_params, sort_params, total_records, data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post("/weekly", response_model=SingleItemResponse[list[WeeklyReflectionSchema]])
async def create_weekly_reflections(
    reflections: list[WeeklyReflectionCreateSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionSchema]]:
    validate_user_ids_authorization([r.user_id for r in reflections], current_user)
    try:
        data = await WeeklyReflectionsService(session).create_with_encryption(
            schemas=reflections
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.patch("/weekly", response_model=SingleItemResponse[list[WeeklyReflectionSchema]])
async def patch_weekly_reflections(
    reflections: list[WeeklyReflectionPatchSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionSchema]]:
    try:
        data = await WeeklyReflectionsService(session).patch_with_encryption(
            schemas=reflections,
            encrypted_patch_schema=WeeklyReflectionEncryptedPatchSchema,
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post("/weekly/upsert", response_model=SingleItemResponse[list[WeeklyReflectionSchema]])
async def upsert_weekly_reflections(
    reflections: list[WeeklyReflectionUpsertSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionSchema]]:
    validate_user_ids_authorization([r.user_id for r in reflections], current_user)
    try:
        data = await WeeklyReflectionsService(session).upsert_with_encryption(
            schemas=reflections,
            unique_constr_cols=("user_id", "start_date", "end_date"),
            blocked_update_fields=("id", "created_at"),
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.delete("/weekly", status_code=status.HTTP_204_NO_CONTENT)
async def delete_weekly_reflections(
    ids: RequiredUUIDList,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    try:
        await WeeklyReflectionsService(session).delete(ids=ids)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get("/weekly/period", response_model=SingleItemResponse[WeeklyReflectionSchema])
async def get_weekly_reflection_by_period(
    session: DBSessionDep,
    current_user: CurrentUser,
    user_id: uuid.UUID = Query(..., description="User ID to filter reflections"),
    start_date: dt.date = Query(..., description="Start date of week"),
    end_date: dt.date = Query(..., description="End date of week"),
) -> SingleItemResponse[WeeklyReflectionSchema]:
    validate_user_id_authorization(user_id, current_user)
    try:
        reflection = await WeeklyReflectionsService(session).get_by_period_with_decryption(
            user_id, start_date, end_date
        )
        return create_response(reflection)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get("/monthly", response_model=PaginatedResponse[MonthlyReflectionSchema])
async def get_monthly_reflections(
    session: DBSessionDep,
    current_user: CurrentUser,
    ids: OptionalUUIDList = None,
    page_params: PageParams = Depends(validate_page_params),
    sort_params: SortParams = Depends(validate_sort_params),
) -> PaginatedResponse[list[MonthlyReflectionSchema]]:
    try:
        data, total_records = await MonthlyReflectionsService(
            session
        ).get_all_paginated_with_decryption(
            ids,
            page_params,
            sort_params,
        )
        return create_paged_response(page_params, sort_params, total_records, data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post("/monthly", response_model=SingleItemResponse[list[MonthlyReflectionSchema]])
async def create_monthly_reflections(
    reflections: list[MonthlyReflectionCreateSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionSchema]]:
    validate_user_ids_authorization([r.user_id for r in reflections], current_user)
    try:
        data = await MonthlyReflectionsService(session).create_with_encryption(
            schemas=reflections
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.patch("/monthly", response_model=SingleItemResponse[list[MonthlyReflectionSchema]])
async def patch_monthly_reflections(
    reflections: list[MonthlyReflectionPatchSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionSchema]]:
    try:
        data = await MonthlyReflectionsService(session).patch_with_encryption(
            schemas=reflections,
            encrypted_patch_schema=MonthlyReflectionEncryptedPatchSchema,
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post("/monthly/upsert", response_model=SingleItemResponse[list[MonthlyReflectionSchema]])
async def upsert_monthly_reflections(
    reflections: list[MonthlyReflectionUpsertSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionSchema]]:
    validate_user_ids_authorization([r.user_id for r in reflections], current_user)
    try:
        data = await MonthlyReflectionsService(session).upsert_with_encryption(
            schemas=reflections,
            unique_constr_cols=("user_id", "start_date", "end_date"),
            blocked_update_fields=("id", "created_at"),
        )
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.delete("/monthly", status_code=status.HTTP_204_NO_CONTENT)
async def delete_monthly_reflections(
    ids: RequiredUUIDList,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    try:
        await MonthlyReflectionsService(session).delete(ids=ids)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get("/monthly/period", response_model=SingleItemResponse[MonthlyReflectionSchema])
async def get_monthly_reflection_by_period(
    session: DBSessionDep,
    current_user: CurrentUser,
    user_id: uuid.UUID = Query(..., description="User ID to filter reflections"),
    start_date: dt.date = Query(..., description="Start date of month"),
    end_date: dt.date = Query(..., description="End date of month"),
) -> SingleItemResponse[MonthlyReflectionSchema]:
    validate_user_id_authorization(user_id, current_user)
    try:
        reflection = await MonthlyReflectionsService(session).get_by_period_with_decryption(
            user_id, start_date, end_date
        )
        return create_response(reflection)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/availability",
    response_model=SingleItemResponse[ReflectionAvailabilitySchema],
)
async def get_reflection_availability(
    session: DBSessionDep,
    current_user: CurrentUser,
    reflection_type: Literal["weekly", "monthly"] = Query(..., alias="type"),
    user_id: uuid.UUID = Query(..., description="User ID to filter reflections"),
    start_date: dt.date = Query(..., description="Start date of the range (inclusive)"),
    end_date: dt.date = Query(..., description="End date of the range (inclusive)"),
) -> SingleItemResponse[ReflectionAvailabilitySchema]:
    validate_user_id_authorization(user_id, current_user)
    if start_date > end_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="start_date must be less than or equal to end_date",
        )
    try:
        service = (
            WeeklyReflectionsService(session)
            if reflection_type == "weekly"
            else MonthlyReflectionsService(session)
        )
        reflections = await service.get_in_range(user_id, start_date, end_date)
        periods = [
            ReflectionAvailabilityPeriodSchema(
                id=getattr(reflection, "id"),
                start_date=getattr(reflection, "start_date"),
                end_date=getattr(reflection, "end_date"),
            )
            for reflection in reflections
        ]
        return create_response(
            ReflectionAvailabilitySchema(
                reflection_type=reflection_type,
                start_date=start_date,
                end_date=end_date,
                periods=periods,
            )
        )
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/next-prev",
    response_model=SingleItemResponse[ReflectionNavigationSchema],
)
async def get_reflection_next_prev(
    session: DBSessionDep,
    current_user: CurrentUser,
    reflection_type: Literal["weekly", "monthly"] = Query(..., alias="type"),
    user_id: uuid.UUID = Query(..., description="User ID to filter reflections"),
    start_date: dt.date = Query(..., description="Start date of the current reflection"),
) -> SingleItemResponse[ReflectionNavigationSchema]:
    validate_user_id_authorization(user_id, current_user)
    try:
        service = (
            WeeklyReflectionsService(session)
            if reflection_type == "weekly"
            else MonthlyReflectionsService(session)
        )
        prev_reflection, next_reflection = await service.get_next_prev(
            user_id, start_date
        )
        response = ReflectionNavigationSchema(
            previous=(
                ReflectionNavItemSchema(
                    id=getattr(prev_reflection, "id"),
                    start_date=getattr(prev_reflection, "start_date"),
                    end_date=getattr(prev_reflection, "end_date"),
                )
                if prev_reflection
                else None
            ),
            next=(
                ReflectionNavItemSchema(
                    id=getattr(next_reflection, "id"),
                    start_date=getattr(next_reflection, "start_date"),
                    end_date=getattr(next_reflection, "end_date"),
                )
                if next_reflection
                else None
            ),
        )
        return create_response(response)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/weekly/metrics",
    response_model=PaginatedResponse[WeeklyReflectionMetricSchema],
)
async def get_weekly_metrics(
    session: DBSessionDep,
    current_user: CurrentUser,
    ids: OptionalUUIDList = None,
    page_params: PageParams = Depends(validate_page_params),
    sort_params: SortParams = Depends(validate_sort_params),
) -> PaginatedResponse[list[WeeklyReflectionMetricSchema]]:
    try:
        data, total_records = await WeeklyReflectionMetricsService(
            session
        ).get_all_paginated(
            ids,
            page_params,
            sort_params,
        )
        return create_paged_response(page_params, sort_params, total_records, data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post(
    "/weekly/metrics",
    response_model=SingleItemResponse[list[WeeklyReflectionMetricSchema]],
)
async def create_weekly_metrics(
    metrics: list[WeeklyReflectionMetricCreateSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionMetricSchema]]:
    validate_user_ids_authorization([m.user_id for m in metrics], current_user)
    try:
        data = await WeeklyReflectionMetricsService(session).create(schemas=metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.patch(
    "/weekly/metrics",
    response_model=SingleItemResponse[list[WeeklyReflectionMetricSchema]],
)
async def patch_weekly_metrics(
    metrics: list[WeeklyReflectionMetricPatchSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionMetricSchema]]:
    try:
        data = await WeeklyReflectionMetricsService(session).patch(schemas=metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post(
    "/weekly/metrics/upsert",
    response_model=SingleItemResponse[list[WeeklyReflectionMetricSchema]],
)
async def upsert_weekly_metrics(
    metrics: list[WeeklyReflectionMetricUpsertSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[WeeklyReflectionMetricSchema]]:
    validate_user_ids_authorization([m.user_id for m in metrics], current_user)
    try:
        data = await WeeklyReflectionMetricsService(session).upsert_by_period(metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.delete("/weekly/metrics", status_code=status.HTTP_204_NO_CONTENT)
async def delete_weekly_metrics(
    ids: RequiredUUIDList,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    try:
        await WeeklyReflectionMetricsService(session).delete(ids=ids)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/weekly/metrics/period",
    response_model=SingleItemResponse[WeeklyReflectionMetricSchema],
)
async def get_weekly_metrics_by_period(
    session: DBSessionDep,
    current_user: CurrentUser,
    user_id: uuid.UUID = Query(..., description="User ID to filter metrics"),
    start_date: dt.date = Query(..., description="Start date of week"),
    end_date: dt.date = Query(..., description="End date of week"),
) -> SingleItemResponse[WeeklyReflectionMetricSchema]:
    validate_user_id_authorization(user_id, current_user)
    try:
        metric = await WeeklyReflectionMetricsService(session).get_by_period(
            user_id, start_date, end_date
        )
        return create_response(metric)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/monthly/metrics",
    response_model=PaginatedResponse[MonthlyReflectionMetricSchema],
)
async def get_monthly_metrics(
    session: DBSessionDep,
    current_user: CurrentUser,
    ids: OptionalUUIDList = None,
    page_params: PageParams = Depends(validate_page_params),
    sort_params: SortParams = Depends(validate_sort_params),
) -> PaginatedResponse[list[MonthlyReflectionMetricSchema]]:
    try:
        data, total_records = await MonthlyReflectionMetricsService(
            session
        ).get_all_paginated(
            ids,
            page_params,
            sort_params,
        )
        return create_paged_response(page_params, sort_params, total_records, data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post(
    "/monthly/metrics",
    response_model=SingleItemResponse[list[MonthlyReflectionMetricSchema]],
)
async def create_monthly_metrics(
    metrics: list[MonthlyReflectionMetricCreateSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionMetricSchema]]:
    validate_user_ids_authorization([m.user_id for m in metrics], current_user)
    try:
        data = await MonthlyReflectionMetricsService(session).create(schemas=metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.patch(
    "/monthly/metrics",
    response_model=SingleItemResponse[list[MonthlyReflectionMetricSchema]],
)
async def patch_monthly_metrics(
    metrics: list[MonthlyReflectionMetricPatchSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionMetricSchema]]:
    try:
        data = await MonthlyReflectionMetricsService(session).patch(schemas=metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.post(
    "/monthly/metrics/upsert",
    response_model=SingleItemResponse[list[MonthlyReflectionMetricSchema]],
)
async def upsert_monthly_metrics(
    metrics: list[MonthlyReflectionMetricUpsertSchema],
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[list[MonthlyReflectionMetricSchema]]:
    validate_user_ids_authorization([m.user_id for m in metrics], current_user)
    try:
        data = await MonthlyReflectionMetricsService(session).upsert_by_period(metrics)
        return create_response(data)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.delete("/monthly/metrics", status_code=status.HTTP_204_NO_CONTENT)
async def delete_monthly_metrics(
    ids: RequiredUUIDList,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> None:
    try:
        await MonthlyReflectionMetricsService(session).delete(ids=ids)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )


@router.get(
    "/monthly/metrics/period",
    response_model=SingleItemResponse[MonthlyReflectionMetricSchema],
)
async def get_monthly_metrics_by_period(
    session: DBSessionDep,
    current_user: CurrentUser,
    user_id: uuid.UUID = Query(..., description="User ID to filter metrics"),
    start_date: dt.date = Query(..., description="Start date of month"),
    end_date: dt.date = Query(..., description="End date of month"),
) -> SingleItemResponse[MonthlyReflectionMetricSchema]:
    validate_user_id_authorization(user_id, current_user)
    try:
        metric = await MonthlyReflectionMetricsService(session).get_by_period(
            user_id, start_date, end_date
        )
        return create_response(metric)
    except DataValidationError as e:
        raise HTTPException(
            status_code=e.code,
            detail={"error": "Data validation error", "message": str(e)},
        )
