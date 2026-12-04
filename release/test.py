"""Loopback only. Exercise exactly the release image, socket and mTLS entry."""
import http.client
import json
import os
import ssl
import socket
import time

def request(identity, method, path, body=None, token=None, host="cc.pow24.org"):
    ctx = ssl.create_default_context(cafile="pebble-root.pem" if os.getenv("CB_NPM_TEST") else "ca.pem")
    if identity:
        ctx.load_cert_chain(identity+".pem", identity+".key")
    conn = http.client.HTTPSConnection("127.0.0.1",19443,context=ctx,timeout=4)
    if os.getenv("CB_NPM_TEST"):
        conn.sock=ctx.wrap_socket(socket.create_connection(("127.0.0.1",443),timeout=4),server_hostname="cc.pow24.org")
    headers={"Host":host,"Origin":"https://cc.pow24.org","Content-Type":"application/json",
             "X-Forwarded-Client-Cert":"laptop"}
    if token:
        headers["Authorization"]="Bearer "+token
    try:
        conn.request(method,path,json.dumps(body) if body is not None else None,headers)
        r=conn.getresponse()
        return r.status,r.read()
    finally:
        conn.close()

phone=os.environ["PHONE"]
for _ in range(45):
    try:
        status=request(phone,"GET","/health/ready")[0]
        if status==200: break
        if _ in (5,20,40): print("readiness status",status,flush=True)
    except OSError as exc:
        if _ in (5,20,40): print("readiness",type(exc).__name__,str(exc)[:100],flush=True)
    time.sleep(1)
else: raise RuntimeError("release failed readiness")
if os.getenv("CB_NPM_TEST"):
    public=http.client.HTTPConnection("127.0.0.1",80,timeout=3)
    public.request("GET","/",headers={"Host":"cc.pow24.org","X-Forwarded-Proto":"https"})
    denied=public.getresponse()
    assert denied.status in (301,302,307,308,403) and b"CopyBridge" not in denied.read(), denied.status
    public.close()
try:
    denied=request(None,"GET","/")[0]
    if denied not in (400,403): raise AssertionError("anonymous request reached app")
except (OSError,http.client.RemoteDisconnected): pass

for peer in {"iphone","samsung","other"}-{phone}:
    assert request(peer,"GET","/")[0]==403
try:
    status,body=request(phone,"GET","/",host="wrong.example")
except http.client.RemoteDisconnected:
    pass  # The default NPM TLS site closes an unmatched host (nginx 444).
else:
    assert status in (400,403,404,421) and b"CopyBridge" not in body
assert b"Der Server kann den Text lesen" in request("laptop","GET","/")[1]
prefix="/api/v1/sessions"
status,data=request("laptop","POST",prefix,{})
assert status==201
a=json.loads(data)
status,data=request(phone,"POST",prefix+"/join",{"code":a["code"]})
assert status==200
b=json.loads(data)
path=prefix+"/"+a["id"]
assert request(phone,"POST",prefix+"/join",{"code":a["code"]})[0]==404
for src,dst,sender,receiver,value in [("laptop",phone,a,b,"Test ☕\nZwei\nDrei"),(phone,"laptop",b,a,"Antwort 🦊\n2\n3")]:
    assert request(src,"POST",path+"/send",{"index":1,"text":value},sender["token"])[0]==200
    status,data=request(dst,"GET",path+"/next/1",token=receiver["token"])
    assert status==200 and json.loads(data)["text"]==value
assert request(phone,"DELETE",path,token=b["token"])[0]==200
assert request("laptop","GET",path+"/state",token=a["token"])[0]==401
print("PASS authenticated release round",phone)
