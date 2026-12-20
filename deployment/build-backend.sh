#!/usr/bin/env zsh
# build the app image (API + built frontend, served from one origin) and push it to artifact reg

# configs & setup
set -e
source "$(dirname $0)/setup-scripts/scripts-utils.sh"
GCP_PROJECT_ID=${GCP_PROJECT_ID:-""}
verify_and_set_gcp_project "$GCP_PROJECT_ID"
GCP_REGION=${GCP_REGION:-"europe-west2"}
ARTIFACT_REGISTRY_REPO=${ARTIFACT_REGISTRY_REPO:-"daily-journal"}
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DOCKERFILE="$REPO_ROOT/containerisation/Dockerfile"
IMAGE_NAME="backend"
FULL_IMAGE_NAME="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${ARTIFACT_REGISTRY_REPO}/${IMAGE_NAME}:latest"

# check docker running & other pre-reqs
if ! docker info &>/dev/null; then
    log_error "Docker is not running. Please start Docker and try again."
    exit 1
fi
if [ ! -f "$DOCKERFILE" ]; then
    log_error "Dockerfile not found at $DOCKERFILE"
    exit 1
fi

# Public OAuth client id, baked into the frontend bundle at build time
if ! gcloud secrets describe google-client-id --project="$GCP_PROJECT_ID" &>/dev/null; then
    log_error "Secret 'google-client-id' not found in Secret Manager (Google sign-in needs it in the frontend build)"
    exit 1
fi
GOOGLE_CLIENT_ID=$(gcloud secrets versions access latest --secret="google-client-id" --project="$GCP_PROJECT_ID")
if [ -z "$GOOGLE_CLIENT_ID" ]; then
    log_error "Secret 'google-client-id' is empty"
    exit 1
fi
log_info "Retrieved Google Client ID from Secret Manager"

log_info "Starting backend build..."
log_info "Project: $GCP_PROJECT_ID"
log_info "Region: $GCP_REGION"
log_info "Image: $FULL_IMAGE_NAME"
log_info ""

log_info "Building Docker image..."
docker build --platform linux/amd64 \
    --build-arg VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" \
    -t "$FULL_IMAGE_NAME" \
    -f "$DOCKERFILE" \
    "$REPO_ROOT"
if [ $? -ne 0 ]; then
    log_error "Docker build failed"
    exit 1
fi
log_info "Docker image built successfully"
log_info ""

log_info "Pushing image to Artifact Registry..."
gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet
docker push "$FULL_IMAGE_NAME"
if [ $? -ne 0 ]; then
    log_error "Failed to push image to Artifact Registry"
    exit 1
fi
log_info "Image pushed successfully"
log_info ""

log_info "============================================"
log_info "Backend build complete!"
log_info "============================================"
log_info ""
log_info "Image: $FULL_IMAGE_NAME"
log_info ""
log_info "To deploy: ./deployment/deploy-backend.sh "
log_info ""

