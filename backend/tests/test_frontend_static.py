"""Serving the built SPA from the API's origin (api.frontend_static)."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.frontend_static import (
    ASSETS_CACHE_CONTROL,
    CONTENT_SECURITY_POLICY,
    serve_frontend,
)
from api.routes import healthcheck
from api.routes.main import api_router
from api.routes.main import app as main_app

INDEX_HTML = "<!doctype html><title>Daily Journal</title><div id=root></div>"


@pytest.fixture
def dist_dir(tmp_path: Path) -> Path:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(INDEX_HTML)
    (dist / "assets" / "index-abc123.js").write_text("console.log('app')")
    (dist / "sw.js").write_text("self.addEventListener('install', () => {})")
    (dist / "manifest.webmanifest").write_text('{"name": "Daily Journal"}')
    # sits next to dist: must never be reachable
    (tmp_path / "secret.txt").write_text("not for the browser")
    return dist


def _app(*, dist_dir: str) -> tuple[FastAPI, bool]:
    # same routers as the real app, so API precedence is tested against real routes
    app = FastAPI()
    app.include_router(healthcheck.router)
    app.include_router(api_router)
    mounted = serve_frontend(app=app, dist_dir=dist_dir)
    return app, mounted


@pytest.fixture
def client(dist_dir: Path) -> TestClient:
    app, mounted = _app(dist_dir=str(dist_dir))
    assert mounted
    return TestClient(app)


def test_index_at_root(client: TestClient):
    response = client.get("/")
    assert response.status_code == 200
    assert response.text == INDEX_HTML
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-cache"
    assert response.headers["content-security-policy"] == CONTENT_SECURITY_POLICY
    assert response.headers["cross-origin-opener-policy"] == "same-origin-allow-popups"


def test_deep_path_falls_back_to_index(client: TestClient):
    response = client.get("/reflections/2026-12-20")
    assert response.status_code == 200
    assert response.text == INDEX_HTML
    assert response.headers["cache-control"] == "no-cache"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]


def test_hashed_assets_are_immutable(client: TestClient):
    response = client.get("/assets/index-abc123.js")
    assert response.status_code == 200
    assert response.headers["cache-control"] == ASSETS_CACHE_CONTROL
    assert "javascript" in response.headers["content-type"]
    assert "content-security-policy" not in response.headers


def test_missing_asset_is_404_not_index(client: TestClient):
    response = client.get("/assets/gone-old123.js")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


def test_root_files_are_not_cached(client: TestClient):
    sw = client.get("/sw.js")
    assert sw.status_code == 200
    assert sw.headers["cache-control"] == "no-cache"
    assert "javascript" in sw.headers["content-type"]

    manifest = client.get("/manifest.webmanifest")
    assert manifest.status_code == 200
    assert manifest.headers["content-type"].startswith("application/manifest+json")


@pytest.mark.parametrize("path", ["/api/x", "/api/latest/nonexistent", "/api"])
def test_unknown_api_path_is_json_404(client: TestClient, path: str):
    response = client.get(path)
    assert response.status_code == 404
    assert response.headers["content-type"] == "application/json"
    assert response.json() == {"detail": "Not Found"}


def test_api_method_mismatch_still_405(client: TestClient):
    # POST-only route: the SPA fallback must not turn this into a 404 or index.html
    response = client.get("/api/latest/auth/google")
    assert response.status_code == 405


def test_non_get_unknown_path_is_404(client: TestClient):
    response = client.post("/some/page")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


@pytest.mark.parametrize(
    "path",
    ["/%2e%2e/secret.txt", "/..%2fsecret.txt", "/assets/%2e%2e/%2e%2e/secret.txt"],
)
def test_path_traversal_is_refused(client: TestClient, path: str):
    response = client.get(path)
    assert response.status_code == 404
    assert "not for the browser" not in response.text


def test_nothing_mounted_without_dist_dir(tmp_path: Path):
    for dist in ["", str(tmp_path / "missing")]:
        app, mounted = _app(dist_dir=dist)
        assert not mounted
        response = TestClient(app).get("/")
        assert response.status_code == 404
        assert response.json() == {"detail": "Not Found"}


def test_bucket_origin_gets_no_cors_grant():
    client = TestClient(main_app)
    bucket = "https://storage.googleapis.com"
    preflight = client.options(
        "/api/latest/auth/me",
        headers={"Origin": bucket, "Access-Control-Request-Method": "GET"},
    )
    assert preflight.status_code == 400
    assert "access-control-allow-origin" not in preflight.headers

    simple = client.get("/api/nonexistent", headers={"Origin": bucket, "Cookie": "access_token=x"})
    assert "access-control-allow-origin" not in simple.headers
