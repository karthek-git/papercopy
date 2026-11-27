#!/usr/bin/env bash
# Self-signed certificate for localhost plus this machine's LAN address.
# The iPhone must trust it (Settings > General > About > Certificate Trust Settings) for the camera to work.
set -euo pipefail
cd "$(dirname "$0")/.."
LAN_IP="${LAN_IP:-$(hostname -I 2>/dev/null | awk '{print $1}')}"
SAN="DNS:localhost,IP:127.0.0.1"
[ -n "${LAN_IP}" ] && SAN="${SAN},IP:${LAN_IP}"
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -keyout certs/key.pem -out certs/cert.pem \
  -subj "/CN=localhost" -addext "subjectAltName=${SAN}"
echo "Wrote certs/key.pem and certs/cert.pem for ${SAN}"
echo "Set PUBLIC_URL=https://${LAN_IP:-<this-machine>}:3000 so the QR code points at an address the phone can reach."
