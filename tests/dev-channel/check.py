"""Loopback DEV experiment. Playwright supplies signaling between two isolated contexts."""
import hashlib
import json
import os
import secrets
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

def cert_fingerprint(description):
    lines = [line for line in description["sdp"].splitlines() if line.startswith("a=fingerprint:sha-256 ")]
    assert len(lines) == 1
    return lines[0].split(" ")[1].upper()

def comparison(session, host_cert, guest_cert):
    fields = ["CopyBridge-DEV", 1, "manual", session, "host", host_cert, "guest", guest_cert]
    encoded = json.dumps(fields, separators=(",", ":")).encode("ascii")
    digest = hashlib.sha256(encoded).hexdigest().upper()
    return "-".join(digest[i:i+4] for i in range(0, 64, 4))

def scenario(browser, name, url, other_host_certificate=None):
    contexts = [browser.new_context() for _ in range(2)]
    try:
        a, b = [ctx.new_page() for ctx in contexts]
        code = "".join(secrets.choice(ALPHABET) for _ in range(8))
        sid = secrets.token_hex(16)
        accepted = False

        def reserve(value):
            nonlocal accepted
            if value != code or accepted:
                return False
            accepted = True
            return True

        b.expose_function("reserve", reserve)
        deadline = int(time.time()*1000) + (12000 if name == "expiry" else 600000)
        for page, role in [(a,"host"),(b,"guest")]:
            page.goto(url)
            page.evaluate("setup", dict(role=role, session=sid, deadline=deadline, code=code if role=="host" else None))
        b.locator("#joinCode").fill(a.locator("#code").inner_text())
        b.locator("#join").click()
        expect(b.locator("#join")).to_be_disabled()
        assert accepted
        offer = a.evaluate("offer()")
        answer = b.evaluate("answer", offer)
        a.evaluate("answer => pc.setRemoteDescription(answer)", answer)
        for p in (a,b):
            expect(p.locator("#approve")).to_be_enabled(timeout=10000)
        fingerprints = [p.locator("#fingerprint").inner_text() for p in (a,b)]
        host_cert, guest_cert = cert_fingerprint(offer), cert_fingerprint(answer)
        assert fingerprints[0] == fingerprints[1] == comparison(sid,host_cert,guest_cert)
        for p in (a,b):
            expect(p.locator("#send")).to_be_disabled()
        a.locator("#comparison").fill(fingerprints[1])
        a.locator("#approve").click()
        b.wait_for_function("remoteOK")
        for p in (a,b):
            expect(p.locator("#send")).to_be_disabled()
        if name == "denied":
            b.locator("#deny").click()
            expect(b.locator("#status")).to_have_text("Abgelehnt")
            a.wait_for_function("closed && pc.connectionState === 'closed'")
            expect(a.locator("#send")).to_be_disabled()
            return host_cert
        candidate = fingerprints[0]
        if name == "mismatch":
            assert other_host_certificate and other_host_certificate != host_cert
            # Same guest, role and session; only the independently expected host differs.
            candidate = comparison(sid, other_host_certificate, guest_cert)
        b.locator("#comparison").fill(candidate)
        b.locator("#approve").click()
        if name == "mismatch":
            expect(b.locator("#status")).to_have_text("Falsche Gegenstelle")
            a.wait_for_function("closed && pc.connectionState === 'closed'")
            expect(a.locator("#send")).to_be_disabled()
            return
        for p in (a,b):
            expect(p.locator("#send")).to_be_enabled()
        for sender, receiver, role in [(a,b,"host"),(b,a,"guest")]:
            sender.locator("#send").click()
            receiver.wait_for_function("role => ui('received').textContent === fixtures[role]",arg=role)
        if name == "expiry":
            for p in (a,b):
                expect(p.locator("#send")).to_be_disabled(timeout=15000)
                expect(p.locator("#received")).to_be_empty()
    finally:
        for ctx in contexts:
            ctx.close()

handler = partial(QuietFiles, directory=str(Path(__file__).parent))
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/peer.html"
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), args=["--allow-loopback-in-peer-connection", "--disable-features=WebRtcHideLocalIpsWithMdns"])
    previous = None
    for case in ("denied","mismatch","expiry"):
        previous = scenario(browser,case,url,previous)
        print("PASS DEV",case,flush=True)
    browser.close()
    server.shutdown()
