#!/usr/bin/env bash
# Dump the production database and upload it to S3. Run nightly by cron (see README.md).
# AWS access comes from the server's IAM role, so no keys are stored here.
set -euo pipefail
cd "$(dirname "$0")"

BACKUP_BUCKET=$(sed -n 's/^BACKUP_BUCKET=//p' .env)
: "${BACKUP_BUCKET:?set BACKUP_BUCKET in .env}"

umask 077 # the dump holds private reflections
dump=$(mktemp)
trap 'rm -f "$dump"' EXIT

docker compose -f compose.prod.yml exec -T db pg_dump -U leaflore -Fc leaflore > "$dump"
# Make sure the dump is readable before trusting it
docker compose -f compose.prod.yml exec -T db pg_restore --list < "$dump" > /dev/null

name="leaflore-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
aws s3 cp --only-show-errors "$dump" "s3://$BACKUP_BUCKET/$name"
echo "Backed up to s3://$BACKUP_BUCKET/$name"
