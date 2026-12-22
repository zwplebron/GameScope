#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
grep -qx 'DEMO=false' .env && grep -qx 'COMPOSE_PROJECT_NAME=gamescope-personal' .env || { echo '仅允许在独立个人实例配置' >&2; exit 1; }
umask 077
printf '请输入本人的 SteamID64（17 位）: ' >/dev/tty
IFS= read -r sid </dev/tty
case "$sid" in ''|*[!0-9]*) exit 1;; esac
test "${#sid}" -eq 17 || exit 1
if [ -s secrets/steam_id ] && [ "$(cat secrets/steam_id)" != "$sid" ]; then echo '此实例已有其他 Steam 账号，停止写入' >&2; exit 1; fi
printf '请输入本人的 Steam Web API Key（不回显）: ' >/dev/tty
trap 'stty echo </dev/tty; unset key' EXIT
stty -echo </dev/tty
IFS= read -r key </dev/tty
stty echo </dev/tty
printf '\n' >/dev/tty
case "$key" in ''|*[!0-9a-fA-F]*) echo '密钥格式无效' >&2; exit 1;; esac
test "${#key}" -eq 32 || { echo '密钥长度无效' >&2; exit 1; }
printf '%s\n' "$sid" > secrets/steam_id
printf '%s\n' "$key" > secrets/steam_key
chmod 600 secrets/steam_id secrets/steam_key
echo '已写入本人实例的授权文件。运行中的 worker 将按同步策略读取。'
