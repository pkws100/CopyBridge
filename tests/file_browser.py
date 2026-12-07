"""Exercise file transfer in Chromium against the disposable HTTPS Compose stack."""

import hashlib
import os
import re
import struct
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import urlopen
import zlib

from playwright.sync_api import expect, sync_playwright

from protected_acceptance import API, ORIGIN, TLS, api, browser_spki, is_api_response, read_qr, wait_protected


WAIT = 15_000
FILE_PATH = re.compile(r"/api/v1/sessions/[0-9a-f]{32}/files(?:/[0-9a-f]{32}|/capability)?")
SHARE_TARGET = "/share-target/"
OBSERVER = """
  window.fileAcceptance = { copies: [], urlCreates: [], urlReleases: [] };
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = blob => {
    const url = create(blob);
    fileAcceptance.urlCreates.push(url);
    return url;
  };
  URL.revokeObjectURL = url => {
    revoke(url);
    fileAcceptance.urlReleases.push(url);
  };
  if (typeof ClipboardItem === 'function' && navigator.clipboard) {
    navigator.clipboard.write = async ([item]) => {
      const png = await item.getType('image/png');
      fileAcceptance.copies.push(Array.from(new Uint8Array(await png.arrayBuffer())));
    };
  }
"""


def new_page(browser, *, mobile=False, locale="de-DE", device=None, ignore_https_errors=False, share_fixture=False,
             workerless=False):
    viewport = {"width": 375, "height": 780} if mobile else {"width": 1120, "height": 840}
    settings = device or {"viewport": viewport, "is_mobile": mobile, "has_touch": mobile}
    # The test constructs the native multipart navigation in a DOM where form-action is disabled.
    context = browser.new_context(**settings, locale=locale, ignore_https_errors=ignore_https_errors,
                                  bypass_csp=share_fixture, service_workers="block" if workerless else "allow")
    context.add_init_script(OBSERVER)
    if share_fixture:
        context.add_init_script("""Object.defineProperty(navigator, 'standalone', {
          value: !new URL(location.href).searchParams.has('test-ordinary-browser'),
        });""")
    page = context.new_page()
    files = []
    errors = []

    def observe(request):
        parsed = urlsplit(request.url)
        if FILE_PATH.fullmatch(parsed.path):
            assert not parsed.query and not parsed.fragment
            files.append((request.method, request.url, request.post_data_buffer or b""))

    page.on("request", observe)
    page.on("pageerror", lambda error: errors.append(str(error)))
    return page, files, errors


def png_with_marker(marker):
    def chunk(tag, data):
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data))

    header = struct.pack("!IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"tEXt", b"Comment\x00" + marker)
            + chunk(b"IDAT", zlib.compress(b"\x00\x11\x77\xcc")) + chunk(b"IEND", b""))


