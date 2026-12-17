"""Synthetic end-to-end acceptance. Never print payloads, codes or tokens."""
import concurrent.futures
import json
import re
import ssl
import struct
import subprocess
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright, expect

origin = "https://localhost:18443"
base = "/api/v1/sessions"
tls = ssl.create_default_context(cafile="/tmp/cb-mvp-cert")

# Die Schwellen der Anfragelimits stehen in src/session.lua. Aus der Quelle gelesen,
# damit Test und Dienst nicht auseinanderlaufen.
_rules = open("src/session.lua", encoding="utf-8").read()
def budget(name):
    return int(re.search(name + r",(\d+)\)", _rules).group(1))
request_budget = budget(r"'limit:all'")
create_budget = budget(r"'create:'\.\.ip")
join_budget = budget(r"'join:'\.\.ip")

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


def active_state(room):
    status, snapshot = api("GET", "/"+room["id"]+"/state", token=room["token"])
    assert status == 200
    return snapshot


def saved_session(page):
    return page.evaluate("JSON.parse(sessionStorage.getItem('copybridge.session'))")


def active_deadline(room):
    return int(redis("HEXPIRETIME", "active:sessions", "FIELDS", "1", room["id"]))


def static_asset(path, mime_type):
    with urllib.request.urlopen(origin+path, context=tls) as response:
        assert response.headers.get_content_type() == mime_type
        return response.read()


manifest = json.loads(static_asset("/manifest.webmanifest", "application/manifest+json"))
assert manifest["id"] == manifest["scope"] == manifest["start_url"] == "/"
assert manifest["display"] == "standalone"
icons = {(icon["sizes"], icon["purpose"]) for icon in manifest["icons"]}
assert {("192x192","any"),("512x512","any"),("512x512","maskable")} <= icons
for icon in [*manifest["icons"], {"src":"/apple-touch-icon.png","sizes":"180x180"}]:
    png = static_asset(icon["src"], "image/png")
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    assert struct.unpack(">II", png[16:24]) == tuple(map(int, icon["sizes"].split("x")))
assert b"<svg" in static_asset("/favicon.svg", "image/svg+xml")
for path, language, title in [
    ("/de/nutzungsbedingungen/", "de", "Nutzungsbedingungen"),
    ("/en/terms/", "en", "Terms of use"),
    ("/de/datenschutz/", "de", "Datenschutzerklärung"),
    ("/en/privacy/", "en", "Privacy policy"),
]:
    document = static_asset(path, "text/html").decode("utf-8")
    assert f'<html lang="{language}">' in document and f"<h1>{title}</h1>" in document

for language, suffix, title in [
    ("de", "", "Zwei Geräte verbinden"),
    ("en", "-en", "Connect two devices"),
]:
    video_path = f"/tutorial/demo{suffix}.mp4"
    poster_path = f"/tutorial/poster{suffix}.webp"
    document = static_asset(f"/{language}/tutorial/", "text/html").decode("utf-8")
    assert f'<html lang="{language}">' in document and f"<h1>{title}</h1>" in document
    assert f'<source src="{video_path}" type="video/mp4">' in document
    assert f'poster="{poster_path}"' in document
    assert static_asset(poster_path, "image/webp")[8:12] == b"WEBP"
    assert static_asset(f"/tutorial/captions-{language}.vtt", "text/vtt").startswith(b"WEBVTT")
    video_url = origin+video_path
    with urllib.request.urlopen(urllib.request.Request(video_url, method="HEAD"), context=tls) as response:
        size = int(response.headers["Content-Length"])
        assert response.status == 200 and size > 16 and response.read() == b""
        assert response.headers.get_content_type() == "video/mp4"
        assert response.headers["Accept-Ranges"] == "bytes"
    probe = urllib.request.Request(video_url, headers={"Range": "bytes=0-1"})
    with urllib.request.urlopen(probe, context=tls) as response:
        assert response.status == 206 and len(response.read()) == 2
        assert response.headers["Content-Range"] == f"bytes 0-1/{size}"
    probe = urllib.request.Request(video_url, headers={"Range": f"bytes={size}-"})
    try:
        with urllib.request.urlopen(probe, context=tls):
            raise AssertionError("Expected an unsatisfiable video range")
    except urllib.error.HTTPError as error:
        assert error.code == 416 and error.headers["Content-Range"] == f"bytes */{size}"

