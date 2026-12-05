// Issue #20: without Tauri (public web page) the settings panel is the initial
// screen. hydrateWeb is extracted from frontend/main.js and run against stubs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { StubElement, extractFunction, mainJs, css } from "./helpers.js";

function runHydrateWeb() {
  const calls = [];
  const state = { messages: null, activeConfig: null, pendingConfig: null };
  const closeSettingsBtn = new StubElement("button", { id: "close-settings", class: "close" });
  closeSettingsBtn.hidden = false;
  const code = `${extractFunction(mainJs, "hydrateWeb")}\nhydrateWeb();`;
  const deps = {
    state,
    DEFAULTS: { display_time: 3 },
    normalizeConfig: (c) => ({ ...c, normalized: true }),
    cloneConfig: (c) => JSON.parse(JSON.stringify(c)),
    setFormFromConfig: () => calls.push("form"),
    wireSettings: () => calls.push("wire"),
    initSettingsTabs: () => calls.push("tabs"),
    closeSettingsBtn,
    openSettings: () => calls.push("open"),
  };
  new Function(...Object.keys(deps), code)(...Object.values(deps));
  return { calls, state, closeSettingsBtn };
}

test("hydrate: Tauri 無しは hydrateWeb に分岐し、Tauri 有りの経路は従来どおり", () => {
  const hydrate = extractFunction(mainJs, "hydrate");
  assert.match(hydrate, /if \(!tauri\) \{\s*hydrateWeb\(\);\s*return;\s*\}/);
  assert.match(hydrate, /tauri\.invoke\("load_config"\)/);
  assert.match(hydrate, /startPolling\(\)/);
});

test("hydrateWeb: 設定パネルを開き、閉じるボタンは隠し、例外を出さない", () => {
  const { calls, state, closeSettingsBtn } = runHydrateWeb();
  assert.equal(calls.at(-1), "open", "最後に openSettings");
  assert.ok(calls.includes("wire") && calls.includes("tabs"));
  assert.equal(closeSettingsBtn.hidden, true, "再度開けないので閉じるボタンは出さない");
  assert.equal(state.pendingConfig.normalized, true);
});

test("hydrateWeb は polling / invoke を起動しない", () => {
  const body = extractFunction(mainJs, "hydrateWeb");
  assert.doesNotMatch(body, /startPolling|invoke|initMenu/);
});

test("CSS: 狭い幅でプレビューが設定本体からはみ出さない", () => {
  assert.match(css, /\.preview-section \.notification\.preview \{[^}]*max-width: min\(100%, 360px\)/);
});
