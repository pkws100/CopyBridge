import { qrcode } from "./qrcode.mjs";

const inviteFragment = "#join=";
const protectedFragment = "#secure=";
const appPaths = new Set(["/", "/de/", "/en/"]);
const quietZone = 4;

export function normalizeInviteCode(value) {
  if (typeof value !== "string") return "";
  const compact = value.replace(/[\s-]/g, "");
  return /^[0-9A-HJKMNP-TV-Z]{8}$/i.test(compact) ? compact.toUpperCase() : "";
}

export function formatInviteCode(code) {
  const compact = normalizeInviteCode(code);
  return compact ? `${compact.slice(0, 4)} ${compact.slice(4)}` : "";
}

function invitationPrefix(hash) {
  return [protectedFragment, inviteFragment].find(prefix => hash.startsWith(prefix));
}

function decodeInvite(encoded, prefix) {
  if (prefix === protectedFragment) {
    const parts = /^([a-f0-9]{32})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(encoded);
    return parts ? { id: parts[1], rendezvous: parts[2], secret: parts[3] } : null;
  }
  try {
    return normalizeInviteCode(decodeURIComponent(encoded));
  } catch {
    return "";
  }
}

export function takeInviteFromUrl() {
  const url = new URL(location.href);
  const prefix = invitationPrefix(url.hash);
  if (!prefix) return undefined;
  const encoded = url.hash.slice(prefix.length);
  url.hash = "";
  history.replaceState(history.state, "", url.href);
  return decodeInvite(encoded, prefix);
}

export function parseScannedInvite(input, origin = location.origin) {
  if (typeof input !== "string") return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  // Match exactly what the app can issue, without queries, userinfo, or path normalization.
  if (url.origin !== origin || !appPaths.has(url.pathname) ||
      input !== `${origin}${url.pathname}${url.hash}`) return null;
  const prefix = invitationPrefix(url.hash);
  return prefix ? decodeInvite(url.hash.slice(prefix.length), prefix) || null : null;
}

export function protectedInviteUrl(id, rendezvous, secret) {
  return `${location.origin}/${protectedFragment}${id}.${rendezvous}.${secret}`;
}

export function quickInviteUrl(code) {
  return `${location.origin}/${inviteFragment}${code}`;
}

export function drawInviteQr(canvas, url) {
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!url) return false;

  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const modules = qr.getModuleCount();
  const totalModules = modules + 2 * quietZone;
  const scale = Math.max(1, Math.floor(240 / totalModules));
  const size = totalModules * scale;

  canvas.width = canvas.height = size;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.fillStyle = "#000";
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (qr.isDark(row, column)) {
        context.fillRect((column + quietZone) * scale, (row + quietZone) * scale, scale, scale);
      }
    }
  }
  return true;
}
