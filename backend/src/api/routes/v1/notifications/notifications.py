"""Notification routes: settings, Web Push subscriptions, Telegram chat lookup, test sends and the send log"""

from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Query, status

from api.api_schemas.generic import SingleItemResponse
from api.api_schemas.notifications.notifications import (
    NotificationLogSchema,
    NotificationSettingsSchema,
    NotificationSettingsUpdateSchema,
    PushSubscriptionCreateSchema,
    PushUnsubscribeSchema,
    SendResultSchema,
    TelegramChatSchema,
    TestSendSchema,
)
from api.db.base_data_manager import DataValidationError
from api.db.database import DBSessionDep
from api.middleware.auth import CurrentUser
from api.routes.route_prefix import NOTIFICATIONS_URL
from api.services.notifications.service import ChannelConfig, NotificationsService
from api.utils.utils import create_response

router = APIRouter(prefix="/" + NOTIFICATIONS_URL)


def _service(session: DBSessionDep) -> NotificationsService:
    return NotificationsService(session=session, config=ChannelConfig.from_env())


@router.get("/settings", response_model=SingleItemResponse[NotificationSettingsSchema])
async def get_settings(session: DBSessionDep, current_user: CurrentUser) -> SingleItemResponse[NotificationSettingsSchema]:
    """Get the current user's notification rules and each channel's state."""
    return create_response(await _service(session).get_settings(user_id=current_user.id))


@router.put("/settings", response_model=SingleItemResponse[NotificationSettingsSchema])
async def put_settings(
    settings: NotificationSettingsUpdateSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
) -> SingleItemResponse[NotificationSettingsSchema]:
    """Replace the current user's notification rules and Telegram chat."""
    return create_response(await _service(session).update_settings(user_id=current_user.id, schema=settings))


@router.post("/webpush/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
async def subscribe(
    subscription: PushSubscriptionCreateSchema,
    session: DBSessionDep,
    current_user: CurrentUser,
    user_agent: Annotated[str | None, Header()] = None,
) -> None:
    """Save this browser's Web Push subscription."""
    await _service(session).subscribe(user_id=current_user.id, schema=subscription, user_agent=user_agent)


@router.post("/webpush/unsubscribe", status_code=status.HTTP_204_NO_CONTENT)
async def unsubscribe(body: PushUnsubscribeSchema, session: DBSessionDep, current_user: CurrentUser) -> None:
    """Forget this browser's Web Push subscription."""
    await _service(session).unsubscribe(user_id=current_user.id, endpoint=body.endpoint)


@router.get("/telegram/chats", response_model=SingleItemResponse[list[TelegramChatSchema]])
async def telegram_chats(
    session: DBSessionDep, current_user: CurrentUser
) -> SingleItemResponse[list[TelegramChatSchema]]:
    """Chats that messaged the bot in the last day, to pick your own."""
    try:
        return create_response(await _service(session).telegram_chats())
    except DataValidationError as e:
        raise HTTPException(status_code=e.code, detail={"error": "Telegram", "message": str(e)}) from e


@router.post("/test", response_model=SingleItemResponse[SendResultSchema])
async def send_test(
    body: TestSendSchema, session: DBSessionDep, current_user: CurrentUser
) -> SingleItemResponse[SendResultSchema]:
    """Send a test notification on one channel; the result says whether it went."""
    return create_response(await _service(session).send_test(user_id=current_user.id, channel=body.channel))


@router.get("/log", response_model=SingleItemResponse[list[NotificationLogSchema]])
async def recent_log(
    session: DBSessionDep,
    current_user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=200)] = 30,
) -> SingleItemResponse[list[NotificationLogSchema]]:
    """The current user's most recent sends and failures, newest first."""
    return create_response(await _service(session).recent_log(user_id=current_user.id, limit=limit))
