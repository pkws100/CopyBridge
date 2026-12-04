"""Render NPM 2.17.1 per-host Advanced configuration, using only public leaf certs."""
import pathlib
import re
import ssl
import sys
import urllib.parse

def leaf(path):
    der=ssl.PEM_cert_to_DER_cert(pathlib.Path(path).read_text())
    return urllib.parse.quote(ssl.DER_cert_to_PEM_cert(der).strip(),safe="")
a,b=map(leaf,sys.argv[1:3])
round_id=sys.argv[3]
if not re.fullmatch(r'[0-9a-f]{32}',round_id): raise SystemExit('invalid round id')
if a==b:
    raise SystemExit("two different leaves required")
print("""ssl_client_certificate /data/copybridge/clients-ca.pem;
ssl_verify_client on;
location / {
    access_log off;
    error_log /dev/null emerg;
    if ($scheme != https) { return 308 https://cc.pow24.org$request_uri; }
    if ($ssl_server_name != cc.pow24.org) { return 403; }
    if ($http_host != cc.pow24.org) { return 403; }
    if ($ssl_client_verify != SUCCESS) { return 403; }
    set $cb_allowed 0;""")
# NGINX/OpenSSL PEM serializations may end with one newline. Both strings represent the exact same DER leaf.
for cert in (a,b):
    for suffix in ("","%0A"):
        print('    if ($ssl_client_escaped_cert = "'+cert+suffix+'") { set $cb_allowed 1; }')
print("""    if ($cb_allowed = 0) { return 403; }
    client_max_body_size 50k;
    client_body_buffer_size 64k;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_set_header Host cc.pow24.org;
    proxy_pass http://unix:/data/copybridge/round-ROUND/socket/app.sock;
}""".replace("ROUND",round_id))
