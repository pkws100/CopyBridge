#!/bin/sh
# Disposable GitHub runner. Pebble and Certbot share an internal network with no host ports.
set -eu
base=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
export CB_ACME_STATE="$tmp/state" CB_ACME_EMAIL=operator@example.test CB_ACME_IP=127.0.0.1
sudo install -d -o root -g root -m 700 "$CB_ACME_STATE"
cd "$tmp"
python3 - "$base/compose.yaml" <<'PY'
import pathlib, sys
s = pathlib.Path(sys.argv[1]).read_text()
assert s.count("https://acme-v02.api.letsencrypt.org/directory") == 1
s = s.replace("https://acme-v02.api.letsencrypt.org/directory", "https://pebble:14000/dir").replace("cc.pow24.org", "pilot.example.test")
s = s.replace("      - --webroot\n", "      - --no-verify-ssl\n      - --webroot\n")
s = s.replace('networks: [ingress]', 'networks: {ingress: {aliases: [pilot.example.test]}}')
s = s.replace('    ports:\n      - "${CB_ACME_IP:?specific host IPv4 required}:80:5002"\n', '')
s = s.replace('  ingress: {}', '  ingress: {internal: true}\n  default: {internal: true}')
s = s.replace('networks:\n  ingress:', """  pebble:
    image: ghcr.io/letsencrypt/pebble:2.10.3@sha256:0c81f05db371f436c97fb894bd6d2ab8fc9c8e2ce40f8bef8a8e15941bcd75ef
    command: [-config, test/config/pebble-config.json, -strict]
    networks: [ingress, default]
    environment:
      PEBBLE_VA_NOSLEEP: "1"
      PEBBLE_AUTHZREUSE: "0"
      PEBBLE_WFE_NONCEREJECT: "0"
networks:
  ingress:""")
pathlib.Path("compose.yaml").write_text(s)
PY
sed 's/cc.pow24.org cc.pow24.org:80/pilot.example.test pilot.example.test:5002/' "$base/challenge.cfg" > challenge.cfg
cp "$base/challenge.lua" .
dc(){ docker compose -p cb-acme-ci "$@"; }
trap 'dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
dc pull
dc up -d --wait pebble challenge
# Even a live token is unreachable through other hosts, query strings, and POST.
dc run --rm --no-deps --entrypoint python issuer -c '
from pathlib import Path
p=Path("/challenge/.well-known/acme-challenge")
p.mkdir(parents=True, exist_ok=True)
(p / ("A"*32)).write_text("synthetic-proof")
'
dc exec -T challenge sh -eu -c '
  request(){ printf "%s %s HTTP/1.0\r\nHost: %s\r\n\r\n" "$1" "$2" "$3" | nc 127.0.0.1 5002; }
  url=/.well-known/acme-challenge/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
  request GET "$url" pilot.example.test | grep -q synthetic-proof
  for path in / /peer.html "$url?x"; do request GET "$path" pilot.example.test | grep -q "^HTTP/1.[01] 404"; done
  request GET "$url" wrong.example.test | grep -q "^HTTP/1.[01] 404"
  request POST "$url" pilot.example.test | grep -q "^HTTP/1.[01] 404"
'
issue(){ dc run --rm --no-deps issuer; }
serial(){ sudo openssl x509 -in "$CB_ACME_STATE/live/pilot.example.test/cert.pem" -noout -serial; }
issue
first=$(serial)
issue
test "$first" = "$(serial)"
sed -i 's/--keep-until-expiring/--force-renewal/' compose.yaml
issue
test "$first" != "$(serial)"
echo 'PASS internal HTTP-01 initial issue, retained lineage and forced rotation'
