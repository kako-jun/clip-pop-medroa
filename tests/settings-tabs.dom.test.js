// Behavioural tests for the settings tabs (Issue #8), run against a minimal
// DOM stub that mirrors frontend/index.html and evaluates the real
// initSettingsTabs / updateAllOffNote code extracted from frontend/main.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  StubElement,
  buildTabDom,
  loadMainFunctions,
  loadSettingsButtons,
  extractFunction,
  mainJs,
} from "./helpers.js";

// DT-4 invariants: exactly one selected tab (tabIndex 0), exactly one visible
// panel, and the visible panel is the selected tab's target.
function assertTabInvariants(tabs, panels, context) {
  const selected = tabs.filter((t) => t.getAttribute("aria-selected") === "true");
  assert.equal(selected.length, 1, `${context}: aria-selected="true" はちょうど1個`);
  for (const tab of tabs) {
    assert.equal(
      tab.tabIndex,
      tab === selected[0] ? 0 : -1,
      `${context}: ${tab.getAttribute("id")} の tabIndex`
    );
  }
  const visible = panels.filter((p) => !p.classList.contains("hidden"));
  assert.equal(visible.length, 1, `${context}: 表示パネルはちょうど1個`);
  assert.equal(
    visible[0].getAttribute("id"),
    selected[0].dataset.tabTarget,
    `${context}: 表示パネルは選択タブの data-tab-target と一致`
  );
  return selected[0];
}

function setup(overrides) {
  const dom = buildTabDom(overrides);
  const fns = loadMainFunctions(dom.doc);
  return { ...dom, ...fns };
}

test("初期化直後は methods パネルだけが表示され DT-4 の不変条件を満たす", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  const selected = assertTabInvariants(tabs, panels, "初期化直後");
  assert.equal(selected.getAttribute("id"), "tab-methods");
});

test("初期選択: aria-selected=true が methods 以外のタブにある場合はそのタブが選ばれる (DT-2 #4)", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  tabs[0].setAttribute("aria-selected", "false");
  tabs[2].setAttribute("aria-selected", "true");
  initSettingsTabs();
  const selected = assertTabInvariants(tabs, panels, "初期化直後");
  assert.equal(selected.getAttribute("id"), "tab-toast");
});

test('初期選択: aria-selected が "true" 以外の値では先頭タブが選ばれる (DT-2 #6)', () => {
  const { tabs, panels, initSettingsTabs } = setup();
  tabs[0].setAttribute("aria-selected", "false");
  tabs[1].setAttribute("aria-selected", "yes");
  initSettingsTabs();
  const selected = assertTabInvariants(tabs, panels, "初期化直後");
  assert.equal(selected.getAttribute("id"), "tab-methods");
});

test("各タブの click で対応パネルだけが表示され他3パネルが hidden になる", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  for (const tab of tabs) {
    tab.click();
    const selected = assertTabInvariants(tabs, panels, `${tab.getAttribute("id")} click 後`);
    assert.equal(selected, tab);
  }
});

test("ArrowRight で methods→events→toast→flash の順に進みフォーカスも移る", () => {
  const { doc, tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  const order = ["tab-events", "tab-toast", "tab-flash"];
  let current = tabs[0];
  for (const expectedId of order) {
    const event = current.keydown("ArrowRight");
    assert.equal(event.defaultPrevented, true, "ArrowRight は preventDefault する");
    const selected = assertTabInvariants(tabs, panels, `ArrowRight 後 (${expectedId})`);
    assert.equal(selected.getAttribute("id"), expectedId);
    assert.equal(doc.activeElement, selected, "移動先タブにフォーカスが移る");
    current = selected;
  }
});

test("ArrowLeft で逆順に進む", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  const order = ["tab-flash", "tab-toast", "tab-events", "tab-methods"];
  let current = tabs[0];
  for (const expectedId of order) {
    const event = current.keydown("ArrowLeft");
    assert.equal(event.defaultPrevented, true);
    const selected = assertTabInvariants(tabs, panels, `ArrowLeft 後 (${expectedId})`);
    assert.equal(selected.getAttribute("id"), expectedId);
    current = selected;
  }
});

