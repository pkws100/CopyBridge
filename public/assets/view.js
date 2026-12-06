import { getLanguage, translate } from "./i18n.js?v=6";
import { drawInviteQr, formatInviteCode } from "./invite.js";

const byId = id => document.getElementById(id);

export const controls = {
  entryHeading: byId("entry-heading"),
  acceptTerms: byId("accept-terms"),
  create: byId("create"),
  join: byId("join"),
  code: byId("code"),
  draft: byId("draft"),
  send: byId("send"),
  received: byId("received"),
  copy: byId("copy"),
  inviteCode: byId("invite"),
  copyInvite: byId("copy-invite"),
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
const connectionState = byId("connection-state");
const deadlineText = byId("deadline");
const status = byId("status");
export const languageOptions = document.querySelectorAll(".language-option");
let notice, inviteNotice;

export function note(key) {
  notice = key;
  status.textContent = notice ? translate(notice) : "";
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
    : translate(phase === "paired" ? "connectionPaired" : "connectionWaiting");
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
  document.title = translate("pageTitle");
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
  for (const option of languageOptions) {
    option.setAttribute("aria-pressed", String(option.dataset.language === language));
  }
  showConnection(deviceCount);
  showDeadline(deadline);
  showInviteRemaining(inviteSeconds);
  note(notice);
  noteInviteCopy(inviteNotice);
}

export function setEntryDisabled(disabled) {
  controls.create.disabled = disabled;
  for (const button of controls.join.querySelectorAll('button[type="submit"]')) {
    button.disabled = disabled;
  }
}

export function renderTerms(visible) {
  termsBanner.hidden = !visible;
  controls.acceptTerms.disabled = !visible;
}

export function showInvite(code) {
  const groupedCode = formatInviteCode(code);
  controls.inviteCode.value = groupedCode;
  controls.copyInvite.disabled = !groupedCode;
  noteInviteCopy();
  if (invitePanel) invitePanel.hidden = !groupedCode;
  if (inviteQr) inviteQr.hidden = !drawInviteQr(inviteQr, groupedCode ? code : "");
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

export function showRoom({ code, deadline }) {
  for (const control of [controls.code, controls.draft, controls.received]) control.value = "";
  entry.hidden = true;
  room.hidden = false;
  room.dataset.state = "waiting";
  showConnection();
  showInvite(code || "");
  showDeadline(deadline);
  controls.end.disabled = false;
  note("waitingForOtherDevice");
  byId("room-heading")?.focus();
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
  showConnection();
  controls.send.disabled = true;
  controls.copy.disabled = true;
  controls.end.disabled = true;
  showInviteAction(false);
  room.hidden = true;
  entry.hidden = false;
  note(noticeKey);
  if (focusEntry) controls.entryHeading.focus();
}
