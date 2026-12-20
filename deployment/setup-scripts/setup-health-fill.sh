#!/usr/bin/env zsh
# Scheduled Fitbit fill (G1): a Cloud Run job on the backend image that copies sleep times and naps from the
# health_data store into empty journal metrics (never overwriting the user's), shortly after each health_data sync.
#
# Prerequisites (once, on Jack's go-ahead):
#   - run-migrations.sh (adds journal.metrics.field_sources), build-backend.sh (image with api.jobs.health_fill)
#   - the journal's runtime SA may read the health store's read-only URL secret, in the health project:
#       gcloud secrets add-iam-policy-binding health-database-url-readonly --project=jgg-health-data \
#         --member="serviceAccount:daily-journal-sa@<journal project>.iam.gserviceaccount.com" \
#         --role="roles/secretmanager.secretAccessor"
#
# Usage:
#   GCP_PROJECT_ID=<journal project> HEALTH_DATA_USER_EMAIL=<owner's login email> \
#     HEALTH_DATABASE_SECRET=projects/<jgg-health-data project number>/secrets/health-database-url-readonly \
#     ./setup-health-fill.sh
# (Cloud Run needs the project number for another project's secret:
#   gcloud projects describe jgg-health-data --format='value(projectNumber)')
# One-off history fill afterwards (dry run first, then without --dry-run):
#   gcloud run jobs execute daily-journal-health-fill --region=europe-west2 --project=<journal project> \
#     --args="-m,api.jobs.health_fill,--start,2023-01-01,--dry-run" --wait
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "${SCRIPT_DIR}/scripts-utils.sh"
GCP_PROJECT_ID=${GCP_PROJECT_ID:-""}
verify_and_set_gcp_project "$GCP_PROJECT_ID"
GCP_REGION=${GCP_REGION:-"europe-west2"}
ARTIFACT_REGISTRY_REPO=${ARTIFACT_REGISTRY_REPO:-"daily-journal"}
SERVICE_ACCOUNT_NAME=${SERVICE_ACCOUNT_NAME:-"daily-journal-sa"}
SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
FULL_IMAGE_NAME="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REGISTRY_REPO}/backend:latest"
JOB_NAME=${JOB_NAME:-"daily-journal-health-fill"}
SCHEDULER_JOB_NAME=${SCHEDULER_JOB_NAME:-"daily-journal-health-fill-schedule"}
# health_data syncs at 06:30-08:30 (1-day lookback) and 09:30/21:30 (3-day): fill after the long ones.
SCHEDULE=${HEALTH_FILL_SCHEDULE:-"0 10,22 * * *"}
SCHEDULE_TZ=${HEALTH_FILL_SCHEDULE_TZ:-"Europe/London"}
HEALTH_DATABASE_SECRET=${HEALTH_DATABASE_SECRET:-""}
HEALTH_DATA_USER_EMAIL=${HEALTH_DATA_USER_EMAIL:-""}

if [[ -z "$HEALTH_DATABASE_SECRET" || -z "$HEALTH_DATA_USER_EMAIL" ]]; then
    log_error "HEALTH_DATABASE_SECRET and HEALTH_DATA_USER_EMAIL are required"
    exit 1
fi

SECRETS_ARGS="DB_HOST=db-host:latest,DB_PORT=db-port:latest,DB_USER=db-user:latest,DB_PASSWORD=db-password:latest,DB_NAME=db-name:latest,HEALTH_DATABASE_URL=${HEALTH_DATABASE_SECRET}:latest"
ENV_ARGS="USE_SSL=true,HEALTH_DATA_USER_EMAIL=${HEALTH_DATA_USER_EMAIL}"
JOB_ARGS=(
    --image="$FULL_IMAGE_NAME"
    --region="$GCP_REGION"
    --service-account="$SERVICE_ACCOUNT_EMAIL"
    --set-secrets="$SECRETS_ARGS"
    --set-env-vars="$ENV_ARGS"
    --command="python"
    --args="-m,api.jobs.health_fill,--lookback-days,3"
    --memory="512Mi"
    --cpu="1"
    --max-retries="1"
    --task-timeout="30m"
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

log_info "Done: $JOB_NAME runs at $SCHEDULE ($SCHEDULE_TZ). Check one run:"
log_info "  gcloud run jobs execute $JOB_NAME --region=$GCP_REGION --project=$GCP_PROJECT_ID --wait"