test("Home で先頭タブ、End で末尾タブへ移動する", () => {
  const { doc, tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[1].click();
  let event = tabs[1].keydown("End");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertTabInvariants(tabs, panels, "End 後").getAttribute("id"), "tab-flash");
  assert.equal(doc.activeElement, tabs[3]);
  event = tabs[3].keydown("Home");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertTabInvariants(tabs, panels, "Home 後").getAttribute("id"), "tab-methods");
  assert.equal(doc.activeElement, tabs[0]);
});

test("タブ0件で初期化しても例外を投げず何もしない", () => {
  const { initSettingsTabs } = setup({ tabSpecs: [], panelSpecs: [] });
  assert.doesNotThrow(() => initSettingsTabs());
});

test("data-tab-target の指すパネルが無いタブを選んでも例外を投げずタブ側だけ切り替わる", () => {
  const tabSpecs = [
    {
      class: "settings-tab",
      id: "tab-a",
      "data-tab-target": "panel-a",
      "aria-controls": "panel-a",
      "aria-selected": "true",
    },
    {
      class: "settings-tab",
      id: "tab-b",
      "data-tab-target": "panel-missing",
      "aria-controls": "panel-missing",
      "aria-selected": "false",
      tabindex: "-1",
    },
  ];
  const panelSpecs = [{ class: "section tab-panel", id: "panel-a" }];
  const { tabs, panels, initSettingsTabs } = setup({ tabSpecs, panelSpecs });
  initSettingsTabs();
  assert.doesNotThrow(() => tabs[1].click());
  assert.equal(tabs[1].getAttribute("aria-selected"), "true");
  assert.equal(tabs[1].tabIndex, 0);
  assert.equal(tabs[0].getAttribute("aria-selected"), "false");
  assert.equal(tabs[0].tabIndex, -1);
  assert.equal(panels[0].classList.contains("hidden"), true, "実在パネルは隠れる");
});

// Note on Enter below: this only verifies the keydown handler in isolation.
// In a real browser, pressing Enter on a <button> fires a click event, so the
// tab would still be selected through the click path — that browser behaviour
// is outside the scope of this stub test.
test("対象外キーでは選択もフォーカスも preventDefault も起きない (keydown ハンドラ単体の検証であり、実ブラウザでは button の Enter は click を発火する)", () => {
  const { doc, tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  for (const key of ["a", "Tab", "Enter"]) {
    const focusBefore = tabs.map((t) => t.focusCount);
    const event = tabs[0].keydown(key);
    assert.equal(event.defaultPrevented, false, `${key} は preventDefault しない`);
    assert.deepEqual(
      tabs.map((t) => t.focusCount),
      focusBefore,
      `${key} でフォーカスは移らない`
    );
    assert.equal(doc.activeElement, null);
    assert.equal(
      assertTabInvariants(tabs, panels, `${key} 後`).getAttribute("id"),
      "tab-methods",
      `${key} で選択は変わらない`
    );
  }
});

test("境界値: ArrowRight を末尾(3)で押すと先頭(0)へ折り返す", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[3].click();
  tabs[3].keydown("ArrowRight");
  assert.equal(assertTabInvariants(tabs, panels, "折り返し後").getAttribute("id"), "tab-methods");
});

test("境界値: ArrowRight を末尾-1(2)で押すと末尾(3)へ進み折り返さない", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[2].click();
  tabs[2].keydown("ArrowRight");
  assert.equal(assertTabInvariants(tabs, panels, "移動後").getAttribute("id"), "tab-flash");
});

test("境界値: ArrowLeft を先頭(0)で押すと末尾(3)へ折り返す", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[0].keydown("ArrowLeft");
  assert.equal(assertTabInvariants(tabs, panels, "折り返し後").getAttribute("id"), "tab-flash");
});

test("境界値: ArrowLeft を先頭+1(1)で押すと先頭(0)へ進み折り返さない", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[1].click();
  tabs[1].keydown("ArrowLeft");
  assert.equal(assertTabInvariants(tabs, panels, "移動後").getAttribute("id"), "tab-methods");
});

test("Home を先頭で、End を末尾で押しても選択は不変で例外なし", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  assert.doesNotThrow(() => tabs[0].keydown("Home"));
  assert.equal(assertTabInvariants(tabs, panels, "Home 後").getAttribute("id"), "tab-methods");
  tabs[3].click();
  assert.doesNotThrow(() => tabs[3].keydown("End"));
  assert.equal(assertTabInvariants(tabs, panels, "End 後").getAttribute("id"), "tab-flash");
});

