"""Synthetic end-to-end acceptance. Never print payloads, codes or tokens."""
import concurrent.futures
import json
import ssl
import subprocess
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright, expect

origin = "https://localhost:18443"
base = "/api/v1/sessions"
tls = ssl.create_default_context(cafile="/tmp/cb-mvp-cert")

def api(method, suffix="", data=None, token=None, source=origin):
    headers = {"Origin": source, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(origin + base + suffix, method=method, headers=headers,
                                 data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(req, context=tls) as resp:
            assert resp.headers["Cache-Control"] == "no-store" and not resp.headers.get("Set-Cookie")
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as exc:
        return exc.code, None

def redis(*args):
    return subprocess.check_output(["docker","compose","exec","-T","redis","redis-cli","--raw",*args], text=True).strip()

def state(r, token):
    return api("GET", "/"+r["id"]+"/state", token=token)[0]

started = time.time()
status, host = api("POST",data={})
assert status == 201 and 598 <= host["deadline"]-started <= 601
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    attempts = list(pool.map(lambda _: api("POST","/join",{"code":host["code"]}),range(2)))
assert sorted(s for s,_ in attempts) == [200,404]
guest = next(g for s,g in attempts if s == 200)
assert host["token"] != guest["token"] and guest["deadline"] == host["deadline"]
route = "/"+host["id"]
assert api("POST",route+"/send",{"index":1,"text":"Ablaufprobe"},host["token"])[0] == 200
key = "session:"+host["id"]
assert redis("HEXISTS",key,"host:1") == "1"
assert api("POST",data={},source="https://elsewhere.invalid")[0] == 403
assert api("POST","/join",{"code":host["code"]})[0] == 404

with sync_playwright() as p:
    spki = subprocess.check_output("openssl x509 -in /tmp/cb-mvp-cert -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A",shell=True,text=True)
    browser = p.chromium.launch(args=["--ignore-certificate-errors-spki-list="+spki])
    a = browser.new_context(permissions=["clipboard-write"], viewport={"width":390,"height":844},
                            locale="de-DE")
    b = browser.new_context(permissions=["clipboard-write"], viewport={"width":320,"height":700},
                            color_scheme="dark", reduced_motion="reduce", locale="en-US")
    pa,pb = a.new_page(),b.new_page()
    for page in (pa,pb):
        page.goto(origin)
        assert page.evaluate("window.isSecureContext")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        expect(page.locator("#room")).to_be_hidden()
        assert page.locator("#create").bounding_box()["height"] >= 44
    expect(pb.locator("#entry")).to_have_css("animation-name", "none")
    expect(pa.locator("html")).to_have_attribute("lang", "de")
    expect(pb.locator("html")).to_have_attribute("lang", "en")
    pb.get_by_role("button", name="Deutsch", exact=True).click()
    expect(pb.get_by_role("button", name="Beitreten", exact=True)).to_be_visible()
    pb.reload()
    expect(pb.locator("html")).to_have_attribute("lang", "de")
    pb.get_by_role("button", name="English", exact=True).click()
    with pa.expect_response(lambda res: res.url.endswith(base) and res.status == 201) as created:
        pa.locator("#create").click()
    r = created.value.json()
    expect(pa.locator("#invite-panel")).to_be_visible()
    assert state(r,host["token"]) == 401
    assert api("POST","/"+r["id"]+"/send",{"index":1,"text":"Test"},r["token"])[0] == 409
    pb.locator("#code").fill(pa.locator("#invite").inner_text())
    with pb.expect_response(lambda res: res.url.endswith("/join") and res.status == 200) as joined:
        pb.get_by_role("button",name="Join",exact=True).click()
    other = joined.value.json()
    expect(pa.locator("#invite-panel")).to_be_hidden()
    assert api("POST","/join",{"code":r["code"]})[0] == 404
    def transfer(sender, receiver, sample, copy_message):
        sender.locator("#draft").fill(sample)
        sender.locator("#send").click()
        expect(receiver.locator("#received")).to_have_value(sample)
        receiver.bring_to_front()
        receiver.locator("#copy").click()
        expect(receiver.locator("#status")).to_have_text(copy_message)
        editor = receiver.locator("#draft")
        editor.fill("")
        editor.press("Control+v")
        expect(editor).to_have_value(sample)
    first = "Probe ☕\n<em>Grüße</em>\nZeile drei 🦊"
    transfer(pa,pb,first,"Copied.")
    pb.get_by_role("button", name="Deutsch", exact=True).click()
    expect(pb.locator("#room")).to_be_visible()
    expect(pb.locator("#received")).to_have_value(first)
    expect(pb.locator("#status")).to_have_text("Kopiert.")
    transfer(pb,pa,first.replace("Grüße","Antwort"),"Kopiert.")
    assert not pa.locator("em").count() and not pb.locator("em").count()
    assert api("POST","/"+r["id"]+"/send",{"index":2,"text":"x"*8193},r["token"])[0] == 413
    for index in range(2,33):
        assert api("POST","/"+r["id"]+"/send",{"index":index,"text":"Mengentest"},r["token"])[0] == 200
    assert api("POST","/"+r["id"]+"/send",{"index":33,"text":"Grenze"},r["token"])[0] >= 400
    pa.locator("#end").click()
    expect(pb.locator("#entry")).to_be_visible()
    assert redis("EXISTS","session:"+r["id"]) == "0"
    assert state(r,r["token"]) == state(r,other["token"]) == 401
    assert not a.cookies() and not b.cookies()
    browser.close()
print("PASS HTTPS, DE/EN selection and persistence, bidirectional Unicode clipboard paste, literal markup, two seats, cross-session denial, limits and deletion", flush=True)
# Exercise both per-source admission limits without disturbing the active session.
assert 429 in [api("POST","/join",{"code":"ZZZZZZZZ"})[0] for _ in range(24)]
assert 429 in [api("POST",data={})[0] for _ in range(12)]
time.sleep(max(0,host["deadline"]-time.time()-7))
assert api("POST",route+"/send",{"index":1,"text":"kurz vor Ende"},guest["token"])[0] == 200
assert 0 < int(redis("TTL",key)) <= 8
time.sleep(max(0,host["deadline"]-time.time()+1))
assert state(host,host["token"]) == state(host,guest["token"]) == 401
assert api("GET",route+"/next/1",token=guest["token"])[0] == 401
assert redis("EXISTS",key,"code:"+host["code"]) == "0"
print("PASS real 600-second expiry after late activity, both tokens rejected and payload deleted", flush=True)
