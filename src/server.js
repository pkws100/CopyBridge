import http from "node:http";
import { ECDH, randomBytes, createHash, createHmac } from "node:crypto";
import { appRoutes, loadStaticAssets } from "./Http/static-assets.js";
import { createFileTransfer } from "./Http/file-transfer.js";
import { serveVideo } from "./Http/video-response.js";
import { connectSessionStore } from "./Redis/session-store.js";

const origin = process.env.PUBLIC_ORIGIN || "http://localhost:8080";
const local = new URL(origin);
if (
  local.origin !== origin ||
  (local.protocol !== "https:" && origin !== "http://localhost:8080")
)
  throw Error("Invalid origin");
const sessions = await connectSessionStore(
  process.env.REDIS_URL || "redis://127.0.0.1:6379",
);
const attachmentsEnabled = process.env.COPYBRIDGE_FILES === "1";
const files = await loadStaticAssets(origin, { attachmentsEnabled });
const pepper = randomBytes(32);
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () => Array.from(randomBytes(8), byte => alphabet[byte & 31]).join("");
const newId = () => randomBytes(16).toString("hex");
const newToken = () => randomBytes(32).toString("base64url");
const newOffer = () => ({rendezvous: newId(), secureToken: newToken()});
const hash = (token) => createHash("sha256").update(token).digest("hex");
const peerHash = req => createHmac("sha256", pepper).update(req.socket.remoteAddress || "").digest("hex");
const authorization = req => /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || "")?.[1];
const isId = value => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
const isProof = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const hasKeys = (data, ...names) => data && typeof data === "object" && !Array.isArray(data) &&
  Object.keys(data).length === names.length && names.every(name => Object.hasOwn(data, name));
