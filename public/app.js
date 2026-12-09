import { hasClockMismatch, joinProtected, openSession, sessionRequest, SessionTransportError } from "./assets/api.js?v=20";
import { createFileTransfer } from "./assets/file-transfer.js?v=20";
import { setLanguage } from "./assets/i18n.js?v=20";
import { normalizeInviteCode, protectedInviteUrl, takeInviteFromUrl } from "./assets/invite.js?v=12";
import { prepareProtection, protectedRequest, verifyProtectedRoom } from "./assets/protected-room.js?v=20";
import { editedDraft, pastedDraft, rawOffset } from "./assets/protected-text.js?v=7";
import { setupQrScanner } from "./assets/qr-scanner.js?v=20";
import { setupShareTarget } from "./assets/share-target.js?v=20";
import {
  controls,
  languageOptions,
  note,
  noteInviteCopy,
  renderLanguage,
  renderTerms,
  resetView,
  setClockWarning,
  setEntryDisabled,
  showConnection,
  showInvite,
  showInviteAction,
  showInviteRemaining,
  showMode,
  showPaired,
  showProtectedPending,
  showReceived,
  showRoom,
} from "./assets/view.js?v=20";

const sessionKey = "copybridge.session";
let session, pendingEntry, pendingInvite, pollTimer, inviteTimer, expiryTimer, handshakeTimer;
let acceptedTerms = false;
let pendingTermsAction;
let suspended = false;

const attachments = createFileTransfer({
  isCurrent: current => session === current,
  canReceive: current => canPoll(current) && !current.reconnecting,
  onIntegrityFailure: current => closeProtected(current),
  onRender: () => shareTarget.refresh(),
});
const shareTarget = setupShareTarget({
  currentSession: () => session && Date.now() < session.deadline * 1000 ? session : undefined,
  canStage: attachments.canStageSharedFile,
  stage: attachments.stageSharedFile,
});

function canEnterSession() {
  return acceptedTerms && !pendingEntry && !session;
}

const qrScanner = setupQrScanner({
  canJoin: canEnterSession,
  onInvite(invite) {
    if (!canEnterSession()) return;
    pendingInvite = invite;
    usePendingInvite();
  },
  onError(key) {
    note(key);
    controls.code.focus();
  },
});

function updateEntryControls() {
  const disabled = Boolean(pendingEntry || session);
  if (disabled) qrScanner.stop();
  renderTerms(!acceptedTerms && !session);
  setEntryDisabled(disabled);
}

function forgetSession() {
  try {
    sessionStorage.removeItem(sessionKey);
  } catch {
    // The browser may block access to tab storage.
  }
}

function readSession() {
  try {
    const raw = sessionStorage.getItem(sessionKey);
    if (raw === null) return;
    const saved = JSON.parse(raw);
    if (typeof saved?.id === "string" && /^[a-f0-9]{32}$/.test(saved.id) &&
        typeof saved.token === "string" && /^[\w-]{43}$/.test(saved.token) &&
        Number.isSafeInteger(saved.deadline) && saved.deadline > 0) {
      return { id: saved.id, token: saved.token, deadline: saved.deadline };
    }
  } catch {
    // Invalid data or unavailable storage cannot resume a session.
  }
  forgetSession();
}

function saveSession({ id, token, deadline }) {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify({ id, token, deadline }));
    return true;
  } catch {
    return false;
  }
}

function resetSessionView(noticeKey, focusEntry) {
  session = undefined;
  pendingEntry = undefined;
  attachments.reset();
  clearTimeout(pollTimer);
  clearTimeout(inviteTimer);
  clearTimeout(expiryTimer);
  clearTimeout(handshakeTimer);
  resetView(noticeKey, focusEntry);
  updateEntryControls();
}

function clear(noticeKey, focusEntry) {
  if (!session?.restoring) pendingInvite = undefined;
  if (history.state?.copybridgeProtected) setProtectedPage(false);
  forgetSession();
  resetSessionView(noticeKey, focusEntry);
  usePendingInvite();
}

function setProtectedPage(enabled) {
  const state = { ...history.state };
  if (enabled) state.copybridgeProtected = true;
  else delete state.copybridgeProtected;
  history.replaceState(state, "");
}

