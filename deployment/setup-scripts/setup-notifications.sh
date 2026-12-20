#!/usr/bin/env zsh
# Notifications (N1/N2): the VAPID key secret for Web Push, and a Cloud Run job on the backend image
# (api.jobs.notify) that Cloud Scheduler starts every 15 minutes to send the reminders that are due.
#
# Prerequisites (once, on Jack's go-ahead):
#   - run-migrations.sh (adds the notifications schema), build-backend.sh (image with api.jobs.notify)
#   - Telegram secrets, from the bot made with @BotFather (values never on the command line):
#       journal-telegram-bot-token, journal-telegram-chat-id
#   - deploy-backend.sh afterwards, so the service also gets the secrets and APP_BASE_URL
#
# Usage (from backend/, so the key generator can run in its venv):
#   GCP_PROJECT_ID=<journal project> HEALTH_DATA_USER_EMAIL=<owner's login email> \
#     HEALTH_DATABASE_SECRET=projects/<jgg-health-data project number>/secrets/health-database-url-readonly \
#     ../deployment/setup-scripts/setup-notifications.sh
# (the problems rule reads the backup bucket and the health store's sync status, as the app does)
# Check one run without sending:
#   gcloud run jobs execute daily-journal-notify --region=europe-west2 --project=<journal project> \
#     --args="-m,api.jobs.notify,--dry-run" --wait
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "${SCRIPT_DIR}/scripts-utils.sh"
GCP_PROJECT_ID=${GCP_PROJECT_ID:-""}
verify_and_set_gcp_project "$GCP_PROJECT_ID"
GCP_REGION=${GCP_REGION:-"europe-west2"}
ARTIFACT_REGISTRY_REPO=${ARTIFACT_REGISTRY_REPO:-"daily-journal"}
SERVICE_NAME=${SERVICE_NAME:-"daily-journal-backend"}
SERVICE_ACCOUNT_NAME=${SERVICE_ACCOUNT_NAME:-"daily-journal-sa"}
SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
FULL_IMAGE_NAME="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REGISTRY_REPO}/backend:latest"
JOB_NAME=${JOB_NAME:-"daily-journal-notify"}
SCHEDULER_JOB_NAME=${SCHEDULER_JOB_NAME:-"daily-journal-notify-schedule"}
# Rule times are checked on each run, so this sets how late a reminder can be (up to 15 min).
SCHEDULE=${NOTIFY_SCHEDULE:-"*/15 * * * *"}
SCHEDULE_TZ=${NOTIFY_SCHEDULE_TZ:-"Europe/London"}
HEALTH_DATA_USER_EMAIL=${HEALTH_DATA_USER_EMAIL:-""}
HEALTH_DATABASE_SECRET=${HEALTH_DATABASE_SECRET:-""}
BACKUP_BUCKET_PREFIX=${BACKUP_BUCKET_PREFIX:-"daily-journal-backups"}
BACKUP_BUCKET="${BACKUP_BUCKET_PREFIX}-${GCP_PROJECT_ID}"
VAPID_SECRET="journal-vapid-private-key"
TELEGRAM_TOKEN_SECRET="journal-telegram-bot-token"
TELEGRAM_CHAT_SECRET="journal-telegram-chat-id"

if [[ -z "$HEALTH_DATA_USER_EMAIL" ]]; then
    log_error "HEALTH_DATA_USER_EMAIL is required: the owner, whose reminders go to the default Telegram chat"
    exit 1
