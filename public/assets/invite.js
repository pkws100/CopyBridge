import { qrcode } from "./qrcode.mjs";

const inviteFragment = "#join=";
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

export function takeInviteFromUrl() {
  const url = new URL(location.href);
  if (!url.hash.startsWith(inviteFragment)) return undefined;
  const encoded = url.hash.slice(inviteFragment.length);
  url.hash = "";
  history.replaceState(history.state, "", url);
  try {
    return normalizeInviteCode(decodeURIComponent(encoded));
  } catch {
    return "";
  }
}

export function drawInviteQr(canvas, code) {
  const context = canvas.getContext("2d");
  if (!context) return false;
  const compact = normalizeInviteCode(code);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!compact) return false;

  const qr = qrcode(0, "M");
  qr.addData(`${location.origin}/${inviteFragment}${compact}`);
  qr.make();
  const modules = qr.getModuleCount();
  const totalModules = modules + 2 * quietZone;
  const scale = Math.max(1, Math.floor(Math.min(canvas.width, canvas.height) / totalModules));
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
