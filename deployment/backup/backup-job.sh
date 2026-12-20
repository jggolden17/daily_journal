#!/bin/bash
# db backup script for cr job

set -e
source /scripts-utils.sh

log_info "Backup job starting."

DB_HOST=${DB_HOST:-""}
DB_PORT=${DB_PORT:-"5432"}
DB_USER=${DB_USER:-""}
DB_PASSWORD=${DB_PASSWORD:-""}
DB_NAME=${DB_NAME:-""}

GCS_BUCKET=${GCS_BUCKET:-""}
BACKUP_FILE_NAME="latest-backup.sql.gz"
TIMESTAMPED_BACKUP_NAME="backup-$(date +%Y-%m-%d-%H%M%S).sql.gz"
# first good backup of each month, kept beyond the 90-day lifecycle rule (which only matches backup-*)
MONTHLY_BACKUP_NAME="monthly/backup-${TIMESTAMPED_BACKUP_NAME:7:7}.sql.gz"
STATUS_OBJECT="status/last-run.json"
# refuse to replace latest-backup with a dump this much smaller (percent); small shrinks are normal after deletes
MAX_SHRINK_PERCENT=${MAX_SHRINK_PERCENT:-50}

STATUS_WRITTEN=0
GZIP_SIZE=0

# write the run outcome for the app's backup status view (never fails the job itself)
write_status() {
    local status=$1
    local message=$2
    local object=${3:-""}
    printf '{"status":"%s","finished_at":"%s","object":"%s","size_bytes":%s,"message":"%s"}\n' \
        "$status" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$object" "${GZIP_SIZE:-0}" "$message" \
        | gsutil -q -h "Content-Type:application/json" cp - "gs://$GCS_BUCKET/$STATUS_OBJECT" \
        || log_warn "Failed to write backup status object"
    STATUS_WRITTEN=1
}

on_exit() {
    local code=$?
    if [ "$code" -ne 0 ] && [ "$STATUS_WRITTEN" -eq 0 ] && [ -n "$GCS_BUCKET" ]; then
        write_status "failed" "Backup job exited with code $code; see Cloud Run logs"
    fi
}

if [ -z "$DB_HOST" ] || [ -z "$DB_USER" ] || [ -z "$DB_PASSWORD" ] || [ -z "$DB_NAME" ] || [ -z "$GCS_BUCKET" ]; then
    log_error "Missing required environment variables"
    log_error "Required: DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, GCS_BUCKET"
    exit 1
fi

log_info "Starting database backup..."
log_info "Database: $DB_NAME @ $DB_HOST:$DB_PORT"
log_info "User: $DB_USER"
log_info "Destination: gs://$GCS_BUCKET/$BACKUP_FILE_NAME"
log_info ""

# temp dir for backup files
TEMP_DIR=$(mktemp -d)
trap 'on_exit; rm -rf "$TEMP_DIR"' EXIT

DUMP_FILE="$TEMP_DIR/dump.sql"
GZIP_FILE="$TEMP_DIR/dump.sql.gz"

log_info "Creating database dump..."
export PGPASSWORD="$DB_PASSWORD"
export PGSSLMODE="${PGSSLMODE:-require}"
ERROR_OUTPUT="$TEMP_DIR/pg_dump_errors.txt"
if ! pg_dump -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
    --no-owner --no-acl --clean --if-exists \
    --verbose 2>"$ERROR_OUTPUT" > "$DUMP_FILE"; then
    log_error "pg_dump failed"
    log_error "Error output:"
    cat "$ERROR_OUTPUT" | while IFS= read -r line; do
        log_error "  $line"
    done
    rm -f "$ERROR_OUTPUT"
    exit 1
fi
rm -f "$ERROR_OUTPUT"
unset PGPASSWORD

if [ ! -s "$DUMP_FILE" ]; then
    log_error "Dump file is empty or does not exist"
    exit 1
fi

# a dump without the journal tables is not a usable backup
for table in "journal.entries" "journal.threads" "journal.metrics"; do
    if ! grep -q "CREATE TABLE ${table} " "$DUMP_FILE"; then
        log_error "Dump does not contain table ${table}"
        exit 1
    fi