def pdf_with_marker(marker):
    pdf = bytearray(b"%PDF-1.4\n% " + marker + b"\n")
    objects = (
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>",
    )
    offsets = []
    for index, value in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf.extend(f"{index} 0 obj\n".encode() + value + b"\nendobj\n")
    xref = len(pdf)
    pdf.extend(b"xref\n0 4\n0000000000 65535 f \n")
    for offset in offsets:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(f"trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(pdf)


def choose_file(page, button, name, mime_type, contents):
    with page.expect_file_chooser() as picker:
        page.locator(button).click()
    picker.value.set_files({"name": name, "mimeType": mime_type, "buffer": contents})


def paste_image(page, name, contents):
    page.locator("#file-paste").evaluate("""(input, {name, bytes}) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([new Uint8Array(bytes)], name, {type: 'image/png'}));
      input.focus();
      input.dispatchEvent(new ClipboardEvent('paste', {bubbles: true, cancelable: true, clipboardData}));
    }""", {"name": name, "bytes": list(contents)})


def send_selected(page, name, room_id):
    expect(page.locator("#file-outgoing-name")).to_have_text(name)
    with page.expect_response(lambda response: response.request.method == "PUT" and
                              urlsplit(response.url).path.startswith(f"{API}/{room_id}/files/")) as upload:
        page.locator("#file-send").click()
    assert upload.value.status == 201
    return upload.value.url


def received_card(page, name):
    card = page.locator("#file-received-list li").filter(has_text=name)
    expect(card).to_have_count(1, timeout=WAIT)
    expect(card.locator("[data-file-name]")).to_have_text(name)
    expect(card.locator("a")).to_have_count(0)
    return card


def save_and_check(page, name, contents):
    with page.expect_download() as downloading:
        received_card(page, name).locator("[data-file-action=save]").click()
    download = downloading.value
    assert download.url.startswith("blob:") and download.suggested_filename == name
    assert hashlib.sha256(Path(download.path()).read_bytes()).digest() == hashlib.sha256(contents).digest()


def open_image_preview(page, name):
    opener = received_card(page, name).locator("[data-file-action=preview]")
    opener.tap()
    dialog = page.locator("#file-preview")
    expect(dialog).to_be_visible()
    expect(page.locator("#close-file-preview")).to_be_focused()
    page.wait_for_function("""() => {
      const canvas = document.querySelector('#file-preview-image');
      if (canvas.width !== 1 || canvas.height !== 1) return false;
      const rgba = canvas.getContext('2d').getImageData(0, 0, 1, 1).data;
      return [...rgba].join(',') === '17,119,204,255';
    }""", timeout=WAIT)
    return opener, dialog


def check_image_preview(page, name):
    draft = "Unsent draft stays in this protected room."
    page.locator("#draft").fill(draft)
    page.evaluate("window.fileAcceptance.document = document")
    location = page.url
    open_pages = list(page.context.pages)
    downloads = []
    page.on("download", lambda download: downloads.append(download))
    opener, dialog = open_image_preview(page, name)
    assert page.url == location and page.context.pages == open_pages and not downloads
    assert page.evaluate("fileAcceptance.document === document")
    expect(page.locator("#session-mode")).to_have_attribute("data-mode", "protected")
    expect(page.locator("#draft")).to_have_value(draft)
    page.locator("#close-file-preview").tap()
    expect(dialog).to_be_hidden()
    expect(opener).to_be_focused()


def assert_private_file_url(url):
    try:
        with urlopen(url, context=TLS, timeout=5) as response:
            raise AssertionError(f"File download unexpectedly returned HTTP {response.status} without credentials")
    except HTTPError as error:
        assert error.code == 401


def start_file_room(host, *, navigate=True):
    if navigate:
        host.goto(ORIGIN)
    assert host.evaluate("isSecureContext")
    expect(host.locator("#room")).to_be_hidden()
    host.locator("#create").click()
    expect(host.locator("#terms-dialog")).to_be_visible()
    expect(host.locator("#room")).to_be_hidden()
    with host.expect_response(lambda response: is_api_response(response, "POST", "")) as creation:
        host.locator("#confirm-terms").click()
    assert creation.value.status == 201
    assert not host.locator("#file-picker").is_visible() or not host.locator("#file-picker").is_enabled()
    return creation.value.json()


def join_file_room(host, guest, room, protected, *, before_accept=None):
    guest.goto(read_qr(host, room)[0] if protected else ORIGIN, wait_until="domcontentloaded")
    expect(guest.locator("#terms-banner")).to_be_visible()
    expect(guest.locator("#room")).to_be_hidden()
    if before_accept:
        before_accept()
    route = "/protected-join" if protected else "/join"
    if not protected:
        guest.locator("#code").fill(host.locator("#invite").input_value())
        guest.locator("#join-with-code").click()
        expect(guest.locator("#terms-dialog")).to_be_visible()
        expect(guest.locator("#room")).to_be_hidden()
    with guest.expect_response(lambda response: is_api_response(response, "POST", route)) as joining:
        guest.locator("#accept-terms" if protected else "#confirm-terms").click()
    assert joining.value.status == 200
    joined = joining.value.json()
    assert joined["id"] == room["id"] and joined["deadline"] == room["deadline"]
    if protected:
        wait_protected(host)
        wait_protected(guest)
        assert guest.evaluate("location.hash === ''")
    for page in (host, guest):
        expect(page.locator("#file-picker")).to_be_enabled(timeout=WAIT)
    return joined


def end_file_room(page, room_id):
    page.locator("#end").click()
    with page.expect_response(lambda response: is_api_response(response, "DELETE", f"/{room_id}")) as ending:
        page.locator("#confirm-end").click()
    assert ending.value.status == 200


def test_transfer(browser, protected, *, device=None, ignore_https_errors=False):
    host, host_requests, host_errors = new_page(browser, ignore_https_errors=ignore_https_errors)
    guest, guest_requests, guest_errors = new_page(browser, locale="en-US", mobile=True, device=device,
                                                   ignore_https_errors=ignore_https_errors)
    try:
        room = start_file_room(host)
        room_id = room["id"]
        def verify_no_files_before_consent():
            assert not guest_requests

        joined = join_file_room(host, guest, room, protected, before_accept=verify_no_files_before_consent)
        for page in (host, guest):
            expect(page.locator("#file-limit")).to_contain_text("5 MB")
            expect(page.locator("dialog[open]")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(guest.locator("#file-mode")).to_contain_text("end-to-end" if protected else "server can read")
        original_deadline = {page: page.locator("#deadline").inner_text() for page in (host, guest)}
        mode = "protected" if protected else "quick"
        marker = f"copybridge-{mode}-fixture-91a7".encode()
        png_name = f"{mode}-fixture-91a7.png"
        bin_name = f"{mode}-fixture-91a7.bin"
        png = png_with_marker(marker)
        binary = bytes(range(256)) * 4 + marker

        if protected:
            paste_image(host, png_name, png)
        else:
            choose_file(host, "#photo-picker", png_name, "image/png", png)
        png_url = send_selected(host, png_name, room_id)
        save_and_check(guest, png_name, png)
        assert_private_file_url(png_url)
        if protected:
            check_image_preview(guest, png_name)
            expect(guest.locator("#deadline")).to_have_text(original_deadline[guest])
        copy = received_card(guest, png_name).locator("[data-file-action=copy]")
        if guest.evaluate("typeof ClipboardItem === 'function' && ClipboardItem.supports?.('image/png') !== false"):
            expect(copy).to_be_visible()
            copy.click()
            expect(guest.locator("#file-status")).to_have_text("PNG copied.")
            assert guest.evaluate("fileAcceptance.copies.length") == 1
            assert bytes(guest.evaluate("fileAcceptance.copies[0]")) == png

        choose_file(guest, "#file-picker", bin_name, "application/octet-stream", binary)
        bin_url = send_selected(guest, bin_name, room_id)
        save_and_check(host, bin_name, binary)
        expect(received_card(host, bin_name).locator("[data-file-action=copy]")).to_be_hidden()
        expect(received_card(host, bin_name).locator("[data-file-action=preview]")).to_be_hidden()
        assert_private_file_url(bin_url)

        # A quick session restores the receipt in the same tab without extending its deadline.
        if not protected:
            guest.reload()
            expect(guest.locator("#room")).to_be_visible(timeout=WAIT)
            expect(guest.locator("#terms-banner")).to_be_hidden()
            save_and_check(guest, png_name, png)
        for page, token in ((host, room["secureToken"] if protected else room["token"]), (guest, joined["token"])):
            expect(page.locator("#deadline")).to_have_text(original_deadline[page])
            status, state = api("GET", f"/{room_id}/state", token=token)
            assert status == 200 and state["deadline"] == room["deadline"]
            storage = page.evaluate("JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), history.state])")
            assert png_name not in storage and bin_name not in storage
        uploads = [body for method, _, body in host_requests + guest_requests if method == "PUT"]
        assert len(uploads) == 2 and all(uploads)
        expect_plaintext = not protected
        assert all((marker in wire) == expect_plaintext for wire in uploads)
        assert all((name.encode() in wire) == expect_plaintext for name, wire in zip([png_name, bin_name], uploads))

        if protected:
            open_image_preview(guest, png_name)
        end_file_room(host if protected else guest, room_id)
        for page in (host, guest):
            expect(page.locator("#entry")).to_be_visible(timeout=WAIT)
            expect(page.locator("#file-transfer")).to_be_hidden()
            expect(page.locator("#file-received-list li")).to_have_count(0)
            expect(page.locator("#file-outgoing-name")).to_have_text("")
            assert page.evaluate("fileAcceptance.urlCreates.every(url => fileAcceptance.urlReleases.includes(url))")
        if protected:
            expect(guest.locator("#file-preview")).to_be_hidden()
            assert guest.locator("#file-preview-image").evaluate("canvas => canvas.width === 0 && canvas.height === 0")
            print("PASS iPhone profile: protected PNG preview stays in room, preserves draft and focus, clears on peer end",
                  flush=True)
        assert not host_errors and not guest_errors
        print(f"PASS {mode}: consent, desktop/mobile browser layout, PNG and binary both ways, local save, deadline and end", flush=True)
    finally:
        host.context.close()
        guest.context.close()


def prepare_system_share(page, name, contents, mime_type):
    page.evaluate("""({action, attachFile}) => {
      const form = Object.assign(document.createElement('form'), {
        id: 'test-android-share', method: 'post', enctype: 'multipart/form-data', action,
      });
      if (attachFile) form.append(Object.assign(document.createElement('input'), {type: 'file', name: 'file'}));
      const caption = Object.assign(document.createElement('input'), {
        type: 'hidden', name: 'caption', value: 'Android share caption stays outside the draft',
      });
      form.append(caption);
      document.body.append(form);
    }""", {"action": SHARE_TARGET, "attachFile": name is not None})
    form = page.locator("#test-android-share")
    if name is not None:
        form.locator("input[type=file]").set_input_files({"name": name, "mimeType": mime_type, "buffer": contents})
    return form


def share_from_system(page, name, contents, *, mime_type="image/png", controlled=True):
    form = prepare_system_share(page, name, contents, mime_type)
    url = ORIGIN + SHARE_TARGET
    with page.expect_response(lambda response: response.url == url and response.request.method == "POST") as submitted:
        form.evaluate("form => form.requestSubmit()")
    try:
        response = submitted.value
        assert response.from_service_worker == controlled and response.status == 204
        assert response.request.is_navigation_request()
        assert response.request.headers.get("content-type", "").startswith("multipart/form-data; boundary=")
        if not controlled:
            # The app replies with a CSP. The loopback Nginx fallback short-circuits before the app.
            assert response.header_value("content-security-policy") is None
    finally:
        form.evaluate("form => form.remove()")


def claim_shared_file(page, name):
    selected = page.locator("#file-outgoing-name").filter(has_text=name)
    claim = page.locator("#shared-file-import:visible:enabled")
    expect(selected.or_(claim).first).to_be_visible(timeout=WAIT)
    if not selected.is_visible() and claim.is_visible():
        claim.tap()
    expect(selected).to_be_visible(timeout=WAIT)


def record_share_posts(context):
    posts = []
    context.on("request", lambda request: posts.append(request.is_navigation_request())
               if request.method == "POST" and urlsplit(request.url).path == SHARE_TARGET else None)
    return posts


def reserve_or_upload(request):
    method, url, _ = request
    return method == "PUT" or method == "POST" and urlsplit(url).path.endswith("/files")


def test_android_share(browser, device):
    host, _, host_errors = new_page(browser)
    guest, guest_requests, guest_errors = new_page(browser, locale="en-US", device=device, share_fixture=True)
    guest_context = guest.context
    intercepted_posts = record_share_posts(guest_context)
    revoked = []
    guest_context.on("request", lambda request: revoked.append(request.url)
                     if request.method == "DELETE" and urlsplit(request.url).path.startswith(API) else None)
    first = "android-shared-from-current.pdf"
    second = "android-shared-from-new-app-window.pdf"
    first_pdf = pdf_with_marker(b"android-warm-same-document")
    second_pdf = pdf_with_marker(b"android-warm-new-app-window")
    try:
        room = start_file_room(host)
        joined = join_file_room(host, guest, room, True)
        guest.wait_for_function("() => Boolean(navigator.serviceWorker.controller)", timeout=WAIT)
        expect(guest.locator("#file-outgoing")).to_be_hidden()
        deadline = guest.locator("#deadline").inner_text()
        draft = "Draft before opening the Android share target."
        guest.locator("#draft").fill(draft)
        guest.evaluate("window.fileAcceptance.document = document")
        share_from_system(guest, first, first_pdf, mime_type="application/pdf")
        claim_shared_file(guest, first)
        expect(guest.locator("#file-send")).to_be_enabled()
        expect(host.locator("#file-received-list li")).to_have_count(0)
        # Model the phone opening a fresh CopyBridge app window, not a second participating room.
        source = guest_context.new_page()
        try:
            source.goto(ORIGIN + "/en/")
            source.wait_for_function("() => Boolean(navigator.serviceWorker.controller)", timeout=WAIT)
            source.evaluate("window.fileAcceptance.document = document")
            share_from_system(source, second, second_pdf, mime_type="application/pdf")
            expect(guest.locator("#shared-file-notice")).to_be_visible(timeout=WAIT)
            expect(source.locator("#shared-file-notice")).to_contain_text("window that is already connected")
            expect(source.locator("#room")).to_be_hidden()
            expect(source.locator("#shared-file-import")).to_be_hidden()
            expect(source.locator("#terms-banner")).to_be_visible()
            assert source.evaluate("fileAcceptance.document === document")
        finally:
            source.close()
        expect(guest.locator("#file-outgoing-name")).to_have_text(first)
        guest.locator("#file-remove").tap()
        claim_shared_file(guest, second)
        share_from_system(guest, "too-large.png", bytes(5_000_001))
        expect(guest.locator("#shared-file-notice")).to_contain_text("The shared file exceeds 5 MB")
        expect(guest.locator("#file-outgoing-name")).to_have_text(second)
        share_from_system(guest, None, None)
        expect(guest.locator("#shared-file-notice")).to_contain_text(re.compile(r"no file|without a file", re.I))
        expect(guest.locator("#file-outgoing-name")).to_have_text(second)

        expect(guest.locator("#deadline")).to_have_text(deadline)
        expect(guest.locator("#session-mode")).to_have_attribute("data-mode", "protected")
        expect(guest.locator("#draft")).to_have_value(draft)
        expect(guest.locator("#terms-banner")).to_be_hidden()
        expect(guest.locator("#terms-dialog")).to_be_hidden()
        expect(host.locator("#file-received-list li")).to_have_count(0)
        assert guest.evaluate("fileAcceptance.document === document")
        # Chromium's context observer sees network requests initiated by workers as well as page requests.
        assert intercepted_posts == [True] * 4
        assert not revoked and not any(map(reserve_or_upload, guest_requests))
        status, state = api("GET", f"/{room['id']}/state", token=joined["token"])
        assert status == 200 and state["deadline"] == room["deadline"]
        send_selected(guest, second, room["id"])
        save_and_check(host, second, second_pdf)
        end_file_room(guest, room["id"])
        for page in (host, guest):
            expect(page.locator("#entry")).to_be_visible(timeout=WAIT)
            expect(page.locator("#file-outgoing")).to_be_hidden()
        assert not host_errors and not guest_errors
        print("PASS Android profile: multipart share stays in service worker, requires consent, preserves room and draft,"
              " and waits for explicit Send", flush=True)
    finally:
        host.context.close()
        guest_context.close()


def test_android_cold_share(browser, device):
    seed, _, _ = new_page(browser, locale="en-US", device=device, share_fixture=True)
    other, _, other_errors = new_page(browser)
    context = seed.context
    name = "android-shared-before-pairing.pdf"
    pdf = pdf_with_marker(b"android-cold-share-before-pairing")
    try:
        seed.goto(ORIGIN + "/en/")
        seed.wait_for_function("() => Boolean(navigator.serviceWorker.controller)", timeout=WAIT)
        manifest = seed.evaluate("async () => (await (await fetch('/manifest.webmanifest')).json()).share_target")
        assert manifest["action"] == SHARE_TARGET and manifest["method"].upper() == "POST"
        assert manifest["enctype"] == "multipart/form-data"
        assert manifest["params"]["files"] == [{"name": "file", "accept": ["*/*"]}]
        seed.close()

        # A regular Chrome tab left open after installation must not claim the cold-start share.
        ordinary = context.new_page()
        ordinary.goto(ORIGIN + "/en/?test-ordinary-browser")
        ordinary.wait_for_function("() => Boolean(navigator.serviceWorker.controller)", timeout=WAIT)
        assert ordinary.evaluate("navigator.standalone === false")
        ordinary.locator("#code").fill("ABCD EFGH")
        ordinary.evaluate("window.fileAcceptance.document = document")
        fixture_url = ORIGIN + "/__test-cold-share-source__/"
        source = context.new_page()
        source.route(fixture_url, lambda route: route.fulfill(content_type="text/html", body="<!doctype html>"))
        source.goto(fixture_url)
        source.wait_for_function("() => Boolean(navigator.serviceWorker.controller)", timeout=WAIT)
        cdp = context.new_cdp_session(source)
        redirects = []

        def observe_redirect(event):
            redirect = event.get("redirectResponse")
            if redirect and urlsplit(redirect["url"]).path == SHARE_TARGET:
                redirects.append((int(redirect["status"]), redirect.get("fromServiceWorker")))

        cdp.on("Network.requestWillBeSent", observe_redirect)
        cdp.send("Network.enable")
        cdp.send("ServiceWorker.enable")
        cdp.send("ServiceWorker.stopAllWorkers")

        errors, api_requests = [], []
        source.on("pageerror", lambda error: errors.append(str(error)))
        source.on("request", lambda request: api_requests.append((request.method, urlsplit(request.url).path))
                  if urlsplit(request.url).path.startswith(API) else None)
        posts = record_share_posts(context)
        form = prepare_system_share(source, name, pdf, "application/pdf")
        # Chromium may hide the worker's synthetic 303 in Playwright. Check the redirect's actual GET.
        with source.expect_response(lambda response: response.request.method == "GET" and
                                    urlsplit(response.url).query == "shared-file=ready") as landing:
            form.evaluate("form => { setTimeout(() => form.requestSubmit(), 0); }")
        assert landing.value.status == 200 and urlsplit(landing.value.url).path == "/"
        assert redirects == [(303, True)]
        expect(source.locator("#terms-banner")).to_be_visible(timeout=WAIT)
        expect(source.locator("#room")).to_be_hidden()
        expect(source.locator("#file-outgoing")).to_be_hidden()
        notice = source.locator("#shared-file-notice")
        claim = source.locator("#shared-file-import:visible:enabled")
        expect(notice.filter(has_text=name).or_(claim).first).to_be_visible(timeout=WAIT)
        if claim.is_visible():
            claim.tap()
        expect(notice).to_contain_text(name)
        assert source.evaluate("location.search === '' && location.hash === ''")
        assert not api_requests and all(posts)
        assert ordinary.evaluate("fileAcceptance.document === document")
        expect(ordinary.locator("#code")).to_have_value("ABCD EFGH")
        expect(ordinary.locator("#shared-file-notice")).to_be_hidden()

        # The landing document owns the pending file now. Restarting its worker must not lose the draft.
        source.evaluate("window.fileAcceptance.document = document")
        cdp.send("ServiceWorker.stopAllWorkers")
        expect(notice).to_contain_text(name)
        room = start_file_room(source, navigate=False)
        join_file_room(source, other, room, True)
        claim_shared_file(source, name)
        assert source.evaluate("fileAcceptance.document === document")
        expect(other.locator("#file-received-list li")).to_have_count(0)
        assert not any(method == "PUT" or method == "POST" and path.endswith("/files")
                       for method, path in api_requests)
        send_selected(source, name, room["id"])
        save_and_check(other, name, pdf)
        end_file_room(source, room["id"])
        expect(other.locator("#room")).to_be_hidden(timeout=WAIT)
        assert not errors and not other_errors
        print("PASS Android cold share: worker opens app; a PDF survives until consent and a new protected pairing,"
              " then transfers only after Send", flush=True)
    finally:
        context.close()
        other.context.close()


def test_share_without_worker(browser, device):
    page, _, errors = new_page(browser, locale="en-US", device=device, share_fixture=True, workerless=True)
    try:
        page.goto(ORIGIN + "/en/")
        assert page.evaluate("!navigator.serviceWorker.controller")
        page.evaluate("window.fileAcceptance.document = document")
        page.locator("#code").fill("ABCD EFGH")
        share_from_system(page, "no-worker.png", bytes(5_000_000), controlled=False)
        assert page.evaluate("fileAcceptance.document === document")
        expect(page.locator("#code")).to_have_value("ABCD EFGH")
        expect(page.locator("#terms-banner")).to_be_visible()
        expect(page.locator("#file-outgoing")).to_be_hidden()
        assert not errors
        print("PASS no-worker share: Nginx handles the navigation without forwarding to the app or replacing the page", flush=True)
    finally:
        page.context.close()


def main():
    # Playwright 1.56 requires this switch to emit a worker's outbound HTTP requests at the browser context.
    os.environ["PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS"] = "1"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--ignore-certificate-errors-spki-list=" + browser_spki()])
        try:
            test_transfer(browser, protected=False)
            test_transfer(browser, protected=True, device=playwright.devices["iPhone 13"])
            test_android_share(browser, device=playwright.devices["Pixel 7"])
            test_android_cold_share(browser, device=playwright.devices["Pixel 7"])
            test_share_without_worker(browser, device=playwright.devices["Pixel 7"])
        finally:
            browser.close()


if __name__ == "__main__":
    main()
