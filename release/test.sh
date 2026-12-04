#!/bin/sh
set -eu
base=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
export CB_IDENTITY="$tmp/identity"
mkdir "$CB_IDENTITY"
cd "$tmp"
dc(){ docker compose -f "$base/compose.yaml" "$@"; }
trap 'dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=fixture -keyout ca.key -out ca.pem 2>/dev/null
for peer in server laptop iphone samsung other; do
  openssl req -nodes -newkey rsa:2048 -subj "/CN=$peer" -keyout "$peer.key" -out req 2>/dev/null
  if [ "$peer" = server ]; then printf '%s\n' 'extendedKeyUsage=serverAuth' 'subjectAltName=DNS:cc.pow24.org,IP:127.0.0.1' > ext; else echo extendedKeyUsage=clientAuth > ext; fi
  openssl x509 -req -in req -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 -extfile ext -out "$peer.pem" 2>/dev/null
done
cp server.pem server.key laptop.pem "$CB_IDENTITY/"
cp ca.pem "$CB_IDENTITY/clients-ca.pem"
sudo chown 1000:1000 "$CB_IDENTITY/server.key"
for PHONE in iphone samsung; do
  export PHONE
  cp "$PHONE.pem" "$CB_IDENTITY/phone.pem"
  dc up -d
  python3 "$base/test.py"
  dc down --volumes
  test -z "$(dc ps -aq)"
done
if [ "${CB_TEST_NPM:-}" = 1 ]; then
  export FIXTURE_PASSWORD=$(openssl rand -hex 24)
  dc up -d app
  volume=$(docker inspect "$(dc ps -q app)" -f '{{range .Mounts}}{{if eq .Destination "/socket"}}{{.Name}}{{end}}{{end}}')
  test -n "$volume"
  # The private shared directory only exists in this isolated project. Allow worker traversal.
  dc exec -T app chmod 711 /socket
  docker run -d --name cb-npm-ci --log-driver none -p 127.0.0.1:19881:81 -p 127.0.0.1:19843:443 \
    -e INITIAL_ADMIN_EMAIL=test@example.com -e INITIAL_ADMIN_PASSWORD="$FIXTURE_PASSWORD" \
    -v "$volume:/data/copybridge/socket:ro" -v "$tmp/ca.pem:/data/copybridge/clients-ca.pem:ro" \
    jc21/nginx-proxy-manager:2.17.1@sha256:04a9d0835560b9719ab577275f84fe1f713298a1c1e2bdefa034b87f10e062e1 >/dev/null
  trap 'docker rm -fv cb-npm-ci; dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
  python3 "$base/npm-test.py" "$base"
  docker rm -fv cb-npm-ci
  dc down --volumes
  trap 'dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
fi
if [ "${CB_TEST_OPS:-}" = 1 ]; then
  sudo install -d -m 700 /etc/copybridge-round
  sudo cp -a "$CB_IDENTITY" /etc/copybridge-round/identity
  echo 127.0.0.1 | sudo tee /etc/copybridge-round/bind-ip >/dev/null
  ssh-keygen -q -t ed25519 -N '' -f ops-fixture
  sudo cp ops-fixture.pub /etc/copybridge-round/operations.pub
  sudo env SSL_CERT_FILE="$tmp/ca.pem" /opt/copybridge-release/enroll
  operation(){ sudo -u cb-round env SSH_ORIGINAL_COMMAND="$1" /opt/copybridge-release/dispatch; }
  if operation 'start extra'; then exit 1; fi
  if sudo -u cb-round sudo -n /usr/bin/docker ps; then exit 1; fi
  operation install
  operation start
  for i in $(seq 1 30); do
    if curl -fsS --max-time 2 --noproxy '*' --connect-to cc.pow24.org:443:127.0.0.1:19443 --cacert ca.pem --cert laptop.pem --key laptop.key https://cc.pow24.org/health/ready >/dev/null; then break; fi
    sleep 1
  done
  curl -fsS --noproxy '*' --connect-to cc.pow24.org:443:127.0.0.1:19443 --cacert ca.pem --cert laptop.pem --key laptop.key https://cc.pow24.org/health/ready >/dev/null
  operation status
  operation stop
  if operation status; then exit 1; fi
  echo 1 | sudo tee /etc/copybridge-round/expires >/dev/null
  if operation start; then exit 1; fi
  test -z "$(dc ps -aq)"
  echo 'PASS fixed operator verbs, scoped sudo, stop cleanup and expiry'
fi
