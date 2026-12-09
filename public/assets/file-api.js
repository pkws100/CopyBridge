import { SessionTransportError } from "./api.js?v=20";
import { FileIntegrityError, maxPlainFileWireBytes, maxProtectedFileWireBytes } from "./file-crypto.js?v=16";

const root = "/api/v1/sessions";
const binaryType = "application/octet-stream";
const jsonType = "application/json";
const controlTimeout = 6000;
const maxTransferTime = 120_000;
const maxControlBytes = 2048;
const maxRoomFiles = 2;
const idPattern = /^[0-9a-f]{32}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const quickRoles = ["host", "guest", "guest2", "guest3"];
const protectedRoles = ["host", "guest"];

function isId(value) {
  return typeof value === "string" && idPattern.test(value);
}

function isRole(current, role) {
  return (current?.protected ? protectedRoles : quickRoles).includes(role);
}

function isOwnRole(current, role) {
  const expected = current?.protected ? current.protection?.role : undefined;
  return isRole(current, role) && (expected === undefined || role === expected);
}

function isIndex(value) {
  return Number.isInteger(value) && value >= 1 && value <= 32;
}

function isWireSize(current, value) {
  return Number.isInteger(value) && value > (current?.protected ? 20 : 4) &&
    value <= (current?.protected ? maxProtectedFileWireBytes : maxPlainFileWireBytes);
}

function requireSession(current) {
  if (!isId(current?.id) || typeof current.token !== "string" || !tokenPattern.test(current.token))
    throw new FileIntegrityError();
}

function requireFileId(id) {
  if (!isId(id)) throw new FileIntegrityError();
}

function validDescriptor(current, descriptor) {
  return isId(descriptor?.id) && isRole(current, descriptor.role) && isIndex(descriptor.index) &&
    isWireSize(current, descriptor.size);
}

async function withinTime(signal, milliseconds, operation) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(stop, milliseconds);
  try {
    return await operation(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

function statusError(status) {
  return Object.assign(new Error("File request failed"), { status });
}

function transferTime(current, deadline) {
  if (!Number.isSafeInteger(deadline) || deadline <= 0 ||
      !Number.isSafeInteger(current?.deadline) || deadline > current.deadline)
    throw new FileIntegrityError();
  const remaining = Math.min(maxTransferTime, deadline * 1000 - Date.now());
  if (remaining <= 0) throw statusError(410);
  return remaining;
}

async function fileRequest(current, suffix, method, { body, type, signal } = {}) {
  requireSession(current);
  const headers = { Authorization: `Bearer ${current.token}` };
  if (type) headers["Content-Type"] = type;
  let response;
  try {
    response = await fetch(`${root}/${current.id}/files${suffix}`, {
      method, headers, body, signal, cache: "no-store", credentials: "omit",
      redirect: "error", referrerPolicy: "no-referrer",
    });
  } catch {
    throw new SessionTransportError();
  }
  if (!response.ok) throw statusError(response.status);
  return response;
}

function mimeType(response) {
  return response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
}

async function fileJson(current, method, data, signal) {
  return withinTime(signal, controlTimeout, async signal => {
    const body = data === undefined ? undefined : JSON.stringify(data);
    const response = await fileRequest(current, "", method, { body, type: body ? jsonType : undefined, signal });
    const bytes = await readBytes(response, maxControlBytes, jsonType);
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw new FileIntegrityError();
    }
  });
}

export async function registerFileCapability(current, { signal } = {}) {
  await withinTime(signal, controlTimeout, signal =>
    fileRequest(current, "/capability", "POST", { body: "{}", type: jsonType, signal }));
}

export async function listFiles(current, { signal } = {}) {
  const data = await fileJson(current, "GET", undefined, signal);
  if (!data || typeof data.ready !== "boolean" || typeof data.busy !== "boolean" ||
      !isOwnRole(current, data.role) || !Number.isInteger(data.remaining) ||
      data.remaining < 0 || data.remaining > maxRoomFiles ||
      !Array.isArray(data.files) || data.files.length > maxRoomFiles ||
      !data.files.every(file => validDescriptor(current, file))) throw new FileIntegrityError();
  if (new Set(data.files.map(file => file.id)).size !== data.files.length ||
      new Set(data.files.map(file => `${file.role}:${file.index}`)).size !== data.files.length)
    throw new FileIntegrityError();
  return data;
}

export async function reserveFile(current, size, { signal } = {}) {
  if (!isWireSize(current, size)) throw new FileIntegrityError();
  const data = await fileJson(current, "POST", { size }, signal);
  if (!isId(data?.id) || !isIndex(data.index) || !isOwnRole(current, data.role) ||
      !Number.isSafeInteger(data.deadline) || data.deadline <= 0 ||
      !Number.isSafeInteger(current.deadline) || data.deadline > current.deadline)
    throw new FileIntegrityError();
  return data;
}

export async function uploadFile(current, id, bytes, { signal, deadline = current?.deadline } = {}) {
  requireFileId(id);
  if (!(bytes instanceof ArrayBuffer || bytes instanceof Uint8Array) || !isWireSize(current, bytes.byteLength))
    throw new FileIntegrityError();
  await withinTime(signal, transferTime(current, deadline), signal =>
    fileRequest(current, `/${id}`, "PUT", { body: bytes, type: binaryType, signal }));
}

export async function cancelFile(current, id, { signal } = {}) {
  requireFileId(id);
  await withinTime(signal, controlTimeout, signal => fileRequest(current, `/${id}`, "DELETE", { signal }));
}

export async function downloadFile(current, descriptor, { signal, onProgress } = {}) {
  if (!validDescriptor(current, descriptor)) throw new FileIntegrityError();
  const { id, size } = descriptor;
  return withinTime(signal, transferTime(current, current.deadline), async signal => {
    const response = await fileRequest(current, `/${id}`, "GET", { signal });
    return readBytes(response, size, binaryType, { exact: true, onProgress });
  });
}

async function readBytes(response, limit, type, { exact = false, onProgress } = {}) {
  const length = response.headers.get("Content-Length");
  if (!response.body || mimeType(response) !== type ||
      (length !== null && (!/^\d+$/.test(length) || Number(length) > limit || (exact && Number(length) !== limit)))) {
    void response.body?.cancel().catch(() => {});
    throw new FileIntegrityError();
  }

  const bytes = new Uint8Array(limit);
  const reader = response.body.getReader();
  let offset = 0, finished = false;
  try {
    for (;;) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch {
        throw new SessionTransportError();
      }
      if (chunk.done) {
        finished = true;
        if (exact && offset !== limit) throw new FileIntegrityError();
        return bytes.subarray(0, offset);
      }
      if (chunk.value.length > limit - offset) throw new FileIntegrityError();
      bytes.set(chunk.value, offset);
      offset += chunk.value.length;
      onProgress?.(offset, limit);
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
