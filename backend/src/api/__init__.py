"""Init for api"""

import os
from dotenv import load_dotenv

load_dotenv()

DB_HOST = os.environ.get("DB_HOST", "localhost")
DB_PORT = int(os.environ.get("DB_PORT", "5432"))
DB_USER = os.environ.get("DB_USER", "localDbUser")
DB_PASSWORD = os.environ.get("DB_PASSWORD", "localDbPassword")
DB_NAME = os.environ.get("DB_NAME", "journal_db")

# Empty unless set: in prod the SPA is served from the same origin, so no cross-origin access is needed.
CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

# Built SPA (frontend/dist) to serve from this app; unset in local dev and tests.
FRONTEND_DIST_DIR = os.environ.get("FRONTEND_DIST_DIR", "")

# auth config
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "")
JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.environ.get("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "15")
)
JWT_REFRESH_TOKEN_EXPIRE_DAYS = int(
    os.environ.get("JWT_REFRESH_TOKEN_EXPIRE_DAYS", "90")
)

# cookie config
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "false").lower() == "true"
COOKIE_SAME_SITE = os.environ.get("COOKIE_SAME_SITE", "lax")

# encryption config
ENCRYPTION_KEY = os.environ.get("ENCRYPTION_KEY", "")

# health data (Fitbit via the separate health_data store): read-only URL of its views, and the one user it belongs to.
# Either empty turns the integration off.
HEALTH_DATABASE_URL = os.environ.get("HEALTH_DATABASE_URL", "")
HEALTH_DATA_USER_EMAIL = os.environ.get("HEALTH_DATA_USER_EMAIL", "").strip().lower()
# health_data's sync job (projects/<project>/locations/<region>/jobs/<job>), run when the user re-fetches sleep.
# Empty: a re-fetch only copies what the last scheduled sync stored.
HEALTH_SYNC_JOB = os.environ.get("HEALTH_SYNC_JOB", "").strip()

# notifications: each channel is off while its secret is empty.
# The app's public https origin, for links in Telegram messages and as the VAPID subject.
APP_BASE_URL = os.environ.get("APP_BASE_URL", "").rstrip("/")
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
# Default chat for the owner (HEALTH_DATA_USER_EMAIL) until one is chosen in the app.
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
# Web Push signing key (P-256), base64url DER or PEM; the public key is derived from it.
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")


def is_local_environment() -> bool:
    """go through diff auth route if in local mode. Using func as may have >1 check"""

    if os.environ.get("ENVIRONMENT", "").lower() == "local":
        return True

    return False


MOCK_GOOGLE_ID_TOKEN = "mock-google-id-token-dev"
