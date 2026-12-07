import { getLanguage, translate } from "./i18n.js?v=17";
import { maxFileBytes } from "./file-crypto.js?v=16";

const transferStatus = {
  preparing: "filePreparing",
  sending: "fileSending",
  sent: "fileSent",
  failed: "fileFailed"
};
const receivedActions = {
  preview: "filePreview",
  save: "fileSave",
  share: "fileShare",
  copy: "fileCopy"
};
const maxDownloadUrls = 4;
const downloadUrlLifetime = 30_000;
const previewTypes = new Set(["image/png", "image/jpeg"]);
const maxImagePixels = 20_000_000;
const maxImageEdge = 8192;
const maxPreviewEdge = 2048;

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

export function canPreviewImage(file) {
  return file instanceof Blob && file.size > 0 && file.size <= maxFileBytes
    && previewTypes.has(file.type) && typeof globalThis.createImageBitmap === "function";
}

function pngDimensions(data) {
  if (data.byteLength < 24 || data.getUint32(0) !== 0x89504e47 || data.getUint32(4) !== 0x0d0a1a0a
      || data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452) return;
  return { width: data.getUint32(16), height: data.getUint32(20) };
}

function jpegDimensions(data) {
  if (data.byteLength < 4 || data.getUint16(0) !== 0xffd8) return;
  let offset = 2;
  while (offset + 2 < data.byteLength) {
    if (data.getUint8(offset++) !== 0xff) return;
    while (offset < data.byteLength && data.getUint8(offset) === 0xff) offset++;
    if (offset >= data.byteLength) return;
    const marker = data.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9 || offset + 2 > data.byteLength) return;
    const length = data.getUint16(offset);
    if (length < 2 || offset + length > data.byteLength) return;
    // SOF markers establish the frame size. DHT, JPG, and DAC carry other data.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 8) return;
      return { width: data.getUint16(offset + 5), height: data.getUint16(offset + 3) };
    }
    offset += length;
  }
}

async function decodePreview(file) {
  if (!canPreviewImage(file)) throw new Error("Image preview is unavailable");
  const data = new DataView(await file.arrayBuffer());
  const dimensions = file.type === "image/png" ? pngDimensions(data) : jpegDimensions(data);
  if (!dimensions?.width || !dimensions.height || Math.max(dimensions.width, dimensions.height) > maxImageEdge
      || dimensions.width * dimensions.height > maxImagePixels) {
    throw new Error("Unsupported image dimensions");
  }
  return createImageBitmap(file);
}

export function createFileView({ onPick, onSend, onCancel, onRemove, onPreview, onSave, onShare, onCopy }) {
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
  const previewDialog = byId("file-preview");
  const previewName = byId("file-preview-name");
  const previewImage = byId("file-preview-image");
  const closePreviewButton = byId("close-file-preview");
  const incomingCards = new Map();
  const downloadUrls = new Map();
  const actions = { preview: onPreview, save: onSave, share: onShare, copy: onCopy };
  let cardNumber = 0;
  let allowPick = false;
  let pickStatus = "";
  let previewGeneration = 0;
  let previewTrigger;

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
      button.addEventListener("click", () => actions[action](id, button));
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
      entry.buttons.preview.hidden = file.canPreview !== true;
      entry.buttons.save.hidden = file.canSave === false;
      entry.buttons.share.hidden = file.canShare !== true;
      entry.buttons.copy.hidden = file.canCopy !== true;
      entry.actions.hidden = Object.values(entry.buttons).every(button => button.hidden);
      for (const [action, label] of Object.entries(receivedActions)) {
        setText(entry.buttons[action], translate(label));
      }
    });
  }

  function clearImagePreview() {
    previewImage.width = 0;
    previewImage.height = 0;
    setText(previewName, "");
  }

  function closeImagePreview() {
    previewGeneration++;
    if (previewDialog.open) previewDialog.close();
    clearImagePreview();
  }

  async function openImagePreview(file, trigger) {
    const generation = ++previewGeneration;
    const bitmap = await decodePreview(file);
    try {
      if (generation !== previewGeneration || incomingSection.hidden || document.querySelector("dialog[open]")) return;
      const scale = Math.min(1, maxPreviewEdge / Math.max(bitmap.width, bitmap.height));
      previewImage.width = Math.max(1, Math.round(bitmap.width * scale));
      previewImage.height = Math.max(1, Math.round(bitmap.height * scale));
      previewImage.getContext("2d").drawImage(bitmap, 0, 0, previewImage.width, previewImage.height);
      setText(previewName, file.name ?? "");
      previewTrigger = trigger;
      previewDialog.showModal();
    } finally {
      bitmap.close();
      if (!previewDialog.open) clearImagePreview();
    }
  }

  closePreviewButton.addEventListener("click", closeImagePreview);
  previewDialog.addEventListener("close", () => {
    if (previewDialog.open) return;
    clearImagePreview();
    if (!incomingSection.hidden && previewTrigger?.isConnected) {
      previewTrigger.focus({ preventScroll: true });
    }
    previewTrigger = undefined;
  });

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
    link.target = "_blank";
    link.rel = "noopener noreferrer";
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
      closeImagePreview();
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

  return {
    render, clearPicker, saveFile, shareFile, copyPng, canShareFile, canCopyPng, revokeDownloads,
    openImagePreview, closeImagePreview, canPreviewImage
  };
}