test("タブ1件だけの構成では ArrowRight/ArrowLeft とも自タブへ戻る", () => {
  const tabSpecs = [
    {
      class: "settings-tab",
      id: "tab-only",
      "data-tab-target": "panel-only",
      "aria-controls": "panel-only",
      "aria-selected": "true",
    },
  ];
  const panelSpecs = [{ class: "section tab-panel", id: "panel-only" }];
  const { tabs, panels, initSettingsTabs } = setup({ tabSpecs, panelSpecs });
  initSettingsTabs();
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) {
    tabs[0].keydown(key);
    const selected = assertTabInvariants(tabs, panels, `${key} 後`);
    assert.equal(selected.getAttribute("id"), "tab-only");
  }
});

test("aria-selected=true のタブが無い HTML では先頭タブが選ばれる", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  for (const tab of tabs) tab.setAttribute("aria-selected", "false");
  initSettingsTabs();
  assert.equal(assertTabInvariants(tabs, panels, "初期化直後").getAttribute("id"), "tab-methods");
});

test("aria-selected=true が2個ある HTML では最初の1個に正規化される", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  tabs[2].setAttribute("aria-selected", "true"); // methods と toast の2個が true
  initSettingsTabs();
  assert.equal(assertTabInvariants(tabs, panels, "初期化直後").getAttribute("id"), "tab-methods");
  assert.equal(tabs[2].getAttribute("aria-selected"), "false");
});

test("同じタブを連続 click しても選択状態と表示パネルが変わらない", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  tabs[1].click();
  const snapshot = () =>
    JSON.stringify([
      tabs.map((t) => [t.getAttribute("aria-selected"), t.tabIndex]),
      panels.map((p) => p.classList.contains("hidden")),
    ]);
  const before = snapshot();
  tabs[1].click();
  tabs[1].click();
  assert.equal(snapshot(), before);
});

test("A→B→A と往復しても各ステップで DT-4 の不変条件が保たれる", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  assertTabInvariants(tabs, panels, "開始 (methods)");
  tabs[3].click();
  assertTabInvariants(tabs, panels, "flash へ移動後");
  tabs[0].click();
  const selected = assertTabInvariants(tabs, panels, "methods へ復帰後");
  assert.equal(selected.getAttribute("id"), "tab-methods");
});

test("非表示パネル内のスイッチ状態はタブ切替でリセットされない", () => {
  const { doc, tabs, initSettingsTabs } = setup();
  // Mirror the real layout: the toast switch lives inside panel-methods.
  const toastSwitch = new StubElement("input", { id: "toast", class: "switch", type: "checkbox" });
  toastSwitch.checked = true;
  doc.register(toastSwitch);
  initSettingsTabs();
  tabs[2].click(); // panel-methods becomes hidden
  tabs[0].click(); // and back
  assert.equal(toastSwitch.checked, true, "スイッチの checked は切替で変わらない");
});

test("initSettingsTabs() を2回呼んだ後でも ArrowRight 1回で2タブ進まない", () => {
  const { tabs, panels, initSettingsTabs } = setup();
  initSettingsTabs();
  initSettingsTabs();
  tabs[0].keydown("ArrowRight");
  assert.equal(
    assertTabInvariants(tabs, panels, "二重初期化後の ArrowRight").getAttribute("id"),
    "tab-events",
    "二重初期化で keydown ハンドラが二重に効くと tab-toast まで進んでしまう"
  );
});

// --- 全オフ警告 (DT-3): 警告はタブパネル外にあり、タブ切替の影響を受けない ---

function setupAllOff(config) {
  const dom = buildTabDom();
  const allOffNote = dom.doc.register(
    new StubElement("p", { id: "all-off-note", class: "callout hidden" })
  );
  const state = { pendingConfig: config };
  const fns = loadMainFunctions(dom.doc, { state, allOffNote });
  fns.initSettingsTabs();
  return { ...dom, ...fns, allOffNote, state };
}

const ALL_ON = {
  toast: true,
  edge_band: true,
  screen_flash: true,
  notify_on_copy: true,
  notify_on_clear: true,
};

test("全オフ警告: methods 全オフで警告が出て、別タブへ切り替えても警告は表示されたまま (DT-3 #2)", () => {
  const { tabs, allOffNote, updateAllOffNote } = setupAllOff({
    ...ALL_ON,
    toast: false,
    edge_band: false,
    screen_flash: false,
  });
  updateAllOffNote();
  assert.equal(allOffNote.classList.contains("hidden"), false, "警告が表示される");
  tabs[2].click(); // toast タブへ (methods パネルは非表示になる)
  assert.equal(allOffNote.classList.contains("hidden"), false, "タブ切替後も警告は残る");
});

