(() => {
  const storageKey = "copybridge.theme";
  const explicitThemes = new Set(["light", "dark"]);
  const darkAssets = document.querySelectorAll("[data-dark-theme]");
  const systemDark = "(prefers-color-scheme: dark)";
  let theme = "system";

  try {
    const savedTheme = localStorage.getItem(storageKey);
    if (explicitThemes.has(savedTheme)) theme = savedTheme;
  } catch {
    // The device preference still works when storage is unavailable.
  }

  function applyTheme() {
    let media = systemDark;
    if (theme === "light") media = "not all";
    if (theme === "dark") media = "all";
    for (const asset of darkAssets) asset.setAttribute("media", media);
  }

  applyTheme();

  document.addEventListener("DOMContentLoaded", () => {
    const control = document.getElementById("theme-select");
    if (!control) return;
    control.value = theme;
    control.disabled = false;
    control.addEventListener("change", () => {
      theme = explicitThemes.has(control.value) ? control.value : "system";
      applyTheme();
      try {
        if (theme === "system") localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, theme);
      } catch {
        // Keep the new setting for this page.
      }
    });
  }, { once: true });
})();
