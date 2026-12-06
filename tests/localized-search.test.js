import assert from "node:assert/strict";
import test from "node:test";
import { loadStaticAssets } from "../src/Http/static-assets.js";

const origin = "https://copybridge.org";

test("publishes reciprocal search metadata and localized initial HTML", async () => {
  const files = await loadStaticAssets(origin);
  const sitemap = files.get("/sitemap.xml")[1].toString();
  assert.ok(files.get("/robots.txt")[1].toString().includes(`Sitemap: ${origin}/sitemap.xml`));

  for (const [path, lang, heading, description, tutorial, shareLocale, shareImage] of [
    ["/", "de", "Text zwischen Geräten senden", "Kopiere Text und Links", "/de/tutorial/", "de_DE", "poster.webp"],
    ["/de/", "de", "Text zwischen Geräten senden", "Kopiere Text und Links", "/de/tutorial/", "de_DE", "poster.webp"],
    ["/en/", "en", "Send text between devices", "Copy text and links", "/en/tutorial/", "en_US", "poster-en.webp"],
  ]) {
    const page = files.get(path)[1].toString();
    const url = origin + path;
    assert.ok(page.includes(`<html lang="${lang}">`));
    assert.equal([...page.matchAll(/<h1(?:\s|>)/gi)].length, 1);
    assert.match(page, /<h2 id="room-heading"[^>]*>[^<]+<\/h2>/i);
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
    assert.ok(page.includes(`<a class="legal-link" href="/de/" lang="de" hreflang="de" data-language="de" aria-current="${lang === "de"}">Deutsch</a>`));
    assert.ok(page.includes(`<a class="legal-link" href="/en/" lang="en" hreflang="en" data-language="en" aria-current="${lang === "en"}">English</a>`));
    assert.match(page, /data-i18n="entryGuideQuick">[^<]+/);
    assert.match(page, /data-i18n="entryGuideProtected">[^<]+/);

    const clip = `/promo/clip-${lang}.mp4`;
    const poster = `/promo/poster-${lang}.webp`;
    const captions = `/promo/captions-${lang}.vtt`;
    assert.ok(page.includes('controls preload="none" playsinline'));
    assert.ok(page.includes(`src="${clip}?v=2" data-i18n-src="promoUrl"`));
    assert.ok(page.includes(`href="${clip}?v=2" data-i18n="videoDirect"`));
    assert.ok(page.includes(`poster="${poster}"`));
    assert.ok(page.includes(`kind="captions" src="${captions}"`));
    assert.ok(page.includes(`srclang="${lang}" data-i18n-srclang="promoCaptionsLanguage"`));
    assert.equal(files.get(clip)[0], "video/mp4");
    assert.equal(files.get(poster)[0], "image/webp");
    assert.equal(files.get(captions)[0], "text/vtt");
  }
});

test("lists the dedicated tutorial videos with metadata that matches the player", async () => {
  const files = await loadStaticAssets(origin);
  const sitemap = files.get("/sitemap.xml")[1].toString();
  const records = [...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<video:video>([\s\S]*?)<\/video:video>\s*<\/url>/g)];
  assert.ok(sitemap.includes('xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'));
  assert.deepEqual(records.map(([, url]) => url), [origin + "/de/tutorial/", origin + "/en/tutorial/"]);

  for (const [, url, metadata] of records) {
    const page = files.get(new URL(url).pathname)[1].toString();
    const [, title] = metadata.match(/<video:title>([^<]+)<\/video:title>/);
    const [, description] = metadata.match(/<video:description>([^<]+)<\/video:description>/);
    const [, thumbnail] = metadata.match(/<video:thumbnail_loc>([^<]+)<\/video:thumbnail_loc>/);
    const [, video] = metadata.match(/<video:content_loc>([^<]+)<\/video:content_loc>/);
    assert.ok(page.includes(`<title>${title}</title>`));
    assert.ok(page.includes(`<meta name="description" content="${description}">`));
    assert.ok(page.includes(`<meta property="og:url" content="${url}">`));
    assert.ok(page.includes(`<meta property="og:image" content="${thumbnail}">`));
    assert.ok(page.includes(`poster="${new URL(thumbnail).pathname}"`));
    assert.ok(page.includes(`<source src="${new URL(video).pathname}" type="video/mp4">`));
    assert.ok(page.slice(page.indexOf("</video>")).includes(`href="${new URL(video).pathname}"`));
    assert.equal(files.get(new URL(thumbnail).pathname)[0], "image/webp");
    assert.equal(files.get(new URL(video).pathname)[0], "video/mp4");
  }
});
