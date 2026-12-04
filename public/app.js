const $ = id => document.getElementById(id);
const api = "/api/v1/sessions";
let room, pollTimer;
const note = value => { $("status").textContent = value; };
function clear(message) {
  room = undefined;
  clearTimeout(pollTimer);
  for (const id of ["code","draft","received"]) $(id).value = "";
  $("invite").textContent = "";
  $("deadline").textContent = "";
  $("send").disabled = $("copy").disabled = true;
  $("entry").hidden = false;
  $("room").hidden = true;
  note(message);
}
async function request(path, method, data, token) {
  const headers = {};
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(path, {method, headers, body:JSON.stringify(data), cache:"no-store", credentials:"omit"});
  if (!res.ok) throw Object.assign(new Error(), {status:res.status});
  return res.json();
}
const call = (r, suffix, method = "GET", data) => request(api+"/"+r.id+suffix,method,data,r.token);
async function poll(r) {
  if (room !== r) return;
  if (Date.now() >= r.deadline*1000) return clear("Sitzung abgelaufen.");
  try {
    const {state} = await call(r,"/state");
    if (room !== r) return;
    if (state === "PAIRED") {
      if (!r.paired) {
        r.paired = true;
        $("invite").textContent = "";
        $("send").disabled = false;
        note("Beide Geräte sind verbunden.");
      }
      const {text} = await call(r,"/next/"+r.next);
      if (room !== r) return;
      if (typeof text === "string") {
        $("received").value = text;
        $("copy").disabled = false;
        r.next++;
        note("Text empfangen.");
      }
    }
  } catch (e) {
    if (room === r && e.status === 401) return clear("Sitzung beendet oder abgelaufen.");
    if (room === r) note("Verbindung unterbrochen. Neuer Versuch läuft.");
  }
  if (room === r) pollTimer = setTimeout(() => poll(r), 800);
}
async function enter(join) {
  const controls = $("entry").querySelectorAll("button");
  controls.forEach(b => b.disabled = true);
  try {
    const data = await request(api+(join?"/join":""),"POST",join?{code:$("code").value.trim().toUpperCase()}:{});
    room = {...data, next:1, index:1};
    $("code").value = "";
    $("entry").hidden = true;
    $("room").hidden = false;
    $("invite").textContent = data.code || "";
    $("deadline").textContent = "Endet um "+new Date(data.deadline*1000).toLocaleTimeString()+".";
    note("Warte auf das zweite Gerät.");
    poll(room);
  } catch (e) { note(e.status === 429 ? "Zu viele Versuche. Bitte später erneut versuchen." : "Sitzung konnte nicht geöffnet werden. Einmalcode prüfen."); }
  finally { controls.forEach(b => b.disabled = false); }
}
$("create").onclick = () => enter(false);
$("join").onsubmit = e => { e.preventDefault(); enter(true); };
$("send").onclick = async () => {
  const r = room, text = $("draft").value;
  if (!r?.paired || !text) return;
  if (new TextEncoder().encode(text).length > 8192) return note("Maximal 8192 Byte pro Text.");
  $("send").disabled = true;
  try {
    await call(r,"/send","POST",{index:r.index,text});
    if (room === r) { r.index++; note(r.index > 32 ? "Sendelimit erreicht." : "Text gesendet."); }
  } catch (e) {
    if (room === r && e.status === 401) return clear("Sitzung beendet oder abgelaufen.");
    if (room === r) note("Versand fehlgeschlagen. Unveränderten Text erneut senden.");
  } finally { if (room === r) $("send").disabled = r.index > 32; }
};
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("received").value); note("Kopiert."); }
  catch { $("received").focus(); $("received").select(); note("Text markiert. Bitte über das Gerätemenü kopieren."); }
};
$("end").onclick = async () => {
  const r = room;
  try { await call(r,"","DELETE"); if (room === r) clear("Sitzung beendet."); }
  catch (e) { if (room === r) { if (e.status === 401) clear("Sitzung beendet."); else note("Beenden fehlgeschlagen. Bitte erneut versuchen."); } }
};
window.addEventListener("pagehide", () => clear(""));
