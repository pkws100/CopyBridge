import { prepareFile } from "./file-crypto.js?v=16";
import { translate } from "./i18n.js?v=18";

const draftLifetime = 5 * 60_000;
const coldCheckLifetime = 15_000;
const claimLifetime = 8_000;
const ticketPattern = /^#shared-file=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/;
const fallbackKeys = new Map([
  ["unavailable", "sharedFileUnavailable"],
  ["missing", "sharedFileMissing"],
  ["too-large", "sharedFileTooLarge"],
  ["busy", "sharedFileBusy"],
]);
const errorKeys = new Set(fallbackKeys.values());

export function setupShareTarget({ currentSession, canStage, stage }) {
  const notice = document.querySelector("#shared-file-notice");
  const message = notice.querySelector("[data-share-message]");
  const details = document.querySelector("#shared-file-details");
  const name = document.querySelector("#shared-file-name");
  const importButton = document.querySelector("#shared-file-import");
  const dismiss = document.querySelector("#shared-file-dismiss");
  const serviceWorker = navigator.serviceWorker;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let offer, draft, status, dismissedId, offerTimer, draftTimer, coldPoll, coldTimeout;

  const url = new URL(location.href);
  const result = url.searchParams.get("shared-file");
  let ticket = result === "ready" ? ticketPattern.exec(url.hash)?.[1] : undefined;
  if (result !== null) {
    url.searchParams.delete("shared-file");
    if (url.hash.startsWith("#shared-file=")) url.hash = "";
    history.replaceState(history.state, "", url);
    status = ticket ? "sharedFileChecking" : fallbackKeys.get(result) ?? "sharedFileUnavailable";
  }

  function show(key) {
    notice.hidden = !key;
    const text = key ? translate(key) : "";
    if (message.textContent !== text) message.textContent = text;
    details.hidden = !draft;
    const filename = draft?.name ?? "";
    if (name.textContent !== filename) name.textContent = filename;
    importButton.hidden = !offer || Boolean(draft) || offer.claimed;
    importButton.disabled = !serviceWorker?.controller;
    const dismissLabel = translate(draft || offer ? "sharedFileDiscard" : "sharedFileDismiss");
    if (dismiss.textContent !== dismissLabel) dismiss.textContent = dismissLabel;
  }

  function clearOffer(key) {
    if (offer) dismissedId = offer.id;
    clearTimeout(offerTimer);
    offer = undefined;
    status = key;
  }

  function discardOffer(key) {
    if (offer) serviceWorker?.controller?.postMessage({ type: "share-dismiss", id: offer.id });
    clearOffer(key);
  }

  function clearDraft(key) {
    clearTimeout(draftTimer);
    draft = undefined;
    status = key;
  }

  function clearTicket() {
    ticket = undefined;
    clearInterval(coldPoll);
    clearTimeout(coldTimeout);
  }

  function expireOffer() {
    const key = offer?.claimed ? "sharedFileUnavailable" : "sharedFileExpired";
    clearOffer(key);
    clearTicket();
    refresh();
  }

  function claim() {
    const controller = serviceWorker?.controller;
    if (!offer || draft || offer.claimed || Date.now() >= offer.deadline || !controller) return;
    offer.claimed = true;
    clearTimeout(offerTimer);
    offerTimer = setTimeout(expireOffer, Math.min(claimLifetime, offer.deadline - Date.now()));
    controller.postMessage({ type: "share-claim", id: offer.id });
  }

  function stageDraft() {
    const candidate = draft;
    // stage() renders synchronously and may call refresh() again.
    draft = undefined;
    if (stage(candidate.file)) clearDraft();
    else draft = candidate;
  }

  function refresh() {
    const session = currentSession();
    if (offer?.session && session !== offer.session) discardOffer("sharedFileRoomEnded");
    if (offer && Date.now() >= offer.deadline) clearOffer("sharedFileExpired");
    if (draft) {
      if (Date.now() >= draft.deadline) clearDraft("sharedFileExpired");
      else if (draft.session && session !== draft.session) clearDraft("sharedFileRoomEnded");
      else {
        draft.session ??= session;
        if (session?.paired && !document.hidden && canStage()) stageDraft();
      }
    }

    if (offer?.automatic && !draft) claim();
    if (draft) {
      show(session?.paired ? "sharedFileWait" : session ? "sharedFilePairing" : "sharedFileReady");
    } else if (offer) {
      show(offer.claimed ? "sharedFileChecking" : "sharedFilePending");
    } else {
      show(status);
    }
  }

  function acceptOffer(id, deadline, automatic) {
    if (typeof id !== "string" || id === dismissedId || !Number.isFinite(deadline) || deadline <= Date.now()) return;
    if (offer?.id !== id) {
      clearTimeout(offerTimer);
      offer = { id, deadline, automatic: automatic === true, session: currentSession(), claimed: false };
      offerTimer = setTimeout(expireOffer, deadline - Date.now());
    }
    refresh();
  }

  function acceptFile(file) {
    const now = Date.now();
    const { session, deadline } = offer;
    clearOffer();
    clearTicket();
    if (now >= deadline || (session && session !== currentSession()) || draft || !file.size) {
      status = "sharedFileUnavailable";
      refresh();
      return;
    }
    try {
      const { name } = prepareFile(file);
      draft = { file, name, deadline: now + draftLifetime, session };
      draftTimer = setTimeout(refresh, draftLifetime);
    } catch {
      status = "sharedFileUnavailable";
    }
    refresh();
  }

  importButton.addEventListener("click", event => {
    if (!event.isTrusted) return;
    const restoreFocus = document.activeElement === importButton;
    claim();
    refresh();
    if (restoreFocus && importButton.hidden) message.focus({ preventScroll: true });
  });
  dismiss.addEventListener("click", () => {
    const restoreFocus = document.activeElement === dismiss;
    discardOffer();
    clearDraft();
    clearTicket();
    refresh();
    if (restoreFocus) {
      const heading = document.querySelector(currentSession() ? "#room-heading" : "#entry-heading");
      heading?.focus({ preventScroll: true });
    }
  });

  function check() {
    refresh();
    serviceWorker?.controller?.postMessage({ type: "share-check", ticket });
  }

  if (serviceWorker) {
    serviceWorker.addEventListener("message", event => {
      if (event.source !== serviceWorker.controller) return;
      const { type, id, deadline, automatic, file, key } = event.data ?? {};
      if (type === "share-probe") {
        const session = currentSession();
        event.ports?.[0]?.postMessage({ paired: Boolean(session?.paired), room: Boolean(session), standalone });
      } else if (type === "share-error" && errorKeys.has(key)) {
        if (!offer && !draft) {
          clearTicket();
          status = key;
          refresh();
        }
      } else if (type === "share-other-window") {
        status = "sharedFileOtherWindow";
        refresh();
      } else if (type === "share-offer") {
        acceptOffer(id, deadline, automatic);
      } else if (offer?.id === id && offer) {
        if (type === "share-taken") {
          clearOffer();
          clearTicket();
          refresh();
        } else if (type === "share-file" && offer.claimed && file instanceof File) {
          acceptFile(file);
        }
      }
    });

    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    serviceWorker.addEventListener("controllerchange", check);
    window.addEventListener("pagehide", event => {
      if (!event.persisted) {
        clearOffer();
        clearDraft();
        clearTicket();
      }
    });
  }

  if (ticket) {
    coldPoll = setInterval(check, 500);
    coldTimeout = setTimeout(() => {
      clearTicket();
      if (!offer && !draft) status = "sharedFileUnavailable";
      refresh();
    }, coldCheckLifetime);
  }
  check();
  return { refresh };
}
