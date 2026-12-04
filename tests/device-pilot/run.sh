#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${PILOT_BIND_IP:?dedicated private test interface required}"
: "${PILOT_IDENTITY_DIR:?dedicated identity directory required}"
python3 - <<'PY'
import ipaddress, os
from pathlib import Path
ip=ipaddress.IPv4Address(os.environ["PILOT_BIND_IP"])
if not any(ip in ipaddress.IPv4Network(block) for block in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
    raise SystemExit("Use the dedicated private LAN interface.")
directory=Path(os.environ["PILOT_IDENTITY_DIR"])
names={"server.pem","server.key","clients-ca.pem","phone.pem","laptop.pem"}
if not directory.is_absolute() or {f.name for f in directory.iterdir()} != names:
    raise SystemExit("Mount only the five server-side identity files.")
PY
if [ -n "$(docker compose ps -aq)" ]; then
  echo "Dedicated test project already exists; inspect it before starting." >&2
  exit 1
fi
trap 'docker compose down --volumes' EXIT
trap 'exit 1' HUP INT TERM
docker compose up --build --abort-on-container-exit --exit-code-from pilot
