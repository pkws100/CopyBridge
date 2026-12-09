"""Synthetic browser acceptance on the local TLS stack only."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import sys
import tempfile
import time
import traceback
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from playwright.sync_api import expect, sync_playwright


ORIGIN = os.environ.get("HTTPS_ORIGIN", "https://localhost:18443")
CERT = os.environ.get("CB_TEST_TLS_CERT", "/tmp/cb-protected-cert")
API = "/api/v1/sessions"
INVITATION = re.compile(r"secure=([0-9a-f]{32})\.([0-9a-f]{32})\.([0-9a-f]{64})")
EARLY_CIPHERTEXT = base64.urlsafe_b64encode(bytes(17)).rstrip(b"=").decode("ascii")
TLS = ssl.create_default_context(cafile=CERT)

BROWSER_OBSERVERS = """
  window.cbAcceptance = { clicks: [], clipboard: [] };
  document.addEventListener("click", event => {
    if (event.isTrusted && event.target instanceof Element) {
      const button = event.target.closest("button");
      if (button) window.cbAcceptance.clicks.push(button.id);
    }
  }, true);
  if (navigator.clipboard) {
    const write = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = async value => {
      await write(value);
      window.cbAcceptance.clipboard.push(value);
    };
  }
"""

REDIS_SNAPSHOT = """
  local entries = {}
  for _, key in ipairs(redis.call('KEYS', '*')) do
    local kind = redis.call('TYPE', key).ok
    local value
    if kind == 'hash' then value = redis.call('HGETALL', key)
    elseif kind == 'string' then value = redis.call('GET', key)
    elseif kind == 'zset' then value = redis.call('ZRANGE', key, 0, -1, 'WITHSCORES')
    else return redis.error_reply('Unexpected isolated fixture key type') end
    entries[#entries + 1] = {key, value}
  end
  return entries
"""


def api(method, suffix, data=None, token=None):
    headers = {"Origin": ORIGIN, "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(ORIGIN + API + suffix, method=method, headers=headers,
                      data=json.dumps(data).encode() if data is not None else None)
    try:
        with urlopen(request, context=TLS, timeout=5) as response:
            assert response.headers["Cache-Control"] == "no-store"
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, None


def redis(*args, json_output=False):
    return subprocess.check_output(
        ["docker", "compose", "exec", "-T", "redis", "redis-cli",
         "--json" if json_output else "--raw", *args],
        encoding="utf-8", stderr=subprocess.PIPE,
    ).strip()


def browser_spki():
    spki_pem = subprocess.check_output(
        ["openssl", "x509", "-in", CERT, "-pubkey", "-noout"], stderr=subprocess.PIPE,
    )
    spki_der = subprocess.check_output(
        ["openssl", "pkey", "-pubin", "-outform", "DER"], input=spki_pem, stderr=subprocess.PIPE,
    )
    return base64.b64encode(hashlib.sha256(spki_der).digest()).decode("ascii")


def browser_page(browser, locale="de-DE"):
    context = browser.new_context(permissions=["clipboard-write"], locale=locale)
    context.add_init_script(BROWSER_OBSERVERS)
    page = context.new_page()
    network = []
    dialogs = []
    devtools = context.new_cdp_session(page)
    devtools.send("Network.enable")

    def observe(request):
        network.append((request.url, request.headers, request.post_data or ""))

    def observe_wire_headers(event):
        # CDP supplies the original outbound headers, including credentials
        # that Playwright's synchronous Request.headers accessor omits.
        network.append(("", event["headers"], ""))

    def dismiss(dialog):
        dialogs.append(dialog.type)
        dialog.dismiss()

    page.on("request", observe)
    page.on("dialog", dismiss)
    devtools.on("Network.requestWillBeSentExtraInfo", observe_wire_headers)
    return page, network, dialogs


def is_api_response(response, method, suffix):
    return response.request.method == method and urlsplit(response.url).path == API + suffix


def start(browser, locale="de-DE", *, configure=None):
    page, network, dialogs = browser_page(browser, locale)
    if configure:
        configure(page)
    page.goto(ORIGIN)
    assert page.evaluate("isSecureContext")
    page.locator("#accept-terms").click()
    started = time.time()
    with page.expect_response(lambda response: is_api_response(response, "POST", "")) as creation:
        page.locator("#create").click()
    assert creation.value.status == 201
    room = creation.value.json()
    assert 598 <= room["deadline"] - started <= 601
    expect(page.locator("#invite-qr")).to_be_visible()
    assert page.locator("#invite").input_value().replace(" ", "") == room["code"]
    return page, room, network, dialogs


def read_qr(page, room):
    data_url = page.locator("#invite-qr").evaluate("canvas => canvas.toDataURL('image/png')")
    with tempfile.TemporaryDirectory(prefix="cb-qr-") as directory:
        png = Path(directory) / "invitation.png"
        png.write_bytes(base64.b64decode(data_url.split(",", 1)[1]))
        link = subprocess.check_output(
            ["zbarimg", "--quiet", "--raw", str(png)], encoding="utf-8", stderr=subprocess.PIPE,
        ).strip()
    parsed = urlsplit(link)
    assert parsed.scheme + "://" + parsed.netloc == ORIGIN and parsed.path == "/" and not parsed.query
    invite = INVITATION.fullmatch(parsed.fragment)
    assert invite and invite.groups()[:2] == (room["id"], room["rendezvous"])
    return link, invite[3]


def join_protected(browser, link, configure=None):
    page, network, dialogs = browser_page(browser, "en-US")
    if configure:
        configure(page)
    page.goto(link, wait_until="domcontentloaded")
    page.wait_for_function("location.hash === ''")
    expect(page.locator("#room")).to_be_hidden()
    assert not any(urlsplit(url).path == API + "/protected-join" for url, _, _ in network)
    with page.expect_response(lambda response: is_api_response(response, "POST", "/protected-join")) as joining:
        page.locator("#accept-terms").click()
    assert joining.value.status == 200
    return page, joining.value.json(), network, dialogs


def wait_protected(page):
    expect(page.locator("#session-mode")).to_have_attribute("data-mode", "protected", timeout=12_000)
    expect(page.locator("#send")).to_be_enabled()
    expect(page.locator("dialog[open]")).to_have_count(0)


def paste_exact(page, sample):
    page.locator("#draft").evaluate(
        """(field, text) => {
          field.focus();
          const clipboardData = new DataTransfer();
          clipboardData.setData('text/plain', text);
          field.dispatchEvent(new ClipboardEvent('paste', {bubbles: true, cancelable: true, clipboardData}));
        }""", sample,
    )


def copy_value(page, selector):
    page.bring_to_front()
    count = page.evaluate("cbAcceptance.clipboard.length")
    page.locator(selector).click()
    page.wait_for_function("count => cbAcceptance.clipboard.length === count + 1", arg=count)
    return page.evaluate("cbAcceptance.clipboard.at(-1)")


def transfer(sender, recipient, sample):
    sender.bring_to_front()
    paste_exact(sender, sample)
    expected_display = sample.replace("\r\n", "\n").replace("\r", "\n")
    assert sender.locator("#draft").input_value() == expected_display
    sender.locator("#send").click()
    expect(recipient.locator("#copy")).to_be_enabled()
    assert recipient.locator("#received").input_value() == expected_display
    assert copy_value(recipient, "#copy") == sample


def assert_mode_notice(page, attribute, wording):
    badge = page.locator("#session-mode")
    expect(badge).to_be_visible()
    expect(badge).to_have_attribute("data-mode", attribute)
    expect(badge).to_contain_text(wording)
    assert badge.evaluate("element => element.closest('.text-panel')?.contains(document.querySelector('#draft'))")


def assert_no_private_storage(page, secret, token):
    data = page.evaluate("JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state])")
    assert secret not in data and token not in data
    assert page.evaluate("sessionStorage.getItem('copybridge.session') === null")


def assert_relay_privacy(room, guest, secret, marker_lines, network):
    snapshot = redis("EVAL", REDIS_SNAPSHOT, "0", json_output=True)
    entries = json.loads(snapshot)
    room_key = "session:" + room["id"]
    assert any(key == room_key for key, _ in entries)
    sends = [json.loads(body) for url, _, body in network
             if urlsplit(url).path == API + "/" + room["id"] + "/send" and body]
    assert len(sends) == 2 and all(set(data) == {"index", "ciphertext"} for data in sends)
    assert all(data["index"] == 1 and data["ciphertext"] in snapshot for data in sends)
    request_text = json.dumps(network, ensure_ascii=False)
    log_result = subprocess.run(["docker", "compose", "logs", "--no-color"], encoding="utf-8",
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
    config = json.loads(subprocess.check_output(
        ["docker", "compose", "config", "--format", "json"], stderr=subprocess.PIPE,
    ))
    assert all(config["services"][name]["logging"]["driver"] == "none"
               for name in ("app", "front", "redis"))
    assert redis("CONFIG", "GET", "slowlog-log-slower-than") == "slowlog-log-slower-than\n-1"
    secret_b64 = base64.urlsafe_b64encode(bytes.fromhex(secret)).decode("ascii").rstrip("=")
    for data in (snapshot, request_text, log_result.stdout, log_result.stderr):
        assert all(private_value not in data for private_value in [secret, secret_b64, *marker_lines])
    assert room["secureToken"] not in snapshot and guest["token"] not in snapshot
    assert all(re.fullmatch(r"stat:\d{4}-\d{2}-\d{2}:[a-z]+", key) and value.isdigit()
               for key, value in entries if key.startswith("stat:"))


def verify_primary(browser):
    host, room, host_network, host_dialogs = start(browser)
    link, secret = read_qr(host, room)
    assert_mode_notice(host, "quick", re.compile("Server.*mitlesen", re.I))
    assert api("POST", "/" + room["id"] + "/send",
               {"index": 1, "ciphertext": EARLY_CIPHERTEXT}, room["secureToken"])[0] == 409
    guest, guest_room, guest_network, guest_dialogs = join_protected(browser, link)
    assert guest_room["id"] == room["id"] and guest_room["deadline"] == room["deadline"]
    wait_protected(host)
    wait_protected(guest)
    assert_mode_notice(host, "protected", re.compile("Ende-zu-Ende", re.I))
    assert_mode_notice(guest, "protected", re.compile("end-to-end", re.I))
    assert host.evaluate("cbAcceptance.clicks") == ["accept-terms", "create"]
    assert guest.evaluate("cbAcceptance.clicks") == ["accept-terms"]
    assert not host_dialogs and not guest_dialogs
    assert host.evaluate("location.hash === ''") and guest.evaluate("location.hash === ''")
    assert api("POST", "/join", {"code": room["code"]})[0] == 404
    assert api("POST", "/" + room["id"] + "/invite", {}, room["secureToken"])[0] >= 400
    guest_key = guest.evaluate(
        """async () => {
          const pair = await crypto.subtle.generateKey({name:'ECDH', namedCurve:'P-256'}, false, ['deriveBits']);
          const bytes = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
          return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        }"""
    )
    assert api("POST", "/protected-join", {
        "id": room["id"], "rendezvous": room["rendezvous"], "publicKey": guest_key,
    })[0] >= 400
    for page, token in ((host, room["secureToken"]), (guest, guest_room["token"])):
        assert_no_private_storage(page, secret, token)
    markers = ["m7vYq3Kd8Ux4b5Rs", "N4kJs7Uv2Sq9m8Tx", "a6Px7Gt39QB1c4Nz", "J9p2C6qRuZ5k7Us8"]
    transfer(host, guest, markers[0] + " ä🔑\r\n" + markers[1] + " 漢\rEnde\n")
    transfer(guest, host, markers[2] + " 😀\r\n" + markers[3] + " §\n")
    assert_relay_privacy(room, guest_room, secret, markers, host_network + guest_network)
    print("PASS QR scan, existing consent only, bilingual mode, exact Unicode/CRLF, copy and relay privacy", flush=True)
    return host, guest, room, guest_room


def assert_notice_in_short_viewport(page, selector, width):
    page.set_viewport_size({"width": width, "height": 360})
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    page.wait_for_function("() => window.scrollY > 0")
    expect(page.locator(selector)).to_be_in_viewport(ratio=0.8)


def verify_handshake_browser_compatibility(browser):
    clock_ahead = """
      const readClock = Date.now.bind(Date);
      window.cbTestClockOffset = 90_000;
      Date.now = () => readClock() + window.cbTestClockOffset;
    """
    without_date_header = """
      const request = window.fetch.bind(window);
      window.fetch = async (input, options) => {
        const response = await request(input, options);
        if (!new URL(input, location.origin).pathname.startsWith('/api/v1/sessions')) return response;
        const headers = new Headers(response.headers);
        headers.delete('Date');
        const copy = new Response(response.body, {status: response.status, headers});
        Object.defineProperty(copy, 'url', {value: response.url});
        return copy;
      };
    """
    clock_changed = "Math.abs(Date.now() - new Date().getTime() - 90_000) < 1000"
    timeout_missing = "typeof AbortSignal.timeout === 'undefined'"
    for label, script, check, changed_host, warn_side in (
        ("host clock 90 seconds ahead", clock_ahead, clock_changed, True, "host"),
        ("guest clock 90 seconds ahead", clock_ahead, clock_changed, False, "guest"),
        ("skewed guest without HTTP Date", clock_ahead + without_date_header, clock_changed, False, None),
        ("host without AbortSignal.timeout", "delete AbortSignal.timeout", timeout_missing, True, None),
    ):
        def configure(page):
            page.add_init_script(script)

        host, room, _, _ = start(browser, configure=configure if changed_host else None)
        guest = None
        try:
            link, _ = read_qr(host, room)
            guest, joined, _, _ = join_protected(browser, link, configure if not changed_host else None)
            assert (host if changed_host else guest).evaluate(check)
            assert joined["id"] == room["id"] and joined["deadline"] == room["deadline"]
            wait_protected(host)
            wait_protected(guest)
            for page, side, width, wording in (
                (host, "host", 930, re.compile(r"Datum und (?:automatische )?Uhrzeit", re.I)),
                (guest, "guest", 390, re.compile(r"this device.*date and time", re.I)),
            ):
                warning = page.locator("#clock-warning")
                if side == warn_side:
                    expect(warning).to_contain_text(wording)
                    assert_notice_in_short_viewport(page, "#clock-warning", width)
                    expect(page.locator("#clock-warning-announcer")).to_contain_text(wording)
                else:
                    expect(warning).to_be_hidden()
            if warn_side == "guest":
                guest.evaluate("window.cbTestClockOffset = 0")
                expect(guest.locator("#clock-warning")).to_be_hidden(timeout=12_000)
            transfer(host, guest, "Protected browser compatibility\nFirst direction")
            transfer(guest, host, "Protected browser compatibility\nSecond direction")

            room_id = room["id"]
            path = "/" + room_id
            deadline = str(room["deadline"])
            for token in (room["secureToken"], joined["token"]):
                status, state = api("GET", path + "/state", token=token)
                assert status == 200 and state["state"] == "ACTIVE" and state["deadline"] == room["deadline"]
            assert redis("EXPIRETIME", "session:" + room_id) == deadline
            assert redis("HEXPIRETIME", "active:sessions", "FIELDS", "1", room_id) == deadline
            assert redis("EXISTS", "code:" + room["code"]) == "0"

            host.locator("#end").click()
            with host.expect_response(lambda response: is_api_response(response, "DELETE", path)) as deletion:
                host.locator("#confirm-end").click()
            assert deletion.value.status == 200
            for page in (host, guest):
                expect(page.locator("#entry")).to_be_visible(timeout=12_000)
            assert redis("EXISTS", "session:" + room_id) == "0"
            assert redis("HEXISTS", "active:sessions", room_id) == "0"
            print(f"PASS QR handshake, clock advisory, two-way transfer, original expiry and release ({label})", flush=True)
        finally:
            if guest:
                guest.context.close()
            host.context.close()


def verify_expired_looking_guest_clock(browser):
    host, room, _, _ = start(browser)
    guest = None
    member = "/" + room["id"]

    def configure(page):
        page.set_viewport_size({"width": 390, "height": 360})
        page.add_init_script("""const readClock = Date.now.bind(Date); Date.now = () => readClock() + 900_000;""")

    try:
        link, _ = read_qr(host, room)
        guest, joined, _, _ = join_protected(browser, link, configure)
        assert joined["deadline"] == room["deadline"]
        expect(guest.locator("#entry")).to_be_visible(timeout=12_000)
        expect(guest.locator("#status")).to_contain_text("Session expired.")
        expect(guest.locator("#clock-warning")).to_contain_text(re.compile(r"this device.*date and time", re.I))
        assert_notice_in_short_viewport(guest, "#clock-warning", 390)
        expect(guest.locator("#status")).to_be_in_viewport(ratio=0.8)
        expect(host.locator("#clock-warning")).to_be_hidden()
        print("PASS verified local clock help is visible alongside apparent expiry (guest clock 15 minutes ahead)",
              flush=True)
    finally:
        assert api("DELETE", member, token=room["secureToken"])[0] in (200, 401)
        if guest:
            guest.context.close()
        host.context.close()


def verify_quick(browser):
    host, room, _, _ = start(browser)
    original_code = host.locator("#invite").input_value()
    host.reload()
    expect(host.locator("#invite-qr")).to_be_visible()
    assert host.locator("#invite").input_value() == original_code
    guest, _, _ = browser_page(browser, "en-US")
    guest.goto(ORIGIN)
    guest.locator("#accept-terms").click()
    guest.locator("#code").fill(original_code)
    guest.locator("#join button").click()
    expect(guest.locator("#send")).to_be_enabled()
    assert_mode_notice(host, "quick", re.compile("Server.*mitlesen", re.I))
    assert_mode_notice(guest, "quick", re.compile("server.*read", re.I))
    host.locator("#draft").fill("Schnellmodus\nBeispiel")
    host.locator("#send").click()
    expect(guest.locator("#copy")).to_be_enabled()
    guest.reload()
    expect(guest.locator("#copy")).to_be_enabled()
    assert guest.locator("#received").input_value() == "Schnellmodus\nBeispiel"
    assert guest.evaluate("sessionStorage.getItem('copybridge.session') !== null")
    assert api("DELETE", "/" + room["id"], token=room["token"])[0] == 200
    host.context.close()
    guest.context.close()
    print("PASS quick mode typed join, bilingual warning and reload", flush=True)


def hold_successful_read(page, path, token):
    held = []
    page.evaluate("""path => {
      const request = window.fetch.bind(window);
      const markers = document.documentElement.dataset;
      let completed = 0;
      markers.acceptanceReads = "0";
      window.fetch = async (input, options) => {
        const response = await request(input, options);
        if (new URL(input, location.origin).pathname === path) {
          const json = response.json.bind(response);
          response.json = async () => {
            const body = await json();
            // Observe after the asynchronous poll continuation can act on this JSON.
            setTimeout(() => { markers.acceptanceReads = String(++completed); }, 0);
            return body;
          };
        }
        return response;
      };
    }""", path)

    def hold(route):
        # The API probe trusts the fixture CA independently of Chromium's SPKI switch.
        status, response = api("GET", path.removeprefix(API), token=token)
        assert route.request.method == "GET" and status == 200 and response == {"ciphertext": None}
        held.append((route, response))
        page.evaluate("document.documentElement.dataset.acceptanceReadHeld = 'yes'")

    page.route("**" + path, hold, times=1)
    expect(page.locator("html")).to_have_attribute("data-acceptance-read-held", "yes", timeout=7000)
    return held[0]


def verify_live_document_recovery(browser, protected):
    host, room, host_network, _ = start(browser)
    if protected:
        link, secret = read_qr(host, room)
        guest, guest_room, guest_network, _ = join_protected(browser, link)
        wait_protected(host)
        wait_protected(guest)
    else:
        guest, guest_network, _ = browser_page(browser, "en-US")
        guest.goto(ORIGIN)
        guest.locator("#accept-terms").click()
        guest.locator("#code").fill(host.locator("#invite").input_value())
        guest.locator("#join button").click()
        expect(host.locator("#send")).to_be_enabled()
        expect(guest.locator("#send")).to_be_enabled()

    member = "/" + room["id"]
    path = API + member
    deletions = []

    def observe_delete(request):
        if request.method == "DELETE" and urlsplit(request.url).path == path:
            deletions.append(request.method)

    for page in (host, guest):
        page.on("request", observe_delete)

    def exchange(message_number):
        for sender, recipient, marker in ((host, guest, "Grüße 🐦"), (guest, host, "応答 🌱")):
            sender.bring_to_front()
            sample = f"{marker}\nZeile {message_number}"
            sender.locator("#draft").fill(sample)
            sender.locator("#send").click()
            expect(recipient.locator("#received")).to_have_value(sample)

    exchange(1)
    for page in (host, guest):
        page.bring_to_front()
        deadline = page.locator("#deadline").inner_text()
        saved = page.evaluate("sessionStorage.getItem('copybridge.session')")
        assert_in_flight = protected and page is host
        if assert_in_flight:
            route, successful_read = hold_successful_read(page, path + "/next/2", room["secureToken"])
        page.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}))")
        expect(page.locator("#room")).to_be_visible()
        expect(page.locator("#send")).to_be_disabled()
        if assert_in_flight:
            document = page.locator("html")
            completed = int(document.get_attribute("data-acceptance-reads"))
            route.fulfill(status=200, json=successful_read, headers={"Cache-Control": "no-store"})
            expect(document).to_have_attribute("data-acceptance-reads", str(completed + 1), timeout=7000)
            expect(page.locator("#send")).to_be_disabled()
            expect(page.locator("#room")).to_be_visible()
            assert not deletions
        page.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))")
        expect(page.locator("#send")).to_be_enabled()
        expect(page.locator("#deadline")).to_have_text(deadline)
        assert page.evaluate("sessionStorage.getItem('copybridge.session')") == saved

    if protected:
        failed_reads = []
        interrupted_read = "**" + path + "/next/2"

        def drop_read(route):
            assert route.request.method == "GET"
            failed_reads.append(True)
            route.abort("internetdisconnected")

        host.bring_to_front()
        host.route(interrupted_read, drop_read)
        try:
            expect(host.locator("#status")).to_contain_text("Verbindung unterbrochen")
            expect(host.locator("#send")).to_be_disabled()
            expect(host.locator("#room")).to_be_visible()
            assert failed_reads and not deletions
            assert api("GET", member + "/state", token=room["secureToken"])[1]["state"] == "ACTIVE"
        finally:
            host.unroute(interrupted_read, drop_read)
        expect(host.locator("#status")).to_contain_text("Sitzung wieder verbunden")
        expect(host.locator("#send")).to_be_enabled()

    exchange(2)
    for network in (host_network, guest_network):
        sends = [json.loads(body) for url, _, body in network
                 if urlsplit(url).path == path + "/send" and body]
        assert [send["index"] for send in sends] == [1, 2]
        fields = {"index", "ciphertext" if protected else "text"}
        assert all(set(send) == fields for send in sends)

    if protected:
        for page, token in ((host, room["secureToken"]), (guest, guest_room["token"])):
            assert_no_private_storage(page, secret, token)
            assert page.evaluate("location.hash === ''")
        assert all(secret not in url and not urlsplit(url).fragment
                   for url, _, _ in host_network + guest_network)

    token = room["secureToken"] if protected else room["token"]
    status, state = api("GET", member + "/state", token=token)
    assert status == 200 and state["deadline"] == room["deadline"]
    assert not deletions
    host.locator("#end").click()
    with host.expect_response(lambda response: is_api_response(response, "DELETE", member)) as deletion:
        host.locator("#confirm-end").click()
    assert deletion.value.status == 200 and deletions == ["DELETE"]
    expect(guest.locator("#entry")).to_be_visible()
    host.context.close()
    guest.context.close()
    print("PASS retained-document lifecycle, two-way sequence continuity and explicit deletion (" +
          ("protected with interrupted read" if protected else "quick") + ")", flush=True)


def verify_delete_and_reload(browser):
    host, room, _, _ = start(browser)
    link, secret = read_qr(host, room)
    assert copy_value(host, "#copy-protected-link") == link

    def install_worker(page):
        page.goto(ORIGIN)
        page.evaluate("() => navigator.serviceWorker.register('/sw.js')")
        page.wait_for_function("navigator.serviceWorker.controller !== null")
        page.goto("about:blank")

    guest, _, _, _ = join_protected(browser, link, install_worker)
    wait_protected(host)
    wait_protected(guest)
    guest.wait_for_function("async () => (await caches.keys()).length > 0")
    cache_urls = guest.evaluate("""async () => (await Promise.all((await caches.keys()).map(async key =>
      (await (await caches.open(key)).keys()).map(request => request.url)
    ))).flat()""")
    assert cache_urls and all(secret not in url and not urlsplit(url).fragment and
                              urlsplit(url).path not in ("/", API) and
                              not urlsplit(url).path.startswith(API + "/") for url in cache_urls)
    guest.locator("#end").click()
    with guest.expect_response(lambda response: is_api_response(response, "DELETE", "/" + room["id"])) as deletion:
        guest.locator("#confirm-end").click()
    assert deletion.value.status == 200
    expect(host.locator("#entry")).to_be_visible()
    expect(guest.locator("#entry")).to_be_visible()
    assert redis("EXISTS", "session:" + room["id"], "code:" + room["code"]) == "0"
    host.context.close()
    guest.context.close()

    host, room, _, _ = start(browser)
    link, _ = read_qr(host, room)
    guest, guest_room, _, _ = join_protected(browser, link)
    wait_protected(host)
    wait_protected(guest)
    guest.reload()
    expect(guest.locator("#entry")).to_be_visible()
    expect(guest.locator("#status")).to_contain_text(re.compile("protected|encrypted", re.I))
    expect(host.locator("#entry")).to_be_visible(timeout=12_000)
    assert api("GET", "/" + room["id"] + "/state", token=guest_room["token"])[0] == 401
    assert redis("EXISTS", "session:" + room["id"]) == "0"
    host.context.close()
    guest.context.close()
    print("PASS invitation link copy, static-only service-worker cache, delete for everyone and protected reload",
          flush=True)


def verify_rejected_proof(browser, variant):
    host, room, _, _ = start(browser)
    link, _ = read_qr(host, room)
    host.evaluate("""({sessionPath, variant}) => {
      const request = window.fetch.bind(window);
      let hostAuth;
      window.cbAcceptance.proofReplacements = 0;
      window.fetch = async (input, options) => {
        const path = new URL(input, location.origin).pathname;
        if (path === sessionPath + '/handshake') {
          hostAuth ??= JSON.parse(options.body).auth;
        }
        const response = await request(input, options);
        if (path !== sessionPath + '/state' || !response.ok) return response;
        const state = await response.clone().json();
        if (variant === 'missing') {
          if (state.state !== 'ACTIVE') return response;
          state.peerConfirm = null;
        } else {
          if (!state.peerAuth || (variant === 'reflected' && !hostAuth)) return response;
          state.peerAuth = variant === 'reflected' ? hostAuth : '0'.repeat(64);
        }
        window.cbAcceptance.proofReplacements++;
        return new Response(JSON.stringify(state), {status: response.status, headers: response.headers});
      };
    }""", {"sessionPath": API + "/" + room["id"], "variant": variant})
    guest, _, _, _ = join_protected(browser, link)
    expect(host.locator("#entry")).to_be_visible(timeout=12_000)
    expect(guest.locator("#entry")).to_be_visible(timeout=12_000)
    if variant == "invalid":
        for page, width, wording in ((host, 930, "geschützte QR-Beitritt"), (guest, 390, "protected QR join")):
            expect(page.locator("#status")).to_contain_text(wording)
            assert_notice_in_short_viewport(page, "#status", width)
            expect(page.locator("#critical-feedback-announcer")).to_contain_text(wording)
            expect(page.locator("#clock-warning")).to_be_hidden()
    assert host.evaluate("cbAcceptance.proofReplacements > 0")
    assert redis("EXISTS", "session:" + room["id"]) == "0"
    assert not host.locator("#received").input_value() and not guest.locator("#received").input_value()
    host.context.close()
    guest.context.close()


def start_missing_proof(browser):
    host, room, _, _ = start(browser)
    link, _ = read_qr(host, room)

    def withhold(page):
        page.route("**" + API + "/" + room["id"] + "/handshake",
                   lambda route: route.fulfill(status=200, json={}))

    guest, _, _, _ = join_protected(browser, link, withhold)
    state_path = "/" + room["id"] + "/state"
    status, state = api("GET", state_path, token=room["secureToken"])
    assert status == 200 and state["state"] == "PENDING" and not state["peerAuth"]
    assert 0 < state["handshakeDeadline"] - time.time() <= 60
    assert api("POST", "/" + room["id"] + "/send",
               {"index": 1, "ciphertext": EARLY_CIPHERTEXT}, room["secureToken"])[0] == 409
    expect(host.locator("#send")).to_be_disabled()
    expect(guest.locator("#send")).to_be_disabled()
    return host, guest, room, state["handshakeDeadline"]


def wait_through(page, deadline):
    while (remaining := deadline + 1 - time.time()) > 0:
        page.wait_for_timeout(min(5, remaining) * 1000)


def verify_expired(host, guest, room, deadline):
    wait_through(host, deadline)
    expect(host.locator("#entry")).to_be_visible(timeout=12_000)
    expect(guest.locator("#entry")).to_be_visible(timeout=12_000)
    path = "/" + room["id"]
    assert api("GET", path + "/state", token=room["secureToken"])[0] == 401
    assert api("POST", path + "/handshake", {"auth": "0" * 64}, room["secureToken"])[0] == 401
    assert redis("EXISTS", "session:" + room["id"], "code:" + room["code"]) == "0"
    assert redis("HEXPIRETIME", "active:sessions", "FIELDS", "1", room["id"]) == "-2"
    assert not host.locator("#received").input_value() and not guest.locator("#received").input_value()
    host.context.close()
    guest.context.close()


def main():
    parsed = urlsplit(ORIGIN)
    assert parsed.scheme == "https" and parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--ignore-certificate-errors-spki-list=" + browser_spki()])
        host, guest, room, guest_room = verify_primary(browser)
        missing = start_missing_proof(browser)
        verify_handshake_browser_compatibility(browser)
        verify_expired_looking_guest_clock(browser)
        verify_quick(browser)
        verify_live_document_recovery(browser, protected=False)
        verify_live_document_recovery(browser, protected=True)
        verify_delete_and_reload(browser)
        for variant in ("invalid", "reflected", "missing"):
            verify_rejected_proof(browser, variant)
        verify_expired(*missing)
        print("PASS invalid, reflected, withheld and expired handshake fail closed", flush=True)
        wait_through(host, room["deadline"] - 8)
        status, active = api("GET", "/" + room["id"] + "/state", token=guest_room["token"])
        assert status == 200 and active["state"] == "ACTIVE" and active["deadline"] == room["deadline"]
        verify_expired(host, guest, room, room["deadline"])
        assert api("GET", "/" + room["id"] + "/next/1", token=guest_room["token"])[0] == 401
        print("PASS actual 600-second protected session expiry and ciphertext removal", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # A browser exception can include a URL fragment or body. Keep failures actionable
        # by reporting source locations without exception text, URLs, tokens or test data.
        frames = [frame for frame in traceback.extract_tb(error.__traceback__)
                  if Path(frame.filename).name == Path(__file__).name]
        for frame in frames:
            print(f"{Path(frame.filename).name}:{frame.lineno} in {frame.name}", file=sys.stderr)
        print(f"Protected acceptance failed ({type(error).__name__})", file=sys.stderr)
        sys.exit(1)