test("全オフ警告: events 全オフでも警告が出て、別タブへ切り替えても残る (DT-3 #3)", () => {
  const { tabs, allOffNote, updateAllOffNote } = setupAllOff({
    ...ALL_ON,
    notify_on_copy: false,
    notify_on_clear: false,
  });
  updateAllOffNote();
  assert.equal(allOffNote.classList.contains("hidden"), false, "警告が表示される");
  tabs[3].click();
  assert.equal(allOffNote.classList.contains("hidden"), false, "タブ切替後も警告は残る");
});

test("全オフ警告: 両条件が揃うと表示され、片方解除では消えず両方解除で初めて消える (DT-3 #4→#1)", () => {
  const config = {
    toast: false,
    edge_band: false,
    screen_flash: false,
    notify_on_copy: false,
    notify_on_clear: false,
  };
  const { allOffNote, updateAllOffNote } = setupAllOff(config);
  updateAllOffNote();
  assert.equal(allOffNote.classList.contains("hidden"), false, "両条件成立で警告表示");
  config.toast = true; // methods 側だけ解除
  updateAllOffNote();
  assert.equal(allOffNote.classList.contains("hidden"), false, "片方解除では消えない");
  config.notify_on_copy = true; // events 側も解除
  updateAllOffNote();
  assert.equal(allOffNote.classList.contains("hidden"), true, "両方解除で警告が消える");
});

// --- タブの保持 (DESIGN.md): 閉じて開き直しても最後のタブが保持される ---
// 保持は暗黙の帰結である: openSettings / closeSettings はパネルの hidden
// 付け外しとウィンドウサイズ変更しかしず、タブの DOM 状態 (aria-selected /
// hidden) は残り続け、initSettingsTabs の初期化はセッション中1回だけ。
// 再初期化が入るとこの仕様は黙って壊れるため、保持は2つの経路で検証する:
// (a) openSettings / closeSettings の直接呼び出しと、(b) 実ボタンの
// addEventListener ハンドラ経由の再オープン。(b) ではハンドラ本体・
// openSettings・closeSettings・cloneConfig・normalizeConfig は実物を評価
// するが、setFormFromConfig 本体だけはレコーダースタブで代用する (実物は
// 設定フォーム全体のスタブ化が要るため)。そのため setFormFromConfig の
// 内部にタブ操作が入るケースは (b) では検出できず、代わりに静的テストの
// ガード (settings-tabs.static.test.js) で主要なタブ操作トークンを含まない
// ことを確認する (あらゆるタブ状態操作の不在を保証するものではない)。
// 下のテストが落ちたら保持仕様そのものの再検証が必要。

test("タブの保持: タブを選んで閉じて開き直しても最後に選んだタブが保持される", async () => {
  const settingsPanel = new StubElement("section", {
    id: "settings",
    class: "settings hidden",
  });
  const dom = buildTabDom();
  const fns = loadMainFunctions(dom.doc, { settingsPanel });
  fns.initSettingsTabs();
  dom.tabs[2].click(); // toast タブを選ぶ
  assert.equal(
    assertTabInvariants(dom.tabs, dom.panels, "toast 選択後").getAttribute("id"),
    "tab-toast"
  );
  await fns.closeSettings();
  assert.equal(settingsPanel.classList.contains("hidden"), true, "閉じると hidden が付く");
  await fns.openSettings();
  assert.equal(settingsPanel.classList.contains("hidden"), false, "開くと hidden が外れる");
  const selected = assertTabInvariants(dom.tabs, dom.panels, "開き直し後");
  assert.equal(selected.getAttribute("id"), "tab-toast", "最後に選んだタブが保持される");
});

