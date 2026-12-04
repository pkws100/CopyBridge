// Test fixture loaded directly by Playwright. No application route serves this file.
"use strict";
const ui = id => document.getElementById(id);
const fixtures = {host: "Test A → B\n  Grüße 🌍\r\n", guest: "Test B → A\n  Rückweg 🌱\r\n"};
let session, role, other, deadline, channel, pc, localOK = false, remoteOK = false, closed = false;
function stop(reason) {
  if (closed) return;
  closed = true;
  ui("status").textContent = reason;
  for (const id of ["approve", "join", "send", "deny"]) ui(id).disabled = true;
  for (const id of ["received", "fingerprint", "code"]) ui(id).textContent = "";
  ui("comparison").value = ui("joinCode").value = "";
  channel?.close();
  pc?.close();
}
function live() {
  if (!closed && Date.now() >= deadline) stop("Abgelaufen");
  return !closed;
}
function ready() {
  return live() && localOK && remoteOK && channel?.readyState === "open";
}
function update() {
  ui("send").disabled = !ready();
  if (ready()) ui("status").textContent = "Beidseitig freigegeben";
}
function frame(type, value) {
  channel.send(JSON.stringify({v:1, session, role, type, value}));
}
function bind(dc) {
  if (channel || dc.label !== "copybridge-dev-v1") return stop("Kanalfehler");
  channel = dc;
  dc.onclose = () => stop("Beendet");
  dc.onerror = () => stop("Kanalfehler");
  dc.onmessage = event => {
    if (!live()) return;
    try {
      const m = JSON.parse(event.data);
      if (m.v !== 1 || m.session !== session || m.role !== other) throw Error();
      if (m.type === "approve" && m.value === ui("fingerprint").textContent && !remoteOK) {
        remoteOK = true;
        update();
      } else if (m.type === "text" && ready() && m.value === fixtures[other]) {
        ui("received").textContent = m.value;
      } else stop("Kanalfehler");
    } catch { stop("Kanalfehler"); }
  };
  dc.onopen = async () => {
    try {
      function fp(description) {
        const lines = description.sdp.split(/\r?\n/).filter(s => s.startsWith("a=fingerprint:"));
        if (lines.length !== 1 || !/^a=fingerprint:sha-256 (?:[\da-f]{2}:){31}[\da-f]{2}$/i.test(lines[0])) throw Error();
        return lines[0].split(" ")[1].toUpperCase();
      }
      const host = fp(role === "host" ? pc.localDescription : pc.remoteDescription);
      const guest = fp(role === "guest" ? pc.localDescription : pc.remoteDescription);
      const transcript = JSON.stringify(["CopyBridge-DEV",1,"manual",session,"host",host,"guest",guest]);
      const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(transcript));
      if (!live()) return;
      const digits = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,"0")).join("").toUpperCase();
      ui("fingerprint").textContent = digits.match(/.{4}/g).join("-");
      ui("approve").disabled = false;
      ui("status").textContent = "Vollständig vergleichen";
    } catch { stop("Kanalfehler"); }
  };
}
function setup(config) {
  if (pc) throw Error("single session only");
  ({session, role, deadline} = config);
  other = role === "host" ? "guest" : "host";
  ui("join").hidden = ui("joinCode").hidden = role === "host";
  if (role === "host") ui("code").textContent = config.code;
  pc = new RTCPeerConnection({iceServers:[]});
  pc.ondatachannel = e => bind(e.channel);
  setTimeout(() => stop("Abgelaufen"), Math.max(0, deadline-Date.now()));
}
async function localDescription() {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== "complete") await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("ICE collection timed out")), 5000);
    const done = () => {
      if (pc.iceGatheringState === "complete") {
        pc.removeEventListener("icegatheringstatechange", done);
        clearTimeout(timeout);
        resolve();
      }
    };
    pc.addEventListener("icegatheringstatechange", done);
    done();
  });
  return pc.localDescription.toJSON();
}
async function offer() { bind(pc.createDataChannel("copybridge-dev-v1")); return localDescription(); }
async function answer(description) { await pc.setRemoteDescription(description); return localDescription(); }
ui("join").onclick = async () => {
  if (await window.reserve(ui("joinCode").value)) ui("join").disabled = true;
  else stop("Beitritt abgelehnt");
};
ui("deny").onclick = () => stop("Abgelehnt");
ui("approve").onclick = () => {
  if (!live() || localOK || !ui("fingerprint").textContent) return;
  if (ui("comparison").value.trim().toUpperCase() !== ui("fingerprint").textContent) return stop("Falsche Gegenstelle");
  localOK = true;
  ui("approve").disabled = true;
  frame("approve", ui("fingerprint").textContent);
  update();
};
ui("send").onclick = () => { if (ready()) frame("text", fixtures[role]); };
