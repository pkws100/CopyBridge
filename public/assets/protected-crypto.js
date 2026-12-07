// The protected-QR profile extends the framing in the CB-001 manual fixture.
const version = "CopyBridge/protected-qr-v1";
const fileVersion = "CopyBridge/protected-file-v1";
const mode = "qr";
const suite = "P256/HKDF-SHA256/HMAC-SHA256/AES256GCM";
const curve = { name: "ECDH", namedCurve: "P-256" };
const hmac = { name: "HMAC", hash: "SHA-256", length: 256 };
const aes = { name: "AES-GCM", length: 256 };
const publicKeyPattern = /^04[0-9a-f]{128}$/;
const proofPattern = /^[0-9a-f]{64}$/;
const maxTextBytes = 8192;
const maxSequence = 32;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const hex = data =>
  Array.from(new Uint8Array(data), byte => byte.toString(16).padStart(2, "0")).join("");
const hexBytes = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));

function pack(...values) {
  const fields = values.map(value => encoder.encode(value));
  const result = new Uint8Array(fields.reduce((length, field) => length + 4 + field.length, 0));
  const view = new DataView(result.buffer);
  let offset = 0;
  for (const field of fields) {
    view.setUint32(offset, field.length);
    result.set(field, offset + 4);
    offset += 4 + field.length;
  }
  return result;
}

function base64Url(data) {
  return btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, "-")
    .replace(/\//g, "_").replace(/=+$/, "");
}

function readCiphertext(value) {
  if (typeof value !== "string" || value.length < 23 || value.length > 10944 ||
      !/^[A-Za-z0-9_-]+$/.test(value)) throw Error("Invalid ciphertext");
  const decoded = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  if (base64Url(decoded) !== value) throw Error("Invalid ciphertext");
  return decoded;
}

export const keyPair = () => crypto.subtle.generateKey(curve, false, ["deriveBits"]);
export const publicHex = async key => hex(await crypto.subtle.exportKey("raw", key));

export function newInviteSecret() {
  const random = crypto.getRandomValues(new Uint8Array(32));
  try {
    return hex(random);
  } finally {
    random.fill(0);
  }
}

export async function context(id, host, guest, role, privateKey, inviteSecret) {
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id) ||
      ![host, guest].every(key => typeof key === "string" && publicKeyPattern.test(key)) ||
      host === guest || !["host", "guest"].includes(role) ||
      typeof inviteSecret !== "string" || !proofPattern.test(inviteSecret)) throw Error("Invalid transcript");

  const subtle = crypto.subtle;
  const other = role === "host" ? "guest" : "host";
  const peer = await subtle.importKey("raw", hexBytes(role === "host" ? guest : host), curve, false, []);
  const digest = await subtle.digest("SHA-256", pack(version, mode, suite, id, "host", host, "guest", guest));
  const transcriptHash = hex(digest);
  const shared = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: peer }, privateKey, 256));
  const secret = hexBytes(inviteSecret);
  let root, authKey;
  try {
    root = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
    authKey = await subtle.importKey("raw", secret, hmac, false, ["sign", "verify"]);
  } finally {
    shared.fill(0);
    secret.fill(0);
  }

  function derive(purpose, sender, algorithm, usage) {
    return subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt: digest, info: pack(version, purpose, sender),
    }, root, algorithm, false, [usage]);
  }
  const [confirmKey, peerConfirmKey, encrypt, decrypt] = await Promise.all([
    derive("confirmation", role, hmac, "sign"),
    derive("confirmation", other, hmac, "verify"),
    derive("traffic", role, aes, "encrypt"),
    derive("traffic", other, aes, "decrypt"),
  ]);
  const proofData = (purpose, sender) => pack(version, purpose, sender, transcriptHash);
  const sign = async (key, purpose) => hex(await subtle.sign("HMAC", key, proofData(purpose, role)));
  const verify = (key, purpose, value) => typeof value === "string" && proofPattern.test(value) &&
    subtle.verify("HMAC", key, hexBytes(value), proofData(purpose, other));

  function envelope(sender, sequence) {
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, sequence);
    return {
      name: "AES-GCM", iv, tagLength: 128,
      additionalData: pack(version, "text", id, transcriptHash, sender, String(sequence)),
    };
  }

  let authenticated = false;
  let localConfirmation = false, peerConfirmation = false;
  let nextSend = 1, nextReceive = 1;
  let lastFileSent = 0, lastFileReceived = 0;
  let fileEncrypt, fileDecrypt;
  function requireActive(sequence, next) {
    if (!authenticated || !localConfirmation || !peerConfirmation || sequence !== next || next > maxSequence)
      throw Error("Protected transfer unavailable");
  }

  function fileEnvelope(descriptor, sender, previous) {
    const { id: fileId, index, role: fileRole } = descriptor ?? {};
    if (!authenticated || !localConfirmation || !peerConfirmation || fileRole !== sender ||
        typeof fileId !== "string" || !/^[0-9a-f]{32}$/.test(fileId) ||
        !Number.isInteger(index) || index <= previous || index > maxSequence)
      throw Error("Protected file transfer unavailable");
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, index);
    return {
      name: "AES-GCM", iv, tagLength: 128,
      additionalData: pack(fileVersion, "file", id, transcriptHash, sender, fileId, String(index)),
    };
  }

  return {
    auth: () => sign(authKey, "qr-auth"),
    async verifyAuth(proof) {
      authenticated = await verify(authKey, "qr-auth", proof);
      return authenticated;
    },
    async confirm() {
      if (!authenticated) throw Error("Peer not authenticated");
      const proof = await sign(confirmKey, "key-confirmed");
      localConfirmation = true;
      return proof;
    },
    async verifyConfirm(proof) {
      peerConfirmation = authenticated && await verify(peerConfirmKey, "key-confirmed", proof);
      return peerConfirmation;
    },
    async seal(sequence, text) {
      requireActive(sequence, nextSend);
      if (typeof text !== "string" || /[\uD800-\uDFFF]/u.test(text)) throw Error("Invalid text");
      const plaintext = encoder.encode(text);
      if (!plaintext.length || plaintext.length > maxTextBytes) throw Error("Invalid text length");
      // Reserve the nonce synchronously. A failed encryption must never reuse it.
      nextSend++;
      return base64Url(await subtle.encrypt(envelope(role, sequence), encrypt, plaintext));
    },
    async open(sequence, ciphertext) {
      requireActive(sequence, nextReceive);
      const encrypted = readCiphertext(ciphertext);
      nextReceive++;
      return decoder.decode(await subtle.decrypt(envelope(other, sequence), decrypt, encrypted));
    },
    async sealFile(descriptor, bytes) {
      const parameters = fileEnvelope(descriptor, role, lastFileSent);
      // A cancelled transfer may leave a gap. It can never make a nonce available again.
      lastFileSent = descriptor.index;
      fileEncrypt ??= derive("file-traffic", role, aes, "encrypt");
      return subtle.encrypt(parameters, await fileEncrypt, bytes);
    },
    async openFile(descriptor, bytes) {
      const parameters = fileEnvelope(descriptor, other, lastFileReceived);
      lastFileReceived = descriptor.index;
      fileDecrypt ??= derive("file-traffic", other, aes, "decrypt");
      return subtle.decrypt(parameters, await fileDecrypt, bytes);
    },
  };
}
