#!/bin/bash
# Copy the earliest backup-YYYY-MM-*.sql.gz of each month to monthly/backup-YYYY-MM.sql.gz.
# Idempotent and copy-only: never deletes or overwrites. Run before applying the 90-day lifecycle rule.
#
# Usage: seed-monthly-backups.sh BUCKET [--dry-run]
set -euo pipefail

BUCKET=${1:?Usage: seed-monthly-backups.sh BUCKET [--dry-run]}
DRY_RUN=${2:-}

existing=$(gsutil ls "gs://$BUCKET/monthly/" 2>/dev/null || true)
backups=$(gsutil ls "gs://$BUCKET/backup-*.sql.gz" 2>/dev/null | sort || true)

seen=" "
copied=0
for url in $backups; do
    name=${url##*/}
    month=${name:7:7}
    [[ $month =~ ^[0-9]{4}-[0-9]{2}$ ]] || continue
    [[ $seen == *" $month "* ]] && continue
    seen="$seen$month "
    target="gs://$BUCKET/monthly/backup-$month.sql.gz"
    if grep -qxF "$target" <<<"$existing"; then
        continue
    fi
    if [ "$DRY_RUN" = "--dry-run" ]; then
        echo "would copy $name -> monthly/backup-$month.sql.gz"
    else
        gsutil -q cp -n "$url" "$target"
        echo "copied $name -> monthly/backup-$month.sql.gz"
    fi
    copied=$((copied + 1))
done
echo "Monthly copies: $copied new, months seen:$(echo "$seen" | wc -w | tr -d ' ')"