function revokeProtected(current) {
  return sessionRequest(current, "", "DELETE", undefined, { keepalive: true }).catch(() => {});
}

function closeProtected(current, noticeKey = current.paired ? "protectedFailed" : "protectedPairingFailed") {
  if (session !== current) return;
  void revokeProtected(current);
  clear(noticeKey, true);
}

function beginProtection(current) {
  current.protected = true;
  forgetSession();
  setProtectedPage(true);
  controls.resumeUnavailable.hidden = true;
  current.protection.draft = "";
  handshakeTimer = setTimeout(() => closeProtected(current), 60000);
  showProtectedPending();
}

function applyOffer(current, protection, { rendezvous, secureToken }) {
  if (!/^[a-f0-9]{32}$/.test(rendezvous) || !/^[\w-]{43}$/.test(secureToken)) throw Error();
  current.protection = protection;
  current.secureToken = secureToken;
  return protectedInviteUrl(current.id, rendezvous, protection.secret);
}

function activate({ id, token, deadline }, restoring = false) {
  const current = {
    id, token, deadline, restoring, paired: false, ending: false, sending: false, next: 1, index: 1,
    deviceCount: 1, canInvite: false, invitePending: false,
  };
  session = current;
  expiryTimer = setTimeout(() => {
    if (session === current) clear("sessionExpired");
  }, Math.min(600000, Math.max(0, deadline * 1000 - Date.now())));
  updateEntryControls();
  shareTarget.refresh();
  return current;
}

