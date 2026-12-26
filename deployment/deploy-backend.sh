#!/usr/bin/env zsh
# deploy backend from artifact reg to cr: the image build-backend.sh tagged with HEAD's commit (IMAGE_TAG=<sha> to
# deploy another build, e.g. a rollback). Refuses if that image doesn't exist, and checks /health reports it afterwards.
# configs & setup
set -e
source "$(dirname $0)/setup-scripts/scripts-utils.sh"
GCP_PROJECT_ID=${GCP_PROJECT_ID:-""}
verify_and_set_gcp_project "$GCP_PROJECT_ID"
GCP_REGION=${GCP_REGION:-"europe-west2"}
ARTIFACT_REGISTRY_REPO=${ARTIFACT_REGISTRY_REPO:-"daily-journal"}
SERVICE_NAME=${SERVICE_NAME:-"daily-journal-backend"}
SERVICE_ACCOUNT_NAME=${SERVICE_ACCOUNT_NAME:-"daily-journal-sa"}
IMAGE_NAME="backend"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IMAGE_TAG=${IMAGE_TAG:-$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)}
FULL_IMAGE_NAME="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REGISTRY_REPO}/${IMAGE_NAME}:${IMAGE_TAG}"
SERVICE_ACCOUNT_EMAIL="${SERVICE_ACCOUNT_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"

log_info "Starting backend deployment..."
log_info "Project: $GCP_PROJECT_ID"
log_info "Region: $GCP_REGION"
log_info "Service: $SERVICE_NAME"
log_info "Image: $FULL_IMAGE_NAME"
log_info ""

# Never redeploy a stale image: on 25 Sep 2026 a deploy without a build reused a May image whose schemas silently
# dropped mood_volatility for three months.
log_info "Checking the image for ${IMAGE_TAG} exists..."
if ! gcloud artifacts docker images describe "$FULL_IMAGE_NAME" --project="$GCP_PROJECT_ID" &>/dev/null; then
    log_error "No image $FULL_IMAGE_NAME: run ./deployment/build-backend.sh first (it tags the image with HEAD's commit)"
    exit 1
fi
log_info ""

log_info "Verifying secrets exist in Secret Manager..."
REQUIRED_SECRETS=("db-host" "db-port" "db-user" "db-password" "db-name" "jwt-secret-key" "google-client-id" "encryption-key")
PIDS=()
for secret in "${REQUIRED_SECRETS[@]}"; do
    log_info "  > Checking secret exists: $secret"
    (gcloud secrets describe "$secret" --project="$GCP_PROJECT_ID" &>/dev/null) &
    PIDS+=($!)
