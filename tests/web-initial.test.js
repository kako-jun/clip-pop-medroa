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
    openSettings: () => calls.push("open"),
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

test("hydrateWeb: 設定パネルを開き、閉じるボタンは隠し、例外を出さない", async () => {
  const { calls, state, closeSettingsBtn } = await runHydrateWeb();
  assert.equal(calls.at(-1), "open", "最後に openSettings");
  assert.ok(calls.includes("wire") && calls.includes("tabs"));
  assert.equal(closeSettingsBtn.hidden, true, "再度開けないので閉じるボタンは出さない");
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
  assert.match(css, /\.preview-section \.notification\.preview \{[^}]*max-width: min\(100%, 360px\)/);
});

// Issue #22: on the web the page itself is the settings screen. hydrateWeb
// marks the page with body.web, and CSS drops the panel's window frame only
// under that class; the Tauri window keeps the framed panel.
test("hydrateWeb: body に web クラスを付ける (ページ自体を設定画面にする印)", async () => {
  const { bodyClasses } = await runHydrateWeb();
  assert.deepEqual(bodyClasses, ["web"]);
});

test("CSS: body.web では設定パネルの窓枠 (inset・角丸・影・ぼかし) を外す", () => {
  assert.match(css, /body\.web \.settings \{[^}]*position: static/);
  assert.match(css, /body\.web \.settings \{[^}]*border-radius: 0/);
  assert.match(css, /body\.web \.settings \{[^}]*box-shadow: none/);
  assert.match(css, /body\.web \.settings \{[^}]*backdrop-filter: none/);
  assert.match(css, /body\.web \.settings \.settings-body \{[^}]*max-height: none/);
});

test("CSS: body.web のページ地はパネル色のベタで、スクロールはページ全体", () => {
  assert.match(css, /body\.web \{[^}]*background: #121218/);
  assert.match(css, /body\.web \{[^}]*overflow: auto/);
});

test("CSS: Tauri 窓のパネル規則は従来どおり (inset 32px・角丸 18px・影)", () => {
  const base = css.slice(css.indexOf(".settings {"), css.indexOf(".settings header"));
  assert.match(base, /inset: 32px/);
  assert.match(base, /border-radius: 18px/);
  assert.match(base, /box-shadow: 0 20px 50px/);
});
