const cachePrefix = "copybridge-static-";
const cacheName = cachePrefix + "v18";
const staticTypes = new Map([
  ["/app.js", "text/javascript"],
  ["/app.js?v=18", "text/javascript"],
  ["/style.css", "text/css"],
  ["/style.css?v=18", "text/css"],
  ["/assets/api.js", "text/javascript"],
  ["/assets/api.js?v=14", "text/javascript"],
  ["/assets/dark.css", "text/css"],
  ["/assets/dark.css?v=13", "text/css"],
  ["/assets/i18n.js", "text/javascript"],
  ["/assets/file-api.js?v=16", "text/javascript"],
  ["/assets/file-crypto.js?v=16", "text/javascript"],
  ["/assets/file-transfer.js?v=18", "text/javascript"],
  ["/assets/file-view.js?v=18", "text/javascript"],
  ["/assets/i18n.js?v=18", "text/javascript"],
  ["/assets/invite.js", "text/javascript"],
  ["/assets/invite.js?v=12", "text/javascript"],
  ["/assets/protected-crypto.js?v=16", "text/javascript"],
  ["/assets/protected-room.js?v=16", "text/javascript"],
  ["/assets/protected-text.js?v=7", "text/javascript"],
  ["/assets/pwa.js?v=18", "text/javascript"],
  ["/assets/qr-scanner.js?v=18", "text/javascript"],
  ["/assets/qr-reader/0.7.2/decode.js", "text/javascript"],
  ["/assets/qr-reader/0.7.2/index.js", "text/javascript"],
  ["/assets/qrcode.mjs", "text/javascript"],
  ["/assets/share-target.js?v=18", "text/javascript"],
  ["/assets/theme.js", "text/javascript"],
  ["/assets/translations.js?v=18", "text/javascript"],
  ["/assets/view.js", "text/javascript"],
  ["/assets/view.js?v=18", "text/javascript"],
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
const shareErrors = new Map([
  ["sharedFileUnavailable", "unavailable"],
  ["sharedFileMissing", "missing"],
  ["sharedFileTooLarge", "too-large"],
  ["sharedFileBusy", "busy"],
]);
let shareReading = false;
let shareOffer;

function isAppWindow(client) {
  if (client?.type !== "window" || !["top-level", "auxiliary"].includes(client.frameType)) return false;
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
  shareOffer.finish();
  shareOffer = undefined;
}

function offerSharedFile(event, file, clients, knownOrigin) {
  clearShareOffer();
  const offer = {
    file, id: crypto.randomUUID(), deadline: Date.now() + shareLifetime,
    automatic: knownOrigin && clients.length <= 1,
    clients: new Set(clients.map(client => client.id)),
    landing: clients.length ? undefined : event.resultingClientId,
  };
  // Keep the volatile file alive while a cold-start document loads and claims it.
  event.waitUntil(new Promise(resolve => { offer.finish = resolve; }));
  shareOffer = offer;
  offer.timer = setTimeout(clearShareOffer, shareLifetime);
  for (const client of clients) postOffer(client, offer);
  return offer;
}

self.addEventListener("message", event => {
  const { source: client, data } = event;
  if (!isAppWindow(client) || !shareOffer) return;
  const offer = shareOffer;
  if (Date.now() >= offer.deadline) {
    clearShareOffer();
    return;
  }
  const { type, id, ticket } = data ?? {};
  if (type === "share-check" && ticket === offer.id && client.id === offer.landing) offer.clients.add(client.id);
  if (!offer.clients.has(client.id)) return;
  if (type === "share-check") postOffer(client, offer);
  if (type === "share-dismiss" && id === offer.id) {
    offer.clients.delete(client.id);
    if (!offer.clients.size) clearShareOffer();
    return;
  }
  if (type === "share-claim" && id === offer.id) {
    clearShareOffer();
    client.postMessage({ type: "share-file", id, file: offer.file });
    event.waitUntil((async () => {
      for (const other of await self.clients.matchAll({ type: "window" })) {
        if (other.id !== client.id && offer.clients.has(other.id)) other.postMessage({ type: "share-taken", id });
      }
    })());
  }
});

function probeWindow(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = paired => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(paired);
    };
    const timer = setTimeout(finish, 200);
    channel.port1.onmessage = ({ data }) => {
      finish(typeof data?.paired === "boolean" && typeof data.room === "boolean" &&
        typeof data.standalone === "boolean" ? data : undefined);
    };
    try { client.postMessage({ type: "share-probe" }, [channel.port2]); }
    catch { finish(); }
  });
}

