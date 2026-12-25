#!/usr/bin/env bash
# Set which version the server runs, and record how each one did. Run on the server (see README.md).
# Every line this adds to deploys.log ends with the version to go back to.
#
#   ./version.sh use TAG    set the version to run, before "docker compose ... up -d"
#   ./version.sh works      the version that is set was checked and works
#   ./version.sh failed     the version that is set is bad: never go back to it
set -euo pipefail
cd "$(dirname "$0")"
umask 077 # .env holds passwords

# Without the quotes, spaces or comment a hand edit may have left behind
current=$(sed -n 's/^TAG=//p' .env | tail -1 | sed "s/#.*//; s/[\"'[:space:]]//g")
touch deploys.log

# The last thing recorded about a version: use, works, failed, or nothing.
last_event() { awk -v tag="$1" '$3 "" == tag "" { event = $2 } END { print event }' deploys.log; }

# The version most recently seen working, leaving out the current one and any that turned out bad later.
go_back_to() {
	awk -v current="$1" '
		{ event[$3] = $2 }
		$2 == "works" { seen[$3] = NR }
		END {
			for (tag in seen)
				if (tag "" != current "" && event[tag] != "failed" && seen[tag] > latest) { latest = seen[tag]; best = tag }
			print best
		}' deploys.log
}

record() {
	local back
	back=$(go_back_to "$2")
	echo "$(date -u +%Y-%m-%dT%H:%MZ) $1 $2 | go back to: ${back:-nothing yet}" >> deploys.log
	tail -1 deploys.log
}

case "${1:-}" in
	use)
		tag=${2:-}
		if [[ ! $tag =~ ^[0-9a-f]{12}$ ]]; then
			echo "Not changed: give the 12-character tag that build.sh printed." >&2
			exit 1
		fi
		if [ "$tag" = "$current" ]; then
			echo "Not changed: $tag is already set. Start it, then record how it did." >&2
			exit 1
		fi
		event=$(last_event "$current")
		if [ -n "$current" ] && [ "$event" != works ] && [ "$event" != failed ]; then
			echo "Not changed: first record how $current did, with ./version.sh works or ./version.sh failed." >&2
			exit 1
		fi
		awk -v tag="$tag" '/^TAG=/ { $0 = "TAG=" tag; found = 1 } { print } END { if (!found) print "TAG=" tag }' \
			.env > .env.new
		mv .env.new .env
		record use "$tag"
		;;
	works | failed)
		if [ -z "$current" ]; then
			echo "No version is set yet." >&2
			exit 1
		fi
		record "$1" "$current"
		;;
	*)
		sed -n '5,7s/^# *//p' "$0" >&2
		exit 1
		;;
esac
