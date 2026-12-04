#!/bin/sh
# Disposable GitHub runner. Pebble and Certbot share an internal network with no host ports.
set -eu
base=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
export CB_ACME_STATE="$tmp/state" CB_ACME_EMAIL=operator@example.test CB_ACME_IP=127.0.0.1
mkdir -m 700 "$CB_ACME_STATE"
cd "$tmp"
python3 - "$base/compose.yaml" <<'PY'
import pathlib, sys
s = pathlib.Path(sys.argv[1]).read_text()
assert s.count("https://acme-v02.api.letsencrypt.org/directory") == 1
s = s.replace("https://acme-v02.api.letsencrypt.org/directory", "https://pebble:14000/dir").replace("cc.pow24.org", "pilot.example.test")
s = s.replace("      - --standalone", "      - --no-verify-ssl\n      - --standalone")
s += """
    networks:
      default:
        aliases: [pilot.example.test]
  pebble:
    image: ghcr.io/letsencrypt/pebble:v2.8.0
    command: [-config, test/config/pebble-config.json, -strict]
    environment:
      PEBBLE_VA_NOSLEEP: "1"
      PEBBLE_AUTHZREUSE: "0"
networks:
  default: {internal: true}
"""
pathlib.Path("compose.yaml").write_text(s)
PY
dc(){ docker compose -p cb-acme-ci "$@"; }
trap 'dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
dc pull
dc up -d pebble
issue(){ dc run --rm --no-deps --use-aliases issuer; }
serial(){ sudo openssl x509 -in "$CB_ACME_STATE/live/pilot.example.test/cert.pem" -noout -serial; }
issue
first=$(serial)
issue
test "$first" = "$(serial)"
sed -i 's/--keep-until-expiring/--force-renewal/' compose.yaml
issue
test "$first" != "$(serial)"
echo 'PASS internal HTTP-01 initial issue, retained lineage and forced rotation'
