import { getLanguage, translate } from "./i18n.js?v=20";
import { drawInviteQr, formatInviteCode, quickInviteUrl } from "./invite.js?v=12";

const byId = id => document.getElementById(id);

export const controls = {
  entryHeading: byId("entry-heading"),
  acceptTerms: byId("accept-terms"),
  termsDialog: byId("terms-dialog"),
  cancelTerms: byId("cancel-terms"),
  confirmTerms: byId("confirm-terms"),
  create: byId("create"),
  join: byId("join"),
  joinButton: byId("join-with-code"),
  scanQr: byId("scan-qr"),
  code: byId("code"),
  draft: byId("draft"),
  send: byId("send"),
  received: byId("received"),
  copy: byId("copy"),
  inviteCode: byId("invite"),
  copyInvite: byId("copy-invite"),
  protectedLink: byId("protected-link"),
  copyProtectedLink: byId("copy-protected-link"),
  resumeUnavailable: byId("resume-unavailable"),
  end: byId("end"),
  endConfirmation: byId("end-confirmation"),
  cancelEnd: byId("cancel-end"),
  confirmEnd: byId("confirm-end"),
  inviteMore: byId("invite-more"),
};

const entry = byId("entry");
const termsBanner = byId("terms-banner");
const room = byId("room");
const invitePanel = byId("invite-panel");
const inviteQr = byId("invite-qr");
const inviteCopyStatus = byId("invite-copy-status");
const inviteRemaining = byId("invite-remaining");
const protectedInvite = byId("protected-invite");
const quickQrHint = byId("quick-qr-hint");
const sessionMode = byId("session-mode");
const connectionState = byId("connection-state");
const deadlineText = byId("deadline");
const status = byId("status");
const criticalFeedback = byId("critical-feedback");
const criticalAnnouncer = byId("critical-feedback-announcer");
const clockWarning = byId("clock-warning");
const clockAnnouncer = byId("clock-warning-announcer");
const promo = byId("copybridge-promo");
const promoCaptions = byId("copybridge-promo-captions");
const promoDetails = promo.closest("details");
promoDetails.querySelector("summary").addEventListener("click", event => {
  event.preventDefault();
  promoDetails.open = !promoDetails.open;
  if (promoDetails.open) {
    // Keep playback inside the user's click so Safari can start it with sound.
    promo.play().catch(() => {
      // The native controls and the direct video link remain available.
    });
  } else {
    promo.pause();
  }
});
export const languageOptions = document.querySelectorAll("[data-language]");
let notice, criticalNotice, inviteNotice;
let clockWarningVisible = false;

const modeLabels = { quick: "modeQuick", pending: "modePending", protected: "modeProtected" };
const criticalNotices = new Set([
  "protectedPairingFailed", "protectedFailed", "protectedClosed", "protectedReloaded",
  "networkInterrupted", "sessionRestoreRetry", "sessionOpenFailed", "sessionExpired", "sessionRevoked",
  "invalidInvite", "tooManyAttempts", "scanQrUnavailable", "scanQrPermission", "scanQrFailed",
]);

export function showMode(mode) {
  if (mode) sessionMode.dataset.mode = mode;
  else delete sessionMode.dataset.mode;
  const label = mode ? translate(modeLabels[mode]) : "";
  if (sessionMode.textContent !== label) sessionMode.textContent = label;
}

function updateFeedbackVisibility() {
  criticalFeedback.hidden = !criticalNotice && !clockWarningVisible;
}

function renderNotice() {
  const key = criticalNotice ?? notice;
  const message = key ? translate(key) : "";
  if (criticalNotice) {
    status.setAttribute("aria-hidden", "true");
    if (status.parentElement !== criticalFeedback) criticalFeedback.append(status);
  } else {
    if (room.hidden) {
      if (room.nextElementSibling !== status) room.after(status);
    } else if (controls.end.previousElementSibling !== status) {
      controls.end.before(status);
    }
    status.removeAttribute("aria-hidden");
  }
  if (status.textContent !== message) status.textContent = message;
  const announcement = criticalNotice ? message : "";
  if (criticalAnnouncer.textContent !== announcement) criticalAnnouncer.textContent = announcement;
  updateFeedbackVisibility();
}

export function note(key) {
  if (criticalNotices.has(key)) {
    notice = undefined;
    criticalNotice = key;
  } else {
    notice = key;
    if (!key || key === "sessionRestored" || key === "devicesConnected") criticalNotice = undefined;
  }
  renderNotice();
}

function renderClockWarning() {
  const text = clockWarningVisible ? translate("clockMismatch") : "";
  clockWarning.hidden = !clockWarningVisible;
  if (clockWarning.textContent !== text) clockWarning.textContent = text;
  if (clockAnnouncer.textContent !== text) clockAnnouncer.textContent = text;
  updateFeedbackVisibility();
}

export function setClockWarning(visible) {
  if (clockWarningVisible === visible) return;
  clockWarningVisible = visible;
  renderClockWarning();
}

export function noteInviteCopy(key) {
  inviteNotice = key;
  inviteCopyStatus.textContent = key ? translate(key) : "";
}

export function showConnection(deviceCount) {
  if (!connectionState) return;
  const phase = room.dataset.state;
  if (!phase) {
    connectionState.textContent = "";
    return;
  }
  const message = deviceCount > 2
    ? translate("connectionGroup").replace("{count}", String(deviceCount))
    : translate(phase === "paired" ? "connectionPaired" : phase === "pending" ? "modePending" : "connectionWaiting");
  if (connectionState.textContent !== message) connectionState.textContent = message;
}

