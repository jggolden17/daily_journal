import contextlib
from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
from api import CORS_ORIGINS, FRONTEND_DIST_DIR
from api.db.database import sessionmanager
from api.frontend_static import serve_frontend
from api.routes import healthcheck
from api.routes.route_metadata import tags_metadata
from api.routes.route_prefix import JOURNAL_API_TITLE, OPEN_API_DESCRIPTION
from api.routes.v1.core import users, auth
from api.routes.v1.journal import entries, metrics, threads
from api.routes.v1.reflections import reflections
from api.routes.v1.ops import backups
from api.routes.v1.issues import issues
from api.routes.v1.prompts import prompts
from api.routes.v1.health import health_data
from api.routes.v1.notifications import notifications
from api.utils.logger import log
from api.middleware.ip_filter import IPFilterMiddleware
from api.middleware.security_headers import SecurityHeadersMiddleware


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    """application lifespan context manager."""
    yield
    if sessionmanager._engine is not None:
        await sessionmanager._close()


API_VERSION = "v1"

app = FastAPI(
    title=JOURNAL_API_TITLE,
    description=OPEN_API_DESCRIPTION,
    version=API_VERSION,
    swagger_ui_parameters={"defaultModelsExpandDepth": -1},
    openapi_tags=tags_metadata,
    lifespan=lifespan,
)

# ensure sec before other middleware
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(IPFilterMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(GZipMiddleware)


# root-level routes
app.include_router(healthcheck.router)

api_router = APIRouter(prefix="/api")

# versioned routes
v1_router = APIRouter(prefix=f"/{API_VERSION}")
v1_router.include_router(auth.router, tags=["Auth"], include_in_schema=False)
v1_router.include_router(users.router, tags=["Users"], include_in_schema=False)
v1_router.include_router(entries.router, tags=["Entries"], include_in_schema=False)
v1_router.include_router(metrics.router, tags=["Metrics"], include_in_schema=False)
v1_router.include_router(threads.router, tags=["Threads"], include_in_schema=False)
v1_router.include_router(reflections.router, tags=["Reflections"], include_in_schema=False)
v1_router.include_router(backups.router, tags=["Backups"], include_in_schema=False)
v1_router.include_router(issues.router, tags=["Issues"], include_in_schema=False)
v1_router.include_router(prompts.router, tags=["Prompts"], include_in_schema=False)
v1_router.include_router(health_data.router, tags=["Health data"], include_in_schema=False)
v1_router.include_router(notifications.router, tags=["Notifications"], include_in_schema=False)
api_router.include_router(v1_router)

# latest routes
latest_router = APIRouter(prefix="/latest")
latest_router.include_router(auth.router, tags=["Auth"])
latest_router.include_router(users.router, tags=["Users"])
latest_router.include_router(entries.router, tags=["Entries"])
latest_router.include_router(metrics.router, tags=["Metrics"])
latest_router.include_router(threads.router, tags=["Threads"])
latest_router.include_router(reflections.router, tags=["Reflections"])
latest_router.include_router(backups.router, tags=["Backups"])
latest_router.include_router(issues.router, tags=["Issues"])
latest_router.include_router(prompts.router, tags=["Prompts"])
latest_router.include_router(health_data.router, tags=["Health data"])
latest_router.include_router(notifications.router, tags=["Notifications"])
api_router.include_router(latest_router)

# Include the API router in the main app
app.include_router(api_router)

# Built SPA on the same origin (prod image only); must come after every route
serve_frontend(app=app, dist_dir=FRONTEND_DIST_DIR)
