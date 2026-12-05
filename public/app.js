import { openSession, sessionRequest } from "./assets/api.js";
import { setLanguage } from "./assets/i18n.js";
import { normalizeInviteCode, takeInviteFromUrl } from "./assets/invite.js";
import {
  controls,
  languageOptions,
  note,
  renderLanguage,
  renderTerms,
  resetView,
  setEntryDisabled,
  showConnection,
  showInvite,
  showInviteAction,
  showInviteRemaining,
  showPaired,
  showReceived,
  showRoom,
} from "./assets/view.js";

let session, pendingEntry, pendingInvite, pollTimer, inviteTimer;
let acceptedTerms = false;

function updateEntryControls() {
  setEntryDisabled(!acceptedTerms || Boolean(pendingEntry));
}

function clear(noticeKey, focusEntry = false) {
  session = undefined;
  pendingEntry = undefined;
  pendingInvite = undefined;
  clearTimeout(pollTimer);
  clearTimeout(inviteTimer);
  resetView(noticeKey, focusEntry);
  updateEntryControls();
}

function clearRevokedSession(current) {
  clear(current.ending ? "sessionEnded" : "sessionRevoked", current.ending);
}

function updateInviteAction(current) {
  const available = current.paired && current.canInvite && current.deviceCount < 4;
  const disabled = current.ending || current.invitePending || Boolean(current.additionalInvite);
  showInviteAction(available, disabled);
}

function inviteSeconds(additionalInvite) {
  if (!additionalInvite) return;
  return Math.max(0, Math.ceil(additionalInvite.expiresAt - Date.now() / 1000));
}

function clearAdditionalInvite(current) {
  current.additionalInvite = undefined;
  clearTimeout(inviteTimer);
  showInvite("");
}

function updateInviteCountdown(current) {
  if (session !== current || !current.additionalInvite) return;
  const seconds = inviteSeconds(current.additionalInvite);
  if (!seconds) {
    clearAdditionalInvite(current);
    updateInviteAction(current);
    note("inviteExpired");
    return;
  }
  showInviteRemaining(seconds);
  const delay = Math.min(1000, current.additionalInvite.expiresAt * 1000 - Date.now());
  inviteTimer = setTimeout(() => updateInviteCountdown(current), delay);
}

function updatePairedRoom(current, state) {
  const reportedCount = Number.isInteger(state.deviceCount) ? state.deviceCount : 2;
  current.deviceCount = Math.max(current.deviceCount, reportedCount);
  current.canInvite = state.canInvite === true;
  if (!current.paired) {
    current.paired = true;
    showPaired(current.deviceCount);
  } else {
    showConnection(current.deviceCount);
  }

  if (current.additionalInvite && current.deviceCount > current.additionalInvite.deviceCount) {
    clearAdditionalInvite(current);
    note("additionalDeviceJoined");
  }
  updateInviteAction(current);
}

