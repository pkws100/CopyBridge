const cachePrefix = "copybridge-static-";
const cacheName = cachePrefix + "v17";
const staticTypes = new Map([
  ["/app.js", "text/javascript"],
  ["/app.js?v=17", "text/javascript"],
  ["/style.css", "text/css"],
  ["/style.css?v=17", "text/css"],
  ["/assets/api.js", "text/javascript"],
  ["/assets/api.js?v=14", "text/javascript"],
  ["/assets/dark.css", "text/css"],
  ["/assets/dark.css?v=13", "text/css"],
  ["/assets/i18n.js", "text/javascript"],
  ["/assets/file-api.js?v=16", "text/javascript"],
  ["/assets/file-crypto.js?v=16", "text/javascript"],
  ["/assets/file-transfer.js?v=17", "text/javascript"],
  ["/assets/file-view.js?v=17", "text/javascript"],
  ["/assets/i18n.js?v=17", "text/javascript"],
  ["/assets/invite.js", "text/javascript"],
  ["/assets/invite.js?v=12", "text/javascript"],
  ["/assets/protected-crypto.js?v=16", "text/javascript"],
  ["/assets/protected-room.js?v=16", "text/javascript"],
  ["/assets/protected-text.js?v=7", "text/javascript"],
  ["/assets/pwa.js?v=17", "text/javascript"],
  ["/assets/qr-scanner.js?v=17", "text/javascript"],
  ["/assets/qr-reader/0.7.2/decode.js", "text/javascript"],
  ["/assets/qr-reader/0.7.2/index.js", "text/javascript"],
  ["/assets/qrcode.mjs", "text/javascript"],
  ["/assets/share-target.js?v=17", "text/javascript"],
  ["/assets/theme.js", "text/javascript"],
  ["/assets/translations.js?v=17", "text/javascript"],
  ["/assets/view.js", "text/javascript"],
  ["/assets/view.js?v=17", "text/javascript"],
  ["/favicon.svg", "image/svg+xml"],
  ["/apple-touch-icon.png", "image/png"],
  ["/assets/icons/icon-192.png", "image/png"],
  ["/assets/icons/icon-512.png", "image/png"],
  ["/assets/icons/icon-maskable-512.png", "image/png"],
]);

const appPaths = new Set(["/", "/de/", "/en/"]);
const sharePath = "/share-target/";
const maxShareFileBytes = 5_000_000;
const maxShareBodyBytes = maxShareFileBytes + 65_536;
const shareLifetime = 45_000;
let shareReading = false;
let shareOffer;

function isAppWindow(client) {
  if (client?.type !== "window" || client.frameType !== "top-level") return false;
  const url = new URL(client.url);
  return url.origin === self.location.origin && appPaths.has(url.pathname);
}

function postOffer(client, offer) {
  client.postMessage({
    type: "share-offer", id: offer.id, deadline: offer.deadline, automatic: offer.automatic,
  });
}

function clearShareOffer() {
  if (!shareOffer) return;
  clearTimeout(shareOffer.timer);
  shareOffer = undefined;
}

function offerSharedFile(file, clients, knownOrigin) {
  clearShareOffer();
  const offer = {
    file, id: crypto.randomUUID(), deadline: Date.now() + shareLifetime,
    automatic: knownOrigin && clients.length === 1,
    clients: new Set(clients.map(client => client.id)),
  };
  shareOffer = offer;
  offer.timer = setTimeout(clearShareOffer, shareLifetime);
  for (const client of clients) postOffer(client, offer);
}

self.addEventListener("message", event => {
  const client = event.source;
  if (!isAppWindow(client) || !shareOffer?.clients.has(client.id)) return;
  if (Date.now() >= shareOffer.deadline) {
    clearShareOffer();
    return;
  }
  const { type, id } = event.data ?? {};
  if (type === "share-check") postOffer(client, shareOffer);
  if (type === "share-claim" && id === shareOffer.id) {
    const offer = shareOffer;
    clearShareOffer();
    client.postMessage({ type: "share-file", id, file: offer.file });
    event.waitUntil((async () => {
      for (const other of await self.clients.matchAll({ type: "window" })) {
        if (other.id !== client.id && offer.clients.has(other.id)) other.postMessage({ type: "share-taken", id });
      }
    })());
  }
});

async function readSharedFile(request) {
  const type = request.headers.get("content-type");
  if (!/^multipart\/form-data\s*;/i.test(type ?? "") || !request.body) return "sharedFileUnavailable";
  if (Number(request.headers.get("content-length")) > maxShareBodyBytes) return "sharedFileTooLarge";

  const chunks = [];
  let length = 0;
  const reader = request.body.getReader();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, 8000);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxShareBodyBytes) {
        void reader.cancel().catch(() => {});
        return "sharedFileTooLarge";
      }
      chunks.push(value);
    }
    if (timedOut) return "sharedFileUnavailable";
    const form = await new Response(new Blob(chunks), { headers: { "Content-Type": type } }).formData();
    const files = form.getAll("file");
    const captions = form.getAll("caption");
    if (files.length !== 1 || !(files[0] instanceof File) || captions.length > 1 ||
        captions.some(value => typeof value !== "string" || value.length > 8192) ||
        [...form.keys()].some(key => key !== "file" && key !== "caption")) {
      return "sharedFileUnavailable";
    }
    const [file] = files;
    if (file.size > maxShareFileBytes) return "sharedFileTooLarge";
    return file.size ? file : "sharedFileUnavailable";
  } catch {
    return "sharedFileUnavailable";
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

async function receiveSharedFile(event) {
  const noNavigation = () => new Response(null, { status: 204 });
  const origin = event.request.headers.get("origin");
  const site = event.request.headers.get("sec-fetch-site");
  if ((origin && origin !== "null" && origin !== self.location.origin) ||
      (site && !["none", "same-origin"].includes(site))) return noNavigation();

  const clients = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter(isAppWindow);
  if (!clients.length) return Response.redirect(new URL("/?shared-file=unavailable", self.location.origin), 303);

  // A 204 also preserves a document targeted by an Android current-tab share.
  if (shareReading) {
    for (const client of clients) client.postMessage({ type: "share-error", key: "sharedFileBusy" });
    return noNavigation();
  }
  shareReading = true;
  try {
    const result = await readSharedFile(event.request);
    if (result instanceof File) offerSharedFile(result, clients, origin === self.location.origin);
    else for (const client of clients) client.postMessage({ type: "share-error", key: result });
    if (clients.length === 1 && clients[0].visibilityState === "hidden") {
      event.waitUntil(clients[0].focus().catch(() => {}));
    }
    return noNavigation();
  } finally {
    shareReading = false;
  }
}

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
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.hash) return;
  if (request.method === "POST" && url.pathname === sharePath) {
    event.respondWith(request.mode === "navigate" && request.destination === "document" && !url.search
      ? receiveSharedFile(event)
      : new Response(null, { status: 204 }));
    return;
  }
  if (request.method !== "GET" || request.mode === "navigate" || request.destination === "document" ||
      request.headers.has("authorization") || request.headers.has("range")) return;

  const type = staticTypes.get(url.pathname + url.search);
  if (type) event.respondWith(loadAsset(request, url, type));
});
