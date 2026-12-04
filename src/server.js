import http from "node:http";
import { randomBytes, createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient } from "@redis/client";

const origin = process.env.PUBLIC_ORIGIN || "http://localhost:8080";
const local = new URL(origin);
if (
  local.origin !== origin ||
  (local.protocol !== "https:" && origin !== "http://localhost:8080")
)
  throw Error("Invalid origin");
const redis = createClient({
  url: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  disableOfflineQueue: true,
});
redis.on("error", () => {});
redis.connect().catch(() => {});
const script = await readFile(
  new URL("./session.lua", import.meta.url),
  "utf8",
);
const files = new Map();
for (const [path, file, type] of [
  ["/", "index.html", "text/html"],
  ["/app.js", "app.js", "text/javascript"],
  ["/style.css", "style.css", "text/css"],
]) {
  files.set(path, [
    type,
    await readFile(new URL("../public/" + file, import.meta.url)),
  ]);
}
const pepper = randomBytes(32);
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const hash = (token) => createHash("sha256").update(token).digest("hex");
const fail = (status) => {
  throw Object.assign(Error(), { status });
};
async function body(req) {
  if (req.headers["content-type"] !== "application/json") fail(415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256) fail(413);
    chunks.push(chunk);
  }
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
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), clipboard-read=()",
  );
  function send(status, data = {}) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  try {
    const path = req.url;
    if (req.method === "GET" && files.has(path)) {
      const [type, bytes] = files.get(path);
      res.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
      return res.end(bytes);
    }
    if (req.method === "GET" && path === "/health/live") return send(200);
    if (!redis.isReady) fail(503);
    if (req.method === "GET" && path === "/health/ready")
      return send((await redis.ping()) === "PONG" ? 200 : 503);
    if (req.method !== "GET" && req.headers.origin !== origin) fail(403);
    const prefix = "/api/v1/sessions";
    let id = "",
      code = "",
      token,
      op;
    if (req.method === "POST" && [prefix, prefix + "/join"].includes(path)) {
      const data = await body(req);
      if (!data || typeof data !== "object" || Array.isArray(data)) fail(400);
      token = randomBytes(32).toString("base64url");
      if (path === prefix) {
        if (Object.keys(data).length) fail(400);
        op = "create";
        id = randomBytes(16).toString("hex");
        code = Array.from(randomBytes(8), (byte) => alphabet[byte & 31]).join(
          "",
        );
      } else {
        op = "join";
        if (
          Object.keys(data).length !== 1 ||
          typeof data.code !== "string" ||
          !/^[0-9A-HJKMNP-TV-Z]{8}$/.test(data.code)
        )
          fail(400);
        code = data.code;
      }
    } else {
      const route =
        /^\/api\/v1\/sessions\/([a-f0-9]{32})(?:\/(state|handshake|messages))?$/.exec(
          path,
        );
      if (!route) fail(404);
      id = route[1];
      const methods = {
        state: ["GET"],
        handshake: ["POST"],
        messages: ["GET", "POST"],
        end: ["DELETE"],
      };
      op = route[2] || "end";
      if (!methods[op].includes(req.method)) fail(405);
      token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || "")?.[1];
      if (!token) fail(401);
    }
    const ip = createHmac("sha256", pepper)
      .update(req.socket.remoteAddress || "")
      .digest("hex");
    const [status, value, deadline] = await redis.eval(script, {
      keys: [],
      arguments: [op, id, code, hash(token), ip],
    });
    if (status >= 400) fail(status);
    if (op === "state")
      return send(status, { state: value, deadline: Number(deadline) });
    if (op === "end") return send(status);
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
