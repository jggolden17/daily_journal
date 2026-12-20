#!/usr/bin/env zsh
# Retired. The frontend is no longer uploaded to a public Cloud Storage bucket: it is built into the app image and
# served by the Cloud Run service on its own origin (docs/ADRs/adr-008-same-origin-frontend.md).

source "$(dirname $0)/setup-scripts/scripts-utils.sh"
log_error "deploy-frontend.sh is retired: the frontend now ships inside the backend image."
log_error "Build and deploy both together with:"
log_error "  ./deployment/build-backend.sh && ./deployment/deploy-backend.sh"
log_error "Moving off the old bucket: docs/deployment/deployment-overview.md, 'Migrating off the frontend bucket'."
exit 1
