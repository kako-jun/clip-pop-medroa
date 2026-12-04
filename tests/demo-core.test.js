// Unit tests for demo/medroa-core.js (Issue #10), imported directly via its
// UMD export. Expected values are derived from src (main.js DEFAULTS /
// markup, overlay.js COLORS, ja locale is not needed here) — not hardcoded
// copies — so a src change that the demo fails to follow turns red here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readRepoFile, mainJs, html as srcHtml, tagsNamed, extractConst } from "./helpers.js";

// demo/medroa-core.js is UMD, but this package is "type": "module", so a
// plain require()/import of the .js file runs it as ESM where its UMD
// wrapper finds no `module`. Evaluate it with a CommonJS-style `module`
// injected instead (same new Function technique as the DOM stubs).
const coreModule = { exports: {} };
new Function("module", "exports", "self", readRepoFile("demo/medroa-core.js"))(
  coreModule,
  coreModule.exports,
  {}
);
const core = coreModule.exports;

function evalConst(source, name) {
  const decl = extractConst(source, name);
  return new Function(decl.replace(`const ${name} =`, "return "))();
}
const srcDefaults = evalConst(mainJs, "DEFAULTS");

// ---------- M-1 ----------
test("M-1: コア DEFAULTS は src DEFAULTS の全キーと一致し demo 専用 custom_images が加わる", () => {
  for (const [key, value] of Object.entries(srcDefaults)) {
    assert.deepEqual(core.DEFAULTS[key], value, `DEFAULTS.${key}`);
  }
  assert.deepEqual(core.DEFAULTS.custom_images, { copy: "", clear: "" });
  assert.deepEqual(
    Object.keys(core.DEFAULTS).sort(),
    [...Object.keys(srcDefaults), "custom_images"].sort(),
    "コア DEFAULTS のキーは src + custom_images のみ"
  );
  const srcThemeValues = tagsNamed(srcHtml, "input").filter((t) => t.attrs.name === "theme").map((t) => t.attrs.value);
  assert.deepEqual(core.THEMES, srcThemeValues, "THEMES は src のテーマラジオ値");
  const srcCornerValues = tagsNamed(srcHtml, "option").map((o) => o.attrs.value);
  assert.deepEqual(core.CORNERS, srcCornerValues, "CORNERS は src の表示位置 option 値と順序");
  const srcSwitchKeys = [...extractConst(mainJs, "SWITCHES").matchAll(/^\s*([a-z_]+):/gm)].map((m) => m[1]);
  assert.deepEqual([...core.SWITCH_KEYS].sort(), [...srcSwitchKeys].sort(), "SWITCH_KEYS は src SWITCHES のキー集合");
});

// ---------- M-2 ----------
test("M-2: normalizeConfig(undefined/null/{}/文字列) は例外なく既定値を返し入力を書き換えない", () => {
  for (const input of [undefined, null, {}, "config", 42]) {
    assert.doesNotThrow(() => core.normalizeConfig(input));
    assert.deepEqual(core.normalizeConfig(input), core.DEFAULTS, `入力 ${String(input)}`);
  }
  const input = { flash_ms: 99999, custom_images: { copy: "x.png" }, toast: false };
  const snapshot = JSON.parse(JSON.stringify(input));
  core.normalizeConfig(input);
  assert.deepEqual(input, snapshot, "入力オブジェクトは変更されない");
});

// ---------- M-3 ----------
test("M-3: RANGES の各キーでクランプされ、文字列数値は数値化され、非数値は既定値になる", () => {
  for (const [key, min, max] of core.RANGES) {
    assert.equal(core.normalizeConfig({ [key]: min - 1 })[key], min, `${key}: min-1 → min`);
    assert.equal(core.normalizeConfig({ [key]: min })[key], min, `${key}: min`);
    assert.equal(core.normalizeConfig({ [key]: max })[key], max, `${key}: max`);
    assert.equal(core.normalizeConfig({ [key]: max + 1 })[key], max, `${key}: max+1 → max`);
    assert.equal(core.normalizeConfig({ [key]: "abc" })[key], core.DEFAULTS[key], `${key}: 非数値 → 既定値`);
  }
  assert.equal(core.normalizeConfig({ flash_ms: "400" }).flash_ms, 400, '"400" → 400');
  assert.deepEqual(core.RANGES.find((r) => r[0] === "edge_band_opacity").slice(1), [0.05, 0.8], "% 範囲: 帯 0.05..0.8");
  assert.deepEqual(core.RANGES.find((r) => r[0] === "screen_flash_opacity").slice(1), [0.05, 0.5], "% 範囲: 画面 0.05..0.5");
  // 現行仕様として固定: コアは丸めない (flash_ms 433 は 433 のまま)。
  // src/main.js の normalizeConfig もスライダー値の丸めはしないが、UI 側は
  // step=50 のため 433 は到達しない。範囲の正本は README の設定リファレンス
  // であり、丸めない現行挙動を設計判断としてここに固定する。
  assert.equal(core.normalizeConfig({ flash_ms: 433 }).flash_ms, 433, "丸めなし: 433 は 433");
});

// ---------- M-4 ----------
test("M-4: 未知の theme/corner・非 boolean スイッチ・欠けた custom_images は既定値/空文字になる", () => {
  const n = core.normalizeConfig({ theme: "neon", corner: "center", toast: "yes", edge_band: 1 });
  assert.equal(n.theme, core.DEFAULTS.theme);
  assert.equal(n.corner, core.DEFAULTS.corner);
  assert.equal(n.toast, core.DEFAULTS.toast);
  assert.equal(n.edge_band, core.DEFAULTS.edge_band);
  assert.deepEqual(core.normalizeConfig({ custom_images: { copy: "a.png" } }).custom_images, { copy: "a.png", clear: "" });
  assert.deepEqual(core.normalizeConfig({ custom_images: null }).custom_images, { copy: "", clear: "" });
  assert.deepEqual(core.normalizeConfig({ custom_images: { clear: "b.png" } }).custom_images, { copy: "", clear: "b.png" });
});

