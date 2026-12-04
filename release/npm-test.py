"""Disposable loopback NPM API only. No operator credentials or public ACME."""
import json, os, pathlib, secrets, subprocess, sys, time
import requests
admin_url="http://127.0.0.1:81/api"
def api(method,path,**args):
    r=requests.request(method,admin_url+path,timeout=90,headers=headers,**args)
    if not r.ok: raise RuntimeError(f"NPM API {method} {path}: {r.status_code}")
    return r.json()

headers={}
for _ in range(90):
    try:
        tok=api("POST","/tokens",json={"identity":"test@example.com","secret":os.environ["FIXTURE_PASSWORD"]})
        break
    except (requests.RequestException,RuntimeError) as exc:
        if _ in (5,30,75): print('NPM startup:', str(exc)[:180], flush=True)
        time.sleep(2)
else: raise RuntimeError("NPM failed startup")
headers={"Authorization":"Bearer "+tok["token"]}
c=api("POST","/nginx/certificates",json={"provider":"letsencrypt","domain_names":["cc.pow24.org"],"meta":{}})
rootcert=subprocess.check_output(["docker","exec","nginx-proxy-manager-app-1","curl","--noproxy","*","-fsS","--cacert","/fixture-ca.pem","https://pebble:15000/roots/0"])
pathlib.Path("pebble-root.pem").write_bytes(rootcert)
host=None
for phone in ("iphone","samsung"):
    round_id=secrets.token_hex(16)
    socket_dir="/etc/copybridge-round/npm/round-"+round_id+"/socket"
    def prepare(*args): subprocess.run(args,check=True)
    prepare("install","-d","-m","700",os.path.dirname(socket_dir))
    prepare("install","-d","-m","711","-o","1000","-g","1000",socket_dir)
    prepare("ln","-sfn",socket_dir,"/etc/copybridge-round/socket")
    subprocess.run(["tee","/etc/copybridge-round/round-id"],input=round_id+"\n",stdout=subprocess.DEVNULL,text=True,check=True)
    compose=["docker","compose","-f",sys.argv[1]+"/npm-compose.yaml"]
    subprocess.run(compose+["up","-d"],check=True)
    cfg=subprocess.check_output([sys.executable,sys.argv[1]+"/npm-host.py","laptop.pem",phone+".pem",round_id],text=True)
    obj={"domain_names":["cc.pow24.org"],"forward_scheme":"http","forward_host":"127.0.0.1","forward_port":1,
         "certificate_id":c["id"],"ssl_forced":False,"advanced_config":cfg,"locations":[]}
    host=api("PUT" if host else "POST","/nginx/proxy-hosts"+("/"+str(host["id"]) if host else ""),json=obj)
    assert host.get("meta",{}).get("nginx_online") is not False
    if phone=="samsung":
        before=subprocess.check_output(["docker","exec","nginx-proxy-manager-app-1","openssl","x509","-in",f"/etc/letsencrypt/live/npm-{c['id']}/cert.pem","-noout","-serial"])
        api("POST",f"/nginx/certificates/{c['id']}/renew")
        after=subprocess.check_output(["docker","exec","nginx-proxy-manager-app-1","openssl","x509","-in",f"/etc/letsencrypt/live/npm-{c['id']}/cert.pem","-noout","-serial"])
        assert before != after
    subprocess.run([sys.executable,sys.argv[1]+"/test.py"],env={**os.environ,"PHONE":phone,"CB_NPM_TEST":"1"},check=True)
    # Tear down all application state before switching enrolled pairs.
    subprocess.run(compose+["down","--volumes"],check=True)

