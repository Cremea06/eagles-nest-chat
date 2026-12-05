#!/usr/bin/env bash
# CHG-179: set / rotate / disable the owner-only OBS stream test token in ~/chat-app/.env.
# Run as the app user (andy), NOT with sudo: the file is rewritten in place, so its owner and mode never change
# (avoids the root:root .env outage from CHG-176/177, CMDB gap G23). The token is NEVER printed.
#
#   bash tools/stream-poc-token.sh set       # new random token, STREAM_POC_ENABLED=1, STREAM_POC_PATH=poc-andy-test
#   bash tools/stream-poc-token.sh disable   # STREAM_POC_ENABLED=0 and the token line removed
#   bash tools/stream-poc-token.sh status    # enabled flag, path, token present yes/no (never the value)
# Then: pm2 restart "Eagles Nest"   (the app reads .env only at start)
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env}"
POC_PATH="${STREAM_POC_PATH_DEFAULT:-poc-andy-test}"
CMD="${1:-}"

if [ "$(id -u)" -eq 0 ] && [ "${ALLOW_ROOT_FOR_TESTS:-0}" != "1" ]; then
  echo "Refusing to run as root. Run as the app user, without sudo: bash tools/stream-poc-token.sh $CMD" >&2
  exit 1
fi
case "$CMD" in set|disable|status) ;; *) echo "Usage: bash tools/stream-poc-token.sh set|disable|status" >&2; exit 2 ;; esac
if [ ! -f "$ENV_FILE" ]; then echo "No .env at $ENV_FILE (not creating one)." >&2; exit 1; fi
if [ ! -w "$ENV_FILE" ] || [ ! -r "$ENV_FILE" ]; then echo "Cannot read/write $ENV_FILE as $(id -un). Check: ls -l $ENV_FILE" >&2; exit 1; fi
if ! [[ "$POC_PATH" =~ ^[A-Za-z0-9_-]{8,32}$ ]]; then echo "Bad STREAM_POC_PATH_DEFAULT" >&2; exit 2; fi

if [ "$CMD" = "status" ]; then
  en="$(awk -F= '$1=="STREAM_POC_ENABLED"{sub(/^[^=]*=/,"");v=$0} END{print v}' "$ENV_FILE")"
  pth="$(awk -F= '$1=="STREAM_POC_PATH"{sub(/^[^=]*=/,"");v=$0} END{print v}' "$ENV_FILE")"
  len="$(awk -F= '$1=="STREAM_POC_TOKEN"{sub(/^[^=]*=/,"");v=$0} END{print length(v)}' "$ENV_FILE")"
  echo "STREAM_POC_ENABLED=${en:-<unset>}"
  echo "STREAM_POC_PATH=${pth:-<unset>}"
  if [ "${len:-0}" -gt 0 ]; then echo "STREAM_POC_TOKEN: present (${len} characters, value not shown)"; else echo "STREAM_POC_TOKEN: not set"; fi
  exit 0
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
chmod 600 "$TMP"

if [ "$CMD" = "set" ]; then
  # 48 random bytes -> 64 URL-safe characters (no + / =), fine for OBS's Bearer Token box.
  TOKEN="$(openssl rand -base64 48 | tr '+/' '-_' | tr -d '=\n')"
  if [ "${#TOKEN}" -lt 32 ]; then echo "Token generation failed" >&2; exit 1; fi
  TOKEN="$TOKEN" POC_PATH="$POC_PATH" awk '
    $0 ~ /^STREAM_POC_(ENABLED|TOKEN|PATH)=/ { next }
    { print }
    END {
      print "STREAM_POC_ENABLED=1"
      print "STREAM_POC_TOKEN=" ENVIRON["TOKEN"]
      print "STREAM_POC_PATH=" ENVIRON["POC_PATH"]
    }' "$ENV_FILE" > "$TMP"
  unset TOKEN
  MSG="Stream test ON: new token written to .env (not shown). Next: pm2 restart \"Eagles Nest\", then read it yourself with: grep '^STREAM_POC_TOKEN=' $ENV_FILE  and paste it into OBS (never into chat)."
else
  awk '
    $0 ~ /^STREAM_POC_(ENABLED|TOKEN)=/ { next }
    { print }
    END { print "STREAM_POC_ENABLED=0" }' "$ENV_FILE" > "$TMP"
  MSG="Stream test OFF: STREAM_POC_ENABLED=0 and token removed. Next: pm2 restart \"Eagles Nest\". To cut a stream that is already running: stop OBS (or sudo systemctl restart mediamtx, which also drops Go Live)."
fi

# Rewrite in place: same inode, owner and mode as before.
cat "$TMP" > "$ENV_FILE"
echo "$MSG"
