import { readFile } from "node:fs/promises";

// The npm tarball omits LICENSE. Ship the upstream MIT notice with the module.
const qrCodeLicense = `/*
MIT License

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
`;

export async function loadStaticAssets() {
  const files = new Map();
  for (const [path, file, type] of [
    ["/", "index.html", "text/html"],
    ["/de/tutorial/", "tutorial/de.html", "text/html"],
    ["/en/tutorial/", "tutorial/en.html", "text/html"],
    ["/tutorial/demo.mp4", "tutorial/demo.mp4", "video/mp4"],
    ["/tutorial/demo-en.mp4", "tutorial/demo-en.mp4", "video/mp4"],
    ["/tutorial/poster.webp", "tutorial/poster.webp", "image/webp"],
    ["/tutorial/poster-en.webp", "tutorial/poster-en.webp", "image/webp"],
    ["/tutorial/captions-de.vtt", "tutorial/captions-de.vtt", "text/vtt"],
    ["/tutorial/captions-en.vtt", "tutorial/captions-en.vtt", "text/vtt"],
    ["/de/nutzungsbedingungen/", "legal/terms-de.html", "text/html"],
    ["/en/terms/", "legal/terms-en.html", "text/html"],
    ["/de/datenschutz/", "legal/privacy-de.html", "text/html"],
    ["/en/privacy/", "legal/privacy-en.html", "text/html"],
    ["/app.js", "app.js", "text/javascript"],
    ["/style.css", "style.css", "text/css"],
    ["/manifest.webmanifest", "manifest.webmanifest", "application/manifest+json"],
    ["/sw.js", "sw.js", "text/javascript"],
    ["/favicon.svg", "favicon.svg", "image/svg+xml"],
    ["/apple-touch-icon.png", "apple-touch-icon.png", "image/png"],
    ["/assets/api.js", "assets/api.js", "text/javascript"],
    ["/assets/dark.css", "assets/dark.css", "text/css"],
    ["/assets/i18n.js", "assets/i18n.js", "text/javascript"],
    ["/assets/invite.js", "assets/invite.js", "text/javascript"],
    ["/assets/protected-crypto.js", "assets/protected-crypto.js", "text/javascript"],
    ["/assets/protected-room.js", "assets/protected-room.js", "text/javascript"],
    ["/assets/protected-text.js", "assets/protected-text.js", "text/javascript"],
    ["/assets/pwa.js", "assets/pwa.js", "text/javascript"],
    ["/assets/theme.js", "assets/theme.js", "text/javascript"],
    ["/assets/view.js", "assets/view.js", "text/javascript"],
    ["/assets/icons/icon-192.png", "assets/icons/icon-192.png", "image/png"],
    ["/assets/icons/icon-512.png", "assets/icons/icon-512.png", "image/png"],
    ["/assets/icons/icon-maskable-512.png", "assets/icons/icon-maskable-512.png", "image/png"],
  ]) {
    const bytes = await readFile(new URL("../../public/" + file, import.meta.url));
    files.set(path, [type, bytes]);
  }
  const qrCode = await readFile(new URL("../../node_modules/qrcode-generator/dist/qrcode.mjs", import.meta.url));
  files.set("/assets/qrcode.mjs", ["text/javascript", Buffer.concat([Buffer.from(qrCodeLicense), qrCode])]);
  return files;
}