started = time.time()
status, host = api("POST",data={})
assert status == 201 and 598 <= host["deadline"]-started <= 601
assert active_deadline(host) == host["deadline"]
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    attempts = list(pool.map(lambda _: api("POST","/join",{"code":host["code"]}),range(2)))
assert sorted(s for s,_ in attempts) == [200,404]
guest = next(g for s,g in attempts if s == 200)
assert host["token"] != guest["token"] and guest["deadline"] == host["deadline"]
route = "/"+host["id"]
status, short_invite = api("POST",route+"/invite",token=host["token"])
assert status == 201 and short_invite["deviceCount"] == 2
assert 0 < short_invite["expiresAt"] - time.time() <= 60
assert int(redis("TTL","code:"+short_invite["code"])) in range(1,61)
assert api("POST",route+"/send",{"index":1,"text":"Ablaufprobe"},host["token"])[0] == 200
key = "session:"+host["id"]
assert redis("HEXISTS",key,"message:1") == "1"
assert redis("HGET",key,"sent:host:1") == "1"
assert api("POST",data={},source="https://elsewhere.invalid")[0] == 403
assert api("POST","/join",{"code":host["code"]})[0] == 404

# Simulate an existing session indexed by the older release.
assert redis("HDEL", "active:sessions", host["id"]) == "1"
assert redis("ZADD", "active", str(host["deadline"]), host["id"], "1", "expired-fixture") == "2"
assert redis("EXPIREAT", "active", str(host["deadline"])) == "1"
status, pressure_room = api("POST", data={})
assert status == 201
assert redis("EXISTS", "active") == "0"
assert active_deadline(host) == int(redis("EXPIRETIME", key)) == host["deadline"]
assert api("GET",route+"/next/1",token=guest["token"]) == (200, {"text": "Ablaufprobe"})

pressure_route = "/"+pressure_room["id"]
status, pressure_guest = api("POST", "/join", {"code": pressure_room["code"]})
assert status == 200
assert api("POST", pressure_route+"/send", {"index": 1, "text": "Speicherprobe"}, pressure_guest["token"])[0] == 200
status, pending_invite = api("POST", pressure_route+"/invite", token=pressure_room["token"])
assert status == 201
prior_maxmemory = redis("CONFIG", "GET", "maxmemory").splitlines()[-1]
try:
    assert redis("CONFIG", "SET", "maxmemory", "1") == "OK"
    assert api("POST", pressure_route+"/send", {"index": 2, "text": "Speichergrenze"}, pressure_guest["token"])[0] == 503
finally:
    assert redis("CONFIG", "SET", "maxmemory", prior_maxmemory) == "OK"

assert redis("SET", "limit:all", str(request_budget), "EX", "60") == "OK"
try:
    assert api("POST", pressure_route+"/send", {"index": 2, "text": "Anfragelimit"}, pressure_guest["token"])[0] == 429
    assert redis("CONFIG", "SET", "maxmemory", "1") == "OK"
    assert api("DELETE", pressure_route, token=host["token"])[0] == 401
    assert api("DELETE", pressure_route, token=pressure_guest["token"])[0] == 200
finally:
    assert redis("CONFIG", "SET", "maxmemory", prior_maxmemory) == "OK"
    redis("DEL", "limit:all")
