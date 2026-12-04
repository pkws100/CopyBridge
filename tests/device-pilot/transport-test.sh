#!/bin/sh
# CI only: ephemeral trust roots and clients, listener on loopback for this test only.
set -eu
umask 077
base=$(cd "$(dirname "$0")" && pwd)
identity=$(mktemp -d)
pid=
cleanup(){ [ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf -- "$identity"; }
trap cleanup EXIT
cd "$identity"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=DEV-CA -keyout ca.key -out clients-ca.pem >/dev/null 2>&1
for name in server phone laptop stranger; do
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$name" -keyout "$name.key" -out "$name.csr" >/dev/null 2>&1
  if [ "$name" = server ]; then
    printf '%s\n' 'subjectAltName=IP:127.0.0.1,DNS:cc.pow24.org' 'extendedKeyUsage=serverAuth' > ext
  else
    printf '%s\n' 'extendedKeyUsage=clientAuth' > ext
  fi
  openssl x509 -req -in "$name.csr" -CA clients-ca.pem -CAkey ca.key -CAcreateserial -days 1 -extfile ext -out "$name.pem" >/dev/null 2>&1
done
node --input-type=module - "$base/https.js" <<'JS' &
const {protectedServer}=await import(process.argv[2]);
protectedServer(".","https://127.0.0.1:18443",(_,res)=>res.end("ok")).listen(18443,"127.0.0.1");
JS
pid=$!
for name in phone laptop; do
  [ "$(curl -sS --fail --retry 5 --retry-connrefused --retry-delay 1 --cacert clients-ca.pem --cert "$name.pem" --key "$name.key" https://127.0.0.1:18443/)" = ok ]
done
if curl -sf --cacert clients-ca.pem https://127.0.0.1:18443/ >/dev/null; then exit 1; fi
[ "$(curl -s --cacert clients-ca.pem --cert stranger.pem --key stranger.key -o /dev/null -w '%{http_code}' https://127.0.0.1:18443/)" = 403 ]
echo 'PASS private HTTPS: both pinned clients accepted, anonymous and third CA-signed client rejected'

if [ "${CB_CHECK_EDGE:-0}" = 1 ]; then sh "$base/edge/check.sh"; fi
