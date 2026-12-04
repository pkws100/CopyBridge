#!/bin/sh
# Uses the already built Compose image. No container network, host port or Redis.
set -eu
: "${PILOT_BIND_IP:?private LAN address required}"
: "${PILOT_IDENTITY_DIR:?round server directory required}"
docker run -i --rm --pull=never --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --mount "type=bind,src=$PILOT_IDENTITY_DIR,dst=/identity,readonly" \
  -e PILOT_BIND_IP copybridge-device-acceptance-pilot node --input-type=module - < "$(dirname "$0")/preflight-key.mjs"
