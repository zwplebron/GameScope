#!/bin/sh
# Fresh local demo only. Existing installations use docker compose directly.
set -eu
cd "$(dirname "$0")/.."
umask 077
for path in .env secrets .local/demo compose.override.yml compose.override.yaml; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    echo "发现已有配置或数据 ${path}，请按 README 检查现有实例。" >&2
    exit 1
  fi
done
command -v openssl >/dev/null
docker compose version >/dev/null
unset COMPOSE_FILE COMPOSE_ENV_FILES COMPOSE_PROJECT_NAME DATA_DIR APP_PORT APP_TZ DEMO
existing=$(docker compose -f compose.yaml ps -aq)
if [ -n "$existing" ]; then echo '已有 GameScope 容器，已停止初始化。' >&2; exit 1; fi
( set -C; cat .env.example > .env )
sh docker/setup.sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
echo '打开 http://localhost:8787 ，用户名 admin。请在本机查看 secrets/admin 中的初始密码。'
