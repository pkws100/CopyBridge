"""Exercise file transfer in Chromium against the disposable HTTPS Compose stack."""

import hashlib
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


def new_page(browser, *, mobile=False, locale="de-DE"):
    viewport = {"width": 375, "height": 780} if mobile else {"width": 1120, "height": 840}
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, locale=locale)
    context.add_init_script(OBSERVER)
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


def assert_private_file_url(url):
    try:
        with urlopen(url, context=TLS, timeout=5) as response:
            raise AssertionError(f"File download unexpectedly returned HTTP {response.status} without credentials")
    except HTTPError as error:
        assert error.code == 401


def test_transfer(browser, protected):
    host, host_requests, host_errors = new_page(browser)
    guest, guest_requests, guest_errors = new_page(browser, locale="en-US", mobile=True)
    try:
        host.goto(ORIGIN)
        assert host.evaluate("isSecureContext")
        expect(host.locator("#room")).to_be_hidden()
        host.locator("#create").click()
        expect(host.locator("#terms-dialog")).to_be_visible()
        expect(host.locator("#room")).to_be_hidden()
        with host.expect_response(lambda response: is_api_response(response, "POST", "")) as creation:
            host.locator("#confirm-terms").click()
        assert creation.value.status == 201
        room = creation.value.json()
        room_id = room["id"]
        assert not host.locator("#file-picker").is_visible() or not host.locator("#file-picker").is_enabled()

        link = read_qr(host, room)[0] if protected else ORIGIN
        guest.goto(link, wait_until="domcontentloaded")
        expect(guest.locator("#terms-banner")).to_be_visible()
        expect(guest.locator("#room")).to_be_hidden()
        assert not guest_requests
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
        assert joined["id"] == room_id and joined["deadline"] == room["deadline"]

        if protected:
            wait_protected(host)
            wait_protected(guest)
            assert guest.evaluate("location.hash === ''")
        for page in (host, guest):
            expect(page.locator("#file-picker")).to_be_enabled(timeout=WAIT)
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

        guest.locator("#end").click()
        with guest.expect_response(lambda response: is_api_response(response, "DELETE", f"/{room_id}")) as ending:
            guest.locator("#confirm-end").click()
        assert ending.value.status == 200
        for page in (host, guest):
            expect(page.locator("#entry")).to_be_visible(timeout=WAIT)
            expect(page.locator("#file-transfer")).to_be_hidden()
            expect(page.locator("#file-received-list li")).to_have_count(0)
            expect(page.locator("#file-outgoing-name")).to_have_text("")
            assert page.evaluate("fileAcceptance.urlCreates.every(url => fileAcceptance.urlReleases.includes(url))")
        assert not host_errors and not guest_errors
        print(f"PASS {mode}: consent, desktop/mobile browser layout, PNG and binary both ways, local save, deadline and end", flush=True)
    finally:
        host.context.close()
        guest.context.close()


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(args=["--ignore-certificate-errors-spki-list=" + browser_spki()])
        try:
            test_transfer(browser, protected=False)
            test_transfer(browser, protected=True)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
