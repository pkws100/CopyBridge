const el = (id) => document.getElementById(id);
const labels = {
  de: [
    "English",
    "Neue Session",
    "Session beenden",
    "Testbetrieb: Beitritt und Textübertragung sind gesperrt.",
    "Testsitzung läuft.",
    "Session beendet oder abgelaufen.",
    "Anfrage fehlgeschlagen.",
  ],
  en: [
    "Deutsch",
    "New session",
    "End session",
    "Test instance: joining and text transfer are disabled.",
    "Test session running.",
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
  ["language", "create", "end", "notice"].forEach(
    (id, i) => (el(id).textContent = labels[language][i]),
  );
  el("status").textContent = labels[language][message] || "";
  el("room").hidden = !session;
  el("home").hidden = !!session;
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
  message = 5;
  el("clock").textContent = "";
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
    await api(
      "/" + current.id + "/state",
      "GET",
      undefined,
      current.token,
    );
    if (session !== current) return;
    message = 4;
  } catch (err) {
    if (session !== current) return;
    if (err.status === 401) return clear();
    message = 6;
    delay = 3000;
  }
  render();
  timer = setTimeout(() => poll(current), delay);
}
async function enter() {
  if (pending || session) return;
  pending = true;
  try {
    session = await api("", "POST", {});
    render();
    poll(session);
  } catch {
    message = 6;
    render();
  } finally {
    pending = false;
  }
}
el("language").onclick = () => {
  language = language === "de" ? "en" : "de";
  render();
};
el("create").onclick = enter;
el("end").onclick = async () => {
  const current = session;
  try {
    await api("/" + current.id, "DELETE", undefined, current.token);
    if (session === current) clear();
  } catch {
    message = 6;
    render();
  }
};
render();
