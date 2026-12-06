import assert from "node:assert/strict";
import test from "node:test";
import { loadStaticAssets } from "../src/Http/static-assets.js";

const origin = "https://copybridge.org";

test("publishes reciprocal search metadata and localized initial HTML", async () => {
  const files = await loadStaticAssets(origin);
  const sitemap = files.get("/sitemap.xml")[1].toString();
  assert.ok(files.get("/robots.txt")[1].toString().includes(`Sitemap: ${origin}/sitemap.xml`));

  for (const [path, lang, heading, description, tutorial, shareLocale, shareImage] of [
    ["/", "de", "Text zwischen Geräten senden", "Sende Texte und Links", "/de/tutorial/", "de_DE", "poster.webp"],
    ["/de/", "de", "Text zwischen Geräten senden", "Sende Texte und Links", "/de/tutorial/", "de_DE", "poster.webp"],
    ["/en/", "en", "Send text between devices", "Send text and links", "/en/tutorial/", "en_US", "poster-en.webp"],
  ]) {
    const page = files.get(path)[1].toString();
    const url = origin + path;
    assert.ok(page.includes(`<html lang="${lang}">`));
    assert.ok(page.includes(`<title data-i18n="pageTitle">CopyBridge – ${heading}</title>`));
    assert.ok(page.includes(`data-i18n="entryHeading">${heading}</h1>`));
    assert.ok(page.includes(`name="description" data-i18n-content="pageDescription" content="${description}`));
    assert.ok(page.includes(`href="${tutorial}" data-i18n="tutorialLink"`));
    assert.ok(page.includes(`<link rel="canonical" href="${url}">`));
    assert.ok(page.includes(`<meta property="og:url" content="${url}">`));
    assert.ok(page.includes(`data-i18n-content="shareLocale" content="${shareLocale}"`));
    assert.ok(page.includes(`data-i18n-content="shareImage" content="${origin}/tutorial/${shareImage}"`));
    assert.ok(page.includes(`hreflang="de" href="${origin}/de/"`));
    assert.ok(page.includes(`hreflang="en" href="${origin}/en/"`));
    assert.ok(page.includes(`hreflang="x-default" href="${origin}/"`));
    assert.ok(sitemap.includes(`<loc>${url}</loc>`));

    const clip = `/promo/clip-${lang}.mp4`;
    const poster = `/promo/poster-${lang}.webp`;
    assert.ok(page.includes('controls preload="none" playsinline'));
    assert.ok(page.includes(`src="${clip}" data-i18n-src="promoUrl"`));
    assert.ok(page.includes(`poster="${poster}"`));
    assert.equal(files.get(clip)[0], "video/mp4");
    assert.equal(files.get(poster)[0], "image/webp");
  }
});
