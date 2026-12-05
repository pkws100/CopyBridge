import { readFile } from "node:fs/promises";

export async function loadStaticAssets() {
  const files = new Map();
  for (const [path, file, type] of [
    ["/", "index.html", "text/html"],
    ["/app.js", "app.js", "text/javascript"],
    ["/style.css", "style.css", "text/css"],
    ["/assets/api.js", "assets/api.js", "text/javascript"],
    ["/assets/i18n.js", "assets/i18n.js", "text/javascript"],
    ["/assets/view.js", "assets/view.js", "text/javascript"],
  ]) {
    const bytes = await readFile(new URL("../../public/" + file, import.meta.url));
    files.set(path, [type, bytes]);
  }
  return files;
}