fi
if [[ "$HEALTH_DATABASE_SECRET" != projects/*/secrets/* ]]; then
    log_error "HEALTH_DATABASE_SECRET must look like projects/<project number>/secrets/<name> (for the Fitbit sync check)"
    exit 1
fi

log_info "Checking the VAPID key secret..."
if ! gcloud secrets describe "$VAPID_SECRET" --project="$GCP_PROJECT_ID" &>/dev/null; then
    log_info "  > Generating a new VAPID key into $VAPID_SECRET (never printed)..."
    # unset VIRTUAL_ENV so poetry uses the backend venv, not whatever shell venv is active
    env -u VIRTUAL_ENV poetry run python -m api.jobs.notify --generate-vapid-key \
        | gcloud secrets create "$VAPID_SECRET" --data-file=- --replication-policy=automatic \
            --labels=app=daily-journal --project="$GCP_PROJECT_ID"
else
    log_info "  > $VAPID_SECRET exists; keeping it (a new key would break every device's subscription)"
fi

SECRETS_ARGS="DB_HOST=db-host:latest,DB_PORT=db-port:latest,DB_USER=db-user:latest,DB_PASSWORD=db-password:latest,DB_NAME=db-name:latest,VAPID_PRIVATE_KEY=${VAPID_SECRET}:latest,HEALTH_DATABASE_URL=${HEALTH_DATABASE_SECRET}:latest"
for pair in "TELEGRAM_BOT_TOKEN=${TELEGRAM_TOKEN_SECRET}" "TELEGRAM_CHAT_ID=${TELEGRAM_CHAT_SECRET}"; do
    if gcloud secrets describe "${pair#*=}" --project="$GCP_PROJECT_ID" &>/dev/null; then
        SECRETS_ARGS="${SECRETS_ARGS},${pair}:latest"
    else
        log_warn "No secret ${pair#*=}: Telegram stays off for the job"
    fi
done

APP_BASE_URL=${APP_BASE_URL:-$(gcloud run services describe "$SERVICE_NAME" --region="$GCP_REGION" \
    --format='value(status.url)' --project="$GCP_PROJECT_ID")}
ENV_ARGS="USE_SSL=true,HEALTH_DATA_USER_EMAIL=${HEALTH_DATA_USER_EMAIL},APP_BASE_URL=${APP_BASE_URL},BACKUP_BUCKET=${BACKUP_BUCKET}"
JOB_ARGS=(
    --image="$FULL_IMAGE_NAME"
    --region="$GCP_REGION"
    --service-account="$SERVICE_ACCOUNT_EMAIL"
    --set-secrets="$SECRETS_ARGS"
    --set-env-vars="$ENV_ARGS"
    --command="python"
    --args="-m,api.jobs.notify"
    --memory="512Mi"
    --cpu="1"
    # no retries: the next run 15 minutes later retries failed sends, and a retry would repeat a partial send
    --max-retries="0"
    --task-timeout="5m"
    --project="$GCP_PROJECT_ID"
)

log_info "Creating or updating Cloud Run job $JOB_NAME..."
if gcloud run jobs describe "$JOB_NAME" --region="$GCP_REGION" --project="$GCP_PROJECT_ID" &>/dev/null; then
    gcloud run jobs update "$JOB_NAME" "${JOB_ARGS[@]}"
else
    gcloud run jobs create "$JOB_NAME" "${JOB_ARGS[@]}"
fi

log_info "Scheduling it ($SCHEDULE $SCHEDULE_TZ)..."
JOB_URI="https://run.googleapis.com/v2/projects/${GCP_PROJECT_ID}/locations/${GCP_REGION}/jobs/${JOB_NAME}:run"
SCHEDULER_SERVICE_ACCOUNT="${GCP_PROJECT_ID}@appspot.gserviceaccount.com"
gcloud run jobs add-iam-policy-binding "$JOB_NAME" \
    --region="$GCP_REGION" \
    --member="serviceAccount:$SCHEDULER_SERVICE_ACCOUNT" \
    --role="roles/run.invoker" \
    --project="$GCP_PROJECT_ID" >/dev/null
SCHEDULER_ARGS=(
    --location="$GCP_REGION"
    --schedule="$SCHEDULE"
    --time-zone="$SCHEDULE_TZ"
    --uri="$JOB_URI"
    --http-method="POST"
    --oauth-service-account-email="$SCHEDULER_SERVICE_ACCOUNT"
    --oauth-token-scope="https://www.googleapis.com/auth/cloud-platform"
    --project="$GCP_PROJECT_ID"
)
if gcloud scheduler jobs describe "$SCHEDULER_JOB_NAME" --location="$GCP_REGION" --project="$GCP_PROJECT_ID" &>/dev/null; then
    gcloud scheduler jobs update http "$SCHEDULER_JOB_NAME" "${SCHEDULER_ARGS[@]}"
else
    gcloud scheduler jobs create http "$SCHEDULER_JOB_NAME" "${SCHEDULER_ARGS[@]}"
fi

log_info "Done: $JOB_NAME runs at $SCHEDULE ($SCHEDULE_TZ). Redeploy the backend so the app gets the same secrets."
