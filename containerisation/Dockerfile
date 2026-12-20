# Production image: the API plus the built frontend, served from one origin (Cloud Run).
# Build from the repo root: docker build -f containerisation/Dockerfile --build-arg VITE_GOOGLE_CLIENT_ID=... .
# Local dev uses docker-compose.yml with backend/ and frontend/ containerisation/Dockerfile instead.

FROM node:22-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Public OAuth client id, baked into the bundle. The API base stays the relative /api (same origin).
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN test -n "$VITE_GOOGLE_CLIENT_ID" || echo "warning: VITE_GOOGLE_CLIENT_ID is empty; Google sign-in will not work"
RUN npm run build

FROM python:3.11-slim

# install curl for healthchecks
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir "poetry>=1.8.0"
WORKDIR /app
ENV POETRY_NO_INTERACTION=1 \
    POETRY_CACHE_DIR=/tmp/poetry_cache
COPY backend/pyproject.toml backend/poetry.lock ./
RUN poetry config virtualenvs.in-project true && \
    poetry install --only=main --no-root && \
    rm -rf $POETRY_CACHE_DIR

COPY backend/src ./src
COPY --from=frontend /frontend/dist ./frontend-dist
# Commit the image is built from; /health reports it so deploy-backend.sh can confirm the new image is live
ARG GIT_SHA="unknown"
ENV GIT_SHA=$GIT_SHA
ENV PYTHONPATH=/app/src \
    PATH="/app/.venv/bin:$PATH" \
    FRONTEND_DIST_DIR=/app/frontend-dist

# Cloud Run sends traffic to the service's container port; deploy-backend.sh pins it to 8000
EXPOSE 8000

CMD ["uvicorn", "api.routes.main:app", "--host", "0.0.0.0", "--port", "8000"]
