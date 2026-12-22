#!/bin/sh
# Read-only host checks. No environment or credential contents are printed.
set -eu
root=${1:-/srv/GameScope}
port=${2:-8787}
uname -sm
id -un
awk -F: '/model name/ {print $2;exit}' /proc/cpuinfo
awk '/MemTotal|MemAvailable/{print}' /proc/meminfo
base=$(dirname "$root")
df -h "$base"
if test -w "$base"; then echo 'Parent writable'; else echo 'Parent not writable'; fi
if test -e "$root" || test -L "$root"; then echo 'Target exists'; else echo 'New target'; fi
if command -v ss >/dev/null; then ss -ltnH | awk -v p=":$port" '$4 ~ p"$"{print "Port already used:",$4}'; fi
command -v openssl
command -v docker
docker compose version
docker version --format '{{.Server.Version}}'
docker ps -a --format '{{.Names}} {{.Ports}}' | grep -Ei "gamescope|:${port}->" || true
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^(gamescope|node:22|postgres:17|nginx:1.28)' || true
