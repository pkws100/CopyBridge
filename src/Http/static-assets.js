import { readFile } from "node:fs/promises";
import { translations } from "../../public/assets/translations.js";

// The npm tarball omits LICENSE. Ship the upstream MIT notice with the module.
const qrCodeLicense = `/*
MIT License

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
`;

function escapeAttribute(value) {
  return value.replace(/[&"<>]/g, character => ({
    "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;",
  })[character]);
}

export const appRoutes = new Map([["/de/", "de"], ["/en/", "en"], ["/", "de"]]);
const tutorialVideos = new Map([
  ["/de/tutorial/", {
    file: "tutorial/de.html",
    title: "Text vom Handy am PC kopieren – CopyBridge-Tutorial",
    description: "Videoanleitung auf Deutsch: Verbinde zwei Geräte im Browser, sende mehrzeiligen Text und kopiere ihn am Zielgerät.",
    poster: "/tutorial/poster.webp",
    video: "/tutorial/demo.mp4",
  }],
  ["/en/tutorial/", {
    file: "tutorial/en.html",
    title: "Copy text from phone to PC – CopyBridge tutorial",
    description: "Watch the English tutorial to connect two devices in your browser, send multiline text and copy it on the receiving device.",
    poster: "/tutorial/poster-en.webp",
    video: "/tutorial/demo-en.mp4",
  }],
]);

const localizedAttributes = {
  content: "content", href: "href", label: "aria-label", placeholder: "placeholder", poster: "poster", src: "src",
  srclang: "srclang", tracklabel: "label",
};

function localizeApp(bytes, language) {
  const messages = translations[language];
  return Buffer.from(bytes.toString("utf8")
    .replace('<html lang="de">', `<html lang="${language}">`)
    // Translated elements in the shared template contain text only, as in the browser renderer.
    .replace(/(<([a-z][\w-]*)\b[^>]*\bdata-i18n="(\w+)"[^>]*>)[^<]*(<\/\2>)/g,
      (_, opening, tagName, key, closing) => `${opening}${escapeAttribute(messages[key])}${closing}`)
    .replace(/<[a-z][^>]*\bdata-i18n-[^>]*>/g, tag => {
      for (const [, target, key] of tag.matchAll(/\bdata-i18n-(\w+)="(\w+)"/g)) {
        const attribute = localizedAttributes[target];
        tag = tag.replace(new RegExp(`(\\s${attribute}=")[^"]*"`),
          (_, opening) => `${opening}${escapeAttribute(messages[key])}"`);
      }
      return tag;
    })
    .replace(/(<(?:a|button)\b[^>]*data-language="(de|en)"[^>]*aria-(?:current|pressed)=")(?:false|true)(")/g,
      (_, opening, choice, closing) => `${opening}${choice === language}${closing}`));
}