async function poll(current) {
  if (session !== current) return;
  if (Date.now() >= current.deadline * 1000) {
    clear("sessionExpired");
    return;
  }

  try {
    const state = await sessionRequest(current, "/state");
    if (session !== current) return;
    if (state.state === "PAIRED") {
      updatePairedRoom(current, state);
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
    note("networkInterrupted");
  }

  pollTimer = setTimeout(() => poll(current), 800);
}

async function enter(code) {
  if (session || pendingEntry || !acceptedTerms) return;
  const attempt = {};
  pendingEntry = attempt;
  updateEntryControls();

  try {
    const data = await openSession(code);
    if (pendingEntry !== attempt) return;
    const { id, token, deadline } = data;
    session = {
      id, token, deadline, paired: false, ending: false, next: 1, index: 1,
      deviceCount: 1, canInvite: false, invitePending: false,
    };
    showRoom(data);
    void poll(session);
  } catch (error) {
    if (pendingEntry !== attempt) return;
    note(error.status === 429 ? "tooManyAttempts" : "sessionOpenFailed");
  } finally {
    if (pendingEntry === attempt) {
      pendingEntry = undefined;
      updateEntryControls();
    }
  }
}

renderLanguage();
for (const option of languageOptions) {
  option.addEventListener("click", () => {
    setLanguage(option.dataset.language);
    renderLanguage({
      deadline: session?.deadline,
      deviceCount: session?.deviceCount,
      inviteSeconds: inviteSeconds(session?.additionalInvite),
    });
  });
}

controls.create.addEventListener("click", () => enter());
controls.join.addEventListener("submit", event => {
  event.preventDefault();
  if (!acceptedTerms) return;
  const code = normalizeInviteCode(controls.code.value);
  if (code) void enter(code);
  else note("invalidInvite");
});

controls.acceptTerms?.addEventListener("click", event => {
  if (!event.isTrusted || acceptedTerms) return;
  acceptedTerms = true;
  renderTerms(true);
  updateEntryControls();
  const code = pendingInvite;
  pendingInvite = undefined;
  if (code) {
    note();
    void enter(code);
  }
});

renderTerms(false);
updateEntryControls();

controls.inviteMore?.addEventListener("click", async () => {
  const current = session;
  if (!current || controls.inviteMore.hidden || controls.inviteMore.disabled) return;
  current.invitePending = true;
  updateInviteAction(current);
  try {
    const data = await sessionRequest(current, "/invite", "POST");
    if (session !== current) return;
    const code = normalizeInviteCode(data.code);
    const { deviceCount } = data;
    const expiresAt = Math.min(data.expiresAt, current.deadline);
    if (!code || !Number.isFinite(expiresAt) || !Number.isInteger(deviceCount)) {
      note("inviteFailed");
      return;
    }
    if (current.deviceCount > deviceCount) return;

    current.deviceCount = deviceCount;
    showConnection(deviceCount);
    current.additionalInvite = { expiresAt, deviceCount };
    showInvite(code);
    note("inviteReady");
    updateInviteCountdown(current);
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    note(error.status === 429 ? "tooManyAttempts" : "inviteFailed");
  } finally {
    if (session === current) {
      current.invitePending = false;
      updateInviteAction(current);
    }
  }
});

controls.send.addEventListener("click", async () => {
  const current = session;
  const text = controls.draft.value;
  if (!current?.paired || controls.send.disabled || !text) return;
  if (new TextEncoder().encode(text).length > 8192) {
    note("messageTooLarge");
    return;
  }

  controls.send.disabled = true;
  try {
    await sessionRequest(current, "/send", "POST", { index: current.index, text });
    if (session === current) {
      current.index++;
      note(current.index > 32 ? "sendLimit" : "sent");
    }
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    note("sendFailed");
  } finally {
    if (session === current) controls.send.disabled = current.index > 32;
  }
});

controls.copy.addEventListener("click", async () => {
  const current = session;
  if (!current || controls.copy.disabled) return;
  try {
    await navigator.clipboard.writeText(controls.received.value);
    if (session === current) note("copied");
  } catch {
    if (session !== current) return;
    controls.received.focus();
    controls.received.select();
    note("copyFallback");
  }
});

controls.end.addEventListener("click", async () => {
  const current = session;
  if (!current || current.ending) return;
  current.ending = true;
  controls.end.disabled = true;
  updateInviteAction(current);
  try {
    await sessionRequest(current, "", "DELETE");
    if (session === current) clear("sessionEnded", true);
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clearRevokedSession(current);
      return;
    }
    current.ending = false;
    controls.end.disabled = false;
    updateInviteAction(current);
    note("endFailed");
  }
});

window.addEventListener("pagehide", () => clear());

function joinFromFragment() {
  const code = takeInviteFromUrl();
  if (code === undefined || session || pendingEntry) return;
  if (!acceptedTerms) {
    pendingInvite = code;
    note(code ? "termsInviteWaiting" : "invalidInvite");
    return;
  }
  if (code) void enter(code);
  else note("invalidInvite");
}

window.addEventListener("hashchange", joinFromFragment);
joinFromFragment();
