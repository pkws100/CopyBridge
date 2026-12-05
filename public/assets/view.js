const byId = id => document.getElementById(id);

export const controls = {
  create: byId("create"),
  join: byId("join"),
  code: byId("code"),
  draft: byId("draft"),
  send: byId("send"),
  received: byId("received"),
  copy: byId("copy"),
  end: byId("end"),
};

const entry = byId("entry");
const room = byId("room");
const invite = byId("invite");
const invitePanel = byId("invite-panel");
const connectionState = byId("connection-state");
const deadlineText = byId("deadline");
const status = byId("status");

export function note(message) {
  status.textContent = message;
}

export function setEntryPending(pending) {
  for (const button of entry.querySelectorAll("button")) button.disabled = pending;
}

function showInvite(code) {
  invite.textContent = code;
  if (invitePanel) invitePanel.hidden = !code;
}

export function showRoom({ code, deadline }) {
  controls.code.value = "";
  entry.hidden = true;
  room.hidden = false;
  room.dataset.state = "waiting";
  if (connectionState) connectionState.textContent = "Wartet auf Beitritt";
  showInvite(code || "");
  deadlineText.textContent = `Endet um ${new Date(deadline * 1000).toLocaleTimeString()}.`;
  controls.end.disabled = false;
  note("Warte auf das zweite Gerät.");
  byId("room-heading")?.focus();
}

export function showPaired() {
  room.dataset.state = "paired";
  if (connectionState) connectionState.textContent = "Verbunden";
  showInvite("");
  controls.send.disabled = false;
  note("Beide Geräte sind verbunden.");
}

export function showReceived(text) {
  controls.received.value = text;
  controls.copy.disabled = false;
  note("Text empfangen.");
}

export function resetView(message, focusEntry) {
  for (const control of [controls.code, controls.draft, controls.received]) control.value = "";
  showInvite("");
  deadlineText.textContent = "";
  if (connectionState) connectionState.textContent = "";
  delete room.dataset.state;
  controls.send.disabled = true;
  controls.copy.disabled = true;
  controls.end.disabled = true;
  room.hidden = true;
  entry.hidden = false;
  setEntryPending(false);
  note(message);
  if (focusEntry) byId("entry-heading")?.focus();
}
