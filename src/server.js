import http from "node:http";
import { randomBytes, createHash, createHmac } from "node:crypto";
import { loadStaticAssets } from "./Http/static-assets.js";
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
const files = await loadStaticAssets();
const pepper = randomBytes(32);
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () => Array.from(randomBytes(8), byte => alphabet[byte & 31]).join("");
const hash = (token) => createHash("sha256").update(token).digest("hex");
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
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 50000) fail(413);
    chunks.push(chunk);
  }
  if (allowEmpty && size === 0) return {};
  if (!isJson) fail(415);
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    fail(400);
  }
}
const server = http.createServer(async (req, res) => {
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
    "camera=(), microphone=(), geolocation=(), clipboard-read=()",
  );
  function send(status, data = {}) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  try {
    // Query-String abtrennen: er gehoert nicht zum Pfad und wuerde sonst
    // Dateisuche und Routen-Erkennung scheitern lassen.
    const path = req.url.split("?")[0];
    if (req.headers.host !== local.host && !(path === "/health/ready" && req.headers.host === "localhost:8080")) fail(403);
    const asset = files.get(path);
    // Statische Dateien sind oeffentlich und enthalten keine Sitzungsdaten.
    // Ohne Zwischenspeicherung laedt jeder Aufruf die Tutorial-Videos neu.
    if (asset && !asset[0].startsWith("text/html")) {
      const media =
        asset[0] === "video/mp4" || asset[0].startsWith("image/") || asset[0] === "text/vtt";
      // Der Service Worker muss Aktualisierungen sofort sehen.
      res.setHeader(
        "Cache-Control",
        path === "/sw.js" ? "no-cache" : media ? "public, max-age=86400" : "public, max-age=3600",
      );
    }
    if (asset?.[0] === "video/mp4" && (req.method === "GET" || req.method === "HEAD")) {
      return serveVideo(req, res, asset[1]);
    }
    // Tagessumme der Seitenaufrufe. Ohne Kennung, ohne Cookie, und ohne die
    // Auslieferung zu verzoegern oder bei fehlendem Redis zu scheitern.
    if (path === "/" && req.method === "GET" && sessions.isReady)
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
    const prefix = "/api/v1/sessions";
    let id = "",
      code = "",
      token,
      op;
    let payload = "", index = 0;
    if (req.method === "POST" && (path === prefix || path === prefix + "/join")) {
      const data = await body(req);
      if (!data || typeof data !== "object" || Array.isArray(data)) fail(400);
      token = randomBytes(32).toString("base64url");
      if (path === prefix) {
        if (Object.keys(data).length) fail(400);
        op = "create";
        id = randomBytes(16).toString("hex");
        code = newCode();
      } else {
        if (Object.keys(data).length !== 1 || typeof data.code !== "string" ||
            data.code.length !== 8 || ![...data.code].every(c => alphabet.includes(c))) fail(400);
        op = "join";
        code = data.code;
      }
    } else {
      const route = /^\/api\/v1\/sessions\/([a-f0-9]{32})(?:\/(state|invite|send|next)(?:\/(\d{1,2}))?)?$/.exec(path);
      if (!route) fail(404);
      id = route[1];
      op = route[2] || "end";
      if ((op === "next") !== Boolean(route[3])) fail(404);
      if (req.method !== ({state:"GET",next:"GET",invite:"POST",send:"POST",end:"DELETE"})[op]) fail(405);
      token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || "")?.[1];
      if (!token) fail(401);
      if (op === "next") index = Number(route[3]);
      if (op === "invite") {
        const data = await body(req, true);
        if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length) fail(400);
        code = newCode();
      }
      if (op === "send") {
        const data = await body(req);
        if (!data || typeof data.text !== "string" || !data.text.length ||
            !Number.isSafeInteger(data.index) || data.index < 1 || data.index > 32) fail(400);
        if (Buffer.byteLength(data.text) > 8192) fail(413);
        payload = data.text;
        index = data.index;
      }
    }
    const ip = createHmac("sha256", pepper)
      .update(req.socket.remoteAddress || "")
      .digest("hex");
    const [
      status, value, deadline, deviceCount, canInvite, inviteExpires, sentCount, receivedCount, inviteCode,
    ] = await sessions.run([
      op, id, code, hash(token), ip, payload, String(index), today(),
    ]);
    if (status >= 400) fail(status);
    if (op === "state") {
      return send(status, {
        state: value,
        deadline: Number(deadline),
        deviceCount,
        canInvite: Boolean(canInvite),
        inviteExpires: inviteExpires || null,
        sentCount,
        receivedCount,
        inviteCode: inviteCode || null,
      });
    }
    if (op === "invite") return send(status, { code: value, expiresAt: deadline, deviceCount });
    if (op === "next") return send(status, {text: value ?? null});
    if (op === "end" || op === "send") return send(status);
    send(status, {
      id: value,
      token,
      deadline: Number(deadline),
      ...(op === "create" ? { code } : {}),
    });
  } catch (err) {
    send(err.status || 503, { error: "request_failed" });
  }
});
server.requestTimeout = 10000;
server.listen(8080);
