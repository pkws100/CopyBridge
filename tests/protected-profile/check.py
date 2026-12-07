"""Verify the Python/OpenSSL vector against the shipped Chromium WebCrypto module."""

import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

from reference import read_vector


HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "public" / "assets"
MODULES = {"/" + name: ASSETS / name for name in ("protected-crypto.js", "file-crypto.js")}


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            content_type = "text/html"
            body = b"<!doctype html><meta charset=utf-8><title>Protected profile fixture</title>"
        elif self.path in MODULES:
            content_type = "text/javascript"
            body = MODULES[self.path].read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def main():
    vector = read_vector()
    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as playwright:
                options = {"executable_path": os.environ["CHROMIUM"]} if os.environ.get("CHROMIUM") else {}
                browser = playwright.chromium.launch(**options)
                try:
                    page = browser.new_page()
                    page.goto(f"http://127.0.0.1:{server.server_port}/")
                    assert page.evaluate("isSecureContext")
                    page.evaluate((HERE / "browser.js").read_text(encoding="utf-8"), vector)
                finally:
                    browser.close()
        finally:
            server.shutdown()
            thread.join()
    print("PASS independent Python/OpenSSL and Chromium-WebCrypto protected QR text and file profile")


if __name__ == "__main__":
    main()