function withTutorialMetadata(bytes, { title, description, poster }) {
  const searchTitle = escapeAttribute(title);
  const searchDescription = escapeAttribute(description);
  return Buffer.from(bytes.toString("utf8").replace(/<title>[^<]+<\/title>/, [
    `<title>${searchTitle}</title>`,
    `<meta name="description" content="${searchDescription}">`,
    '<meta property="og:type" content="video.other">',
    '<meta property="og:site_name" content="CopyBridge">',
    `<meta property="og:title" content="${searchTitle}">`,
    `<meta property="og:description" content="${searchDescription}">`,
    `<meta property="og:image" content="${escapeAttribute(poster)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
  ].join("\n    ")));
}

function withSearchMetadata(bytes, route, origin) {
  const url = escapeAttribute(new URL(route, origin).href);
  const canonical = `\n    <link rel="canonical" href="${url}">`;
  const app = appRoutes.has(route);
  const shareUrl = (app || tutorialVideos.has(route)) ? `\n    <meta property="og:url" content="${url}">` : "";
  const html = bytes.toString("utf8");
  const language = html.match(/<html lang="(de|en)">/)?.[1];
  const alternate = (app ? appRoutes : [[route, language]]);
  const alternateLinks = Array.from(alternate, ([path, lang]) =>
    `\n    <link rel="alternate" hreflang="${path === "/" ? "x-default" : lang}" href="${escapeAttribute(new URL(path, origin).href)}">`)
    .join("");
  const document = html.replace("<head>", `<head>${canonical}${shareUrl}${alternateLinks}`)
    .replace(/(<link rel="alternate" hreflang="[^"]+" href="|<meta property="og:image"[^>]*? content=")(\/[^"]+)"/g,
      (_, prefix, path) => `${prefix}${escapeAttribute(new URL(path, origin).href)}"`);
  return Buffer.from(document);
}

function sitemapPage(path, origin) {
  const url = escapeAttribute(new URL(path, origin).href);
  const video = tutorialVideos.get(path);
  if (!video) return `  <url><loc>${url}</loc></url>`;
  const thumbnail = escapeAttribute(new URL(video.poster, origin).href);
  const content = escapeAttribute(new URL(video.video, origin).href);
  return `  <url>
    <loc>${url}</loc>
    <video:video>
      <video:thumbnail_loc>${thumbnail}</video:thumbnail_loc>
      <video:title>${escapeAttribute(video.title)}</video:title>
      <video:description>${escapeAttribute(video.description)}</video:description>
      <video:content_loc>${content}</video:content_loc>
    </video:video>
  </url>`;
}

// Omit the origin for the portable web build, which has no public hostname.
export async function loadStaticAssets(origin, { attachmentsEnabled = false } = {}) {
  const files = new Map();
  const pages = [];
  for (const [path, file, type] of [
    ...Array.from(appRoutes.keys(), path => [path, "index.html", "text/html"]),
    ["/promo/clip-de.mp4", "promo/clip-de.mp4", "video/mp4"],
    ["/promo/clip-en.mp4", "promo/clip-en.mp4", "video/mp4"],
    ["/promo/poster-de.webp", "promo/poster-de.webp", "image/webp"],
    ["/promo/poster-en.webp", "promo/poster-en.webp", "image/webp"],
    ["/promo/captions-de.vtt", "promo/captions-de.vtt", "text/vtt"],
    ["/promo/captions-en.vtt", "promo/captions-en.vtt", "text/vtt"],
    ...Array.from(tutorialVideos, ([path, { file }]) => [path, file, "text/html"]),
    ["/tutorial/demo.mp4", "tutorial/demo.mp4", "video/mp4"],
    ["/tutorial/demo-en.mp4", "tutorial/demo-en.mp4", "video/mp4"],
    ["/tutorial/poster.webp", "tutorial/poster.webp", "image/webp"],
    ["/tutorial/poster-en.webp", "tutorial/poster-en.webp", "image/webp"],
    ["/tutorial/captions-de.vtt", "tutorial/captions-de.vtt", "text/vtt"],
    ["/tutorial/captions-en.vtt", "tutorial/captions-en.vtt", "text/vtt"],
    ["/de/nutzungsbedingungen/", "legal/terms-de.html", "text/html"],
    ["/en/terms/", "legal/terms-en.html", "text/html"],
    ["/de/datenschutz/", "legal/privacy-de.html", "text/html"],
    ["/en/privacy/", "legal/privacy-en.html", "text/html"],
    ["/app.js", "app.js", "text/javascript"],
    ["/style.css", "style.css", "text/css"],
    ["/manifest.webmanifest", "manifest.webmanifest", "application/manifest+json"],
    ["/sw.js", "sw.js", "text/javascript"],
    ["/favicon.svg", "favicon.svg", "image/svg+xml"],
    ["/apple-touch-icon.png", "apple-touch-icon.png", "image/png"],
    ["/assets/api.js", "assets/api.js", "text/javascript"],
    ["/assets/dark.css", "assets/dark.css", "text/css"],
    ["/assets/file-api.js", "assets/file-api.js", "text/javascript"],
    ["/assets/file-crypto.js", "assets/file-crypto.js", "text/javascript"],
    ["/assets/file-transfer.js", "assets/file-transfer.js", "text/javascript"],
    ["/assets/file-view.js", "assets/file-view.js", "text/javascript"],
    ["/assets/i18n.js", "assets/i18n.js", "text/javascript"],
    ["/assets/invite.js", "assets/invite.js", "text/javascript"],
    ["/assets/protected-crypto.js", "assets/protected-crypto.js", "text/javascript"],
    ["/assets/protected-room.js", "assets/protected-room.js", "text/javascript"],
    ["/assets/protected-text.js", "assets/protected-text.js", "text/javascript"],
    ["/assets/pwa.js", "assets/pwa.js", "text/javascript"],
    ["/assets/qr-scanner.js", "assets/qr-scanner.js", "text/javascript"],
    ["/assets/share-target.js", "assets/share-target.js", "text/javascript"],
    ["/assets/theme.js", "assets/theme.js", "text/javascript"],
    ["/assets/translations.js", "assets/translations.js", "text/javascript"],
    ["/assets/view.js", "assets/view.js", "text/javascript"],
    ["/assets/icons/icon-192.png", "assets/icons/icon-192.png", "image/png"],
    ["/assets/icons/icon-512.png", "assets/icons/icon-512.png", "image/png"],
    ["/assets/icons/icon-maskable-512.png", "assets/icons/icon-maskable-512.png", "image/png"],
  ]) {
    let bytes = await readFile(new URL("../../public/" + file, import.meta.url));
    if (path === "/manifest.webmanifest" && !attachmentsEnabled) {
      const { share_target, ...manifest } = JSON.parse(bytes);
      bytes = Buffer.from(JSON.stringify(manifest));
    }
    const appLanguage = appRoutes.get(path);
    const tutorial = tutorialVideos.get(path);
    if (appLanguage) bytes = localizeApp(bytes, appLanguage);
    if (tutorial) bytes = withTutorialMetadata(bytes, tutorial);
    if (origin && type === "text/html") {
      pages.push(path);
      bytes = withSearchMetadata(bytes, path, origin);
    }
    files.set(path, [type, bytes]);
  }
  if (origin) {
    const sitemap = new URL("/sitemap.xml", origin);
    files.set("/robots.txt", ["text/plain", Buffer.from(`User-agent: *\nDisallow: /api/\nSitemap: ${sitemap.href}\n`)]);
    const urls = pages.map(path => sitemapPage(path, origin)).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urls}
</urlset>
`;
    files.set("/sitemap.xml", ["application/xml", Buffer.from(xml)]);
  }
  const qrCode = await readFile(new URL("../../node_modules/qrcode-generator/dist/qrcode.mjs", import.meta.url));
  files.set("/assets/qrcode.mjs", ["text/javascript", Buffer.concat([Buffer.from(qrCodeLicense), qrCode])]);
  const reader = new URL("../../node_modules/qr/", import.meta.url);
  const readerLicense = await readFile(new URL("LICENSE-MIT", reader), "utf8");
  for (const file of ["index.js", "decode.js"]) {
    const source = await readFile(new URL(file, reader), "utf8");
    files.set(`/assets/qr-reader/0.7.2/${file}`, ["text/javascript", Buffer.from(`/*\n${readerLicense}\n*/\n${source}`)]);
  }
  return files;
}
