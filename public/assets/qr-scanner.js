import { translate } from "./i18n.js?v=14";
import { parseScannedInvite } from "./invite.js?v=12";

const scanInterval = 180;
const maxFrameEdge = 720;

function stopTracks(stream) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export function setupQrScanner({ button, canJoin, onInvite, onError }) {
  const dialog = document.getElementById("qr-scanner");
  const video = document.getElementById("qr-scan-video");
  const status = document.getElementById("qr-scan-status");
  const canvas = document.createElement("canvas");
  let active;

  function setStatus(key) {
    const text = key ? translate(key) : "";
    if (status.textContent !== text) status.textContent = text;
  }

  function stop() {
    const scan = active;
    active = undefined;
    if (!scan) return;
    clearTimeout(scan.timer);
    stopTracks(scan.stream);
    if (video.srcObject) {
      video.pause();
      video.srcObject = null;
    }
    // Drop the last camera frame when leaving the scanner.
    canvas.width = canvas.height = 0;
    setStatus();
    if (dialog.open) dialog.close();
  }

  function fail(scan, key) {
    if (scan !== active) return;
    stop();
    onError(key);
  }

  function readFrame(context, decode) {
    const scale = Math.min(1, maxFrameEdge / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.drawImage(video, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    try {
      return decode(pixels);
    } catch {
      // The decoder throws for frames without a readable QR code.
    }
  }

  function scanFrame(scan, context, decode) {
    if (scan !== active) return;
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      let raw;
      try {
        raw = readFrame(context, decode);
      } catch {
        fail(scan, "scanQrFailed");
        return;
      }
      if (raw) {
        const invite = parseScannedInvite(raw);
        if (invite) {
          stop();
          onInvite(invite);
          return;
        }
        setStatus("scanQrInvalid");
      }
    }
    scan.timer = setTimeout(() => scanFrame(scan, context, decode), scanInterval);
  }

  button.addEventListener("click", async event => {
    if (!event.isTrusted || !canJoin() || active) return;
    const media = navigator.mediaDevices;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!window.isSecureContext || !media?.getUserMedia || !context || !dialog.showModal) {
      onError("scanQrUnavailable");
      return;
    }

    const scan = {};
    active = scan;
    try {
      dialog.showModal();
      setStatus("scanQrOpening");
      const stream = await media.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      if (scan !== active) {
        // A permission request may finish after closing the dialog or leaving the page.
        stopTracks(stream);
        return;
      }
      scan.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener("ended", () => fail(scan, "scanQrFailed"), { once: true });
      }
      video.srcObject = stream;
      await video.play();
      if (scan !== active) return;
      const { default: decode } = await import("./qr-reader/0.7.2/decode.js");
      if (scan !== active) return;
      setStatus();
      scanFrame(scan, context, decode);
    } catch (error) {
      const key = error?.name === "NotAllowedError" ? "scanQrPermission"
        : error?.name === "NotFoundError" ? "scanQrUnavailable" : "scanQrFailed";
      fail(scan, key);
    }
  });

  document.getElementById("close-qr-scanner").addEventListener("click", stop);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    stop();
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open) stop();
  });
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return stop;
}