function isPublicKey(value) {
  if (typeof value !== "string" || !/^04[0-9a-f]{128}$/.test(value)) return false;
  try {
    return ECDH.convertKey(value, "prime256v1", "hex", "hex", "uncompressed") === value;
  } catch {
    return false;
  }
}
// UTC-Tag der Zaehler. Der Tageswechsel ist damit ueberall derselbe.
const today = () => new Date().toISOString().slice(0, 10);
const fail = (status) => {
  throw Object.assign(Error(), { status });
};
async function body(req, allowEmpty = false) {
  // Parameter wie "; charset=utf-8" sind zulaessig und werden ignoriert.
  const isJson =
    (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() ===
    "application/json";
  if (!isJson && !allowEmpty) fail(415);
  const chunks = [];
  let size = 0;
  const timeout = attachmentsEnabled ? setTimeout(() => req.destroy(), 10000) : undefined;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 50000) fail(413);
      chunks.push(chunk);
    }
  } finally {
    clearTimeout(timeout);
  }
  if (allowEmpty && size === 0) return {};
  if (!isJson) fail(415);
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    fail(400);
  }
}
const attachments = createFileTransfer(sessions, { enabled: attachmentsEnabled, body, fail, today });
const requestLimits = attachmentsEnabled ? {
  headersTimeout: 10000,
  requestTimeout: 120000,
  connectionsCheckingInterval: 1000,
} : {};
const server = http.createServer(requestLimits, async (req, res) => {
  // Query-String abtrennen, bevor Pfad und statische Dateien geprueft werden.
  const path = req.url.split("?")[0];
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Browser beachten HSTS nur auf HTTPS-Antworten; der Proxy leitet HTTP um.
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader(
    "Permissions-Policy",
    `camera=${appRoutes.has(path) ? "(self)" : "()"}, microphone=(), geolocation=(), clipboard-read=()`,
  );
  function send(status, data = {}) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  try {
    if (["GET", "HEAD", "DELETE"].includes(req.method) &&
        (req.headers["transfer-encoding"] !== undefined || Number(req.headers["content-length"] ?? 0) > 0)) fail(400);
    if (req.headers.host !== local.host && !(path === "/health/ready" && req.headers.host === "localhost:8080")) fail(403);
    if (req.method === "POST" && path === "/share-target/") {
      // Fallback without a controlling service worker. Never consume a shared file here.
      res.writeHead(204, { Connection: "close" });
      return res.end();
    }
    const asset = files.get(path);
    // Statische Dateien sind oeffentlich und enthalten keine Sitzungsdaten.
    // Ohne Zwischenspeicherung laedt jeder Aufruf die Tutorial-Videos neu.
    if (asset && !asset[0].startsWith("text/html")) {
      const media =
        asset[0] === "video/mp4" || asset[0].startsWith("image/") || asset[0] === "text/vtt";
      // Der Service Worker muss Aktualisierungen sofort sehen.
      res.setHeader(
        "Cache-Control",
        path === "/sw.js" || path === "/manifest.webmanifest" ? "no-cache"
          : media ? "public, max-age=86400" : "public, max-age=3600",
      );
    }
    if (asset?.[0] === "video/mp4" && (req.method === "GET" || req.method === "HEAD")) {
      return serveVideo(req, res, asset[1]);
    }
    // Tagessumme der Seitenaufrufe. Ohne Kennung, ohne Cookie, und ohne die
    // Auslieferung zu verzoegern oder bei fehlendem Redis zu scheitern.
    if (appRoutes.has(path) && req.method === "GET" && sessions.isReady)
      sessions.run(["view", "", "", "", "", "", "0", today()]).catch(() => {});
    if ((req.method === "GET" || req.method === "HEAD") && asset) {
      const [type, bytes] = asset;
      res.writeHead(200, {
        "Content-Type": type.startsWith("text/") ? type + "; charset=utf-8" : type,
        "Content-Length": bytes.length,
      });
      // HEAD liefert dieselben Kopfzeilen, aber keinen Inhalt.
      return res.end(req.method === "HEAD" ? undefined : bytes);
    }
    if (req.method === "GET" && path === "/health/live") return send(200);
    if (!sessions.isReady) fail(503);
    if (req.method === "GET" && path === "/health/ready")
      return send((await sessions.ping()) === "PONG" ? 200 : 503);
    if (req.method !== "GET" && req.headers.origin !== origin) fail(403);
    const attachment = attachments.match(path);
    if (attachment) {
      const token = authorization(req);
      return await attachments.handle(req, res, attachment, token && hash(token), peerHash(req), send);
    }
    const prefix = "/api/v1/sessions";
    let id = "",
      code = "",
      token,
      op;
    let payload = "", index = 0, offer, rendezvous = "";
    if (req.method === "POST" && [prefix, prefix + "/join", prefix + "/protected-join"].includes(path)) {
      const data = await body(req);
      if (!data || typeof data !== "object" || Array.isArray(data)) fail(400);
      token = newToken();
      if (path === prefix) {
        if (Object.keys(data).length) {
          if (!hasKeys(data, "publicKey") || !isPublicKey(data.publicKey)) fail(400);
          offer = newOffer();
          payload = data.publicKey;
        }
        op = "create";
        id = newId();
        code = newCode();
      } else if (path === prefix + "/protected-join") {
        if (!hasKeys(data, "id", "rendezvous", "publicKey") || !isId(data.id) ||
            !isId(data.rendezvous) || !isPublicKey(data.publicKey)) fail(400);
        op = "protected-join";
        id = data.id;
        rendezvous = data.rendezvous;
        payload = data.publicKey;
      } else {
        if (Object.keys(data).length !== 1 || typeof data.code !== "string" ||
            data.code.length !== 8 || ![...data.code].every(c => alphabet.includes(c))) fail(400);
        op = "join";
        code = data.code;
      }
    } else {
      const route = /^\/api\/v1\/sessions\/([a-f0-9]{32})(?:\/(state|invite|send|next|offer|handshake)(?:\/(\d{1,2}))?)?$/.exec(path);
      if (!route) fail(404);
      id = route[1];
      op = route[2] || "end";
      if ((op === "next") !== Boolean(route[3])) fail(404);
      if (req.method !== ({
        state:"GET", next:"GET", invite:"POST", send:"POST", offer:"POST", handshake:"POST", end:"DELETE",
      })[op]) fail(405);
      token = authorization(req);
      if (!token) fail(401);
      if (op === "next") index = Number(route[3]);
      if (op === "invite") {
        const data = await body(req, true);
        if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length) fail(400);
        code = newCode();
      }
      if (op === "offer") {
        const data = await body(req);
        if (!hasKeys(data, "publicKey") || !isPublicKey(data.publicKey)) fail(400);
        offer = newOffer();
        payload = data.publicKey;
      }
      if (op === "handshake") {
        const data = await body(req);
        if (hasKeys(data, "auth") && isProof(data.auth)) {
          op = "handshake-auth";
          payload = data.auth;
        } else if (hasKeys(data, "confirm") && isProof(data.confirm)) {
          op = "handshake-confirm";
          payload = data.confirm;
        } else {
          fail(400);
        }
      }
      if (op === "send") {
        const data = await body(req);
        if (!data || !Number.isSafeInteger(data.index) || data.index < 1 || data.index > 32) fail(400);
        if (Object.hasOwn(data, "ciphertext")) {
          const ciphertext = data.ciphertext;
          if (!hasKeys(data, "index", "ciphertext") || typeof ciphertext !== "string") fail(400);
          // Unpadded base64url of the original 8192-byte limit plus a 128-bit GCM tag.
          if (ciphertext.length > 10944) fail(413);
          if (ciphertext.length < 23 || !/^[A-Za-z0-9_-]+$/.test(ciphertext) ||
              Buffer.from(ciphertext, "base64url").toString("base64url") !== ciphertext)
            fail(400);
          op = "protected-send";
          payload = ciphertext;
        } else {
          if (typeof data.text !== "string" || !data.text.length) fail(400);
          if (Buffer.byteLength(data.text) > 8192) fail(413);
          payload = data.text;
        }
        index = data.index;
      }
    }
    const ip = peerHash(req);
    const [
      status, value, deadline, ...stateFields
    ] = await sessions.run([
      op, id, code, hash(token), ip, payload, String(index), today(),
      offer?.rendezvous ?? rendezvous, offer ? hash(offer.secureToken) : "",
    ]);
    if (status >= 400) fail(status);
    if (op === "state") {
      if (value === "PROTECTED_LOCKED") return send(status, {state: value});
      if (["SECURE_WAITING", "PENDING", "ACTIVE"].includes(value)) {
        const [handshakeDeadline, hostKey, guestKey, peerAuth, peerConfirm] = stateFields;
        return send(status, {
          state: value === "SECURE_WAITING" ? "WAITING" : value,
          deadline: Number(deadline),
          handshakeDeadline: handshakeDeadline || null,
          hostKey,
          guestKey: guestKey || null,
          peerAuth: peerAuth || null,
          peerConfirm: peerConfirm || null,
          ...(attachmentsEnabled && value === "ACTIVE" ? { fileTransfer: true } : {}),
        });
      }
      const [deviceCount, canInvite, inviteExpires, sentCount, receivedCount, inviteCode] = stateFields;
      return send(status, {
        state: value,
        deadline: Number(deadline),
        deviceCount,
        canInvite: Boolean(canInvite),
        inviteExpires: inviteExpires || null,
        sentCount,
        receivedCount,
        inviteCode: inviteCode || null,
        ...(attachmentsEnabled && value === "PAIRED" ? { fileTransfer: true } : {}),
      });
    }
    if (op === "invite") return send(status, { code: value, expiresAt: deadline, deviceCount: stateFields[0] });
    if (op === "offer") return send(status, offer);
    if (op === "next") return send(status, { [deadline === "protected" ? "ciphertext" : "text"]: value ?? null });
    if (op === "end") attachments.stopSession(id);
    if (["end", "send", "protected-send", "handshake-auth", "handshake-confirm"].includes(op)) {
      return send(status);
    }
    send(status, {
      id: value,
      token,
      deadline: Number(deadline),
      ...(op === "create" ? { code } : {}),
      ...offer,
    });
  } catch (err) {
    if (!res.headersSent && !res.destroyed) {
      if (!req.complete) res.setHeader("Connection", "close");
      send(err.status || 503, { error: "request_failed" });
    } else if (!res.destroyed) res.destroy();
  }
});
if (!attachmentsEnabled) server.requestTimeout = 10000;
server.listen(8080);
