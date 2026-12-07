const cachePrefix = "copybridge-static-";
const cacheName = cachePrefix + "v16";
const staticTypes = new Map([
  ["/app.js", "text/javascript"],
  ["/app.js?v=16", "text/javascript"],
  ["/style.css", "text/css"],
  ["/style.css?v=16", "text/css"],
  ["/assets/api.js", "text/javascript"],
  ["/assets/api.js?v=14", "text/javascript"],
  ["/assets/dark.css", "text/css"],
  ["/assets/dark.css?v=13", "text/css"],
  ["/assets/i18n.js", "text/javascript"],
  ["/assets/file-api.js?v=16", "text/javascript"],
  ["/assets/file-crypto.js?v=16", "text/javascript"],
  ["/assets/file-transfer.js?v=16", "text/javascript"],
  ["/assets/file-view.js?v=16", "text/javascript"],
  ["/assets/i18n.js?v=16", "text/javascript"],
  ["/assets/invite.js", "text/javascript"],
  ["/assets/invite.js?v=12", "text/javascript"],
  ["/assets/protected-crypto.js?v=16", "text/javascript"],
  ["/assets/protected-room.js?v=16", "text/javascript"],
  ["/assets/protected-text.js?v=7", "text/javascript"],
  ["/assets/pwa.js", "text/javascript"],
  ["/assets/qr-scanner.js?v=16", "text/javascript"],
  ["/assets/qr-reader/0.7.2/decode.js", "text/javascript"],
  ["/assets/qr-reader/0.7.2/index.js", "text/javascript"],
  ["/assets/qrcode.mjs", "text/javascript"],
  ["/assets/theme.js", "text/javascript"],
  ["/assets/translations.js?v=16", "text/javascript"],
  ["/assets/view.js", "text/javascript"],
  ["/assets/view.js?v=16", "text/javascript"],
  ["/favicon.svg", "image/svg+xml"],
  ["/apple-touch-icon.png", "image/png"],
  ["/assets/icons/icon-192.png", "image/png"],
  ["/assets/icons/icon-512.png", "image/png"],
  ["/assets/icons/icon-maskable-512.png", "image/png"],
]);

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

async function loadAsset(request, url, type) {
  let response;
  try {
    response = await fetch(request, { cache: "no-cache" });
  } catch (error) {
    const cached = await caches.match(url.href, { cacheName });
    if (cached) return cached;
    throw error;
  }

  const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim();
  if (response.status === 200 && !response.redirected && contentType === type) {
    try {
      const cache = await caches.open(cacheName);
      // Store only the public URL and static response, never the incoming request.
      await cache.put(url.href, response.clone());
    } catch {
      // Continue serving fresh assets when Cache Storage is unavailable.
    }
  }
  return response;
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.mode === "navigate" || request.destination === "document" ||
      request.headers.has("authorization") || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.hash) return;
  const type = staticTypes.get(url.pathname + url.search);
  if (type) event.respondWith(loadAsset(request, url, type));
});
