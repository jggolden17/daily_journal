# Deployment overview

TODO: 
- script for making new DB user
- terraform

## Architecture

Everything other than the DB is in Google Cloud Platform (see [ADR](../ADRs/adr-001-db-choice.md) for explanation of why DB is separate — basically cost).

- **Auth**: Google OAuth
- **Database**: Neon (serverless PostgreSQL), but could easily use any other managed pg service
- **Backend**: Cloud Run (FastAPI service)
- **Frontend**: built into the backend image and served by the same Cloud Run service, on its own `*.run.app` origin ([ADR-008](../ADRs/adr-008-same-origin-frontend.md))
- **Secrets**: Secret Manager (credentials and configs)

## Prerecs

- GCP account w billing enabled, and a project to contain the cloud infra. 
- gcloud cli
- Server with DB set up with external provider (e.g. in Neon)

## Initial setup

1. Set project & region:
```zsh
export GCP_PROJECT_ID="your-project-id"
export GCP_REGION="west-europe2"
```
2. Google OAuth:
    - create credentials (OAuth client ID, internal only, with yourself as a test user) in GCP APIs & Services. Scope required includes `email`, `profile`, `openid`
    - Add local frontend url to authorised origins & URIs (if you want to use google oauth locally)
    - After the first deploy, add the service's `https://<service>-<hash>.<region>.run.app` URL to the client's **Authorised JavaScript origins**
3. Create DB user & grant appropriate perms
3. Set up core infra
```zsh
chmod +x deployment/setup-scripts/setup-gcp.sh
./deployment/setup-scripts/setup-gcp.sh
```
4. Upload secrets:
```zsh
chmod +x deployment/setup-scripts/setup-secrets.sh
./deployment/setup-scripts/setup-secrets.sh
```
5. Run migrations
```zsh
chmod +x deployment/setup-scripts/run-migrations.sh
./deployment/setup-scripts/run-migrations.sh
```

## Deploying changes

1. Run database migrations (before the backend, so new code never sees a missing table; additive migrations only, otherwise plan the order)
```zsh
./deployment/setup-scripts/run-migrations.sh
```
2. Build & deploy the app (one image: API + built frontend)
```zsh
./deployment/build-backend.sh    # docker build from the repo root with containerisation/Dockerfile, then push
./deployment/deploy-backend.sh
```
`build-backend.sh` reads the `google-client-id` secret and passes it as the `VITE_GOOGLE_CLIENT_ID` build arg (it is public: it ends up in the JS bundle). The app is at the service URL that `deploy-backend.sh` prints. `deploy-frontend.sh` is retired.

Images are tagged with the commit they are built from (`backend:<12-char sha>`, plus `:latest`), and `build-backend.sh` refuses uncommitted changes (`ALLOW_DIRTY=1` overrides). `deploy-backend.sh` deploys the tag for `HEAD` (or `IMAGE_TAG=<sha>`), refuses if that image hasn't been built, and afterwards waits until `/health` reports the same `version`. This exists because on 25 Sep 2026 a deploy without a build reused a May image, whose schemas silently dropped `mood_volatility` until 20 Dec. The metrics write schemas now also reject unknown fields (422), so a frontend newer than its backend fails loudly instead of losing data.

Rollback: route traffic back to the previous revision (`gcloud run services update-traffic daily-journal-backend --region europe-west2 --to-revisions <revision>=100`), or redeploy an older build with `IMAGE_TAG=<sha> ./deployment/deploy-backend.sh`.

To check the image locally (no push): `docker build -f containerisation/Dockerfile --build-arg VITE_GOOGLE_CLIENT_ID=<id> .` from the repo root.

### What the service serves

- `/api/...`, `/health`, `/docs`, `/openapi.json`: the API, unchanged. Unknown `/api/...` paths are JSON 404s.
- `/assets/*`: hashed build files, `Cache-Control: public, max-age=31536000, immutable`.
- Other files at the root of `frontend/dist` (`sw.js`, `registerSW.js`, `workbox-*.js`, `manifest.webmanifest`, icons): `Cache-Control: no-cache`.
- Any other GET: `index.html` (SPA fallback), `no-cache`, with a Content-Security-Policy and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (`backend/src/api/frontend_static.py`; update the CSP there if the frontend starts loading from a new origin).

Cookies are `SameSite=Strict` and no `CORS_ORIGINS` is set in prod.

### Migrating off the frontend bucket (once, by hand)

The old frontend lived in the public bucket `daily-journal-frontend-<project>` on `https://storage.googleapis.com`, an origin shared with every public bucket. To move:

1. Before deploying, let the phone sync: open the old app online and wait until nothing is waiting to sync (the offline outbox lives in that origin's storage and does not move). After the deploy the old app can no longer reach the API (no CORS, `SameSite=Strict` cookies).
2. Deploy as above. Add the run.app URL to the OAuth client's **Authorised JavaScript origins** (APIs & Services → Credentials).
3. On the phone, open the run.app URL, sign in, and install the PWA from there (Add to Home Screen). Remove the old home-screen app.
4. Clear site data for `storage.googleapis.com` in the phone's browser settings (this also drops the old service worker's `api-cache` of decrypted entries).
5. Empty the bucket (`gsutil -m rm "gs://daily-journal-frontend-<project>/**"`), and once happy delete it and remove its `allUsers` read access.

## Fitbit health data

The journal reads Fitbit data from the separate health_data store ([ADR-007](../ADRs/adr-007-fitbit-health-data.md)). `deploy-backend.sh` refuses to run without both settings below. Once, on the owner's go-ahead:
1. Let the journal's runtime SA read the store's read-only URL (secret in the health project; see the header of `setup-health-fill.sh` for the command).
2. Deploy the backend with it switched on (after `run-migrations.sh`, which adds `journal.metrics.field_sources`):
```zsh
HEALTH_DATABASE_SECRET=projects/<health project number>/secrets/health-database-url-readonly \
HEALTH_DATA_USER_EMAIL=<owner's login email> ./deployment/deploy-backend.sh
```
3. Schedule the fill (same two variables): `./deployment/setup-scripts/setup-health-fill.sh`. It runs at 10:00 and 22:00 Europe/London, after health_data's syncs.
4. One-off history fill: dry run first, then for real (command in the script's header). It only fills empty fields.

5. For "Re-fetch from Fitbit", let the runtime SA run the store's sync job, and only that job:
```zsh
gcloud run jobs add-iam-policy-binding health-data-sync --project=jgg-health-data --region=europe-west2 \
  --member="serviceAccount:daily-journal-sa@<journal project>.iam.gserviceaccount.com" \
  --role=roles/run.jobsExecutorWithOverrides
```
Without it the button still copies the last sync, and says it couldn't start a new one.

Every later `deploy-backend.sh` needs the same two variables. `HEALTH_SYNC_JOB` defaults to that job.

## Notifications

Reminders (metrics still empty at noon, nothing written by 16:00, nothing written since noon by 21:00, weekly and monthly reflections) and problem alerts (a backup failed, warned, is overdue or unreadable; the Fitbit sync is stale or unreachable; checked daily at 09:00, silent when all is well) go to Web Push on the installed app and/or a Telegram bot. Rules, times and channels are set per user in Settings > Notifications and stored in the `notifications` schema. The Cloud Run job `daily-journal-notify` (`api.jobs.notify`) runs every 15 minutes, sends whatever is due, and records each send in `notifications.log`. A failed send is retried by later runs for two hours.

Secrets (each channel is off while its secret is missing):
- `journal-telegram-bot-token`: the bot's token from @BotFather.
- `journal-telegram-chat-id`: the owner's chat (`HEALTH_DATA_USER_EMAIL`'s account only), used until a chat is chosen in the app.
- `journal-vapid-private-key`: the Web Push signing key. `setup-notifications.sh` creates it once. Replacing it breaks every device's subscription, so each device then has to turn push on again.

Once, on the owner's go-ahead, after `run-migrations.sh` (adds the schema) and `build-backend.sh`:
```zsh
cd backend && GCP_PROJECT_ID=<project> HEALTH_DATA_USER_EMAIL=<owner's login email> \
  HEALTH_DATABASE_SECRET=projects/<health project number>/secrets/health-database-url-readonly \
  ../deployment/setup-scripts/setup-notifications.sh
```
Then redeploy the backend: `deploy-backend.sh` passes these secrets to the service, plus `APP_BASE_URL` (the service's own URL unless set). On the phone, open the installed app, then Settings > Notifications > Turn on for this device, then Send a test.

## Backups

See [backups.md](backups.md) for the backup job, permissions, status view and how to test a restore.

## Useful tests

I frequently forget specific `gcloud`/`gsutil` commands, so dumping some common commands here for ref.

Check logs on a service, e.g.:
```zsh
gcloud run services logs read daily-journal-backend --region $GCP_REGION --limit 50
```

Healthcheck backend:
```zsh
curl $SERVICE_URL/health
```
