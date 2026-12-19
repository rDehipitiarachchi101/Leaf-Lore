#!/usr/bin/env bash
# Dump the production database and upload it to S3. Run nightly by cron (see README.md).
# AWS access comes from the server's IAM role, so no keys are stored here.
# Every run ends with one line: "<UTC time> OK ..." or "<UTC time> BACKUP FAILED ...".

# Cron runs with a short PATH. List every place Docker and the AWS CLI may be installed:
# /usr/local/bin for the official AWS installer, /snap/bin for Ubuntu snaps.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin
set -euo pipefail

dump=""
# On any failure, print a dated line that stands out in backup.log; the exit code stays non-zero
trap 'status=$?; rm -f "$dump"; if [ "$status" -ne 0 ]; then
	echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) BACKUP FAILED (exit $status)" >&2; fi' EXIT
cd "$(dirname "$0")"

umask 077 # the dump holds private reflections
dump=$(mktemp)

# Session rows are working logins, including ones people have logged out of, so leave their data out.
# The tables themselves are kept, so a restore creates them empty.
docker compose -f compose.prod.yml exec -T db pg_dump -U leaflore -Fc \
	--exclude-table-data=public.spring_session --exclude-table-data=public.spring_session_attributes \
	leaflore > "$dump"
# Make sure the dump is readable before trusting it
docker compose -f compose.prod.yml exec -T db pg_restore --list < "$dump" > /dev/null

name="leaflore-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
if [ -n "${BACKUP_LOCAL_DIR:-}" ]; then
	# For trying the script on a local stack without touching S3
	target="$BACKUP_LOCAL_DIR/$name"
	cp "$dump" "$target"
else
	BACKUP_BUCKET=$(sed -n 's/^BACKUP_BUCKET=//p' .env)
	if [ -z "$BACKUP_BUCKET" ]; then
		echo "set BACKUP_BUCKET in .env" >&2
		exit 1
	fi
	target="s3://$BACKUP_BUCKET/$name"
	aws s3 cp --only-show-errors "$dump" "$target"
fi

# The SSH login check in README.md warns when this file gets old
date -u +%Y-%m-%dT%H:%M:%SZ > LAST_BACKUP_OK
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) OK backed up to $target"
