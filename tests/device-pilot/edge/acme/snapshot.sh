#!/bin/sh
# Run as root before starting each bounded round. Only public enrollment files enter the snapshot.
set -eu
umask 077
state=${CB_ACME_STATE:?}
pins=${CB_ROUND_PINS:?}
dest=${PILOT_IDENTITY_DIR:?}
parent=$(dirname "$dest")
[ "$(id -u)" = 0 ] && [ "$(stat -c %u:%a "$parent")" = 0:700 ]
[ ! -e "$dest" ]
tmp=$(mktemp -d "$parent/.round.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
lineage="$state/live/cc.pow24.org"
cp "$lineage/fullchain.pem" "$tmp/server.pem"
cp "$lineage/privkey.pem" "$tmp/server.key"
for f in clients-ca.pem phone.pem laptop.pem; do cp "$pins/$f" "$tmp/$f"; done
cd "$tmp"
openssl x509 -in server.pem -checkend 1260 -noout
openssl verify -purpose sslserver -verify_hostname cc.pow24.org -untrusted server.pem server.pem
openssl x509 -in server.pem -pubkey -noout > cert.pub
openssl pkey -in server.key -pubout > key.pub
cmp -s cert.pub key.pub
rm cert.pub key.pub
openssl verify -purpose sslclient -CAfile clients-ca.pem phone.pem laptop.pem
chown -R 1000:1000 "$tmp"
chmod 500 "$tmp"
chmod 400 "$tmp"/*
mv -T "$tmp" "$dest"