function updateSendControl(current) {
  controls.send.disabled = !current.paired || current.ending || current.sending ||
    Boolean(current.reconnecting) || current.index > 32;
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

function showAdditionalInvite(current, code, expiresAt, deviceCount) {
  clearTimeout(inviteTimer);
  current.additionalInvite = { expiresAt, deviceCount };
  showInvite(code, { quickQr: true });
  updateInviteCountdown(current);
}

function updatePairedRoom(current, state) {
  updateFileAvailability(current, state);
  current.protection = undefined;
  current.secureToken = undefined;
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
  if (!current.additionalInvite && reportedCount === current.deviceCount) {
    const code = normalizeInviteCode(state.inviteCode);
    const { inviteExpires } = state;
    if (code && Number.isFinite(inviteExpires) && inviteExpires * 1000 > Date.now()) {
      showAdditionalInvite(current, code, inviteExpires, reportedCount);
    }
  }
  updateInviteAction(current);
  updateSendControl(current);
}

function updateFileAvailability(current, state) {
  if (current.fileTransfer && state.fileTransfer !== true) attachments.reset();
  current.fileTransfer = state.fileTransfer === true;
}

function isActiveSession(current) {
  return session === current && !current.ending;
}

function canPoll(current) {
  return isActiveSession(current) && !document.hidden && !suspended;
}

function hasExpired(current) {
  if (Date.now() < current.deadline * 1000) return false;
  clear("sessionExpired");
  return true;
}

function waitForConnection(current, interrupted = false) {
  if (interrupted && current.reconnecting !== "interrupted") {
    current.reconnecting = "interrupted";
    note("networkInterrupted");
  } else {
    current.reconnecting ??= "quiet";
  }
  updateSendControl(current);
  attachments.render();
}

function connectionRestored(current) {
  if (!current.reconnecting || !canPoll(current) || current.polling.paused) return;
  if (current.reconnecting === "interrupted") note("sessionRestored");
  current.reconnecting = undefined;
  updateSendControl(current);
  attachments.render();
}

async function poll(current) {
  if (!canPoll(current) || current.polling || hasExpired(current)) return;
  clearTimeout(pollTimer);
  current.polling = { paused: false };
  try {
    if (current.restoring) await restore(current);
    else if (current.protected) await pollProtected(current);
    else await pollQuick(current);
    if (canPoll(current) && current.fileTransfer && !current.reconnecting) void attachments.refresh(current);
  } finally {
    current.polling = undefined;
    setClockWarning(hasClockMismatch());
    if (canPoll(current)) {
      const delay = current.restoring || current.reconnecting === "interrupted" ? 2000
        : current.protected && !current.paired ? 250 : 800;
      pollTimer = setTimeout(() => poll(current), delay);
    }
  }
}

async function pollQuick(current) {
  try {
    const state = await sessionRequest(current, "/state");
    if (!isActiveSession(current)) return;
    if (state.state === "PROTECTED_LOCKED") {
      if (!current.protection || !current.secureToken || current.paired) {
        closeProtected(current, "protectedReloaded");
        return;
      }
      current.token = current.secureToken;
      current.secureToken = undefined;
      beginProtection(current);
      return;
    }
    if (state.state === "PAIRED") {
      updatePairedRoom(current, state);
      if (!canPoll(current)) return;
      const { text } = await sessionRequest(current, `/next/${current.next}`);
      if (!isActiveSession(current)) return;
      connectionRestored(current);
      if (typeof text === "string") {
        current.next++;
        showReceived(text);
      }
    } else if (state.state === "WAITING") {
      connectionRestored(current);
    }
  } catch (error) {
    if (!isActiveSession(current)) return;
    if (error.status === 401) {
      clear("sessionRevoked");
      return;
    }
    waitForConnection(current, true);
  }
}

async function readProtected(current, path) {
  try {
    return await protectedRequest(current, path);
  } catch (error) {
    // Retry an interrupted read without retrying writes or bypassing verification.
    if (!(error instanceof SessionTransportError) && ![429, 502, 503, 504].includes(error?.status)) throw error;
    if (isActiveSession(current)) waitForConnection(current, true);
    return undefined;
  }
}

async function pollProtected(current) {
  const isCurrent = () => isActiveSession(current);
  try {
    const state = await readProtected(current, "/state");
    if (!isCurrent() || state === undefined) return;
    const active = await verifyProtectedRoom(current, state, isCurrent);
    if (!isCurrent() || !active) return;
    updateFileAvailability(current, state);
    if (!current.paired) {
      clearTimeout(handshakeTimer);
      current.paired = true;
      showMode("protected");
      showPaired(2);
      updateSendControl(current);
    }
    if (!canPoll(current)) return;
    if (current.next > 32) {
      connectionRestored(current);
      return;
    }
    const next = await readProtected(current, `/next/${current.next}`);
    if (!isCurrent() || next === undefined) return;
    const { ciphertext } = next;
    if (ciphertext === null) {
      connectionRestored(current);
      return;
    }
    const text = await current.protection.crypto.open(current.next, ciphertext);
    if (!isCurrent()) return;
    current.next++;
    current.protection.received = text;
    connectionRestored(current);
    showReceived(text);
  } catch (error) {
    if (isCurrent()) closeProtected(current, current.paired && error.status === 401 ? "protectedClosed" : undefined);
  }
}

async function restore(current) {
  if (session !== current) return;
  try {
    const state = await sessionRequest(current, "/state");
    if (session !== current) return;
    if (state.state === "PROTECTED_LOCKED") {
      closeProtected(current, "protectedReloaded");
      return;
    }
    const { sentCount, receivedCount } = state;
    if ((state.state !== "WAITING" && state.state !== "PAIRED") ||
        !Number.isInteger(sentCount) || !Number.isInteger(receivedCount) ||
        sentCount < 0 || sentCount > 32 || receivedCount < 0 || receivedCount > 64 ||
        current.deadline !== state.deadline) throw new Error();

    const recent = receivedCount ? await sessionRequest(current, `/next/${receivedCount}`) : undefined;
    if (session !== current) return;
    if (receivedCount && typeof recent?.text !== "string") throw new Error();
    current.index = sentCount + 1;
    current.next = receivedCount + 1;
    let protectedUrl;
    if (state.state === "WAITING") {
      try {
        const protection = await prepareProtection("host");
        if (session !== current) return;
        const offer = await protectedRequest(current, "/offer", "POST", { publicKey: protection.publicKey });
        if (session !== current) return;
        protectedUrl = applyOffer(current, protection, offer);
      } catch {
        if (session !== current) return;
      }
    }
    current.restoring = false;
    pendingInvite = undefined;
    const code = normalizeInviteCode(state.inviteCode);
    showRoom({ code: state.state === "WAITING" ? code : "", deadline: current.deadline, protectedUrl });
    if (state.state === "PAIRED") updatePairedRoom(current, state);
    if (typeof recent?.text === "string") showReceived(recent.text);
    note("sessionRestored");
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clear("sessionRevoked");
      return;
    }
    note("sessionRestoreRetry");
  }
}

