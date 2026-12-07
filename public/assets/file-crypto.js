export const maxFileBytes = 5_000_000;
export const maxFileMetadataBytes = 1024;
const prefixBytes = 4;
const tagBytes = 16;
export const maxPlainFileWireBytes = prefixBytes + maxFileMetadataBytes + maxFileBytes;
export const maxProtectedFileWireBytes = maxPlainFileWireBytes + tagBytes;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const opaqueType = "application/octet-stream";
const maxPngPixels = 16_000_000;

export class FileIntegrityError extends Error {}

function safeFileName(value) {
  const clean = value.replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "_")
    .trim().replace(/[. ]+$/, "");
  const name = clean || "file";
  return /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name) ? "_" + name : name;
}

function validType(value) {
  return typeof value === "string" && /^[\x20-\x7e]{0,128}$/.test(value);
}

function bytesOf(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new FileIntegrityError();
}

export function prepareFile(file) {
  if (!(file instanceof Blob) || typeof file.name !== "string") throw new TypeError("Expected a file");
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxFileBytes)
    throw new RangeError("File size is outside the permitted range");
  const name = safeFileName(file.name);
  const type = validType(file.type) ? file.type : "";
  const metadata = encoder.encode(JSON.stringify({ name, type, size: file.size }));
  if (metadata.length > maxFileMetadataBytes) throw new RangeError("File metadata is too large");

  const prefix = new Uint8Array(prefixBytes);
  new DataView(prefix.buffer).setUint32(0, metadata.length);
  const header = new Blob([prefix, metadata]);
  return { file, header, name, type, size: file.size, wireSize: header.size + file.size };
}

export function fileWireSize(prepared, protectedMode) {
  if (typeof protectedMode !== "boolean") throw new FileIntegrityError();
  return prepared.wireSize + (protectedMode ? tagBytes : 0);
}

// The relay can parse quick-mode framing without allocating another copy of the file.
export function readPlainFileFrame(value) {
  const bytes = bytesOf(value);
  if (bytes.length <= prefixBytes || bytes.length > maxPlainFileWireBytes) throw new FileIntegrityError();
  const metadataLength = new DataView(bytes.buffer, bytes.byteOffset, prefixBytes).getUint32(0);
  const dataOffset = prefixBytes + metadataLength;
  if (!metadataLength || metadataLength > maxFileMetadataBytes || dataOffset > bytes.length)
    throw new FileIntegrityError();

  let metadata;
  try {
    metadata = JSON.parse(decoder.decode(bytes.subarray(prefixBytes, dataOffset)));
  } catch {
    throw new FileIntegrityError();
  }
  if (!metadata || Array.isArray(metadata) || Object.keys(metadata).length !== 3 ||
      typeof metadata.name !== "string" || !metadata.name.length || !validType(metadata.type) ||
      !Number.isSafeInteger(metadata.size) || metadata.size < 1 || metadata.size > maxFileBytes ||
      metadata.size !== bytes.length - dataOffset) throw new FileIntegrityError();
  return { name: safeFileName(metadata.name), type: metadata.type, size: metadata.size, bytes: bytes.subarray(dataOffset) };
}

function canCopyPng(type, bytes) {
  if (type.toLowerCase() !== "image/png" || bytes.length < 33) return false;
  const header = new DataView(bytes.buffer, bytes.byteOffset, 33);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452) return false;
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  return width > 0 && height > 0 && width <= maxPngPixels / height;
}

function requireFileMode(protectedMode, crypto, method) {
  if (typeof protectedMode !== "boolean" ||
      (protectedMode ? typeof crypto?.[method] !== "function" : Boolean(crypto))) throw new FileIntegrityError();
}

export async function encodeFile(prepared, reservation, { protectedMode, crypto } = {}) {
  requireFileMode(protectedMode, crypto, "sealFile");
  const frame = await new Blob([prepared.header, prepared.file]).arrayBuffer();
  if (frame.byteLength !== prepared.wireSize || frame.byteLength > maxPlainFileWireBytes)
    throw new FileIntegrityError();
  if (!protectedMode) return frame;
  try {
    return await crypto.sealFile(reservation, frame);
  } catch {
    throw new FileIntegrityError();
  }
}

export async function decodeFile(value, descriptor, { protectedMode, crypto } = {}) {
  requireFileMode(protectedMode, crypto, "openFile");
  const wire = bytesOf(value);
  if (wire.length !== descriptor?.size ||
      wire.length > (protectedMode ? maxProtectedFileWireBytes : maxPlainFileWireBytes) ||
      wire.length <= prefixBytes + (protectedMode ? tagBytes : 0)) throw new FileIntegrityError();

  let frame = wire;
  if (protectedMode) {
    try {
      frame = await crypto.openFile(descriptor, wire);
    } catch {
      throw new FileIntegrityError();
    }
  }
  const { name, type, size, bytes } = readPlainFileFrame(frame);
  return { name, type, size, blob: new Blob([bytes], { type: opaqueType }), copyablePng: canCopyPng(type, bytes) };
}