async function findShareWindows(clients) {
  const replies = await Promise.all(clients.map(probeWindow));
  const available = clients.filter((_, index) => {
    const reply = replies[index];
    // An ordinary idle Chrome tab may still be open from before app installation.
    return !reply || reply.standalone || reply.room;
  });
  const paired = clients.filter((_, index) => replies[index]?.paired);
  const targets = paired.length === 1 && !replies.includes(undefined) ? paired : available;
  return { available, targets };
}

async function readSharedFile(request) {
  const type = request.headers.get("content-type");
  if (!/^multipart\/form-data\s*;/i.test(type ?? "")) return "sharedFileUnavailable";
  if (!request.body) return "sharedFileMissing";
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
    if (!files.length) return "sharedFileMissing";
    if (files.length !== 1 || !(files[0] instanceof File) || captions.length > 1 ||
        captions.some(value => typeof value !== "string" || value.length > 8192) ||
        [...form.keys()].some(key => key !== "file" && key !== "caption")) {
      return "sharedFileUnavailable";
    }
    const [file] = files;
    if (file.size > maxShareFileBytes) return "sharedFileTooLarge";
    return file.size ? file : "sharedFileMissing";
  } catch {
    return "sharedFileUnavailable";
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

function shareLanding(result, ticket) {
  const url = new URL("/", self.location.origin);
  url.searchParams.set("shared-file", result);
  if (ticket) url.hash = "shared-file=" + ticket;
  return Response.redirect(url, 303);
}

const keepDocument = () => new Response(null, { status: 204 });

async function receiveSharedFile(event) {
  const origin = event.request.headers.get("origin");
  const site = event.request.headers.get("sec-fetch-site");
  if ((origin && origin !== "null" && origin !== self.location.origin) ||
      (site && !["none", "same-origin"].includes(site))) return keepDocument();

  const appWindows = async () =>
    (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter(isAppWindow);
  if (shareReading) {
    const clients = await appWindows();
    for (const client of clients) client.postMessage({ type: "share-error", key: "sharedFileBusy" });
    return clients.length ? keepDocument() : shareLanding("busy");
  }
  shareReading = true;
  try {
    const result = await readSharedFile(event.request);
    const { available: clients, targets } = await findShareWindows(await appWindows());
    if (!(result instanceof File)) {
      for (const client of clients) client.postMessage({ type: "share-error", key: result });
      return clients.length ? keepDocument() : shareLanding(shareErrors.get(result) ?? "unavailable");
    }
    if (shareOffer && Date.now() >= shareOffer.deadline) clearShareOffer();
    if (shareOffer) {
      for (const client of clients) client.postMessage({ type: "share-error", key: "sharedFileBusy" });
      return clients.length ? keepDocument() : shareLanding("busy");
    }
    const knownOrigin = origin === self.location.origin;
    if (!clients.length) {
      if (!event.resultingClientId) return shareLanding("unavailable");
      const offer = offerSharedFile(event, result, [], knownOrigin);
      return shareLanding("ready", offer.id);
    }

    // A native share may target the current document. A 204 keeps it alive.
    offerSharedFile(event, result, targets, knownOrigin);
    for (const client of clients) {
      if (!targets.includes(client)) client.postMessage({ type: "share-other-window" });
    }
    if (targets.length === 1 && targets[0].visibilityState === "hidden") {
      event.waitUntil(targets[0].focus().catch(() => {}));
    }
    return keepDocument();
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
      ? receiveSharedFile(event).catch(keepDocument)
      : keepDocument());
    return;
  }
  if (request.method !== "GET" || request.mode === "navigate" || request.destination === "document" ||
      request.headers.has("authorization") || request.headers.has("range")) return;

  const type = staticTypes.get(url.pathname + url.search);
  if (type) event.respondWith(loadAsset(request, url, type));
});
