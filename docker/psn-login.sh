#!/bin/sh
set -eu
sudo -v
printf '本人 PSN NPSSO（不回显）: ' >/dev/tty
trap 'stty echo </dev/tty; unset value' EXIT
stty -echo </dev/tty
IFS= read -r value </dev/tty
stty echo </dev/tty
printf '\n' >/dev/tty
printf '%s' "$value" | sudo -n docker compose exec -T worker node --import tsx apps/worker/login.ts
