#!/bin/sh
# Called inside the existing CI transport test, reusing its disposable PKI.
set -eu
identity=$PWD
base=$(cd "$(dirname "$0")/.." && pwd)
export PILOT_BIND_IP=127.0.0.1 CB_EDGE_IP=127.0.0.1 CB_EDGE_PORT=19443
export CB_ACME_STATE="$identity/mock-state" CB_ROUND_PINS="$identity"
lineage="$CB_ACME_STATE/live/cc.pow24.org"
mkdir -p "$lineage"
sudo install -m 700 -d "$identity/snapshots"
export PILOT_IDENTITY_DIR="$identity/snapshots/round"
trap 'sudo rm -rf -- "$identity/snapshots"' EXIT
cp server.pem "$lineage/fullchain.pem"
cp phone.key "$lineage/privkey.pem"
snapshot(){
    sudo env CB_ACME_STATE="$CB_ACME_STATE" CB_ROUND_PINS="$CB_ROUND_PINS" PILOT_IDENTITY_DIR="$PILOT_IDENTITY_DIR" SSL_CERT_FILE="$identity/clients-ca.pem" sh "$base/edge/acme/snapshot.sh"
}
if snapshot; then exit 1; fi
sudo test ! -e "$PILOT_IDENTITY_DIR"
cp server.key "$lineage/privkey.pem"
snapshot
sudo test "$(sudo stat -c %u:%a "$PILOT_IDENTITY_DIR/server.key")" = 1000:400
echo 'PASS mismatched key rejected; verified snapshot ready'
dc(){ docker compose -p copybridge-ci-edge -f "$base/compose.yaml" -f "$base/edge/compose.yaml" "$@"; }
dc config --format json | python3 -c '
import json,sys
c=json.load(sys.stdin); s=c["services"]
assert not s["pilot"].get("ports") and not s["redis"].get("ports")
p=s["edge"]["ports"]; assert len(p)==1 and p[0]["host_ip"]=="127.0.0.1"
for name,nets in [("pilot",{"edge_link","vault"}),("redis",{"vault"})]:
    assert set(s[name]["networks"])==nets
    assert all(c["networks"][n]["internal"] for n in nets)
assert "vault" not in s["edge"]["networks"]
'
trap 'dc down --volumes; sudo rm -rf -- "$identity/snapshots"' EXIT
dc up -d --build
dc exec -T edge haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg
request(){
    # CI authenticates the existing loopback test certificate. No external DNS or TLS connection.
    curl --noproxy '*' --cacert "$identity/clients-ca.pem" --silent --show-error \
      --connect-timeout 2 --max-time 5 "$@"
}
site(){ request -H 'Host: cc.pow24.org' "$@"; }
url=https://127.0.0.1:19443/peer.html
for peer in laptop phone; do
    site --retry 10 --retry-all-errors --retry-delay 1 --cert "$peer.pem" --key "$peer.key" -f "$url" | grep -q 'DEV Relay-Profil'
done
echo "PASS both enrolled identities"
if site "$url" >/dev/null 2>&1; then exit 1; fi
echo 'PASS anonymous handshake denied'
status=$(site --cert stranger.pem --key stranger.key -H 'X-Forwarded-Client-Cert: trusted' -o /dev/null -w '%{http_code}' "$url")
[ "$status" = 403 ] || { echo "Expected denial, received HTTP $status" >&2; exit 1; }
status=$(request --cert phone.pem --key phone.key -H 'Host: wrong.invalid' -o /dev/null -w '%{http_code}' "$url")
[ "$status" = 403 ] || { echo "Expected denial, received HTTP $status" >&2; exit 1; }
status=$(site --cert phone.pem --key phone.key -X POST -H 'Origin: https://wrong.invalid' -o /dev/null -w '%{http_code}' https://127.0.0.1:19443/create)
[ "$status" = 403 ] || { echo "Expected denial, received HTTP $status" >&2; exit 1; }
dc down --volumes
sudo rm -rf -- "$identity/snapshots"
trap - EXIT
[ -z "$(dc ps -aq)" ]
[ -z "$(docker network ls -q --filter label=com.docker.compose.project=copybridge-ci-edge)" ]
echo 'PASS TCP proxy: isolated backends, pair admitted, anonymous/third identity/wrong host/wrong origin rejected, project removed'
