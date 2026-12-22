#!/bin/sh
# Creates a new, offline instance. No Docker commands, network requests or secret copies.
set -eu
umask 077
cd "$(dirname "$0")/.."
dest=${1:-../GameScope-personal}
case "$dest" in /*) ;; *) dest="$PWD/$dest";; esac
if [ -e "$dest" ] || [ -L "$dest" ]; then echo '目标已存在，拒绝覆盖' >&2; exit 1; fi
mkdir -m 700 "$dest"
cp -R apps packages docker compose.yaml package.json package-lock.json tsconfig.json .dockerignore README.md LICENSE NOTICE.md SECURITY.md "$dest/"
mkdir -p "$dest/docs"
cp docs/real-accounts.md docs/phase3-pad.md docs/library.md "$dest/docs/"
cd "$dest"
sed -i.bak 's/^name: gamescope$/name: gamescope-personal/;s/gamescope-app:local/gamescope-personal-app:local/g' compose.yaml
cat > .env <<'ENV'
COMPOSE_PROJECT_NAME=gamescope-personal
DEMO=false
DATA_DIR=./.local/personal
APP_TZ=Asia/Shanghai
APP_PORT=18788
ENV
sh docker/setup.sh
echo '已准备独立个人库目录。尚未启动容器，未读取任何平台凭据。'
