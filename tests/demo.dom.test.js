// Behavioural tests for demo/shell.js (Issue #10, C-4 DOM part).
// shell.js is a classic IIFE script (not a module), so it is evaluated
// against the stub DOM via new Function with `document` injected — the same
// loading technique settings-tabs.dom.test.js uses for src/main.js
// functions. Demo panels are hidden via the `hidden` property/attribute
// (not the .hidden class), so invariants are checked on `hidden`.
//
// NOT covered here: the placement of #all-off-note (direct child of
// .settings-body, before the tablist, outside every panel). The stub DOM
// has no real hierarchy, so a DOM test cannot guard that; the authoritative
// guard is the static R-7 / R-7b tests in demo.static.test.js, which check
// the real demo/index.html structure.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDemoTabDom,
  loadShellJs,
  StubElement,
  extractFunction,
  extractConst,
  demoAppJs,
} from "./helpers.js";

function assertDemoTabInvariants(tabs, panels, context) {
  const selected = tabs.filter((t) => t.getAttribute("aria-selected") === "true");
  assert.equal(selected.length, 1, `${context}: aria-selected="true" はちょうど1個`);
  for (const tab of tabs) {
    assert.equal(tab.tabIndex, tab === selected[0] ? 0 : -1, `${context}: ${tab.getAttribute("id")} の tabIndex`);
  }
  const visible = panels.filter((p) => !p.hidden);
  assert.equal(visible.length, 1, `${context}: 表示パネル (hidden でない) はちょうど1個`);
  assert.equal(visible[0].getAttribute("id"), selected[0].dataset.tabTarget, `${context}: 表示パネルは選択タブの target`);
  return selected[0];
}

function setup(overrides) {
  const dom = buildDemoTabDom(overrides);
  loadShellJs(dom.doc);
  return dom;
}

test("C-4: 初期化直後は methods パネルだけが表示され不変条件を満たす", () => {
  const { tabs, panels } = setup();
  const selected = assertDemoTabInvariants(tabs, panels, "初期化直後");
  assert.equal(selected.getAttribute("id"), "tab-methods");
});

test("C-4: 各タブの click で対応パネルだけが表示される", () => {
  const { tabs, panels } = setup();
  for (const tab of tabs) {
    tab.click();
    assert.equal(assertDemoTabInvariants(tabs, panels, `${tab.getAttribute("id")} click 後`), tab);
  }
});

test("C-4: ArrowRight/ArrowLeft で順送り・逆送り (末尾/先頭で折り返し) しフォーカスも移る", () => {
  const { doc, tabs, panels } = setup();
  let event = tabs[0].keydown("ArrowRight");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertDemoTabInvariants(tabs, panels, "ArrowRight 後").getAttribute("id"), "tab-events");
  assert.equal(doc.activeElement, tabs[1]);
  tabs[3].click();
  event = tabs[3].keydown("ArrowRight");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertDemoTabInvariants(tabs, panels, "折り返し後").getAttribute("id"), "tab-methods");
  event = tabs[0].keydown("ArrowLeft");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertDemoTabInvariants(tabs, panels, "逆折り返し後").getAttribute("id"), "tab-flash");
  event = tabs[3].keydown("ArrowLeft");
  assert.equal(assertDemoTabInvariants(tabs, panels, "ArrowLeft 後").getAttribute("id"), "tab-toast");
});

test("C-4: Home で先頭タブ、End で末尾タブへ移動する", () => {
  const { doc, tabs, panels } = setup();
  tabs[1].click();
  let event = tabs[1].keydown("End");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertDemoTabInvariants(tabs, panels, "End 後").getAttribute("id"), "tab-flash");
  assert.equal(doc.activeElement, tabs[3]);
  event = tabs[3].keydown("Home");
  assert.equal(event.defaultPrevented, true);
  assert.equal(assertDemoTabInvariants(tabs, panels, "Home 後").getAttribute("id"), "tab-methods");
  assert.equal(doc.activeElement, tabs[0]);
});

// ---------- T-15(b): demo configureToast 単体の抽出評価 ----------
// fire() 全体の DOM 起動はしない (スタブ拡張が不釣り合いなため)。代わりに
// configureToast だけを抽出し、依存 (config / imageData / updateCorner /
// MESSAGES) を注入して kind 切替を検証する。
test("T-15(b): demo configureToast は copy→clear の切替で前イベントの kind クラスを残さない", () => {
  const code = [
    extractConst(demoAppJs, "MESSAGES"),
    extractFunction(demoAppJs, "updateCorner"),
    extractFunction(demoAppJs, "configureToast"),
    "return { configureToast };",
  ].join("\n");
  const config = { theme: "dark", corner: "bottom_right" };
  const imageData = { copy: "", clear: "" };
  const factory = new Function("config", "imageData", code);
  const { configureToast } = factory(config, imageData);
  const node = new StubElement("div", { class: "notification" });
  const nodes = {
    icon: new StubElement("span", { class: "icon" }),
    message: new StubElement("span", { class: "message" }),
    image: new StubElement("img", { class: "custom-image" }),
  };
  assert.equal(configureToast(node, "copy", nodes), true);
  assert.ok(node.classList.contains("dark") && node.classList.contains("copy"));
  assert.equal(node.classList.contains("clear"), false);
  assert.equal(configureToast(node, "clear", nodes), true);
  assert.ok(node.classList.contains("clear"), "clear が付く");
  assert.equal(node.classList.contains("copy"), false, "copy は残らない");
  assert.equal(nodes.icon.getAttribute("data-icon"), "clear");
  assert.equal(nodes.message.textContent, "消去しました。");
});

test("C-4: 対象外キーでは選択もフォーカスも preventDefault も起きない", () => {
  const { doc, tabs, panels } = setup();
  for (const key of ["a", "Tab", "Enter"]) {
    const event = tabs[0].keydown(key);
    assert.equal(event.defaultPrevented, false, key);
    assert.equal(doc.activeElement, null, key);
    assert.equal(assertDemoTabInvariants(tabs, panels, `${key} 後`).getAttribute("id"), "tab-methods", key);
  }
});
