#!/bin/sh
# Build from a tracked revision only. Exclude local volumes, sample passwords and SSH material.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .local
revision=$(git rev-parse --short=12 HEAD)
archive=".local/gamescope-$revision.tar.gz"
git archive --format=tar.gz -o "$archive" HEAD -- apps packages docker compose.yaml package.json package-lock.json tsconfig.json .dockerignore .env.example README.md docs/real-accounts.md
if tar -tzf "$archive" | grep -Eq '(^|/)(secrets|node_modules|\.local|\.git|\.env|\.ssh)(/|$)'; then
 echo 'Unsafe path in release' >&2
 exit 1
fi
shasum -a 256 "$archive"
