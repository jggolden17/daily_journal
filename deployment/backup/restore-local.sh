#!/usr/bin/env bash
# Test-restore a backup into a throwaway local Postgres container and verify it. Never touches prod.
#
# Usage:
#   deployment/backup/restore-local.sh [--object NAME | --file PATH] [--bucket BUCKET] [--keep]
#
#   --object NAME  object in the backup bucket (default: latest-backup.sql.gz)
#   --file PATH    restore a local .sql.gz instead of downloading
#   --bucket NAME  backup bucket (default: daily-journal-backups-$GCP_PROJECT_ID)
#   --keep         leave the restore container running afterwards (prints how to connect)
#
# Optional: export ENCRYPTION_KEY (the production key) to check every entry decrypts.
# Entry text is never printed; only counts are reported.
# Requires: docker, gsutil (unless --file), backend/.venv (for the decryption check).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OBJECT="latest-backup.sql.gz"
FILE=""
BUCKET=""
KEEP=0

while [ $# -gt 0 ]; do
    case "$1" in
        --object) OBJECT=$2; shift 2 ;;
        --file) FILE=$2; shift 2 ;;
        --bucket) BUCKET=$2; shift 2 ;;
        --keep) KEEP=1; shift ;;
        -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
        *) echo "Unknown argument: $1" >&2; exit 1 ;;
    esac
done

WORK_DIR=$(mktemp -d)
CONTAINER="dj-restore-test-$(date +%s)"
cleanup() {
    rm -rf "$WORK_DIR"
    if [ "$KEEP" -eq 0 ]; then
        docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT

if [ -z "$FILE" ]; then
    if [ -z "$BUCKET" ]; then
        : "${GCP_PROJECT_ID:?Set --bucket or GCP_PROJECT_ID}"
        BUCKET="daily-journal-backups-${GCP_PROJECT_ID}"
    fi
    FILE="$WORK_DIR/$OBJECT"
    echo "Downloading gs://$BUCKET/$OBJECT ..."
    gsutil -q cp "gs://$BUCKET/$OBJECT" "$FILE"
fi

echo "Checking archive integrity..."
gzip -t "$FILE"
echo "  size: $(wc -c < "$FILE" | tr -d ' ') bytes (compressed)"

echo "Starting throwaway Postgres ($CONTAINER)..."
docker run -d --name "$CONTAINER" -e POSTGRES_USER=restore -e POSTGRES_PASSWORD=restore \
    -e POSTGRES_DB=restore -p 127.0.0.1::5432 postgres:17-alpine >/dev/null
for _ in $(seq 1 30); do
    if docker exec "$CONTAINER" pg_isready -U restore -d restore >/dev/null 2>&1; then
        break
    fi
    sleep 1
done
# pg_isready can succeed during the image's init restart; wait for a real query
for _ in $(seq 1 30); do
    if docker exec "$CONTAINER" psql -U restore -d restore -tAc "select 1" >/dev/null 2>&1; then
        break
    fi
    sleep 1
done
PORT=$(docker port "$CONTAINER" 5432/tcp | head -1 | sed 's/.*://')

echo "Restoring..."
gunzip -c "$FILE" | docker exec -i "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -U restore -d restore >"$WORK_DIR/restore.log" 2>&1 || {
    echo "Restore FAILED. Last lines:" >&2
    tail -20 "$WORK_DIR/restore.log" >&2
    exit 1
}

q() { docker exec "$CONTAINER" psql -U restore -d restore -tAc "$1"; }
echo ""
echo "Restored contents:"
echo "  users:              $(q 'select count(*) from core.users')"
echo "  days (threads):     $(q 'select count(*) from journal.threads')"
echo "  entries:            $(q 'select count(*) from journal.entries')"
echo "  metrics rows:       $(q 'select count(*) from journal.metrics')"
echo "  latest day:         $(q 'select max(date) from journal.threads')"
echo "  latest entry edit:  $(q 'select max(updated_at) from journal.entries')"
echo "  alembic revision:   $(q 'select version_num from alembic_version')"

if [ -n "${ENCRYPTION_KEY:-}" ]; then
    echo ""
    echo "Checking every entry decrypts with ENCRYPTION_KEY..."
    PYTHON="$REPO_ROOT/backend/.venv/bin/python"
    RESTORE_DSN="postgresql://restore:restore@127.0.0.1:${PORT}/restore" "$PYTHON" - <<'EOF'
import os
import sys

import psycopg2
from cryptography.fernet import Fernet, InvalidToken

fernet = Fernet(os.environ["ENCRYPTION_KEY"].encode())
ok = failed = empty = 0
with psycopg2.connect(os.environ["RESTORE_DSN"]) as conn, conn.cursor() as cur:
    cur.execute("select encrypted_markdown from journal.entries")
    for (token,) in cur:
        if token is None:
            empty += 1
            continue
        try:
            fernet.decrypt(token.encode())
            ok += 1
        except InvalidToken:
            failed += 1
print(f"  decrypted: {ok}, failed: {failed}, empty: {empty}")
sys.exit(1 if failed else 0)
EOF
else
    echo ""
    echo "(Set ENCRYPTION_KEY to also check entries decrypt.)"
fi

echo ""
echo "Restore OK."
if [ "$KEEP" -eq 1 ]; then
    echo "Container kept: psql postgresql://restore:restore@127.0.0.1:${PORT}/restore"
    echo "Remove with: docker rm -f $CONTAINER"
fi