done

DUMP_SIZE=$(stat -f%z "$DUMP_FILE" 2>/dev/null || stat -c%s "$DUMP_FILE" 2>/dev/null)
log_info "Dump created successfully (${DUMP_SIZE} bytes)"
log_info ""

log_info "Compressing dump file..."
if ! gzip -c "$DUMP_FILE" > "$GZIP_FILE"; then
    log_error "gzip failed"
    exit 1
fi

GZIP_SIZE=$(stat -f%z "$GZIP_FILE" 2>/dev/null || stat -c%s "$GZIP_FILE" 2>/dev/null)
log_info "Compression complete (${GZIP_SIZE} bytes, $(echo "scale=1; (1 - $GZIP_SIZE / $DUMP_SIZE) * 100" | bc)% reduction)"
log_info ""

if ! gzip -t "$GZIP_FILE"; then
    log_error "Compressed dump failed integrity check"
    exit 1
fi

# the timestamped copy is always kept, so history never silently stops
log_info "Uploading timestamped backup..."
if ! gsutil cp "$GZIP_FILE" "gs://$GCS_BUCKET/$TIMESTAMPED_BACKUP_NAME"; then
    log_error "Failed to upload timestamped backup"
    exit 1
fi
log_info "Timestamped backup saved: $TIMESTAMPED_BACKUP_NAME"

log_info "Checking existing latest backup..."
EXISTING_BACKUP_SIZE=0
if gsutil -q stat "gs://$GCS_BUCKET/$BACKUP_FILE_NAME"; then
    EXISTING_BACKUP_SIZE=$(gsutil du -s "gs://$GCS_BUCKET/$BACKUP_FILE_NAME" 2>/dev/null | awk '{print $1}' || echo "0")
    log_info "Existing latest backup: ${EXISTING_BACKUP_SIZE} bytes"
fi

if [ "$EXISTING_BACKUP_SIZE" -gt 0 ] && [ $((GZIP_SIZE * 100)) -lt $((EXISTING_BACKUP_SIZE * (100 - MAX_SHRINK_PERCENT))) ]; then
    MESSAGE="New backup (${GZIP_SIZE} bytes) is over ${MAX_SHRINK_PERCENT}% smaller than latest (${EXISTING_BACKUP_SIZE} bytes); kept latest unchanged, new dump saved as ${TIMESTAMPED_BACKUP_NAME}. Check for data loss."
    log_warn "$MESSAGE"
    write_status "warning" "$MESSAGE" "$TIMESTAMPED_BACKUP_NAME"
    exit 2
fi

log_info "Updating latest backup..."
if ! gsutil cp "gs://$GCS_BUCKET/$TIMESTAMPED_BACKUP_NAME" "gs://$GCS_BUCKET/$BACKUP_FILE_NAME"; then
    log_error "Failed to update latest backup"
    exit 1
fi

# after the shrink check, so a suspicious dump never becomes the month's copy
if ! gsutil -q stat "gs://$GCS_BUCKET/$MONTHLY_BACKUP_NAME"; then
    log_info "Saving monthly copy: $MONTHLY_BACKUP_NAME"
    if ! gsutil cp -n "gs://$GCS_BUCKET/$TIMESTAMPED_BACKUP_NAME" "gs://$GCS_BUCKET/$MONTHLY_BACKUP_NAME"; then
        MESSAGE="Backup saved, but copying it to ${MONTHLY_BACKUP_NAME} failed; the next run will retry."
        log_warn "$MESSAGE"
        write_status "warning" "$MESSAGE" "$TIMESTAMPED_BACKUP_NAME"
        exit 2
    fi
fi

write_status "success" "Backup completed" "$TIMESTAMPED_BACKUP_NAME"

log_info ""
log_info "============================================"
log_info "Backup completed successfully!"
log_info "============================================"
log_info ""
log_info "Backup file: gs://$GCS_BUCKET/$BACKUP_FILE_NAME"
log_info "Size: ${GZIP_SIZE} bytes"
log_info ""