assert redis("EXISTS", "session:"+pressure_room["id"], "code:"+pending_invite["code"]) == "0"
assert active_deadline(pressure_room) == -2
print("PASS legacy index migration and complete authorized deletion under Redis memory pressure", flush=True)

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
        expect(page.locator("#terms-banner")).to_be_visible()
        expect(page.locator("#terms-dialog")).to_be_hidden()
        expect(page.locator("#create")).to_be_enabled()
        expect(page.locator("#join button")).to_be_enabled()
        expect(page.locator("#scan-qr")).to_be_enabled()
        assert page.locator("#create").bounding_box()["height"] >= 44
    expect(pb.locator("#entry")).to_have_css("animation-name", "none")
    expect(pa.locator("html")).to_have_attribute("lang", "de")
    expect(pb.locator("html")).to_have_attribute("lang", "en")
    theme = pb.locator("#theme-select")
    expect(theme).to_have_value("system")
    expect(pb.locator("html")).to_have_css("color-scheme", "dark")
    theme.select_option("light")
    expect(pb.locator("html")).to_have_css("color-scheme", "light")
    expect(pa.locator("link[rel=manifest]")).to_have_attribute("href", "/manifest.webmanifest")
    expect(pa.locator("#legal-notice")).to_have_attribute("href", "https://pow24.org/de/impressum/")
    expect(pb.locator("#legal-notice")).to_have_attribute("href", "https://pow24.org/en/legal-notice/")
    expect(pa.locator("#terms-banner a")).to_have_attribute("href", "/de/nutzungsbedingungen/")
    expect(pb.locator("#terms-banner a")).to_have_attribute("href", "/en/terms/")
    expect(pa.get_by_role("link", name="Tutorial ansehen")).to_have_attribute("href", "/de/tutorial/")
    expect(pb.get_by_role("link", name="Watch tutorial")).to_have_attribute("href", "/en/tutorial/")
    expect(pb.locator("[data-i18n-href=privacyPageUrl]")).to_have_attribute("href", "/en/privacy/")
    for page in (pa,pb):
        for link in page.locator(".site-footer nav a").all():
            expect(link).to_be_visible()
            bounds = link.bounding_box()
            assert bounds["width"] >= 44 and bounds["height"] >= 44
    pa.locator("#install-help summary").click()
    expect(pa.locator("#install-help")).to_contain_text("Als Web-App öffnen")
    pb.locator("#privacy-notice summary").click()
    expect(pb.locator("#privacy-notice")).to_contain_text("one-time codes or session tokens")
    assert pb.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    pb.get_by_role("button", name="Deutsch", exact=True).click()
    expect(pb.get_by_role("button", name="Beitreten", exact=True)).to_be_visible()
    expect(pb.locator("#legal-notice")).to_have_attribute("href", "https://pow24.org/de/impressum/")
    pb.locator("#accept-terms").click()
    expect(pb.locator("#terms-banner")).to_be_hidden()
    assert pb.evaluate("!Object.hasOwn(localStorage, 'copybridge.terms') && sessionStorage.length === 0")
    pb.get_by_role("button", name="English", exact=True).click()
    pb.set_viewport_size({"width": 667, "height": 280})
    pb.evaluate("window.scrollTo(0, 0)")
    landscape = pb.evaluate("""() => ({
      viewportHeight: innerHeight,
      buttons: ['#create', '#join button'].map(selector =>
        document.querySelector(selector).getBoundingClientRect().bottom),
    })""")
    assert max(landscape["buttons"]) <= landscape["viewportHeight"], landscape
    pb.set_viewport_size({"width": 320, "height": 700})
    pb.get_by_role("button", name="Deutsch", exact=True).click()
    pb.reload()
    expect(pb.locator("html")).to_have_attribute("lang", "de")
    expect(theme).to_have_value("light")
    expect(pb.locator("html")).to_have_css("color-scheme", "light")
    expect(pb.locator("#terms-banner")).to_be_visible()
    pb.get_by_role("button", name="English", exact=True).click()

    def observe_session_requests(page):
        requests = []
        def watch(request):
            endpoint = request.url.split("?", 1)[0]
            if endpoint == origin + base or endpoint.startswith(origin + base + "/"):
                requests.append((request.method, endpoint))
        page.on("request", watch)
        return requests

    host_requests = observe_session_requests(pa)
    guest_requests = observe_session_requests(pb)
    host_terms = pa.locator("#terms-dialog")
    guest_terms = pb.locator("#terms-dialog")
    start_button = pa.locator("#create")
    scan_button = pb.locator("#scan-qr")
    pb.evaluate("""() => {
      window.cameraAttempts = 0;
      navigator.mediaDevices.getUserMedia = () => {
        window.cameraAttempts++;
        return Promise.reject(new Error("Unexpected camera request"));
      };
    }""")
    scan_button.click()
    expect(guest_terms).to_be_visible()
    expect(pb.locator("#qr-scanner")).to_be_hidden()
    pb.locator("#cancel-terms").click()
    expect(guest_terms).to_be_hidden()
    expect(scan_button).to_be_focused()
    assert pb.evaluate("window.cameraAttempts === 0") and not guest_requests

    start_button.click()
    expect(host_terms).to_be_visible()
    assert not host_requests
    pa.locator("#cancel-terms").click()
    expect(host_terms).to_be_hidden()
    expect(start_button).to_be_focused()
    assert not host_requests
    for page in (pa,pb):
        expect(page.locator("#terms-banner")).to_be_visible()
        assert page.evaluate("!Object.hasOwn(localStorage, 'copybridge.terms') && sessionStorage.length === 0")
    start_button.click()
    expect(host_terms).to_be_visible()
    assert not host_requests
    with pa.expect_response(lambda res: res.url.endswith(base) and res.status == 201) as created:
        pa.locator("#confirm-terms").click()
    expect(host_terms).to_be_hidden()
    assert [(method, path) for method, path in host_requests if method == "POST"] == [("POST", origin + base)]
    r = created.value.json()
    expect(pa.locator("#invite-panel")).to_be_visible()
    invite_field = pa.locator("#invite")
    expect(invite_field).to_have_value(re.compile(r"[0-9A-HJKMNP-TV-Z]{4} [0-9A-HJKMNP-TV-Z]{4}"))
    expect(invite_field).to_have_attribute("readonly", "")
    expect(pa.locator("#invite-qr")).to_be_visible()
    pa.set_viewport_size({"width": 280, "height": 700})
    assert pa.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert pa.locator("#invite-qr").evaluate("""qr => {
      const {x, width} = qr.getBoundingClientRect();
      const panel = qr.parentElement.getBoundingClientRect();
      return Math.abs(x + width / 2 - (panel.x + panel.width / 2)) <= 1;
    }""")
    pa.set_viewport_size({"width": 390, "height": 844})
    initial_code = invite_field.input_value()
    original_deadline = pa.locator("#deadline").inner_text()
    assert saved_session(pa) == {key: r[key] for key in ("id", "token", "deadline")}
    pa.reload()
    expect(pa.locator("#room")).to_be_visible()
    expect(pa.locator("#invite-qr")).to_be_visible()
    expect(invite_field).to_have_value(initial_code)
    assert pa.locator("#deadline").inner_text() == original_deadline
    waiting = active_state(r)
    assert waiting["state"] == "WAITING" and waiting["deadline"] == r["deadline"]
    assert waiting["inviteCode"] == r["code"] and waiting["sentCount"] == waiting["receivedCount"] == 0
    assert state(r,host["token"]) == 401
    assert api("POST","/"+r["id"]+"/send",{"index":1,"text":"Test"},r["token"])[0] == 409
    pa.bring_to_front()
    pa.get_by_role("button", name="Code kopieren", exact=True).click()
    invite_status = pa.locator("#invite-copy-status")
    expect(invite_status).to_have_text("Einmalcode kopiert.")
    pa.evaluate("""() => Object.defineProperty(navigator.clipboard, 'writeText', {
      configurable: true, value: () => Promise.reject(new Error('Clipboard unavailable'))
    })""")
    pa.get_by_role("button", name="Code kopieren", exact=True).click()
    expect(invite_status).to_contain_text("Einmalcode markiert.")
    assert invite_field.evaluate("field => field.value.slice(field.selectionStart, field.selectionEnd)") == initial_code
    pa.evaluate("() => delete navigator.clipboard.writeText")
    pa.get_by_role("button", name="English", exact=True).click()
    expect(pa.get_by_role("button", name="Copy code", exact=True)).to_be_enabled()
    expect(invite_status).to_contain_text("Code selected.")
    pa.get_by_role("button", name="Deutsch", exact=True).click()
    pb.bring_to_front()
    guest_code = pb.locator("#code")
    guest_code.press("Control+v")
    expect(guest_code).to_have_value(initial_code)
    join_button = pb.get_by_role("button",name="Join",exact=True)
    join_button.click()
    expect(guest_terms).to_be_visible()
    assert not guest_requests
    pb.locator("#cancel-terms").click()
    expect(guest_terms).to_be_hidden()
    expect(join_button).to_be_focused()
    expect(guest_code).to_have_value(initial_code)
    assert not guest_requests
    join_button.click()
    expect(guest_terms).to_be_visible()
    assert not guest_requests
    with pb.expect_response(lambda res: res.url.endswith("/join") and res.status == 200) as joined:
        pb.locator("#confirm-terms").click()
    expect(guest_terms).to_be_hidden()
    assert [(method, path) for method, path in guest_requests if method == "POST"] == [("POST", origin + base + "/join")]
    print("PASS first-action terms, cancellation focus, no premature API or camera, automatic Start and Join", flush=True)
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
    theme.select_option("system")
    expect(pb.locator("html")).to_have_css("color-scheme", "dark")
    pb.get_by_role("button", name="Deutsch", exact=True).click()
    expect(pb.locator("#room")).to_be_visible()
    expect(pb.locator("#received")).to_have_value(first)
    expect(pb.locator("#status")).to_have_text("Kopiert.")
    answer = first.replace("Grüße","Antwort")
    transfer(pb,pa,answer,"Kopiert.")
    assert not pa.locator("em").count() and not pb.locator("em").count()
    member_route = "/"+r["id"]
    # A transient failure during reload must not discard the saved session.
    pb.add_init_script("""(() => {
        const request = window.fetch.bind(window);
        window.fetch = (url, options) => {
            if (!window.failedResumeRequest && String(url).endsWith('/state')) {
                window.failedResumeRequest = true;
                return Promise.reject(new TypeError('Synthetic lost connection'));
            }
            return request(url, options);
        };
    })();""")
    for page, participant, latest in ((pa, r, answer), (pb, other, first)):
        page.locator("#draft").fill("Ungesendeter Entwurf")
        page.reload()
        expect(page.locator("#room")).to_be_visible()
        expect(page.locator("#copy")).to_be_enabled()
        assert page.locator("#received").input_value() == latest
        assert page.locator("#draft").input_value() == ""
        assert saved_session(page) == {key: participant[key] for key in ("id", "token", "deadline")}
        snapshot = active_state(participant)
        assert snapshot["deadline"] == r["deadline"] and snapshot["sentCount"] == snapshot["receivedCount"] == 1
        assert snapshot["inviteCode"] is None
    assert pb.evaluate("window.failedResumeRequest === true")
    transfer(pb,pa,"Weiter nach F5\nZweite Zeile","Kopiert.")
    assert active_state(other)["sentCount"] == active_state(r)["receivedCount"] == 2
    assert pa.locator("#deadline").inner_text() == original_deadline
    expect(pb.locator("#invite-more")).to_be_hidden()
    assert api("POST",member_route+"/invite",token=other["token"])[0] == 403
    with pa.expect_response(lambda res: res.url.endswith(member_route+"/invite") and res.status == 201) as issued:
        pa.locator("#invite-more").click()
    extra = issued.value.json()
    expect(pa.locator("#invite-remaining")).to_be_visible()
    pa.reload()
    expect(pa.locator("#invite-remaining")).to_be_visible()
    expect(pa.locator("#copy")).to_be_enabled()
    assert pa.locator("#received").input_value() == "Weiter nach F5\nZweite Zeile"
    assert invite_field.input_value().replace(" ", "") == extra["code"]
    after_reload = active_state(r)
    assert after_reload["inviteCode"] == extra["code"] and after_reload["inviteExpires"] == extra["expiresAt"]
    assert active_state(other)["inviteCode"] is None
    assert api("POST",member_route+"/invite",token=r["token"])[0] == 409
    assert pa.locator("#invite-qr").evaluate("""canvas => {
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        return pixels[0] === 255 && pixels.some((channel, index) => index % 4 === 0 && channel === 0);
    }""")
    c = browser.new_context(permissions=["clipboard-write"], locale="de-DE")
    pc = c.new_page()
    pc.goto(origin)
    pc.goto(origin+"/#join="+extra["code"])
    expect(pc.locator("#terms-banner")).to_be_visible()
    expect(pc.locator("#room")).to_be_hidden()
    expect(pc).to_have_url(origin+"/")
    with pc.expect_response(lambda res: res.url.endswith("/join") and res.status == 200) as joined_by_qr:
        pc.locator("#accept-terms").click()
    third = joined_by_qr.value.json()
    assert third["deadline"] == r["deadline"] and pc.url == origin+"/"
    expect(pa.locator("#invite-panel")).to_be_hidden()
    assert api("POST","/join",{"code":extra["code"]})[0] == 404
    assert api("GET",member_route+"/next/1",token=third["token"]) == (200, {"text": None})
    assert api("GET",member_route+"/state",token=third["token"])[1]["deviceCount"] == 3
    broadcast = "An alle Geräte\nZweite Zeile"
    transfer(pa,pb,broadcast,"Kopiert.")
    expect(pc.locator("#received")).to_have_value(broadcast)
    reply = "Antwort vom dritten Gerät\nZweite Zeile"
    transfer(pc,pa,reply,"Kopiert.")
    expect(pb.locator("#received")).to_have_value(reply)
    status, final_invite = api("POST",member_route+"/invite",token=r["token"])
    assert status == 201
    expect(invite_field).to_have_value(final_invite["code"][:4]+" "+final_invite["code"][4:])
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        final_attempts = list(pool.map(lambda _: api("POST","/join",{"code":final_invite["code"]}),range(2)))
    assert sorted(s for s,_ in final_attempts) == [200,404]
    fourth = next(device for s,device in final_attempts if s == 200)
    assert fourth["deadline"] == r["deadline"]
    assert api("GET",member_route+"/state",token=r["token"])[1]["deviceCount"] == 4
    expect(pa.locator("#invite-more")).to_be_hidden()
    assert api("POST",member_route+"/invite",token=r["token"])[0] == 409
    assert api("POST",member_route+"/send",{"index":3,"text":"x"*8193},r["token"])[0] == 413
    for index in range(3,33):
        assert api("POST",member_route+"/send",{"index":index,"text":"Mengentest"},r["token"])[0] == 200
    assert api("POST",member_route+"/send",{"index":33,"text":"Grenze"},r["token"])[0] >= 400
    pb.locator("#end").click()
    expect(pb.locator("#end-confirmation")).to_be_visible()
    pb.locator("#cancel-end").click()
    expect(pb.locator("#end-confirmation")).to_be_hidden()
    assert state(r,other["token"]) == 200
    pb.route(origin+base+member_route, lambda route: route.abort(), times=1)
    pb.locator("#end").click()
    with pb.expect_event("requestfailed", lambda request: request.method == "DELETE"):
        pb.locator("#confirm-end").click()
    expect(pb.locator("#end-confirmation")).to_be_hidden()
    expect(pb.locator("#end")).to_be_enabled()
    assert saved_session(pb) is not None and state(r,other["token"]) == 200
    pb.locator("#end").click()
    with pb.expect_response(lambda res: res.request.method == "DELETE" and res.status == 200):
        pb.locator("#confirm-end").click()
    for page in (pa,pb,pc):
        expect(page.locator("#entry")).to_be_visible()
        assert page.locator("#received").input_value() == ""
        assert page.locator("#draft").input_value() == ""
        assert saved_session(page) is None
    pb.reload()
    expect(pb.locator("#entry")).to_be_visible()
    expect(pb.locator("#terms-banner")).to_be_visible()
    assert saved_session(pb) is None
    codes = (r["code"], extra["code"], final_invite["code"])
    assert redis("EXISTS", "session:"+r["id"], *("code:"+code for code in codes)) == "0"
    for code in codes:
        assert api("POST", "/join", {"code": code})[0] == 404
    assert active_deadline(r) == -2
    assert state(r,r["token"]) == state(r,other["token"]) == 401
    assert state(r,third["token"]) == state(r,fourth["token"]) == 401
    assert not a.cookies() and not b.cookies()
    browser.close()
