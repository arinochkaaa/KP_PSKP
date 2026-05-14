#!/bin/sh
# Точка входа контейнера reverse-proxy: при отсутствии сертификатов создаётся
# самоподписанная пара для HTTPS (достаточно для Docker/демо; в проде заменить на Let's Encrypt / корпоративный CA).

set -e
SSL_DIR=/etc/nginx/ssl
CERT_FILE="$SSL_DIR/VAVEnglish.crt"
KEY_FILE="$SSL_DIR/VAVEnglish.key"
mkdir -p "$SSL_DIR"

# Если нет .crt/.key — создаём временную самоподписанную пару с именами, которые использует nginx.conf.
if [ ! -f "$CERT_FILE" ] || [ ! -f "$KEY_FILE" ]; then
  echo "[nginx] Нет VAVEnglish.crt/VAVEnglish.key — создаю временную самоподписанную пару..."
  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$KEY_FILE" \
    -out "$CERT_FILE" \
    -subj "/CN=localhost/O=VAVEnglish/OU=Dev"
  chmod 644 "$CERT_FILE"
  chmod 600 "$KEY_FILE"
fi

exec nginx -g 'daemon off;'
