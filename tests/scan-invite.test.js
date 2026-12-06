import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const source = new URL("../public/assets/invite.js", import.meta.url);
// The HTTP asset registry serves this package under the module's relative import path.
const loader = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./qrcode.mjs" && context.parentURL === source.href)
      return next("qrcode-generator", context);
    return next(specifier, context);
  },
});
const { parseScannedInvite, takeInviteFromUrl } = await import(source).finally(() => loader.deregister());

const origin = "https://copybridge.example";
const protectedInvite = { id: "ab".repeat(16), rendezvous: "12".repeat(16), secret: "cd".repeat(32) };
const secureHash = `#secure=${protectedInvite.id}.${protectedInvite.rendezvous}.${protectedInvite.secret}`;
const quickHash = "#join=ABCD2345";

test("the scanner accepts both invite types at every CopyBridge app path", () => {
  for (const path of ["/", "/de/", "/en/"]) {
    assert.deepEqual(parseScannedInvite(origin + path + secureHash, origin), protectedInvite);
    assert.equal(parseScannedInvite(origin + path + quickHash, origin), "ABCD2345");
  }
  assert.equal(parseScannedInvite(origin + "/#join=abcd%20-2345", origin), "ABCD2345");
  const loopback = "http://localhost:8080";
  assert.deepEqual(parseScannedInvite(loopback + "/" + secureHash, loopback), protectedInvite);
});

test("the scanner rejects foreign origins, unrelated paths, queries, and userinfo", () => {
  const locations = [
    "https://elsewhere.example/",
    "https://copybridge.example.elsewhere.example/",
    "https://copybridge.example:8443/",
    "http://copybridge.example/",
    "//copybridge.example/",
    "https://copybridge.example@elsewhere.example/",
    "https://elsewhere.example@copybridge.example/",
    "https://@copybridge.example/",
    "https://copybridge.example/?mode=protected",
    "https://copybridge.example/?",
    "https://copybridge.example/en/privacy/",
    "https://copybridge.example/en/../",
    "https://copybridge.example/%65n/",
    "https://copybridge.example/en",
    "blob:https://copybridge.example/",
    "javascript:",
  ];
  for (const location of locations) {
    assert.equal(parseScannedInvite(location + secureHash, origin), null, location);
  }
  assert.equal(parseScannedInvite("/" + quickHash, origin), null);
  assert.equal(parseScannedInvite("ABCD2345", origin), null);
  assert.equal(parseScannedInvite(null, origin), null);
});

test("the scanner fails closed on invalid or mixed invitation fragments", () => {
  for (const hash of [
    "", "#unknown=ABCD2345", "#join=", "#join=ABCI2345", "#join=ABCD234", "#join=%",
    secureHash.slice(0, -1), secureHash.toUpperCase(), secureHash + quickHash,
    quickHash + secureHash, quickHash + "&code=ABCD2345",
  ]) {
    assert.equal(parseScannedInvite(origin + "/" + hash, origin), null);
  }
});

test("the existing address-bar route still consumes invitations and preserves unrelated fragments", () => {
  const previous = { location: globalThis.location, history: globalThis.history };
  const replacements = [];
  const state = {};
  globalThis.location = { href: origin, origin };
  globalThis.history = { state, replaceState: (...args) => replacements.push(args) };
  try {
    const base = origin + "/en/?existing=1";
    for (const [hash, expected] of [
      [secureHash, protectedInvite], ["#join=abcd%20-2345", "ABCD2345"],
      ["#secure=malformed", null], ["#join=%", ""],
    ]) {
      globalThis.location.href = base + hash;
      assert.deepEqual(takeInviteFromUrl(), expected);
      assert.deepEqual(replacements.pop(), [state, "", base]);
    }
    globalThis.location.href = base + "#details";
    assert.equal(takeInviteFromUrl(), undefined);
    assert.equal(replacements.length, 0);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});
