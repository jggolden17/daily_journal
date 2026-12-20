"""Senders for each notification channel: Telegram bot messages and Web Push. Blocking; call via a thread."""

import datetime as dt
import html
import json
from dataclasses import dataclass

import requests
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from py_vapid import Vapid
from py_vapid.utils import b64urlencode
from pywebpush import WebPushException, webpush

from api.services.notifications.rules import Message

TELEGRAM_API = "https://api.telegram.org"
_TIMEOUT_SECONDS = 15
# Undelivered pushes are dropped after this; a reminder hours late is noise.
_PUSH_TTL_SECONDS = 4 * 60 * 60
# Web Push answers 404 or 410 once a subscription is gone for good.
_GONE_STATUSES = {404, 410}


class ChannelError(Exception):
    """A send failed; the message never includes secrets."""


class SubscriptionGone(ChannelError):
    """The push subscription no longer exists and should be deleted."""


def _absolute(base_url: str, path: str) -> str:
    # the app uses a hash router: /day/2026-12-20 lives at /#/day/2026-12-20
    return f"{base_url}/#{path}"


def _telegram_call(token: str, method: str, payload: dict) -> dict | list:
    try:
        response = requests.post(f"{TELEGRAM_API}/bot{token}/{method}", json=payload, timeout=_TIMEOUT_SECONDS)
    except requests.RequestException as err:
        # the request URL holds the bot token, so the original error is not chained
        raise ChannelError(f"Telegram {method} request failed: {type(err).__name__}") from None
    try:
        body = response.json()
    except ValueError:
        raise ChannelError(f"Telegram {method} returned HTTP {response.status_code}, not JSON") from None
    if not body.get("ok"):
        raise ChannelError(f"Telegram {method} failed: {body.get('description', response.status_code)}")
    return body["result"]


def send_telegram(token: str, chat_id: str, messages: list[Message], base_url: str) -> None:
    """Send one Telegram message listing every reminder, with a button to open each in the app.

    Raises ChannelError.
    """
    blocks = [f"<b>{html.escape(message.title)}</b>\n{html.escape(message.body)}" for message in messages]
    payload: dict = {"chat_id": chat_id, "text": "\n\n".join(blocks), "parse_mode": "HTML"}
    # Telegram refuses buttons that link to http or localhost
    if base_url.startswith("https://"):
        payload["reply_markup"] = {
            "inline_keyboard": [
                [{"text": f"Open: {message.title}", "url": _absolute(base_url=base_url, path=message.path)}]
                for message in messages
            ]
        }
    _telegram_call(token=token, method="sendMessage", payload=payload)


@dataclass(frozen=True, slots=True)
class TelegramChat:
    chat_id: str
    name: str
    last_message: str | None
    last_message_at: dt.datetime | None


def recent_telegram_chats(token: str) -> list[TelegramChat]:
    """Private chats that messaged the bot in the last day (Telegram keeps updates for 24 hours), newest first.

    Raises ChannelError.
    """
    updates = _telegram_call(token=token, method="getUpdates", payload={"allowed_updates": ["message"]})
    chats: dict[str, TelegramChat] = {}
    for update in updates if isinstance(updates, list) else []:
        message = update.get("message") or {}
        chat = message.get("chat") or {}
        if chat.get("type") != "private":
            continue
        chat_id = str(chat["id"])
        name = " ".join(part for part in (chat.get("first_name"), chat.get("last_name")) if part) or chat.get(
            "username", chat_id
        )
        sent_at = dt.datetime.fromtimestamp(message["date"], tz=dt.timezone.utc) if "date" in message else None
        # updates come oldest first, so the last one per chat wins
        chats[chat_id] = TelegramChat(
            chat_id=chat_id, name=name, last_message=message.get("text"), last_message_at=sent_at
        )
    return sorted(
        chats.values(),
        key=lambda c: c.last_message_at or dt.datetime.min.replace(tzinfo=dt.timezone.utc),
        reverse=True,
    )


def load_vapid(private_key: str) -> Vapid:
    """Load the VAPID signing key from PEM or base64url DER.

    Raises ChannelError if the key cannot be read.
    """
    try:
        return Vapid.from_string(private_key=private_key)
    except Exception as err:  # py_vapid raises assorted errors for a bad key
        raise ChannelError(f"VAPID_PRIVATE_KEY is not a readable key: {type(err).__name__}") from None


def vapid_public_key(vapid: Vapid) -> str:
    """The applicationServerKey for PushManager.subscribe: the raw public point, base64url."""
    raw = vapid.public_key.public_bytes(encoding=Encoding.X962, format=PublicFormat.UncompressedPoint)
    return b64urlencode(raw)


@dataclass(frozen=True, slots=True)
class PushTarget:
    endpoint: str
    p256dh: str
    auth: str


def send_webpush(target: PushTarget, message: Message, vapid: Vapid, subject: str) -> None:
    """Push one notification to one browser subscription.

    Raises SubscriptionGone when the subscription has expired, ChannelError for other failures.
    """
    payload = json.dumps({"title": message.title, "body": message.body, "url": message.path, "tag": message.rule})
    try:
        webpush(
            subscription_info={"endpoint": target.endpoint, "keys": {"p256dh": target.p256dh, "auth": target.auth}},
            data=payload,
            vapid_private_key=vapid,
            vapid_claims={"sub": subject},
            ttl=_PUSH_TTL_SECONDS,
            timeout=_TIMEOUT_SECONDS,
            # high urgency so Android delivers a user-visible reminder promptly, even in Doze
            headers={"Urgency": "high"},
        )
    except WebPushException as err:
        status = err.response.status_code if err.response is not None else None
        if status in _GONE_STATUSES:
            raise SubscriptionGone(f"Push subscription gone (HTTP {status})") from err
        raise ChannelError(f"Web Push failed: HTTP {status}" if status else f"Web Push failed: {err}") from err
    except requests.RequestException as err:
        raise ChannelError(f"Web Push request failed: {type(err).__name__}") from err
