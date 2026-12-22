#!/bin/sh
set -eu
umask 077
ip=${1:?provide the NAS LAN IPv4 address}
case "$ip" in *[!0-9.]*|'') exit 1;; esac
if [ ! -e secrets/lan.key ] && [ ! -e secrets/lan.crt ]; then
 openssl req -x509 -newkey rsa:3072 -nodes -days 365 -sha256 \
   -subj "/CN=$ip" -addext "subjectAltName=IP:$ip" \
   -addext "basicConstraints=critical,CA:FALSE" -addext "extendedKeyUsage=serverAuth" \
   -keyout secrets/lan.key -out secrets/lan.crt
fi
test -s secrets/lan.key
chmod 600 secrets/lan.key secrets/lan.crt
openssl x509 -in secrets/lan.crt -noout -checkip "$ip" -fingerprint -sha256 -enddate
