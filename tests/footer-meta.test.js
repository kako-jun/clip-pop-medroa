// Tests for the public-web footer (Issue #18): visit counter + build version.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readRepoFile, html, css } from "./helpers.js";
import {
  VISIT_COUNTER_URL,
  isTauri,
  fetchVisitCount,
  fetchBuildVersion,
  initFooterMeta,
} from "../frontend/footer-meta.js";

const res = (body, ok = true) => ({
  ok,
  text: async () => body,
  json: async () => JSON.parse(body),
});

function fakeDoc() {
  const els = {};
  for (const id of ["footer-meta", "visit-counter", "visit-count", "build-version"]) {
    els[id] = { hidden: id !== "visit-count" && id !== "build-version", textContent: "" };
  }
  return { els, getElementById: (id) => els[id] };
}

test("success: grouped count, increment URL, no-store", async () => {
  const calls = [];
  const f = async (...a) => (calls.push(a), res("1234567\n"));
  assert.equal(await fetchVisitCount(f), (1234567).toLocaleString());
  assert.deepEqual(calls[0], [VISIT_COUNTER_URL, { cache: "no-store" }]);
  assert.ok(VISIT_COUNTER_URL.includes("action=increment&id=medroa-e0d973b0&format=text"));
});

test("non-numeric, not-ok and network failure give null", async () => {
  assert.equal(await fetchVisitCount(async () => res("<html>err</html>")), null);
  assert.equal(await fetchVisitCount(async () => res("12", false)), null);
  assert.equal(
    await fetchVisitCount(async () => {
      throw new Error("x");
    }),
    null
  );
});

test("build version: valid, malformed, missing", async () => {
  assert.equal(await fetchBuildVersion(async () => res('{"date":"2026-12-05"}')), "v2026-12-05");
  assert.equal(await fetchBuildVersion(async () => res('{"date":"nope"}')), null);
  assert.equal(await fetchBuildVersion(async () => res("", false)), null);
});

test("web: footer shown, counter and version filled", async () => {
  const doc = fakeDoc();
  const f = async (url) => (url.includes("visit") ? res("42") : res('{"date":"2026-12-05"}'));
  await initFooterMeta(doc, {}, f);
  assert.equal(doc.els["footer-meta"].hidden, false);
  assert.equal(doc.els["visit-counter"].hidden, false);
  assert.equal(doc.els["visit-count"].textContent, "42");
  assert.equal(doc.els["build-version"].textContent, "v2026-12-05");
});

test("web: counter failure keeps counter hidden", async () => {
  const doc = fakeDoc();
  const f = async (url) => {
    if (url.includes("visit")) throw new Error("abort");
    return res('{"date":"2026-12-05"}');
  };
  await initFooterMeta(doc, {}, f);
  assert.equal(doc.els["visit-counter"].hidden, true);
  assert.equal(doc.els["build-version"].textContent, "v2026-12-05");
});

test("Tauri window: nothing shown and no request made", async () => {
  const doc = fakeDoc();
  let called = false;
  await initFooterMeta(doc, { __TAURI__: {} }, async () => {
    called = true;
    return res("1");
  });
  assert.equal(isTauri({ __TAURI__: {} }), true);
  assert.equal(isTauri({}), false);
  assert.equal(called, false);
  assert.equal(doc.els["footer-meta"].hidden, true);
  assert.equal(doc.els["visit-counter"].hidden, true);
});

test("static: markup, [hidden] rules, build script, overlay untouched", () => {
  assert.match(html, /<footer id="footer-meta"[^>]*\bhidden\b/);
  assert.match(html, /<span id="visit-counter" hidden>/);
  assert.match(html, /footer-meta\.js/);
  assert.match(css, /\.footer-meta\[hidden\][\s\S]*display:\s*none/);
  assert.match(
    css,
    /\.footer-meta[\s\S]*?font-size:\s*12px[\s\S]*?opacity:\s*0\.6[\s\S]*?tabular-nums/
  );
  assert.ok(!readRepoFile("frontend/overlay.html").includes("footer-meta"));
  assert.match(readRepoFile("scripts/build-date.mjs"), /9 \* 60 \* 60 \* 1000/);
  assert.match(
    readRepoFile("package.json"),
    /"build:web": "node scripts\/build-date\.mjs && node scripts\/build-locales\.mjs"/
  );
});

test("static: footer text is light enough on the dark web canvas (contrast >= 4.5)", () => {
  // Issue #32: the web canvas is the dark wallpaper gradient; its resting
  // base colour (the gradient's end / background-color) is the reference.
  const rule = css.match(/\.footer-meta\s*\{([^}]*)\}/)[1];
  const color = rule.match(/color:\s*#([0-9a-f]{3}|[0-9a-f]{6})\b/i)[1];
  const hex = color.length === 3 ? [...color].map((c) => c + c).join("") : color;
  const opacity = Number(rule.match(/opacity:\s*([\d.]+)/)[1]);
  const baseHex = css.match(/body\.views \.lp-wallpaper \{[^}]*background-color:\s*#([0-9a-f]{6})/i)[1];
  const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (rgb) => {
    const [r, g, b] = rgb.map(lin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ch = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const bg = [0, 2, 4].map((i) => parseInt(baseHex.slice(i, i + 2), 16));
  const blended = ch.map((c, i) => c * opacity + bg[i] * (1 - opacity));
  const contrast = (lum(blended) + 0.05) / (lum(bg) + 0.05);
  assert.ok(contrast >= 4.5, `contrast ${contrast.toFixed(2)}`);
});
