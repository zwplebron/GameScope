#!/bin/sh
set -eu
umask 077
mkdir -p secrets
for key in admin db; do
  if [ ! -e "secrets/$key" ]; then openssl rand -hex 24 > "secrets/$key"; fi
done
touch secrets/steam_id secrets/steam_key
chmod 600 secrets/admin secrets/db secrets/steam_key secrets/steam_id
for file in psn_token xbox_key epic_id epic_token; do touch "secrets/$file"; chmod 600 "secrets/$file"; done
for file in nintendo_token android_token; do touch "secrets/$file"; chmod 600 "secrets/$file"; done
if [ ! -e secrets/encryption_key ]; then openssl rand -hex 32 > secrets/encryption_key; fi
chmod 600 secrets/encryption_key
