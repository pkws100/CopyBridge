"""Disposable loopback NPM API only. No operator credentials or public ACME."""
import json, os, pathlib, secrets, subprocess, sys, time
import requests
root="http://127.0.0.1:19881/api"
def api(method,path,**args):
    r=requests.request(method,root+path,timeout=20,headers=headers,**args)
    if not r.ok: raise RuntimeError(f"NPM API {method} {path}: {r.status_code}")
    return r.json()

headers={}
for _ in range(90):
    try:
        tok=api("POST","/tokens",json={"identity":"test@example.com","secret":os.environ["FIXTURE_PASSWORD"]})
        break
    except (requests.RequestException,RuntimeError): time.sleep(2)
else: raise RuntimeError("NPM failed startup")
headers={"Authorization":"Bearer "+tok["token"]}
c=api("POST","/nginx/certificates",json={"provider":"other","nice_name":"local test"})
with open("server.pem","rb") as crt,open("server.key","rb") as key:
    api("POST",f"/nginx/certificates/{c['id']}/upload",files={"certificate":crt,"certificate_key":key})
host=None
for phone in ("iphone","samsung"):
    round_id=secrets.token_hex(16)
    socket_dir="/etc/copybridge-round/npm/round-"+round_id+"/socket"
    def root(*args): subprocess.run(["sudo",*args],check=True)
    root("install","-d","-m","711","-o","1000","-g","1000",socket_dir)
    root("ln","-sfn",socket_dir,"/etc/copybridge-round/socket")
    subprocess.run(["sudo","tee","/etc/copybridge-round/round-id"],input=round_id+"\n",stdout=subprocess.DEVNULL,text=True,check=True)
    compose=["docker","compose","-f",sys.argv[1]+"/npm-compose.yaml"]
    subprocess.run(compose+["up","-d"],check=True)
    cfg=subprocess.check_output([sys.executable,sys.argv[1]+"/npm-host.py","laptop.pem",phone+".pem",round_id],text=True)
    obj={"domain_names":["cc.pow24.org"],"forward_scheme":"http","forward_host":"127.0.0.1","forward_port":1,
         "certificate_id":c["id"],"ssl_forced":True,"advanced_config":cfg,"locations":[]}
    host=api("PUT" if host else "POST","/nginx/proxy-hosts"+("/"+str(host["id"]) if host else ""),json=obj)
    assert host.get("meta",{}).get("nginx_online") is not False
    subprocess.run([sys.executable,sys.argv[1]+"/test.py"],env={**os.environ,"PHONE":phone,"CB_NPM_TEST":"1"},check=True)
    # Tear down all application state before switching enrolled pairs.
    subprocess.run(compose+["down","--volumes"],check=True)

