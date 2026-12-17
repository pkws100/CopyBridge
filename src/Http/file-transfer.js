import { randomBytes } from "node:crypto";
import { readPlainFileFrame } from "../../public/assets/file-crypto.js";

const binary = "application/octet-stream";
const maxWireBytes = 5_001_044;
const maxTransferTime = 120_000;
const route = /^\/api\/v1\/sessions\/([a-f0-9]{32})\/files(?:\/(capability|[a-f0-9]{32}))?$/;
const newId = () => randomBytes(16).toString("hex");

function closeAt(deadline, callback) {
  return setTimeout(callback, Math.max(0, Math.min(maxTransferTime, deadline * 1000 - Date.now())));
}

async function receive(req, res, size, fail) {
  const contentType = req.headers["content-type"]?.trim().toLowerCase();
  const contentLength = req.headers["content-length"];
  if (contentType !== binary || req.headers["content-encoding"] !== undefined) fail(415);
  if (contentLength !== undefined && Number(contentLength) !== size) {
    fail(Number(contentLength) > size ? 413 : 400);
  }
  const buffer = Buffer.alloc(size);
  let written = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if (chunk.length > size - written) {
      res.setHeader("Connection", "close");
      fail(413);
    }
    buffer.set(chunk, written);
    written += chunk.length;
  }
  if (written !== size) fail(400);
  return buffer;
}

function streamResponse(res, payload) {
  return new Promise(resolve => {
    const done = () => {
      res.off("finish", done);
      res.off("close", done);
      resolve();
    };
    res.once("finish", done);
    res.once("close", done);
    res.writeHead(200, {
      "Content-Type": binary,
      "Content-Length": payload.length,
      "Content-Disposition": 'attachment; filename="copybridge-file"',
      "Accept-Ranges": "none",
    });
    res.end(payload);
  });
}

export function createFileTransfer(sessions, { enabled, body, fail, today }) {
  const uploads = new Set(), downloads = new Set();

  async function handle(req, res, [id, resource], who, ip, send) {
    if (!enabled) fail(404);
    if (!who) fail(401);
    const run = (op, fileId = resource, size, bytes) =>
      sessions.runFile({ op, id, who, ip, fileId, size, bytes, day: today() });
    const execute = async (...arguments_) => {
      const [status, ...values] = await run(...arguments_);
      if (status >= 400) fail(status);
      return values;
    };

    if (resource === "capability") {
      if (req.method !== "POST") fail(405);
      const data = await body(req);
      if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).length) fail(400);
      await execute("file-capability");
      return send(200);
    }
    if (resource === undefined) {
      if (req.method === "GET") {
        const [result] = await execute("file-list");
        return send(200, JSON.parse(result));
      }
      if (req.method !== "POST") fail(405);
      const data = await body(req);
      if (!data || !Number.isSafeInteger(data.size) || Object.keys(data).length !== 1 || data.size < 5) fail(400);
      if (data.size > maxWireBytes) fail(413);
      const [reservation] = await execute("file-reserve", newId(), data.size);
      return send(201, JSON.parse(reservation));
    }
    if (req.method === "DELETE") {
      await execute("file-cancel");
      for (const upload of uploads) {
        if (upload.id === id && upload.resource === resource) upload.stop();
      }
      return send(200);
    }
    if (req.method === "PUT") {
      if (uploads.size >= 4) fail(503);
      const upload = { id, resource, stop: () => req.destroy() };
      uploads.add(upload);
      let leased = false, committed = false, timer;
      try {
        const [size, deadline, protectedMode] = await execute("file-upload-check");
        leased = true;
        if (deadline * 1000 <= Date.now() || req.destroyed) fail(410);
        timer = closeAt(deadline, upload.stop);
        const payload = await receive(req, res, size, fail);
        if (!protectedMode) {
          try { readPlainFileFrame(payload); } catch { fail(400); }
        }
        await execute("file-commit", resource, size, payload);
        committed = true;
        return send(201);
      } finally {
        clearTimeout(timer);
        uploads.delete(upload);
        if (leased && !committed) await run("file-cancel").catch(() => {});
      }
    }
    if (req.method !== "GET") fail(405);
    if (downloads.size >= 12) fail(503);
    let roomDownloads = 0;
    for (const active of downloads) {
      if (active.id !== id) continue;
      if (active.who === who || ++roomDownloads >= 3) fail(429);
    }
    const download = { id, who, stop: () => res.destroy() };
    downloads.add(download);
    let timer;
    try {
      const [payload, deadline] = await execute("file-read");
      if (res.destroyed) return;
      if (deadline * 1000 <= Date.now()) fail(410);
      timer = closeAt(deadline, download.stop);
      await streamResponse(res, payload);
    } finally {
      clearTimeout(timer);
      downloads.delete(download);
    }
  }

  return {
    match(path) { return route.exec(path)?.slice(1); },
    handle,
    stopSession(id) {
      for (const transfer of [...uploads, ...downloads]) {
        if (transfer.id === id) transfer.stop();
      }
    },
  };
}