function resumeSavedSession() {
  if (history.state?.copybridgeProtected) {
    clear("protectedReloaded", true);
    return;
  }
  const saved = readSession();
  if (!saved) return;
  if (Date.now() >= saved.deadline * 1000) {
    clear("sessionExpired");
    return;
  }
  const current = activate(saved, true);
  note("sessionRestoring");
  void poll(current);
}

async function enter(code) {
  if (!canEnterSession()) return;
  const attempt = {};
  pendingEntry = attempt;
  updateEntryControls();

  try {
    let protection;
    if (code === undefined) {
      try { protection = await prepareProtection("host"); } catch { /* Quick mode remains available. */ }
    }
    if (pendingEntry !== attempt) return;
    const data = await openSession(code, protection?.publicKey);
    if (pendingEntry !== attempt) return;
    const current = activate(data);
    const protectedUrl = protection && applyOffer(current, protection, data);
    showRoom({ ...data, protectedUrl });
    controls.resumeUnavailable.hidden = saveSession(current);
    void poll(current);
  } catch (error) {
    if (pendingEntry !== attempt) return;
    if (session) closeProtected(session, "sessionOpenFailed");
    else note(error.status === 429 ? "tooManyAttempts" : "sessionOpenFailed");
  } finally {
    if (pendingEntry === attempt) {
      pendingEntry = undefined;
      updateEntryControls();
    }
    setClockWarning(hasClockMismatch());
  }
}

async function enterProtected({ id, rendezvous, secret }) {
  if (!canEnterSession()) return;
  const attempt = {};
  pendingEntry = attempt;
  updateEntryControls();
  try {
    const protection = await prepareProtection("guest", secret);
    if (pendingEntry !== attempt) return;
    const data = await joinProtected(id, rendezvous, protection.publicKey);
    if (pendingEntry !== attempt) {
      if (data.id === id) void revokeProtected(data);
      return;
    }
    if (data.id !== id || !/^[\w-]{43}$/.test(data.token) || !Number.isSafeInteger(data.deadline)) throw Error();
    const current = activate(data);
    current.protection = protection;
    showRoom({ deadline: data.deadline, mode: "pending" });
    beginProtection(current);
    void poll(current);
  } catch (error) {
    if (pendingEntry !== attempt) return;
    if (session) closeProtected(session);
    else note(error.status === 429 ? "tooManyAttempts" : "protectedPairingFailed");
  } finally {
    if (pendingEntry === attempt) {
      pendingEntry = undefined;
      updateEntryControls();
    }
    setClockWarning(hasClockMismatch());
  }
}

renderLanguage();
for (const option of languageOptions) {
  option.addEventListener("click", event => {
    if (option.matches("a")) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
    }
    setLanguage(option.dataset.language);
    renderLanguage({
      deadline: session?.deadline,
      deviceCount: session?.deviceCount,
      inviteSeconds: inviteSeconds(session?.additionalInvite),
    });
    attachments.render();
  });
}

function requestEntry(event, proceed, trigger = event.currentTarget) {
  if (!event.isTrusted || pendingEntry || session || controls.termsDialog.open) return;
  if (acceptedTerms) {
    proceed(event);
    return;
  }
  trigger?.focus({ preventScroll: true });
  pendingTermsAction = proceed;
  controls.termsDialog.showModal();
}

function joinWithCode() {
  if (!controls.join.reportValidity()) return;
  const code = normalizeInviteCode(controls.code.value);
  if (code) void enter(code);
  else {
    note("invalidInvite");
    controls.code.focus();
  }
}

function acceptTerms(event) {
  if (!event.isTrusted || acceptedTerms || pendingEntry || session) return false;
  acceptedTerms = true;
  updateEntryControls();
  return true;
}

