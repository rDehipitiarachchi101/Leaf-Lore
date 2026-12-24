#!/usr/bin/env bash
# Build both images from the current commit and tag them with it. Run on the Mac (see README.md).
# Docker gets the files from the commit, not from the folder, so the tag always matches the code inside.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
	echo "Not built: commit or remove these changes first." >&2
	git status --short >&2
	exit 1
fi

commit=$(git rev-parse HEAD)
tag=${commit:0:12}
for part in backend web; do
	folder=$part
	if [ "$part" = web ]; then folder=frontend; fi
	git archive "$commit:$folder" | docker build -t "leaflore-$part:$tag" -
done
echo "Built leaflore-backend and leaflore-web. TAG=$tag"
