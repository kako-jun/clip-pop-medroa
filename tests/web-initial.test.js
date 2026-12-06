// Issue #20: without Tauri (public web page) the settings panel is the initial
// screen. hydrateWeb is extracted from frontend/main.js and run against stubs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { StubElement, extractFunction, mainJs, css } from "./helpers.js";

async function runHydrateWeb() {
  const calls = [];
  const bodyClasses = [];
  const state = { messages: null, activeConfig: null, pendingConfig: null };
  const closeSettingsBtn = new StubElement("button", { id: "close-settings", class: "close" });
  closeSettingsBtn.hidden = false;
  const code = `${extractFunction(mainJs, "hydrateWeb")}\nreturn hydrateWeb();`;
  const deps = {
    state,
    document: { body: { classList: { add: (c) => bodyClasses.push(c) } } },
    initLocale: async () => calls.push("locale"),
    DEFAULTS: { display_time: 3 },
    normalizeConfig: (c) => ({ ...c, normalized: true }),
    cloneConfig: (c) => JSON.parse(JSON.stringify(c)),
    setFormFromConfig: () => calls.push("form"),
    wireSettings: () => calls.push("wire"),
    initSettingsTabs: () => calls.push("tabs"),
    closeSettingsBtn,
    initWebViews: () => calls.push("views"),
  };
  await new Function(...Object.keys(deps), code)(...Object.values(deps));
  return { calls, state, closeSettingsBtn, bodyClasses };
}

test("hydrate: Tauri 無しは hydrateWeb に分岐し、Tauri 有りの経路は従来どおり", () => {
  const hydrate = extractFunction(mainJs, "hydrate");
  assert.match(hydrate, /if \(!tauri\) \{\s*hydrateWeb\(\);\s*return;\s*\}/);
  assert.match(hydrate, /tauri\.invoke\("load_config"\)/);
  assert.match(hydrate, /startPolling\(\)/);
});

test("hydrateWeb: ビュー切替を初期化し、閉じるボタンは隠し、例外を出さない", async () => {
  const { calls, state, closeSettingsBtn } = await runHydrateWeb();
  assert.equal(calls.at(-1), "views", "最後に initWebViews (初期表示はトップビュー)");
  assert.ok(calls.includes("wire") && calls.includes("tabs"));
  assert.equal(
    closeSettingsBtn.hidden,
    true,
    "戻り先は「トップへ戻る」入口が担うので閉じるボタンは出さない"
  );
  assert.equal(state.pendingConfig.normalized, true);
});

test("hydrateWeb: 言語辞書の読み込み (initLocale) がフォーム構築より先に終わる", async () => {
  const { calls } = await runHydrateWeb();
  assert.ok(calls.indexOf("locale") !== -1, "initLocale が呼ばれる");
  assert.ok(calls.indexOf("locale") < calls.indexOf("form"), "辞書が先、フォームが後");
});

test("hydrateWeb は polling / invoke を起動しない", () => {
  const body = extractFunction(mainJs, "hydrateWeb");
  assert.doesNotMatch(body, /startPolling|invoke|initMenu/);
});

test("CSS: 狭い幅でプレビューが設定本体からはみ出さない", () => {
  assert.match(
    css,
    /\.preview-section \.notification\.preview \{[^}]*max-width: min\(100%, 360px\)/
  );
});

// Issue #29: the settings panel keeps its window frame in web mode too
// (unified with the Tauri window and with keyboardrum). The frameless web
// variant from Issue #22 is reverted: hydrateWeb adds no class, and no CSS
// rule restyles the panel for web mode.
test("hydrateWeb: body に web クラスを付けない (枠外しの印は廃止)", async () => {
  const { bodyClasses } = await runHydrateWeb();
  assert.deepEqual(bodyClasses, []);
});

test("CSS: 枠外し規則 (body.web) が残っていない", () => {
  assert.doesNotMatch(css, /body\.web/);
  assert.doesNotMatch(css, /#121218/);
});

test("CSS: 設定パネルの基本規則は窓枠付き (inset 32px・角丸 18px・影・ぼかし) で Web でも共通", () => {
  const base = css.slice(css.indexOf(".settings {"), css.indexOf(".settings header"));
  assert.match(base, /inset: 32px/);
  assert.match(base, /border-radius: 18px/);
  assert.match(base, /box-shadow: 0 20px 50px/);
  assert.match(base, /backdrop-filter: blur\(16px\)/);
});
