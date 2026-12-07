import { getLanguage, translate } from "./i18n.js?v=16";
import { maxFileBytes } from "./file-crypto.js?v=16";

const transferStatus = {
  preparing: "filePreparing",
  sending: "fileSending",
  sent: "fileSent",
  failed: "fileFailed"
};
const receivedActions = {
  save: "fileSave",
  share: "fileShare",
  copy: "fileCopy"
};
const maxDownloadUrls = 4;
const downloadUrlLifetime = 30_000;

function setText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const [size, unit] = bytes >= 1_000_000 ? [bytes / 1_000_000, "MB"]
    : bytes >= 1000 ? [bytes / 1000, "kB"] : [bytes, "B"];
  return new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(size) + " " + unit;
}

export function canShareFile(file) {
  if (!(file instanceof File) || typeof navigator.share !== "function") return false;
  try {
    return navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

export function shareFile(file) {
  return navigator.share({ files: [file] });
}

export function canCopyPng(file) {
  const type = typeof file === "string" ? file : file?.type;
  return type === "image/png" && typeof globalThis.ClipboardItem === "function"
    && typeof navigator.clipboard?.write === "function"
    && ClipboardItem.supports?.("image/png") !== false;
}

export function copyPng(blob) {
  return navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

export function createFileView({ onPick, onSend, onCancel, onRemove, onSave, onShare, onCopy }) {
  const byId = id => document.getElementById(id);
  const section = byId("file-transfer");
  const mode = byId("file-mode");
  const limit = byId("file-limit");
  const chooser = byId("file-picker");
  const fileInput = byId("file-input");
  const photoChooser = byId("photo-picker");
  const photoInput = byId("photo-input");
  const paste = byId("file-paste");
  const drop = byId("file-drop");
  const outgoingCard = byId("file-outgoing");
  const outgoingName = byId("file-outgoing-name");
  const outgoingSize = byId("file-outgoing-size");
  const outgoingActions = byId("file-outgoing-actions");
  const send = byId("file-send");
  const cancel = byId("file-cancel");
  const remove = byId("file-remove");
  const progress = byId("file-progress");
  const status = byId("file-status");
  const incomingSection = byId("file-received");
  const emptyList = byId("file-received-empty");
  const list = byId("file-received-list");
  const template = byId("file-received-template");
  const incomingCards = new Map();
  const downloadUrls = new Map();
  const actions = { save: onSave, share: onShare, copy: onCopy };
  let cardNumber = 0;
  let allowPick = false;
  let pickStatus = "";

  function clearPicker() {
    fileInput.value = "";
    photoInput.value = "";
    paste.value = "";
  }

  function selectionError(key) {
    pickStatus = key;
    setText(status, translate(key));
  }

  function selectFiles(files) {
    if (!allowPick || !files.length) return;
    if (files.length > 1) {
      selectionError("fileSingleOnly");
      return;
    }
    pickStatus = "";
    onPick(files[0]);
  }

  chooser.addEventListener("click", () => fileInput.click());
  photoChooser.addEventListener("click", () => photoInput.click());
  for (const input of [fileInput, photoInput]) {
    input.addEventListener("change", () => {
      const files = Array.from(input.files);
      clearPicker();
      selectFiles(files);
    });
  }

  paste.addEventListener("beforeinput", event => event.preventDefault());
  paste.addEventListener("input", () => { paste.value = ""; });
  paste.addEventListener("paste", event => {
    event.preventDefault();
    if (!allowPick) return;
    const images = Array.from(event.clipboardData?.files ?? [])
      .filter(file => file.type.startsWith("image/"));
    if (images.length) selectFiles(images);
    else selectionError("filePasteUnsupported");
  });

  drop.addEventListener("dragover", event => {
    event.preventDefault();
    const canDrop = allowPick && Array.from(event.dataTransfer?.types ?? []).includes("Files");
    drop.classList.toggle("is-dragging", Boolean(canDrop));
    if (event.dataTransfer) event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
  });
  drop.addEventListener("dragleave", event => {
    if (!drop.contains(event.relatedTarget)) drop.classList.remove("is-dragging");
  });
  drop.addEventListener("drop", event => {
    event.preventDefault();
    drop.classList.remove("is-dragging");
    selectFiles(Array.from(event.dataTransfer?.files ?? []));
  });

  send.addEventListener("click", () => {
    pickStatus = "";
    onSend();
  });
  cancel.addEventListener("click", () => {
    pickStatus = "";
    onCancel();
  });
  remove.addEventListener("click", () => {
    pickStatus = "";
    clearPicker();
    onRemove();
    if (!chooser.disabled) chooser.focus({ preventScroll: true });
  });

  function createReceivedCard(id) {
    const card = template.content.firstElementChild.cloneNode(true);
    const name = card.querySelector("[data-file-name]");
    name.id = `received-file-${++cardNumber}`;
    const buttons = {};
    for (const action of Object.keys(receivedActions)) {
      const button = card.querySelector(`[data-file-action="${action}"]`);
      button.setAttribute("aria-describedby", name.id);
      button.addEventListener("click", () => actions[action](id));
      buttons[action] = button;
    }
    return {
      card,
      name,
      size: card.querySelector("[data-file-size]"),
      actions: card.querySelector("[data-file-actions]"),
      status: card.querySelector("[data-file-status]"),
      buttons
    };
  }

  function renderIncoming(incoming) {
    const received = incoming.slice(0, 2);
    const present = new Set(received.map(file => file.id));
    for (const [id, entry] of incomingCards) {
      if (!present.has(id)) {
        entry.card.remove();
        incomingCards.delete(id);
      }
    }
    emptyList.hidden = received.length > 0;
    received.forEach((file, index) => {
      let entry = incomingCards.get(file.id);
      if (!entry) {
        entry = createReceivedCard(file.id);
        incomingCards.set(file.id, entry);
      }
      if (list.children[index] !== entry.card) {
        list.insertBefore(entry.card, list.children[index] ?? null);
      }
      setText(entry.name, file.name ?? "");
      setText(entry.size, formatSize(file.size));
      setText(entry.status, translate(file.statusKey) ?? "");
      entry.buttons.save.hidden = file.canSave === false;
      entry.buttons.share.hidden = file.canShare !== true;
      entry.buttons.copy.hidden = file.canCopy !== true;
      entry.actions.hidden = Object.values(entry.buttons).every(button => button.hidden);
      for (const [action, label] of Object.entries(receivedActions)) {
        setText(entry.buttons[action], translate(label));
      }
    });
  }

  function revokeDownload(url) {
    clearTimeout(downloadUrls.get(url));
    downloadUrls.delete(url);
    URL.revokeObjectURL(url);
  }

  function revokeDownloads() {
    for (const url of downloadUrls.keys()) revokeDownload(url);
  }

  function saveFile(blob, name) {
    const link = document.createElement("a");
    if (!("download" in link)) throw new Error("File download is unavailable");
    if (downloadUrls.size >= maxDownloadUrls) revokeDownload(downloadUrls.keys().next().value);
    const attachment = blob.slice(0, blob.size, "application/octet-stream");
    const url = URL.createObjectURL(attachment);
    downloadUrls.set(url, setTimeout(() => revokeDownload(url), downloadUrlLifetime));
    link.href = url;
    link.download = name;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
  }

  function render({ enabled = false, canSend = false, outgoing = null, incoming = [], statusKey, protectedMode = false }) {
    if (!enabled) {
      outgoing = null;
      incoming = [];
      statusKey = "";
      pickStatus = "";
      clearPicker();
      revokeDownloads();
    }
    const phase = outgoing?.phase;
    const inProgress = phase === "preparing" || phase === "sending";
    allowPick = enabled && canSend && !inProgress;
    section.hidden = !enabled;
    incomingSection.hidden = !enabled;
    chooser.disabled = photoChooser.disabled = paste.disabled = !allowPick;
    if (!allowPick) drop.classList.remove("is-dragging");
    setText(mode, translate(protectedMode ? "fileModeProtected" : "fileModeQuick"));
    setText(limit, translate("fileSizeLimitHint").replace("{size}", formatSize(maxFileBytes)));

    outgoingCard.hidden = !outgoing;
    setText(outgoingName, outgoing?.name ?? "");
    setText(outgoingSize, formatSize(outgoing?.size));
    send.hidden = remove.hidden = phase !== "selected";
    send.disabled = !canSend;
    cancel.hidden = !inProgress || outgoing.cancellable === false;
    outgoingActions.hidden = send.hidden && remove.hidden && cancel.hidden;
    progress.hidden = !inProgress;
    if (inProgress && Number.isFinite(outgoing.progress)) progress.value = outgoing.progress;
    else progress.removeAttribute("value");
    const statusText = pickStatus || statusKey || transferStatus[phase]
      || (enabled && !canSend ? "fileAwaitDevices" : "");
    setText(status, translate(statusText) ?? "");
    renderIncoming(incoming);
  }

  return { render, clearPicker, saveFile, shareFile, copyPng, canShareFile, canCopyPng, revokeDownloads };
}
