import { translate } from "./i18n.js?v=17";

const errorKeys = new Set(["sharedFileUnavailable", "sharedFileTooLarge", "sharedFileBusy"]);

export function setupShareTarget({ currentSession, canStage, stage }) {
  const notice = document.querySelector("#shared-file-notice");
  const message = notice.querySelector("[data-share-message]");
  const importButton = document.querySelector("#shared-file-import");
  const dismiss = document.querySelector("#shared-file-dismiss");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const serviceWorker = standalone ? navigator.serviceWorker : undefined;
  let offer, expiryTimer, status, dismissedId;

  function show(key) {
    status = key;
    notice.hidden = !key;
    const text = key ? translate(key) : "";
    if (message.textContent !== text) message.textContent = text;
    importButton.hidden = !offer;
    importButton.disabled = !offer || offer.claimed || !canStage();
  }

  function clearOffer(key) {
    if (offer) dismissedId = offer.id;
    clearTimeout(expiryTimer);
    offer = undefined;
    show(key);
  }

  function claim() {
    if (!offer || offer.claimed || document.hidden || Date.now() >= offer.deadline ||
        currentSession() !== offer.session || !canStage() || !serviceWorker?.controller) return;
    offer.claimed = true;
    serviceWorker.controller.postMessage({ type: "share-claim", id: offer.id });
    show("sharedFilePending");
  }

  function refresh() {
    if (!offer) return show(status);
    if (currentSession() !== offer.session) return clearOffer();
    if (Date.now() >= offer.deadline) return clearOffer("sharedFileExpired");
    if (offer.automatic && !offer.claimed && canStage()) claim();
    show(offer.claimed || canStage() ? "sharedFilePending" : "sharedFileWait");
  }

  importButton.addEventListener("click", event => {
    if (event.isTrusted) claim();
  });
  dismiss.addEventListener("click", () => clearOffer());

  if (serviceWorker) {
    serviceWorker.addEventListener("message", event => {
      if (event.source !== serviceWorker.controller) return;
      const { type, id, deadline, automatic, file, key } = event.data ?? {};
      if (type === "share-error" && errorKeys.has(key)) {
        show(offer ? status : key);
        return;
      }
      if (type === "share-offer") {
        if (typeof id !== "string" || id === dismissedId || !Number.isFinite(deadline) || deadline <= Date.now()) return;
        if (offer?.id === id) return refresh();
        const session = currentSession();
        if (!session) {
          dismissedId = id;
          clearOffer("sharedFileNeedsSession");
          return;
        }
        clearTimeout(expiryTimer);
        offer = { id, deadline, automatic: automatic === true, session, claimed: false };
        expiryTimer = setTimeout(() => clearOffer("sharedFileExpired"), deadline - Date.now());
        refresh();
      } else if (offer?.id === id && offer) {
        if (type === "share-taken") return clearOffer();
        if (type === "share-file" && offer.claimed && file instanceof File) {
          const canImport = currentSession() === offer.session && Date.now() < offer.deadline;
          clearOffer(canImport && stage(file) ? undefined : "sharedFileUnavailable");
        }
      }
    });

    function check() {
      if (document.hidden) return;
      refresh();
      serviceWorker.controller?.postMessage({ type: "share-check" });
    }

    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    serviceWorker.addEventListener("controllerchange", check);
  }

  const url = new URL(location.href);
  if (url.searchParams.get("shared-file") === "unavailable") {
    url.searchParams.delete("shared-file");
    history.replaceState(history.state, "", url);
    show("sharedFileNeedsSession");
  }
  return { refresh };
}
