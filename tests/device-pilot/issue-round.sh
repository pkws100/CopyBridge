#!/bin/sh
# WSL/Linux. Creates disposable identities only; never imports certificates or starts services.
set -eu
umask 077
case "${1:-}" in iphone|samsung) round=$1;; *) echo "Usage: sh issue-round.sh iphone|samsung" >&2; exit 2;; esac
python3 - <<'PY'
import ipaddress, os
ip = ipaddress.IPv4Address(os.environ["PILOT_BIND_IP"])
if not any(ip in ipaddress.ip_network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
    raise SystemExit("Set PILOT_BIND_IP to the private Windows LAN IPv4.")
PY
dir=$(mktemp -d "/tmp/copybridge-${round}.XXXXXXXX")
done_ok=no
cleanup(){ if [ "$done_ok" != yes ]; then rm -rf -- "$dir"; fi; }
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
cd "$dir"
mkdir server import passwords work
cd work
label="CopyBridge-DEV-$round-$(openssl rand -hex 6)"
openssl req -x509 -newkey rsa:3072 -nodes -sha256 -days 1 -subj "/CN=$label-CA" -keyout ca.key -out ../server/clients-ca.pem -addext basicConstraints=critical,CA:TRUE,pathlen:0 -addext keyUsage=critical,keyCertSign,cRLSign 2>/dev/null
for peer in server laptop phone; do
    openssl req -newkey rsa:2048 -nodes -subj "/CN=$label-$peer" -keyout "$peer.key" -out "$peer.csr" 2>/dev/null
    {
      echo 'basicConstraints=critical,CA:FALSE'
      echo 'keyUsage=critical,digitalSignature'
      if [ "$peer" = server ]; then
          echo 'extendedKeyUsage=serverAuth'
          echo "subjectAltName=IP:$PILOT_BIND_IP"
      else
          echo 'extendedKeyUsage=clientAuth'
      fi
    } > ext
    openssl x509 -req -in "$peer.csr" -CA ../server/clients-ca.pem -CAkey ca.key -CAcreateserial -CAserial ca.srl -days 1 -sha256 -extfile ext -out "../server/$peer.pem" 2>/dev/null
    if [ "$peer" = server ]; then
        mv server.key ../server/
        openssl verify -CAfile ../server/clients-ca.pem -purpose sslserver -verify_ip "$PILOT_BIND_IP" ../server/server.pem >&2
    else
        openssl rand -hex 24 > "../passwords/$peer.txt"
        openssl pkcs12 -export -inkey "$peer.key" -in "../server/$peer.pem" -name "$label-$peer" -passout "file:../passwords/$peer.txt" -out "../import/$peer.p12"
        openssl verify -CAfile ../server/clients-ca.pem -purpose sslclient "../server/$peer.pem" >&2
        openssl pkcs12 -in "../import/$peer.p12" -passin "file:../passwords/$peer.txt" -noout
    fi
done
openssl x509 -in ../server/clients-ca.pem -outform DER -out ../import/round-ca.cer
cd ..
rm -rf -- work
done_ok=yes
printf '%s\n' "$dir"