// ---------- M-5 ----------
test("M-5: isAllOff の真理値表 (methods 全オフ / events 全オフ / どれか1つオン / 全オン)", () => {
  const base = { toast: true, edge_band: true, screen_flash: true, notify_on_copy: true, notify_on_clear: true };
  assert.equal(core.isAllOff({ ...base, toast: false, edge_band: false, screen_flash: false }), true, "methods 全オフのみ → true");
  assert.equal(core.isAllOff({ ...base, notify_on_copy: false, notify_on_clear: false }), true, "events 全オフのみ → true");
  assert.equal(core.isAllOff({ ...base, toast: false, edge_band: false, screen_flash: false, notify_on_copy: false }), true);
  // 「どれか1つオン → false」は各グループ内での話: もう一方のグループが
  // 満たされている前提で、対象グループのスイッチを1つだけオンにすれば
  // 警告は消える。両グループとも全オフの状態から片方だけ1つオンにしても
  // 警告は残る (src の DT-3 と同じ OR 仕様) ことも併せて固定する。
  for (const key of ["toast", "edge_band", "screen_flash"]) {
    const cfg = { toast: false, edge_band: false, screen_flash: false, notify_on_copy: true, notify_on_clear: false, [key]: true };
    assert.equal(core.isAllOff(cfg), false, `methods の ${key} だけオン → false`);
    const oneSided = { toast: false, edge_band: false, screen_flash: false, notify_on_copy: false, notify_on_clear: false, [key]: true };
    assert.equal(core.isAllOff(oneSided), true, `events 全オフのまま ${key} だけオン → true (OR 仕様)`);
  }
  for (const key of ["notify_on_copy", "notify_on_clear"]) {
    const cfg = { toast: true, edge_band: false, screen_flash: false, notify_on_copy: false, notify_on_clear: false, [key]: true };
    assert.equal(core.isAllOff(cfg), false, `events の ${key} だけオン → false`);
  }
  assert.equal(core.isAllOff(base), false, "全オン → false");
});

// ---------- M-6 ----------
test("M-6: wantsEvent は copy→notify_on_copy / clear→notify_on_clear だけを見て交差しない", () => {
  assert.equal(core.wantsEvent({ notify_on_copy: true, notify_on_clear: false }, "copy"), true);
  assert.equal(core.wantsEvent({ notify_on_copy: true, notify_on_clear: false }, "clear"), false);
  assert.equal(core.wantsEvent({ notify_on_copy: false, notify_on_clear: true }, "copy"), false);
  assert.equal(core.wantsEvent({ notify_on_copy: false, notify_on_clear: true }, "clear"), true);
  // 現行挙動の固定 (confirmed-as-is): 未知の kind は copy 以外なので clear 側
  // (notify_on_clear) に落ちる。呼び出し側 (app.js の fire) は "copy" /
  // "clear" しか渡さないため実害は無いが、挙動を変える場合はこのテストも
  // 一緒に見直すこと。
  assert.equal(core.wantsEvent({ notify_on_copy: false, notify_on_clear: true }, "unknown"), true);
  assert.equal(core.wantsEvent({ notify_on_copy: true, notify_on_clear: false }, "unknown"), false);
});

// ---------- M-7 ----------
test("M-7: truncatePreview は空白を畳み、ちょうど limit では省略せず、limit+1 で … を付ける", () => {
  assert.equal(core.truncatePreview("a  b\n\tc ", 10), "a b c", "空白/改行/タブを畳んで trim");
  assert.equal(core.truncatePreview("abcde", 5), "abcde", "ちょうど limit → 省略なし");
  assert.equal(core.truncatePreview("abcdef", 5), "abcde…", "limit+1 → limit 文字 + …");
  assert.equal(core.truncatePreview("🍣🍺🍶", 2), "🍣🍺…", "サロゲートペアは Array.from で1文字として数える");
  assert.equal(core.truncatePreview("abc", 0), "…", "limit=0 → … のみ");
  assert.equal(core.truncatePreview("", 5), "", "空文字列 → 空文字列");
  assert.equal(core.truncatePreview("", 0), "", "空文字列 + limit=0 → 空文字列");
});

// ---------- M-8 ----------
test("M-8: FLASH_COLORS は src/overlay.js の COLORS 由来で flashKeyframes は毎回新しい配列を返す", () => {
  const overlay = readRepoFile("src/overlay.js");
  const colorsBlock = overlay.match(/const COLORS = \{([\s\S]*?)\};/)[1];
  const derived = Object.fromEntries(
    [...colorsBlock.matchAll(/(\w+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]])
  );
  assert.deepEqual(core.FLASH_COLORS, derived, "FLASH_COLORS は overlay.js COLORS と一致");
  assert.deepEqual(core.flashKeyframes(0.35), [{ opacity: 0 }, { opacity: 0.35, offset: 0.3 }, { opacity: 0 }]);
  const a = core.flashKeyframes(0.35);
  const b = core.flashKeyframes(0.35);
  assert.notEqual(a, b, "毎回新しい配列");
  assert.notEqual(a[0], b[0], "要素も新しいオブジェクト");
});
