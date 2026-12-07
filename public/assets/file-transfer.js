import { cancelFile, downloadFile, listFiles, registerFileCapability, reserveFile, uploadFile } from "./file-api.js?v=16";
import { decodeFile, encodeFile, FileIntegrityError, fileWireSize, maxFileBytes, prepareFile } from "./file-crypto.js?v=16";
import { createFileView } from "./file-view.js?v=18";

const refreshInterval = 1800;

export function createFileTransfer({ isCurrent, canReceive, onIntegrityFailure, onRender }) {
  let room;
  const live = owner => room === owner && isCurrent(owner.session) && Date.now() < owner.session.deadline * 1000;
  const usable = owner => live(owner) && !owner.session.ending;
  const ready = owner => usable(owner) && !owner.session.reconnecting && owner.ready && !owner.busy &&
    owner.remaining > 0 && !owner.attempt && !owner.recovering;
  const lifetimeOptions = owner => ({ signal: owner.lifetime.signal });

  function render() {
    onRender();
    const owner = room;
    if (!owner?.registered) {
      view.render({ enabled: false });
      return;
    }
    const statusKey = owner.notice ?? (owner.session.reconnecting ? "fileInterrupted"
      : !owner.ready ? "fileAwaitDevices" : !owner.remaining ? "fileLimit" : owner.busy ? "fileBusy" : undefined);
    const canUseReceived = usable(owner);
    view.render({
      enabled: true,
      canSend: ready(owner),
      protectedMode: Boolean(owner.session.protected),
      outgoing: owner.outgoing,
      statusKey,
      incoming: [...owner.received.values()].map(({ id, file, copyablePng }) => ({
        id, name: file.name, size: file.size, type: file.type,
        canPreview: canUseReceived && view.canPreviewImage(file),
        canSave: canUseReceived,
        canShare: canUseReceived && view.canShareFile(file),
        canCopy: canUseReceived && copyablePng && view.canCopyPng(file),
      })),
    });
  }

  function select(file) {
    const owner = room;
    if (!owner || !ready(owner)) return;
    owner.selected = undefined;
    owner.outgoing = undefined;
    owner.notice = undefined;
    try {
      owner.selected = prepareFile(file);
      owner.outgoing = { name: owner.selected.name, size: owner.selected.size, phase: "selected" };
    } catch {
      owner.notice = file.size > maxFileBytes ? "fileTooLarge" : file.size === 0 ? "fileEmpty" : "fileUnsupported";
      view.clearPicker();
    }
    render();
  }

  function canStageSharedFile() {
    return Boolean(room && ready(room) && !room.selected);
  }

  function stageSharedFile(file) {
    if (!canStageSharedFile()) return false;
    select(file);
    if (!room?.selected) return false;
    document.querySelector("#file-outgoing").scrollIntoView({ block: "nearest" });
    return true;
  }

  function remove() {
    if (!room || room.attempt || room.recovering) return;
    room.selected = undefined;
    room.outgoing = undefined;
    room.notice = undefined;
    view.clearPicker();
    render();
  }

  function cancel() {
    if (!room?.attempt) return;
    room.attempt.canceled = true;
    room.attempt.controller.abort();
  }

  function acceptSent(owner) {
    owner.selected = undefined;
    owner.outgoing.phase = "sent";
    owner.outgoing.cancellable = false;
    owner.notice = "fileSent";
    view.clearPicker();
  }

  function failedSend(owner, statusKey) {
    owner.outgoing.phase = "failed";
    owner.outgoing.cancellable = false;
    owner.notice = statusKey;
  }

  async function send() {
    const owner = room;
    if (!owner?.selected || !ready(owner)) return;
    const attempt = { controller: new AbortController(), canceled: false };
    owner.attempt = attempt;
    owner.outgoing.phase = "preparing";
    owner.outgoing.cancellable = true;
    owner.notice = "filePreparing";
    render();

    const protectedMode = Boolean(owner.session.protected);
    const remaining = owner.remaining;
    let reservation;
    try {
      const size = fileWireSize(owner.selected, protectedMode);
      // Let the short reservation resolve so cancellation can release a known permit.
      reservation = await reserveFile(owner.session, size, lifetimeOptions(owner));
      if (!usable(owner) || attempt.canceled) throw Error();
      const bytes = await encodeFile(owner.selected, reservation, {
        protectedMode, crypto: owner.session.protection?.crypto,
      });
      if (!usable(owner) || attempt.canceled) throw Error();
      owner.outgoing.phase = "sending";
      owner.notice = "fileSending";
      render();
      await uploadFile(owner.session, reservation.id, bytes, {
        signal: attempt.controller.signal, deadline: reservation.deadline,
      });
      if (!live(owner)) return;
      owner.remaining = Math.max(0, Math.min(remaining - 1, owner.remaining));
      acceptSent(owner);
    } catch (error) {
      if (!live(owner)) {
        if (reservation) void cancelFile(owner.session, reservation.id).catch(() => {});
        return;
      }
      if (error instanceof FileIntegrityError && protectedMode) {
        onIntegrityFailure(owner.session);
        return;
      }
      const status = attempt.canceled ? "fileCanceled" : error.status === 413 ? "fileTooLarge"
        : error.status === 410 ? "fileExpired" : [409, 429, 503].includes(error.status) ? "fileBusy" : "fileFailed";
      failedSend(owner, status);
      // A lost response can conceal a successful PUT. Resolve the receipt before enabling a new send.
      if (reservation) owner.recovering = { id: reservation.id, status };
    } finally {
      if (room === owner) {
        owner.attempt = undefined;
        owner.checkAfter = 0;
        render();
      }
    }
  }

  async function settleUpload(owner, descriptors) {
    const previous = owner.recovering;
    if (!previous) return;
    if (descriptors.some(file => file.id === previous.id)) {
      acceptSent(owner);
      owner.recovering = undefined;
      return;
    }
    try {
      await cancelFile(owner.session, previous.id, lifetimeOptions(owner));
    } catch (error) {
      if (error.status !== 404) return;
    }
    if (live(owner)) {
      failedSend(owner, previous.status);
      owner.recovering = undefined;
    }
  }

  async function receiveNext(owner, descriptors, role) {
    if (owner.downloading || Date.now() < (owner.receiveAfter ?? 0) || !canReceive(owner.session)) return;
    const descriptor = descriptors.find(file => file.role !== role && !owner.received.has(file.id) && !owner.invalid.has(file.id));
    if (!descriptor) return;
    owner.downloading = true;
    if (!owner.attempt) owner.notice = "fileReceiving";
    render();
    try {
      const bytes = await downloadFile(owner.session, descriptor, lifetimeOptions(owner));
      if (!live(owner)) return;
      const received = await decodeFile(bytes, descriptor, {
        protectedMode: Boolean(owner.session.protected), crypto: owner.session.protection?.crypto,
      });
      if (!live(owner)) return;
      const file = new File([received.blob], received.name, { type: received.type });
      owner.received.set(descriptor.id, { id: descriptor.id, file, copyablePng: received.copyablePng });
      if (!owner.attempt) owner.notice = "fileReceived";
    } catch (error) {
      if (!live(owner)) return;
      if (error instanceof FileIntegrityError) {
        if (owner.session.protected) {
          onIntegrityFailure(owner.session);
          return;
        }
        owner.invalid.add(descriptor.id);
        if (!owner.attempt) owner.notice = "fileIntegrityFailed";
      } else if (error.status === 429) {
        owner.receiveAfter = Date.now() + 10_000;
        if (!owner.attempt) owner.notice = "fileBusy";
      } else if (!owner.attempt) owner.notice = error.status === 410 ? "fileExpired" : "fileInterrupted";
    } finally {
      owner.downloading = false;
      if (room === owner) render();
    }
  }

  async function refresh(current) {
    if (room?.session !== current) {
      reset();
      room = {
        session: current, lifetime: new AbortController(), received: new Map(), invalid: new Set(), checkAfter: 0,
      };
    }
    const owner = room;
    if (!live(owner) || owner.unsupported || owner.refreshing || Date.now() < owner.checkAfter) return;
    owner.refreshing = true;
    owner.checkAfter = Date.now() + refreshInterval;
    try {
      if (!owner.registered) {
        await registerFileCapability(current, lifetimeOptions(owner));
        if (!live(owner)) return;
        owner.registered = true;
      }
      const { ready, files, remaining, busy, role } = await listFiles(current, lifetimeOptions(owner));
      if (!live(owner)) return;
      owner.ready = ready;
      owner.remaining = remaining;
      owner.busy = busy;
      if (owner.notice === "fileInterrupted" && !owner.recovering) owner.notice = undefined;
      await settleUpload(owner, files);
      if (live(owner)) void receiveNext(owner, files, role);
    } catch (error) {
      if (!live(owner)) return;
      if (!owner.registered && error.status === 404) owner.unsupported = true;
      else if (error instanceof FileIntegrityError && current.protected) onIntegrityFailure(current);
      else if (owner.registered && !owner.attempt) {
        owner.ready = false;
        owner.notice = "fileInterrupted";
      }
    } finally {
      owner.refreshing = false;
      if (room === owner) render();
    }
  }

  function withReceived(id, action) {
    const owner = room;
    if (!owner || !usable(owner)) return;
    const item = owner.received.get(id);
    if (item) action(owner, item);
  }

  function actionNotice(owner, status) {
    if (!live(owner)) return;
    owner.notice = status;
    render();
  }

  const view = createFileView({
    onPick: select, onRemove: remove, onCancel: cancel, onSend: () => void send(),
    onPreview: (id, trigger) => withReceived(id, (owner, { file }) => {
      void view.openImagePreview(file, trigger).catch(() => actionNotice(owner, "filePreviewFailed"));
    }),
    onSave: id => withReceived(id, (owner, { file }) => {
      try { view.saveFile(file, file.name); }
      catch { actionNotice(owner, "fileSaveFailed"); }
    }),
    onShare: id => withReceived(id, (owner, { file }) => {
      void view.shareFile(file).catch(error => {
        if (error.name !== "AbortError") actionNotice(owner, "fileShareFailed");
      });
    }),
    onCopy: id => withReceived(id, (owner, { file, copyablePng }) => {
      if (!copyablePng) return;
      void view.copyPng(file).then(() => actionNotice(owner, "fileCopied"), () => actionNotice(owner, "fileCopyFailed"));
    }),
  });

  function reset() {
    room?.attempt?.controller.abort();
    room?.lifetime.abort();
    room = undefined;
    view.clearPicker();
    render();
  }

  return { refresh, render, reset, canStageSharedFile, stageSharedFile };
}