done
FAILED=0
for ((i = 0; i < ${#REQUIRED_SECRETS[@]}; i++)); do
    if ! wait "${PIDS[$i]}"; then
        log_error "Required secret '${REQUIRED_SECRETS[$i]}' not found in Secret Manager"
        FAILED=1
    fi
done
if [ $FAILED -eq 1 ]; then
    exit 1
fi
log_info "All required secrets verified"
log_info ""

# backup bucket the app reads (read-only) for the backup status view; see setup-backup.sh
BACKUP_BUCKET_PREFIX=${BACKUP_BUCKET_PREFIX:-"daily-journal-backups"}
BACKUP_BUCKET="${BACKUP_BUCKET_PREFIX}-${GCP_PROJECT_ID}"

log_info "Deploying to Cloud Run..."
SECRETS_ARGS="DB_PASSWORD=db-password:latest,DB_HOST=db-host:latest,DB_PORT=db-port:latest,DB_USER=db-user:latest,DB_NAME=db-name:latest,JWT_SECRET_KEY=jwt-secret-key:latest,GOOGLE_CLIENT_ID=google-client-id:latest,ENCRYPTION_KEY=encryption-key:latest"
if gcloud secrets describe "allowed-ips" --project="$GCP_PROJECT_ID" &>/dev/null; then
    SECRETS_ARGS="${SECRETS_ARGS},ALLOWED_IPS=allowed-ips:latest"
fi
# Fitbit data (G1): read-only URL of the health_data store, a secret in the health project (cross-project reference,
# projects/<jgg-health-data project number>/secrets/health-database-url-readonly), and the one user it belongs to.
# Both are required: deploying without them would silently switch the integration off.
HEALTH_DATABASE_SECRET=${HEALTH_DATABASE_SECRET:-""}
HEALTH_DATA_USER_EMAIL=${HEALTH_DATA_USER_EMAIL:-""}
if [[ -z "$HEALTH_DATABASE_SECRET" || -z "$HEALTH_DATA_USER_EMAIL" ]]; then
    log_error "HEALTH_DATABASE_SECRET and HEALTH_DATA_USER_EMAIL are both required (see docs/deployment/deployment-overview.md)"
    exit 1
fi
if [[ "$HEALTH_DATABASE_SECRET" != projects/*/secrets/* ]]; then
    log_error "HEALTH_DATABASE_SECRET must look like projects/<project number>/secrets/<name>"
    exit 1
fi
if [[ "$HEALTH_DATA_USER_EMAIL" != *@*.* ]]; then
    log_error "HEALTH_DATA_USER_EMAIL does not look like an email address"
    exit 1
fi
log_info "Checking the health store secret is readable..."
if ! gcloud secrets describe "$HEALTH_DATABASE_SECRET" &>/dev/null; then
    log_error "Cannot see $HEALTH_DATABASE_SECRET (does the deployer have access? see setup-health-fill.sh header)"
    exit 1
fi
SECRETS_ARGS="${SECRETS_ARGS},HEALTH_DATABASE_URL=${HEALTH_DATABASE_SECRET}:latest"
log_info "Fitbit data: on (${HEALTH_DATABASE_SECRET})"
# The job "Re-fetch from Fitbit" runs; needs a one-off grant (docs/deployment/deployment-overview.md, "Fitbit health data").
HEALTH_SYNC_JOB=${HEALTH_SYNC_JOB:-"projects/jgg-health-data/locations/${GCP_REGION}/jobs/health-data-sync"}

# Notifications (N1): each channel is on only if its secrets exist; see setup-scripts/setup-notifications.sh.
for pair in "TELEGRAM_BOT_TOKEN=journal-telegram-bot-token" "TELEGRAM_CHAT_ID=journal-telegram-chat-id" \
    "VAPID_PRIVATE_KEY=journal-vapid-private-key"; do
    if gcloud secrets describe "${pair#*=}" --project="$GCP_PROJECT_ID" &>/dev/null; then
        SECRETS_ARGS="${SECRETS_ARGS},${pair}:latest"
        log_info "Notifications: ${pair%%=*} from ${pair#*=}"
    else
        log_warn "Notifications: no secret ${pair#*=}, so ${pair%%=*} stays unset"
    fi
done
# Links in Telegram messages and the VAPID contact: the service's own URL unless given.
APP_BASE_URL=${APP_BASE_URL:-$(gcloud run services describe "$SERVICE_NAME" --region="$GCP_REGION" \
    --format='value(status.url)' --project="$GCP_PROJECT_ID" 2>/dev/null || true)}

# Env vars as a YAML file. The frontend is served by this service (same origin), so no CORS_ORIGINS and
# SameSite=Strict cookies.
TEMP_ENV_FILE=$(mktemp)
cat > "$TEMP_ENV_FILE" <<EOF
JWT_ALGORITHM: HS256
JWT_ACCESS_TOKEN_EXPIRE_MINUTES: "30"
USE_SSL: "true"
COOKIE_SECURE: "true"
COOKIE_SAME_SITE: "strict"
BACKUP_BUCKET: "${BACKUP_BUCKET}"
HEALTH_DATA_USER_EMAIL: "${HEALTH_DATA_USER_EMAIL}"
HEALTH_SYNC_JOB: "${HEALTH_SYNC_JOB}"
APP_BASE_URL: "${APP_BASE_URL}"
EOF

if gcloud run services describe "$SERVICE_NAME" --region="$GCP_REGION" --project="$GCP_PROJECT_ID" &>/dev/null; then
    log_info "Updating existing Cloud Run service..."
    gcloud run services update "$SERVICE_NAME" \
        --image="$FULL_IMAGE_NAME" \
        --region="$GCP_REGION" \
        --service-account="$SERVICE_ACCOUNT_EMAIL" \
        --set-secrets="$SECRETS_ARGS" \
        --env-vars-file="$TEMP_ENV_FILE" \
        --memory="512Mi" \
        --cpu="1" \
        --min-instances="0" \
        --max-instances="10" \
        --port="8000" \
        --project="$GCP_PROJECT_ID"
    
    if [ $? -ne 0 ]; then
        rm -f "$TEMP_ENV_FILE"
        log_error "Cloud Run service update failed"
        exit 1
    fi
    
    log_info "Ensuring unauthenticated access allowed (so browser can connect)..."
    gcloud run services add-iam-policy-binding "$SERVICE_NAME" \
        --region="$GCP_REGION" \
        --member="allUsers" \
        --role="roles/run.invoker" \
        --project="$GCP_PROJECT_ID"
else
    log_info "Creating new Cloud Run service..."
    gcloud run deploy "$SERVICE_NAME" \
        --image="$FULL_IMAGE_NAME" \
        --region="$GCP_REGION" \
        --platform="managed" \
        --service-account="$SERVICE_ACCOUNT_EMAIL" \
        --set-secrets="$SECRETS_ARGS" \
        --env-vars-file="$TEMP_ENV_FILE" \
        --memory="512Mi" \
        --cpu="1" \
        --min-instances="0" \
        --max-instances="10" \
        --allow-unauthenticated \
        --port="8000" \
        --project="$GCP_PROJECT_ID"
    
    if [ $? -ne 0 ]; then
        rm -f "$TEMP_ENV_FILE"
        log_error "Cloud Run deployment failed"
        exit 1
    fi
fi

# Clean up temp file
rm -f "$TEMP_ENV_FILE"

SERVICE_URL=$(gcloud run services describe "$SERVICE_NAME" \
    --region="$GCP_REGION" \
    --format='value(status.url)' \
    --project="$GCP_PROJECT_ID")

# Confirm the live service runs the image just deployed (images built before this check report "unknown").
log_info "Checking $SERVICE_URL/health reports ${IMAGE_TAG}..."
LIVE_VERSION=""
for _ in {1..12}; do
    LIVE_VERSION=$(curl -fsS "$SERVICE_URL/health" | python3 -c 'import json, sys; print(json.load(sys.stdin).get("version", "unknown"))' 2>/dev/null || true)
    [[ "$LIVE_VERSION" == "$IMAGE_TAG" ]] && break
    sleep 5
done
if [[ "$LIVE_VERSION" == "$IMAGE_TAG" ]]; then
    log_info "Live version: $LIVE_VERSION"
elif [[ "$LIVE_VERSION" == "unknown" ]]; then
    log_warn "The live image reports no version (built before versioned builds); check it by hand"
else
    log_error "The live service reports version '${LIVE_VERSION}', expected '${IMAGE_TAG}'"
    exit 1
fi

log_info ""
log_info "============================================"
log_info "Backend deployment complete!"
log_info "============================================"
log_info ""
log_info "App URL: $SERVICE_URL"
log_info ""
log_info "Health check:"
log_info "  curl $SERVICE_URL/health"
log_info ""
