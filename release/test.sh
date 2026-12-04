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
  sudo install -d -m 700 /etc/copybridge-round
  sudo install -d -m 755 /etc/copybridge-round/npm
  sudo install -m 644 ca.pem /etc/copybridge-round/npm/clients-ca.pem
  ndc(){ docker compose -f "$base/npm-compose.yaml" "$@"; }
  docker network create --internal cb-npm-acme >/dev/null
  docker run -d --name cb-npm-pebble --network cb-npm-acme --network-alias pebble \
    -e PEBBLE_VA_NOSLEEP=1 -e PEBBLE_AUTHZREUSE=0 -e PEBBLE_WFE_NONCEREJECT=0 -v "$base/ci-pebble.json:/fixture.json:ro" \
    ghcr.io/letsencrypt/pebble:2.10.3@sha256:0c81f05db371f436c97fb894bd6d2ab8fc9c8e2ce40f8bef8a8e15941bcd75ef -config /fixture.json -strict >/dev/null
  docker run -d --name nginx-proxy-manager-app-1 --network cb-npm-acme --network-alias cc.pow24.org --tmpfs /etc/letsencrypt:mode=0700 \
    -e IP_RANGES_FETCH_ENABLED=false -e LE_SERVER=https://pebble:14000/dir -e REQUESTS_CA_BUNDLE=/fixture-ca.pem \
    -v "$base/ci-pebble-root.pem:/fixture-ca.pem:ro" --log-driver none \
    -e INITIAL_ADMIN_EMAIL=test@example.com -e INITIAL_ADMIN_PASSWORD="$FIXTURE_PASSWORD" \
    -v "/etc/copybridge-round/npm:/data/copybridge:ro" \
    jc21/nginx-proxy-manager:2.17.1@sha256:04a9d0835560b9719ab577275f84fe1f713298a1c1e2bdefa034b87f10e062e1 >/dev/null
  trap 'docker rm -fv nginx-proxy-manager-app-1 cb-npm-pebble; docker network rm cb-npm-acme; dc down --volumes; sudo rm -rf -- "$tmp"' EXIT
  npm_pid=$(docker inspect -f '{{.State.Pid}}' nginx-proxy-manager-app-1)
  sudo --preserve-env=CB_IMAGE,FIXTURE_PASSWORD nsenter -t "$npm_pid" -n python3 "$base/npm-test.py" "$base"
  ndc down --volumes
fi
if [ "${CB_TEST_OPS:-}" = 1 ]; then
  sudo install -d -m 700 /etc/copybridge-round
  sudo cp -a "$CB_IDENTITY" /etc/copybridge-round/identity
  echo 127.0.0.1 | sudo tee /etc/copybridge-round/bind-ip >/dev/null
  ssh-keygen -q -t ed25519 -N '' -f ops-fixture
  sudo cp ops-fixture.pub /etc/copybridge-round/operations.pub
  sudo env SSL_CERT_FILE="$tmp/ca.pem" /opt/copybridge-release/enroll
  ssh-keygen -q -t ed25519 -N '' -f sshd-fixture
  cat > sshd_config <<EOF
Port 19922
ListenAddress 127.0.0.1
HostKey $tmp/sshd-fixture
PidFile $tmp/sshd.pid
AllowUsers cb-round
UsePAM yes
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PermitUserEnvironment no
EOF
  sudo install -d -m 755 /run/sshd
  sudo /usr/sbin/sshd -t -f "$tmp/sshd_config"
  sudo /usr/sbin/sshd -f "$tmp/sshd_config"
  printf '[127.0.0.1]:19922 %s\n' "$(cut -d' ' -f1-2 sshd-fixture.pub)" > known_hosts
  operation(){ ssh -F /dev/null -p 19922 -o BatchMode=yes -o IdentitiesOnly=yes -o UserKnownHostsFile="$tmp/known_hosts" -i ops-fixture cb-round@127.0.0.1 "$1"; }
  if operation 'start extra'; then exit 1; fi
  if sudo -u cb-round sudo -n /usr/bin/docker ps; then exit 1; fi
  operation install
  operation start
  for i in $(seq 1 30); do
    if sudo nsenter -t "$npm_pid" -n curl -fsS --max-time 2 --noproxy '*' --connect-to cc.pow24.org:443:127.0.0.1:443 --cacert pebble-root.pem --cert laptop.pem --key laptop.key https://cc.pow24.org/health/ready >/dev/null; then break; fi
    sleep 1
  done
  sudo nsenter -t "$npm_pid" -n curl -fsS --noproxy '*' --connect-to cc.pow24.org:443:127.0.0.1:443 --cacert pebble-root.pem --cert laptop.pem --key laptop.key https://cc.pow24.org/health/ready >/dev/null
  operation status
  test "$(systemctl show copybridge-round.service -p RuntimeMaxUSec --value)" != infinity
  operation stop
  if operation status; then exit 1; fi
  echo 1 | sudo tee /etc/copybridge-round/expires >/dev/null
  if operation start; then exit 1; fi
  test -z "$(dc ps -aq)"
  sudo kill "$(sudo cat "$tmp/sshd.pid")"
  echo 'PASS SSH forced command, fixed operator verbs, scoped sudo, stop cleanup and expiry'
fi