controls.create.addEventListener("click", event => requestEntry(event, () => void enter()));
controls.scanQr.addEventListener("click", event => requestEntry(event, qrScanner.open));
controls.join.addEventListener("submit", event => {
  event.preventDefault();
  const trigger = document.activeElement === controls.code ? controls.code : event.submitter;
  requestEntry(event, joinWithCode, trigger);
});

controls.acceptTerms.addEventListener("click", event => {
  if (!acceptTerms(event)) return;
  controls.entryHeading.focus();
  usePendingInvite();
});

controls.cancelTerms.addEventListener("click", () => controls.termsDialog.close());
controls.termsDialog.addEventListener("close", () => {
  if (!controls.termsDialog.open) pendingTermsAction = undefined;
});
controls.confirmTerms.addEventListener("click", event => {
  if (!controls.termsDialog.open || !pendingTermsAction || !acceptTerms(event)) return;
  const proceed = pendingTermsAction;
  pendingTermsAction = undefined;
  pendingInvite = undefined;
  controls.termsDialog.close();
  // Continue in the same click so the scanner can request camera permission.
  proceed(event);
});

updateEntryControls();

controls.inviteMore?.addEventListener("click", async () => {
  const current = session;
  if (!current || controls.inviteMore.hidden || controls.inviteMore.disabled) return;
  current.invitePending = true;
  updateInviteAction(current);
  try {
    const data = await sessionRequest(current, "/invite", "POST");
    if (session !== current || current.ending) return;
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
    note("inviteReady");
    showAdditionalInvite(current, code, expiresAt, deviceCount);
  } catch (error) {
    if (session !== current || current.ending) return;
    if (error.status === 401) {
      clear("sessionRevoked");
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

async function syncSendIndex(current) {
  try {
    const { sentCount } = await sessionRequest(current, "/state");
    if (session === current && Number.isInteger(sentCount)) {
      current.index = Math.max(current.index, sentCount + 1);
    }
  } catch (error) {
    if (session === current && !current.ending && error.status === 401) clear("sessionRevoked");
  }
}

controls.send.addEventListener("click", async () => {
  const current = session;
  const text = current?.protected
    ? editedDraft(current.protection.draft, controls.draft.value) : controls.draft.value;
  if (!current?.paired || controls.send.disabled || !text) return;
  if (new TextEncoder().encode(text).length > 8192) {
    note("messageTooLarge");
    return;
  }

  const index = current.index;
  current.sending = true;
  updateSendControl(current);
  try {
    if (current.protected) {
      current.index++;
      const ciphertext = await current.protection.crypto.seal(index, text);
      if (session !== current || current.ending) return;
      await protectedRequest(current, "/send", "POST", { index, ciphertext });
    } else {
      await sessionRequest(current, "/send", "POST", { index, text });
    }
    if (session === current) {
      current.index = index + 1;
      if (!current.ending) note(current.index > 32 ? "sendLimit" : "sent");
    }
  } catch (error) {
    if (session !== current || current.ending) return;
    if (current.protected) {
      closeProtected(current);
      return;
    }
    if (error.status === 401) {
      clear("sessionRevoked");
      return;
    }
    if (error.status === 409) {
      await syncSendIndex(current);
      if (session === current && !current.ending) note("sendConflict");
    } else {
      note("sendFailed");
    }
  } finally {
    if (session === current) {
      current.sending = false;
      updateSendControl(current);
    }
  }
});

controls.draft.addEventListener("paste", event => {
  if (!session?.protected || !event.clipboardData) return;
  const pasted = event.clipboardData.getData("text/plain");
  if (!pasted) return;
  const field = controls.draft;
  session.protection.draft = pastedDraft(session.protection.draft, field, pasted);
  event.preventDefault();
  field.setRangeText(pasted.replace(/\r\n?/g, "\n"), field.selectionStart, field.selectionEnd, "end");
});

controls.draft.addEventListener("input", () => {
  if (session?.protected) session.protection.draft = editedDraft(session.protection.draft, controls.draft.value);
});

controls.received.addEventListener("copy", event => {
  const text = session?.protected && session.protection.received;
  if (!text || !event.clipboardData) return;
  const { selectionStart, selectionEnd } = controls.received;
  if (selectionStart === selectionEnd) return;
  event.clipboardData.setData("text/plain", text.slice(rawOffset(text, selectionStart), rawOffset(text, selectionEnd)));
  event.preventDefault();
});

async function copyField(field, button, { copied, fallback, announce = note, text = field.value }) {
  const current = session;
  const value = field.value;
  if (!current || current.ending || button.disabled || !value) return;
  try {
    await navigator.clipboard.writeText(text);
    if (session === current && !current.ending && field.value === value) announce(copied);
  } catch {
    if (session !== current || current.ending || field.value !== value) return;
    field.hidden = false;
    field.focus();
    field.select();
    announce(fallback);
  }
}

controls.copy.addEventListener("click", () => {
  void copyField(controls.received, controls.copy, {
    copied: "copied", fallback: "copyFallback", text: session?.protection?.received,
  });
});

controls.copyInvite.addEventListener("click", () => {
  void copyField(controls.inviteCode, controls.copyInvite, {
    copied: "inviteCopied", fallback: "inviteCopyFallback", announce: noteInviteCopy,
  });
});

controls.copyProtectedLink.addEventListener("click", () => {
  void copyField(controls.protectedLink, controls.copyProtectedLink, {
    copied: "protectedLinkCopied", fallback: "protectedLinkFallback", announce: noteInviteCopy,
  });
});

controls.end.addEventListener("click", () => {
  if (session && !session.ending) controls.endConfirmation.showModal();
});

controls.cancelEnd.addEventListener("click", () => controls.endConfirmation.close());

controls.confirmEnd.addEventListener("click", async () => {
  const current = session;
  if (!current || current.ending || !controls.endConfirmation.open) return;
  controls.endConfirmation.close();
  current.ending = true;
  controls.end.disabled = true;
  controls.copy.disabled = true;
  updateSendControl(current);
  updateInviteAction(current);
  attachments.render();
  try {
    await sessionRequest(current, "", "DELETE");
    if (session === current) clear("sessionEnded", true);
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401) {
      clear("sessionRevoked", true);
      return;
    }
    current.ending = false;
    controls.end.disabled = false;
    controls.copy.disabled = !controls.received.value;
    updateSendControl(current);
    updateInviteAction(current);
    attachments.render();
    note("endFailed");
    void poll(current);
  }
});

function usePendingInvite() {
  if (pendingInvite === undefined || session || pendingEntry) return;
  if (!acceptedTerms) {
    note(pendingInvite ? "termsInviteWaiting" : "invalidInvite");
    return;
  }
  const invite = pendingInvite;
  pendingInvite = undefined;
  if (typeof invite === "string" && invite) void enter(invite);
  else if (invite) void enterProtected(invite);
  else note("invalidInvite");
}

function joinFromFragment() {
  const code = takeInviteFromUrl();
  if (code === undefined || (session && !session.restoring) || pendingEntry) return;
  pendingInvite = code;
  usePendingInvite();
}

function pausePolling() {
  clearTimeout(pollTimer);
  if (!session || session.ending) return;
  if (session.polling) session.polling.paused = true;
  waitForConnection(session);
}

function wakePolling() {
  setClockWarning(hasClockMismatch());
  if (session && !document.hidden && !suspended) {
    if (!hasExpired(session)) void poll(session);
  }
}

window.addEventListener("pagehide", event => {
  if (event.persisted) {
    suspended = true;
    pausePolling();
    return;
  }
  pendingTermsAction = undefined;
  if (controls.termsDialog.open) controls.termsDialog.close();
  pendingInvite = undefined;
  if (session?.protected) void revokeProtected(session);
  resetSessionView();
});
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  suspended = false;
  wakePolling();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pausePolling();
  else wakePolling();
});
document.addEventListener("freeze", () => {
  suspended = true;
  pausePolling();
});
document.addEventListener("resume", () => {
  suspended = false;
  wakePolling();
});
window.addEventListener("online", wakePolling);
window.addEventListener("hashchange", joinFromFragment);
resumeSavedSession();
joinFromFragment();
