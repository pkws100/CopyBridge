const installation = document.querySelector("#app-installation");
const installButton = document.querySelector("#install-app");
const installHelp = document.querySelector("#install-help");
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const nativeApp = window.Capacitor?.isNativePlatform?.() === true;

if (standalone || nativeApp) {
  installation.hidden = true;
} else {
  let installPrompt;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  installButton.addEventListener("click", async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = undefined;
    installButton.hidden = true;
    try {
      await prompt.prompt();
    } catch {
      installHelp.open = true;
    }
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = undefined;
    installButton.hidden = true;
  });
}

if (standalone && !nativeApp && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
      // CopyBridge also works when the browser disallows static asset caching.
    });
  }, { once: true });
}
