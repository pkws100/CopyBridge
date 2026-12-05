import { openSession, sessionRequest } from "./assets/api.js";
import {
  controls,
  note,
  resetView,
  setEntryPending,
  showPaired,
  showReceived,
  showRoom,
} from "./assets/view.js";

let session, pendingEntry, pollTimer;

function clear(message, focusEntry = false) {
  session = undefined;
  pendingEntry = undefined;
  clearTimeout(pollTimer);
  resetView(message, focusEntry);
}

function clearRevokedSession(current) {
  clear(current.ending ? "Sitzung beendet." : "Sitzung beendet oder abgelaufen.", current.ending);
}

async function poll(current) {
  if (session !== current) return;
  if (Date.now() >= current.deadline * 1000) {
    clear("Sitzung abgelaufen.");
    return;
  }

  try {
    const { state } = await sessionRequest(current, "/state");
    if (session !== current) return;
    if (state === "PAIRED") {
      if (!current.paired) {
        current.paired = true;
        showPaired();
      }
      const { text } = await sessionRequest(current, `/next/${current.next}`);
      if (session !== current) return;
      if (typeof text === "string") {
        current.next++;
        showReceived(text);
      }
    }
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    note("Verbindung unterbrochen. Neuer Versuch läuft.");
  }

  pollTimer = setTimeout(() => poll(current), 800);
}

async function enter(code) {
  if (session || pendingEntry) return;
  const attempt = {};
  pendingEntry = attempt;
  setEntryPending(true);

  try {
    const data = await openSession(code);
    if (pendingEntry !== attempt) return;
    const { id, token, deadline } = data;
    session = { id, token, deadline, paired: false, ending: false, next: 1, index: 1 };
    showRoom(data);
    void poll(session);
  } catch (error) {
    if (pendingEntry !== attempt) return;
    note(error.status === 429
      ? "Zu viele Versuche. Bitte später erneut versuchen."
      : "Sitzung konnte nicht geöffnet werden. Einmalcode prüfen.");
  } finally {
    if (pendingEntry === attempt) {
      pendingEntry = undefined;
      setEntryPending(false);
    }
  }
}

controls.create.addEventListener("click", () => enter());
controls.join.addEventListener("submit", event => {
  event.preventDefault();
  void enter(controls.code.value.trim().toUpperCase());
});

controls.send.addEventListener("click", async () => {
  const current = session;
  const text = controls.draft.value;
  if (!current?.paired || controls.send.disabled || !text) return;
  if (new TextEncoder().encode(text).length > 8192) {
    note("Maximal 8192 Byte pro Text.");
    return;
  }

  controls.send.disabled = true;
  try {
    await sessionRequest(current, "/send", "POST", { index: current.index, text });
    if (session === current) {
      current.index++;
      note(current.index > 32 ? "Sendelimit erreicht." : "Text gesendet.");
    }
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    note("Versand fehlgeschlagen. Unveränderten Text erneut senden.");
  } finally {
    if (session === current) controls.send.disabled = current.index > 32;
  }
});

controls.copy.addEventListener("click", async () => {
  const current = session;
  if (!current || controls.copy.disabled) return;
  try {
    await navigator.clipboard.writeText(controls.received.value);
    if (session === current) note("Kopiert.");
  } catch {
    if (session !== current) return;
    controls.received.focus();
    controls.received.select();
    note("Text markiert. Bitte über das Gerätemenü kopieren.");
  }
});

controls.end.addEventListener("click", async () => {
  const current = session;
  if (!current || current.ending) return;
  current.ending = true;
  controls.end.disabled = true;
  try {
    await sessionRequest(current, "", "DELETE");
    if (session === current) clear("Sitzung beendet.", true);
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    current.ending = false;
    controls.end.disabled = false;
    note("Beenden fehlgeschlagen. Bitte erneut versuchen.");
  }
});

window.addEventListener("pagehide", () => clear(""));