print("PASS HTTPS, DE/EN, QR, four seats, F5 recovery, broadcasts, clipboard, limits and confirmed deletion", flush=True)
# Exercise both per-source admission limits without disturbing the active session.
assert 429 in [api("POST","/join",{"code":"ZZZZZZZZ"})[0] for _ in range(join_budget + 4)]
assert 429 in [api("POST",data={})[0] for _ in range(create_budget + 2)]
time.sleep(max(0, short_invite["expiresAt"]-time.time()+1))
assert redis("EXISTS","code:"+short_invite["code"]) == "0"
assert api("POST","/join",{"code":short_invite["code"]})[0] == 404
assert api("GET",route+"/state",token=host["token"])[1]["deadline"] == host["deadline"]
print("PASS supplemental invitation expires within 60 seconds with unchanged session deadline", flush=True)
time.sleep(max(0,host["deadline"]-time.time()-7))
assert api("POST",route+"/send",{"index":1,"text":"kurz vor Ende"},guest["token"])[0] == 200
assert 0 < int(redis("TTL",key)) <= 8
status, later = api("POST",data={})
assert status == 201
time.sleep(max(0,host["deadline"]-time.time()+1))
assert state(host,host["token"]) == state(host,guest["token"]) == 401
assert api("GET",route+"/next/1",token=guest["token"])[0] == 401
assert redis("EXISTS",key,"code:"+host["code"]) == "0"
assert active_deadline(host) == -2
assert active_deadline(later) == later["deadline"]
assert state(later,later["token"]) == 200
assert api("DELETE", "/"+later["id"], token=later["token"])[0] == 200
print("PASS real 600-second expiry after late activity, payload and session index deleted while newer session kept", flush=True)
# Die Tagessummen muessen Summen bleiben: je Tag ein Schluessel pro Kennzahl,
# kein Merkmal je Besucher, und ein Ablauf von hoechstens 90 Tagen. Der Lauf kann
# einen UTC-Tageswechsel ueberschreiten, daher wird das Muster geprueft, nicht ein Datum.
counters = ["views", "sessions", "joins", "messages", "deleted"]
# files zaehlt nur bei freigeschaltetem Dateikanal; hier ist er aus, also gehoert
# der Name in den erlaubten Namensraum, aber nicht in die Zuwachs-Pflicht.
allowed = re.compile(r"^stat:\d{4}-\d{2}-\d{2}:(" + "|".join([*counters, "files"]) + r")$")
stat_keys = redis("KEYS", "stat:*").split()
assert stat_keys and all(allowed.match(key) for key in stat_keys), stat_keys
for name in counters:
    daily = [key for key in stat_keys if key.endswith(":" + name)]
    assert sum(int(redis("GET", key) or 0) for key in daily) > 0, name
    assert all(0 < int(redis("TTL", key)) <= 7776000 for key in daily), name
print("PASS daily totals cover every event and hold nothing beyond one counter per day", flush=True)
