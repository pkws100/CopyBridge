const el = (id) => document.getElementById(id);
const labels = {
  de: [
    "English",
    "Neue Session",
    "Beitrittscode",
    "Session beitreten",
    "Session beenden",
    "Nur Gerätezuordnung. Pairing und Textübertragung sind gesperrt.",
    "Wartet auf zweites Gerät.",
    "Zweites Gerät reserviert.",
    "Session beendet oder abgelaufen.",
    "Anfrage fehlgeschlagen.",
  ],
  en: [
    "Deutsch",
    "New session",
    "Join code",
    "Join session",
    "End session",
    "Device reservation only. Pairing and text transfer are disabled.",
    "Waiting for second device.",
    "Second device reserved.",
    "Session ended or expired.",
    "Request failed.",
  ],
};
let language = "de",
  session,
  timer,
  message,
  pending = false;
function render() {
  document.documentElement.lang = language;
  ["language", "create", "label", "join", "end", "notice"].forEach(
    (id, i) => (el(id).textContent = labels[language][i]),
  );
  el("status").textContent = labels[language][message] || "";
  el("room").hidden = !session;
  el("home").hidden = !!session;
  el("invite").textContent = session?.code?.replace(/^(....)/, "$1-") || "";
}
async function api(path, method = "GET", payload, token) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (payload) headers["Content-Type"] = "application/json";
  const res = await fetch("/api/v1/sessions" + path, {
    method,
    headers,
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Object.assign(Error(), { status: res.status });
  const data = await res.json();
  if (data.deadline !== undefined) {
    const serverTime = Date.parse(res.headers.get("Date"));
    if (!Number.isFinite(serverTime)) throw Error();
    data.expiresAt = performance.now() + data.deadline * 1000 - serverTime;
  }
  return data;
}
function clear() {
  clearTimeout(timer);
  session = null;
  message = 8;
  el("clock").textContent = "";
  el("code").value = "";
  render();
}
async function poll(current) {
  if (session !== current) return;
  const left = Math.max(0, Math.ceil((current.expiresAt - performance.now()) / 1000));
  if (!left) return clear();
  el("clock").textContent =
    Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  let delay = 1000;
  try {
    const state = await api(
      "/" + current.id + "/state",
      "GET",
      undefined,
      current.token,
    );
    if (session !== current) return;
    message = state.state === "PENDING" ? 7 : 6;
  } catch (err) {
    if (session !== current) return;
    if (err.status === 401) return clear();
    message = 9;
    delay = 3000;
  }
  render();
  timer = setTimeout(() => poll(current), delay);
}
async function enter(join) {
  if (pending || session) return;
  pending = true;
  try {
    const code = el("code").value.trim().replace("-", "").toUpperCase();
    session = await api(join ? "/join" : "", "POST", join ? { code } : {});
    el("code").value = "";
    render();
    poll(session);
  } catch {
    message = 9;
    render();
  } finally {
    pending = false;
  }
}
el("language").onclick = () => {
  language = language === "de" ? "en" : "de";
  render();
};
el("create").onclick = () => enter(false);
el("join").onclick = () => enter(true);
el("end").onclick = async () => {
  const current = session;
  try {
    await api("/" + current.id, "DELETE", undefined, current.token);
    if (session === current) clear();
  } catch {
    message = 9;
    render();
  }
};
render();