test("タブの保持（実クリック経路）: open-settings ボタンの実ハンドラ経由で開き直しても最後に選んだタブが保持される", async () => {
  const settingsPanel = new StubElement("section", {
    id: "settings-panel",
    class: "settings hidden",
  });
  const dom = buildTabDom();
  const state = {
    activeConfig: {
      theme: "dark",
      display_time: 3,
      corner: "bottom_right",
      toast: true,
      edge_band: true,
      screen_flash: false,
      notify_on_copy: true,
      notify_on_clear: true,
      show_preview: false,
      preview_chars: 40,
      edge_band_width: 48,
      flash_ms: 400,
      edge_band_opacity: 0.35,
      screen_flash_opacity: 0.25,
      custom_images: { copy: "", clear: "" },
    },
    pendingConfig: null,
  };
  const { initSettingsTabs } = loadMainFunctions(dom.doc, { state, settingsPanel });
  const { openSettingsBtn, closeSettingsBtn, calls } = loadSettingsButtons(dom.doc, {
    state,
    settingsPanel,
  });
  initSettingsTabs();
  dom.tabs[2].click(); // toast タブを選ぶ
  assert.equal(
    assertTabInvariants(dom.tabs, dom.panels, "toast 選択後").getAttribute("id"),
    "tab-toast"
  );
  closeSettingsBtn.click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(settingsPanel.classList.contains("hidden"), true, "閉じると hidden が付く");
  openSettingsBtn.click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(settingsPanel.classList.contains("hidden"), false, "開くと hidden が外れる");
  const selected = assertTabInvariants(dom.tabs, dom.panels, "実クリック経路で開き直し後");
  assert.equal(selected.getAttribute("id"), "tab-toast", "最後に選んだタブが保持される");
  // Evidence the real handler ran to the end: it cloned activeConfig into
  // pendingConfig, passed exactly that object to setFormFromConfig, and
  // closed the menu via toggleMenu(false).
  assert.equal(calls.setFormFromConfig.length, 1, "setFormFromConfig がちょうど1回呼ばれる");
  assert.equal(
    calls.setFormFromConfig[0],
    state.pendingConfig,
    "setFormFromConfig の引数は pendingConfig にセットされたオブジェクト"
  );
  assert.notEqual(
    state.pendingConfig,
    state.activeConfig,
    "pendingConfig は activeConfig の clone で同一参照でない"
  );
  assert.deepEqual(calls.toggleMenu, [[false]], "toggleMenu(false) でメニューが閉じられる");
});

// --- トーストのイベント色付け (configureVisual / applyIdleState) ---
// configureVisual は element.querySelector(...) で子要素を探し、見つからな
// ければモジュールレベルの iconEl / messageEl にフォールバックする。
// StubElement.querySelector は null を返す (helpers.js) ため、注入した
// iconEl / messageEl スタブが使われる経路をそのまま検証できる。

function loadConfigureVisual() {
  const iconEl = new StubElement("span", { class: "icon" });
  const messageEl = new StubElement("span", { class: "message" });
  const code = [
    extractFunction(mainJs, "updateCorner"),
    extractFunction(mainJs, "configureVisual"),
    "return { configureVisual };",
  ].join("\n");
  const factory = new Function(
    "t",
    "setIconKind",
    "convertFileSrc",
    "iconEl",
    "messageEl",
    code
  );
  const { configureVisual } = factory(
    (_key, fallback) => fallback,
    () => {},
    (p) => p,
    iconEl,
    messageEl
  );
  return { configureVisual, iconEl, messageEl };
}

const toastConfig = (theme) => ({
  theme,
  corner: "bottom_right",
  custom_images: { copy: "", clear: "" },
});

test("T-7: configureVisual は copy→clear / clear→copy の双方向で前イベントの kind クラスを残さない", () => {
  const { configureVisual } = loadConfigureVisual();
  const el = new StubElement("div", { class: "notification" });
  const img = new StubElement("img", { class: "custom-image" });
  assert.equal(configureVisual(el, toastConfig("dark"), "copy", img), true);
  assert.ok(el.classList.contains("dark") && el.classList.contains("copy"));
  assert.equal(el.classList.contains("clear"), false);
  assert.equal(configureVisual(el, toastConfig("dark"), "clear", img), true);
  assert.ok(el.classList.contains("clear"), "clear が付く");
  assert.equal(el.classList.contains("copy"), false, "copy は残らない");
  assert.equal(configureVisual(el, toastConfig("dark"), "copy", img), true);
  assert.ok(el.classList.contains("copy"), "copy が付く");
  assert.equal(el.classList.contains("clear"), false, "clear は残らない");
});

