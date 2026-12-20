"""Serve the built single-page frontend from the API's own origin.

Static serving only kicks in after routing has failed: every API route, the healthcheck and the OpenAPI docs are
matched first and behave exactly as without it. Unknown `/api/...` paths keep the API's JSON 404.
"""

import mimetypes
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import FileResponse, Response
from starlette.staticfiles import StaticFiles

from api.utils.logger import log

# Python's built-in table lacks it on slim images
mimetypes.add_type("application/manifest+json", ".webmanifest")

ASSETS_CACHE_CONTROL = "public, max-age=31536000, immutable"
NO_CACHE = "no-cache"

# Keep in step with what the frontend loads: Google Identity Services (script, its stylesheet, button iframe and
# FedCM/credential calls). Inline styles are allowed (React style props, Recharts, the boot loader); scripts are not.
CONTENT_SECURITY_POLICY = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self' https://accounts.google.com/gsi/client",
        "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
        "frame-src https://accounts.google.com/gsi/",
        "connect-src 'self' https://accounts.google.com/gsi/",
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
)
# Lets the Google sign-in popup talk back to the page while isolating it from other openers
CROSS_ORIGIN_OPENER_POLICY = "same-origin-allow-popups"

# Never answered with the SPA, even for a GET that matched no route
_RESERVED_PREFIXES = ("/api/", "/assets/")
_RESERVED_PATHS = {"/api", "/assets", "/health", "/docs", "/redoc", "/openapi.json"}


class _ImmutableStaticFiles(StaticFiles):
    def file_response(self, *args, **kwargs) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = ASSETS_CACHE_CONTROL
        return response


def _is_reserved(path: str) -> bool:
    return path in _RESERVED_PATHS or path.startswith(_RESERVED_PREFIXES) or path.startswith("/docs/")


def _file_response(path: Path) -> FileResponse:
    response = FileResponse(path=path, headers={"Cache-Control": NO_CACHE})
    if path.suffix == ".html":
        response.headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
        response.headers["Cross-Origin-Opener-Policy"] = CROSS_ORIGIN_OPENER_POLICY
    return response


def serve_frontend(*, app: FastAPI, dist_dir: str) -> bool:
    """Serve the built SPA in `dist_dir` from `app`; return whether it was mounted.

    Does nothing when `dist_dir` is empty or holds no index.html (local dev with Vite, tests). Call after all
    routes are registered. Replaces the app's HTTPException handler with one that falls back to FastAPI's default
    for everything but 404s on GET/HEAD of non-API paths.
    """
    if not dist_dir:
        return False
    root = Path(dist_dir).resolve()
    index = root / "index.html"
    if not index.is_file():
        log.warning(f"FRONTEND_DIST_DIR={dist_dir} has no index.html; not serving the frontend")
        return False

    assets = root / "assets"
    if assets.is_dir():
        app.mount("/assets", _ImmutableStaticFiles(directory=assets), name="frontend-assets")

    async def spa_or_default(request: Request, exc: StarletteHTTPException) -> Response:
        path = request.url.path
        if exc.status_code != 404 or request.method not in ("GET", "HEAD") or _is_reserved(path):
            return await http_exception_handler(request, exc)

        try:
            candidate = (root / path.lstrip("/")).resolve()
        except (OSError, ValueError):
            return await http_exception_handler(request, exc)
        # refuse anything that resolves outside the dist dir (../, symlinks)
        if not candidate.is_relative_to(root):
            return await http_exception_handler(request, exc)
        if candidate.is_file():
            return _file_response(candidate)
        return _file_response(index)

    app.add_exception_handler(StarletteHTTPException, spa_or_default)
    log.info(f"Serving frontend from {root}")
    return True