function showDeadline(deadline) {
  if (deadline === undefined) {
    deadlineText.textContent = "";
    return;
  }
  const time = new Date(deadline * 1000).toLocaleTimeString(getLanguage());
  deadlineText.textContent = translate("deadline").replace("{time}", time);
}

export function renderLanguage({ deadline, deviceCount, inviteSeconds } = {}) {
  const language = getLanguage();
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll("[data-i18n]")) {
    element.textContent = translate(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll("[data-i18n-placeholder]")) {
    element.placeholder = translate(element.dataset.i18nPlaceholder);
  }
  for (const element of document.querySelectorAll("[data-i18n-label]")) {
    element.setAttribute("aria-label", translate(element.dataset.i18nLabel));
  }
  for (const element of document.querySelectorAll("[data-i18n-href]")) {
    element.href = translate(element.dataset.i18nHref);
  }
  if (promo.getAttribute("src") !== translate("promoUrl")) {
    promo.poster = translate("promoPoster");
    promoCaptions.src = translate("promoCaptionsUrl");
    promoCaptions.srclang = translate("promoCaptionsLanguage");
    promoCaptions.label = translate("promoCaptionsLabel");
    promo.src = translate("promoUrl");
  }
  for (const option of languageOptions) {
    const state = option.matches("a") ? "aria-current" : "aria-pressed";
    option.setAttribute(state, String(option.dataset.language === language));
  }
  showConnection(deviceCount);
  showDeadline(deadline);
  showInviteRemaining(inviteSeconds);
  showMode(sessionMode.dataset.mode);
  if (!inviteQr.hidden) inviteQr.setAttribute("aria-label", translate(controls.protectedLink.value ? "protectedInvite" : "quickQrHint"));
  renderNotice();
  renderClockWarning();
  noteInviteCopy(inviteNotice);
}

export function setEntryDisabled(disabled) {
  controls.create.disabled = disabled;
  controls.scanQr.disabled = disabled;
  controls.joinButton.disabled = disabled;
}

export function renderTerms(visible) {
  termsBanner.hidden = !visible;
  controls.acceptTerms.disabled = !visible;
  controls.join.noValidate = visible;
  controls.scanQr.setAttribute("aria-controls", visible ? controls.termsDialog.id : "qr-scanner");
  for (const button of [controls.create, controls.joinButton]) {
    if (visible) {
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", controls.termsDialog.id);
    } else {
      button.removeAttribute("aria-haspopup");
      button.removeAttribute("aria-controls");
    }
  }
}

export function showInvite(code, { protectedUrl = "", quickQr = false } = {}) {
  const groupedCode = formatInviteCode(code);
  controls.inviteCode.value = groupedCode;
  controls.copyInvite.disabled = !groupedCode;
  noteInviteCopy();
  const qrUrl = protectedUrl || (quickQr && groupedCode ? quickInviteUrl(code) : "");
  invitePanel.hidden = !groupedCode;
  protectedInvite.hidden = !protectedUrl;
  controls.protectedLink.hidden = true;
  controls.protectedLink.value = protectedUrl;
  controls.copyProtectedLink.disabled = !protectedUrl;
  quickQrHint.hidden = !quickQr;
  inviteQr.hidden = !drawInviteQr(inviteQr, qrUrl);
  if (qrUrl) inviteQr.setAttribute("aria-label", translate(protectedUrl ? "protectedInvite" : "quickQrHint"));
  showInviteRemaining();
}

export function showInviteRemaining(seconds) {
  if (!inviteRemaining) return;
  inviteRemaining.hidden = !seconds;
  inviteRemaining.textContent = seconds
    ? translate("inviteRemaining").replace("{seconds}", String(seconds))
    : "";
}

export function showInviteAction(available, disabled) {
  if (!controls.inviteMore) return;
  controls.inviteMore.hidden = !available;
  controls.inviteMore.disabled = !available || disabled;
}

export function showRoom({ code, deadline, protectedUrl, mode = "quick" }) {
  for (const control of [controls.code, controls.draft, controls.received]) control.value = "";
  promo.pause();
  entry.hidden = true;
  room.hidden = false;
  criticalNotice = undefined;
  room.dataset.state = mode === "pending" ? "pending" : "waiting";
  showMode(mode);
  showConnection();
  showInvite(code || "", { protectedUrl });
  showDeadline(deadline);
  controls.end.disabled = false;
  note(mode === "pending" ? undefined : "waitingForOtherDevice");
  byId("room-heading")?.focus();
}

export function showProtectedPending() {
  room.dataset.state = "pending";
  showMode("pending");
  showConnection();
  showInvite("");
  showInviteAction(false);
  note();
}

export function showPaired(deviceCount) {
  room.dataset.state = "paired";
  showConnection(deviceCount);
  showInvite("");
  controls.send.disabled = false;
  note("devicesConnected");
}

export function showReceived(text) {
  controls.received.value = text;
  controls.copy.disabled = false;
  note("received");
}

export function resetView(noticeKey, focusEntry) {
  if (controls.endConfirmation.open) controls.endConfirmation.close();
  controls.resumeUnavailable.hidden = true;
  for (const control of [controls.code, controls.draft, controls.received]) control.value = "";
  showInvite("");
  showDeadline();
  delete room.dataset.state;
  showMode();
  showConnection();
  controls.send.disabled = true;
  controls.copy.disabled = true;
  controls.end.disabled = true;
  showInviteAction(false);
  room.hidden = true;
  entry.hidden = false;
  criticalNotice = undefined;
  note(noticeKey);
  if (focusEntry) controls.entryHeading.focus();
}