test("S-2/T-7(light): light テーマでも kind が付け替わり、dark→light のテーマ切替を跨いでも前イベント・前テーマが残らない", () => {
  const { configureVisual } = loadConfigureVisual();
  const el = new StubElement("div", { class: "notification" });
  const img = new StubElement("img", { class: "custom-image" });
  assert.equal(configureVisual(el, toastConfig("dark"), "copy", img), true);
  assert.ok(el.classList.contains("dark") && el.classList.contains("copy"));
  assert.equal(configureVisual(el, toastConfig("light"), "clear", img), true);
  assert.ok(el.classList.contains("light"), "light が付く");
  assert.equal(el.classList.contains("dark"), false, "前テーマ dark は残らない");
  assert.ok(el.classList.contains("clear"), "clear が付く");
  assert.equal(el.classList.contains("copy"), false, "前イベントの copy は残らない");
  assert.equal(configureVisual(el, toastConfig("light"), "copy", img), true);
  assert.ok(el.classList.contains("light") && el.classList.contains("copy"), "light のまま copy に付け替わる");
  assert.equal(el.classList.contains("clear"), false, "前イベントの clear は残らない");
});

test("T-11: custom＋画像なしで false を返す場合は kind クラスを付けず、事前の kind は除去される (M-1 の新順序の固定)", () => {
  const { configureVisual } = loadConfigureVisual();
  const el = new StubElement("div", { class: "notification dark copy" });
  const img = new StubElement("img", { class: "custom-image" });
  const rendered = configureVisual(el, toastConfig("custom"), "clear", img);
  assert.equal(rendered, false, "画像なし custom は描画しない");
  assert.ok(el.classList.contains("custom"), "テーマ付け替えは起きている");
  // M-1 再発検出: 描画されない経路では kind を付けない (付けると色だけが
  // 残ってしまう)。事前に付いていた kind も除去だけは先に走る。
  assert.equal(el.classList.contains("clear"), false, "false 返却時に clear は付かない");
  assert.equal(el.classList.contains("copy"), false, "事前の copy は除去されている");
  // 対照: custom＋画像ありでは kind が付き、通常経路 (dark) でも付く。
  const withImage = {
    ...toastConfig("custom"),
    custom_images: { copy: "", clear: "clear.png" },
  };
  assert.equal(configureVisual(el, withImage, "clear", img), true, "画像あり custom は描画する");
  assert.ok(el.classList.contains("clear"), "画像あり custom では clear が付く");
  assert.equal(el.classList.contains("copy"), false, "copy は付かない");
  assert.equal(configureVisual(el, toastConfig("dark"), "copy", img), true, "通常経路は描画する");
  assert.ok(el.classList.contains("copy"), "通常経路では copy が付く");
  assert.equal(el.classList.contains("clear"), false, "前イベントの clear は残らない");
});

// ---------- S-2: showNotification 経由の kind 伝播 ----------
// showNotification は configureVisual・truncatePreview 以外の依存
// (state / notification / customImageEl / previewTextEl / scheduleHide) が
// すべて注入可能なモジュールレベル名なので、抽出評価で到達できる。
function loadShowNotification(state, notification, previewTextEl) {
  const iconEl = new StubElement("span", { class: "icon" });
  const messageEl = new StubElement("span", { class: "message" });
  const customImageEl = new StubElement("img", { class: "custom-image" });
  const hideCalls = [];
  const code = [
    extractFunction(mainJs, "updateCorner"),
    extractFunction(mainJs, "configureVisual"),
    extractFunction(mainJs, "truncatePreview"),
    extractFunction(mainJs, "showNotification"),
    "return { showNotification };",
  ].join("\n");
  const factory = new Function(
    "t",
    "setIconKind",
    "convertFileSrc",
    "iconEl",
    "messageEl",
    "state",
    "notification",
    "customImageEl",
    "previewTextEl",
    "scheduleHide",
    code
  );
  const { showNotification } = factory(
    (_key, fallback) => fallback,
    () => {},
    (p) => p,
    iconEl,
    messageEl,
    state,
    notification,
    customImageEl,
    previewTextEl,
    () => hideCalls.push(1)
  );
  return { showNotification, hideCalls };
}

