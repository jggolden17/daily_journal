# ADR-008: Serve the frontend from the backend's own origin

>**What:** where the built frontend is hosted, and how the page reaches the API  
>**Status:** Decided  
>**Date:** 2026-12-20  
>**Outcome:** the Cloud Run service serves the built SPA as well as the API, so both share one `*.run.app` origin; no CORS in prod, `SameSite=Strict` cookies, and the service worker caches the app shell only

## Requirements

- No other site can read the API with the user's cookies.
- Zero cost, no custom domain.
- The installed PWA still opens offline (cached shell plus the outbox of unsynced edits) and shows something at once while Cloud Run cold-starts.
- No journal content stored on the device beyond unsynced edits.

## Options considered

### considered and immediately rejected

- Keep the public bucket on `https://storage.googleapis.com`: that origin is shared by every public bucket, so any page in any bucket could call the API with the user's cookies (the backend allowed that origin as a credentialed CORS origin, with `SameSite=None` cookies).
- Firebase Hosting or a load balancer with a custom domain: more moving parts; a load balancer is not free.

### potentials

- Bucket website on its own domain: needs a domain.
- Serve the SPA from the FastAPI service (chosen).

## Serve the SPA from the FastAPI service (chosen)

Pros:
- One unique origin: page and API are same-origin, so CORS is off and cookies can be `SameSite=Strict`.
- One image, one deploy; the frontend and API can no longer drift apart.
- A CSP header on `index.html` is possible (a bucket can't set one).

Cons:
- Static files are served by uvicorn on a scale-to-zero service, so the first load after idle waits for a cold start. The service worker serves the cached shell (with an inline loader) on later visits, which hides most of it.
- The client id is baked in at image build time.

## Conclusion

- `containerisation/Dockerfile` (built from the repo root) runs `npm ci && npm run build` in a node stage and copies `frontend/dist` into the Python image; `FRONTEND_DIST_DIR` points at it. Unset (local dev, tests), nothing is served.
- `backend/src/api/frontend_static.py` adds the static serving after all routes: `/assets/*` immutable, other dist files `no-cache`, anything else (GET, non-API) gets `index.html`. It only acts on requests that matched no route, so API behaviour, including JSON 404s for unknown `/api/...` paths, is unchanged.
- HTML responses carry a CSP that allows only `'self'` plus Google Identity Services (`accounts.google.com/gsi/client`, `/gsi/style`, `/gsi/` frames and calls), no inline scripts, `frame-ancestors 'none'`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` for the sign-in popup.
- `CORS_ORIGINS` defaults to empty (it defaulted to `*`, which with credentials echoes any origin). Local dev sets its localhost origins in `.env`.
- The service worker precaches the shell and falls back to `index.html` for navigations (not `/api`, `/health`, `/docs`, `/openapi.json`). The old `api-cache` runtime cache, which stored decrypted entries, is gone and deleted on start. Sign-out clears the offline outbox after a confirmation if edits are still queued.
- Migration steps from the bucket are in [deployment-overview.md](../deployment/deployment-overview.md).
