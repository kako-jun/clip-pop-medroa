// Web views (top ⇄ settings): the entries must be visible from both sides
// and the switch must round-trip, mirroring the #settings hash so browser
// Back retraces it. The Tauri window never shows either entry element.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  StubElement,
  css,
  extractFunction,
  html,
  mainJs,
  parseFlatYaml,
  readRepoFile,
} from "./helpers.js";

function evalMainFn(name, deps) {
  const code = `${extractFunction(mainJs, name)}\nreturn ${name};`;
  return new Function(...Object.keys(deps), code)(...Object.values(deps));
}

function viewWorld({ hash = "" } = {}) {
  const settingsPanel = new StubElement("section", {
    id: "settings-panel",
    class: "settings hidden",
  });
  const body = new StubElement("body", {});
  const pushes = [];
  const location = { hash, pathname: "/", search: "" };
  const history = { pushState: (_s, _t, url) => pushes.push(url) };
  const deps = { settingsPanel, document: { body }, location, history };
  return {
    settingsPanel,
    body,
    pushes,
    location,
    showSettingsView: evalMainFn("showSettingsView", deps),
    showTopView: evalMainFn("showTopView", deps),
  };
}

test("showSettingsView: パネルを表示し view-settings を付け、#settings を積む", () => {
  const w = viewWorld();
  w.showSettingsView();
  assert.equal(w.settingsPanel.classList.contains("hidden"), false);
  assert.ok(w.body.classList.contains("view-settings"));
  assert.deepEqual(w.pushes, ["#settings"]);
});

test("showSettingsView: 既に #settings なら履歴を積まない。pushHash=false でも積まない", () => {
  const w = viewWorld({ hash: "#settings" });
  w.showSettingsView();
  assert.deepEqual(w.pushes, []);
  const w2 = viewWorld();
  w2.showSettingsView(false);
  assert.deepEqual(w2.pushes, []);
  assert.equal(w2.settingsPanel.classList.contains("hidden"), false);
});

test("showTopView: パネルを隠し view-settings を外し、ハッシュを消す (往復できる)", () => {
  const w = viewWorld({ hash: "#settings" });
  w.showSettingsView(false);
  w.showTopView();
  assert.ok(w.settingsPanel.classList.contains("hidden"));
  assert.equal(w.body.classList.contains("view-settings"), false);
  assert.deepEqual(w.pushes, ["/"], "ハッシュ無しの URL に戻す");
});

test("initWebViews: 入口ボタンとデモと hashchange が結線され、初期表示はハッシュで決まる", () => {
  const buttons = {
    toSettingsBtn: new StubElement("button", { id: "to-settings" }),
    backToTopBtn: new StubElement("button", { id: "back-to-top" }),
    openSettingsBtn: new StubElement("button", { id: "open-settings" }),
    tryCopyBtn: new StubElement("button", { id: "try-copy" }),
    tryClearBtn: new StubElement("button", { id: "try-clear" }),
  };
  const calls = [];
  const body = new StubElement("body", {});
  let hashHandler = null;
  const initWebViews = evalMainFn("initWebViews", {
    ...buttons,
    document: { body },
    showSettingsView: (push = true) => calls.push(["toSettings", push]),
    showTopView: (push = true) => calls.push(["toTop", push]),
    showNotification: (kind, text) => calls.push(["notify", kind, text]),
    window: { addEventListener: (type, fn) => (hashHandler = { type, fn }) },
    location: { hash: "" },
  });
  initWebViews();
  assert.ok(body.classList.contains("views"), "CSS の表示条件になる views を body に付ける");
  assert.deepEqual(calls, [["toTop", false]], "ハッシュ無しはトップビューが初期表示");

  calls.length = 0;
  buttons.toSettingsBtn.click();
  buttons.openSettingsBtn.click();
  assert.deepEqual(calls, [
    ["toSettings", true],
    ["toSettings", true],
  ]);

  calls.length = 0;
  buttons.backToTopBtn.click();
  assert.deepEqual(calls, [["toTop", true]]);

  calls.length = 0;
  buttons.tryCopyBtn.click();
  buttons.tryClearBtn.click();
  assert.deepEqual(calls, [
    ["notify", "copy", ""],
    ["notify", "clear", ""],
  ]);

  assert.equal(hashHandler?.type, "hashchange");
});

test("initWebViews: #settings 付きで開いたら設定ビューが初期表示", () => {
  const calls = [];
  const initWebViews = evalMainFn("initWebViews", {
    toSettingsBtn: new StubElement("button", {}),
    backToTopBtn: new StubElement("button", {}),
    openSettingsBtn: new StubElement("button", {}),
    tryCopyBtn: new StubElement("button", {}),
    tryClearBtn: new StubElement("button", {}),
    document: { body: new StubElement("body", {}) },
    showSettingsView: (push = true) => calls.push(["toSettings", push]),
    showTopView: (push = true) => calls.push(["toTop", push]),
    showNotification: () => {},
    window: { addEventListener: () => {} },
    location: { hash: "#settings" },
  });
  initWebViews();
  assert.deepEqual(calls, [["toSettings", false]]);
});

// ---------- 静的確認: 入口の置き場所と表示条件 ----------

test("HTML: トップビューに設定への入口、設定の先頭に戻る入口がある", () => {
  assert.match(html, /<main id="top-view">/);
  assert.match(html, /id="to-settings"[^>]*>/);
  assert.match(html, /id="back-to-top"[^>]*>/);
  assert.match(html, /data-locale-key="backToTop"/);
  assert.match(html, /data-locale-key="webLead"/);
  // 戻る入口は設定パネルの中 (先頭) にある
  const panelAt = html.indexOf('id="settings-panel"');
  const backAt = html.indexOf('id="back-to-top"');
  const headerAt = html.indexOf("<header>", panelAt);
  assert.ok(panelAt < backAt && backAt < headerAt, "back-to-top は設定パネル先頭");
});

test("CSS: トップビューと戻る入口は body.views でのみ表示される (Tauri では出ない)", () => {
  assert.match(css, /#top-view \{\s*display: none;/);
  assert.match(css, /\.settings-nav \{\s*display: none;/);
  assert.match(css, /body\.views #top-view \{\s*display: block;/);
  assert.match(css, /body\.views\.view-settings #top-view \{\s*display: none;/);
  assert.match(css, /body\.views \.settings-nav \{\s*display: block;/);
  // 枠外しの印だった body.web は #29 で廃止され、導線もそれに依存しない
  assert.doesNotMatch(css, /body\.web/);
});

test("locale: トップビューの文言キーが ja/en 両方にある", () => {
  const ja = parseFlatYaml(readRepoFile("src-tauri/resources/locales/ja.yaml"));
  const en = parseFlatYaml(readRepoFile("src-tauri/resources/locales/en.yaml"));
  for (const key of ["webLead", "tryCopy", "tryClear", "backToTop"]) {
    assert.ok(ja.get(key), `ja.${key} がある`);
    assert.ok(en.get(key), `en.${key} がある`);
  }
  assert.equal(ja.get("backToTop"), "トップへ戻る");
  assert.equal(en.get("backToTop"), "Back to top");
});