test("S-2: showNotification 経由で kind が configureVisual に伝播し、描画されない経路では表示されない", () => {
  const notification = new StubElement("div", { class: "notification hidden" });
  const previewTextEl = new StubElement("span", { class: "preview-text" });
  const state = {
    activeConfig: { ...toastConfig("dark"), toast: true, show_preview: false, preview_chars: 40 },
    hideTimer: null,
  };
  const { showNotification, hideCalls } = loadShowNotification(state, notification, previewTextEl);
  showNotification("copy", "copied text");
  assert.ok(notification.classList.contains("copy"), "copy が伝播して付く");
  assert.equal(notification.classList.contains("clear"), false);
  assert.ok(notification.classList.contains("visible"), "visible が付く");
  assert.equal(notification.classList.contains("hidden"), false, "hidden が外れる");
  assert.equal(hideCalls.length, 1, "scheduleHide が呼ばれる");
  showNotification("clear", "");
  assert.ok(notification.classList.contains("clear"), "clear が伝播して付く");
  assert.equal(notification.classList.contains("copy"), false, "前イベントの copy は残らない");
  assert.equal(hideCalls.length, 2);
  // 描画されない経路 (custom＋画像なし): kind は付かず、表示にも入らない。
  state.activeConfig = { ...toastConfig("custom"), toast: true, show_preview: false, preview_chars: 40 };
  notification.classList.remove("visible");
  notification.classList.add("hidden");
  showNotification("copy", "copied text");
  assert.equal(notification.classList.contains("copy"), false, "false 経路では copy は付かない");
  assert.equal(notification.classList.contains("clear"), false, "事前の clear も除去されている");
  assert.equal(notification.classList.contains("visible"), false, "visible は付かない");
  assert.ok(notification.classList.contains("hidden"), "hidden のまま");
  assert.equal(hideCalls.length, 2, "scheduleHide は呼ばれない");
});

function loadApplyIdleState(state, notification) {
  const code = [
    extractFunction(mainJs, "updateCorner"),
    extractFunction(mainJs, "applyIdleState"),
    "return { applyIdleState };",
  ].join("\n");
  const factory = new Function("state", "notification", code);
  return factory(state, notification).applyIdleState;
}

test("T-8: applyIdleState の toast:false 遷移で kind クラスが外れ visible + handle-only が付く", () => {
  const notification = new StubElement("div", { class: "notification copy hidden" });
  const state = { activeConfig: { toast: false, corner: "bottom_right" }, hideTimer: null };
  loadApplyIdleState(state, notification)();
  assert.equal(notification.classList.contains("copy"), false, "copy が外れる");
  assert.equal(notification.classList.contains("clear"), false, "clear が付いていない");
  assert.equal(notification.classList.contains("hidden"), false, "hidden が外れる");
  assert.ok(notification.classList.contains("visible"), "visible が付く");
  assert.ok(notification.classList.contains("handle-only"), "handle-only が付く");
});

test("T-9: applyIdleState の toast:true 復帰分岐 (handle-only を抜ける) では kind クラスも外れ handle-only/visible が外れて hidden が付く", () => {
  const notification = new StubElement("div", {
    class: "notification handle-only visible copy clear",
  });
  const state = { activeConfig: { toast: true, corner: "bottom_right" }, hideTimer: null };
  loadApplyIdleState(state, notification)();
  assert.equal(notification.classList.contains("handle-only"), false, "handle-only が外れる");
  assert.equal(notification.classList.contains("visible"), false, "visible が外れる");
  assert.ok(notification.classList.contains("hidden"), "hidden が付く");
  // nit-1 の固定: handle-only へ入る分岐 (T-8) と対称に、抜ける分岐でも
  // kind クラスを除去する。前イベントの色が次の configure なしに漏れない。
  assert.equal(notification.classList.contains("copy"), false, "copy が外れる");
  assert.equal(notification.classList.contains("clear"), false, "clear が外れる");
});

test("初期化＋全タブ click＋全キー操作の一連で console.error/warn が出ず例外も無い", () => {
  const { tabs, initSettingsTabs } = setup();
  const originalError = console.error;
  const originalWarn = console.warn;
  let calls = 0;
  console.error = () => {
    calls += 1;
  };
  console.warn = () => {
    calls += 1;
  };
  try {
    initSettingsTabs();
    for (const tab of tabs) tab.click();
    for (const tab of tabs) {
      for (const key of ["ArrowRight", "ArrowLeft", "Home", "End", "a"]) {
        tab.keydown(key);
      }
    }
  } finally {
    console.error = originalError;
    console.warn = originalWarn;
  }
  assert.equal(calls, 0, "console.error / console.warn は呼ばれない");
});
