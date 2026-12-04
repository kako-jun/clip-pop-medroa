// Static tests for the settings tabs (Issue #8): structure of src/index.html,
// rules in src/styles.css, locale files, and DESIGN.md consistency.
// Everything here uses only the Node standard library, except the prettier
// test below: it shells out to node_modules/.bin/prettier, so it needs
// `npm ci` first and skips itself (with a reason) when the binary is absent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  repoRoot,
  html,
  mainJs,
  designMd,
  readRepoFile,
  tagsNamed,
  classListOf,
  tabTags,
  panelTags,
  cssRules,
  specificity,
  parseFlatYaml,
  extractFunction,
} from "./helpers.js";

const rules = cssRules();
const ja = parseFlatYaml(readRepoFile("src-tauri/resources/locales/ja.yaml"));
const en = parseFlatYaml(readRepoFile("src-tauri/resources/locales/en.yaml"));

test("タブ4個・パネル4個が存在し data-tab-target と aria-controls が実在パネルidと1対1で一致する", () => {
  const tabs = tabTags();
  const panels = panelTags();
  assert.equal(tabs.length, 4);
  assert.equal(panels.length, 4);
  const panelIds = panels.map((p) => p.attrs.id).sort();
  const targets = tabs.map((t) => t.attrs["data-tab-target"]).sort();
  assert.deepEqual(targets, panelIds, "タブの指す先とパネル集合が一致する");
  for (const tab of tabs) {
    assert.equal(tab.attrs["aria-controls"], tab.attrs["data-tab-target"]);
  }
});

test("全パネルの aria-labelledby が対応タブidを指し role=tablist/tab/tabpanel が揃っている", () => {
  const tablists = tagsNamed(html, "div").filter((t) => t.attrs.role === "tablist");
  assert.equal(tablists.length, 1, "role=tablist は1個");
  const tabs = tabTags();
  for (const tab of tabs) assert.equal(tab.attrs.role, "tab");
  for (const panel of panelTags()) {
    assert.equal(panel.attrs.role, "tabpanel");
    const owner = tabs.find((t) => t.attrs["aria-controls"] === panel.attrs.id);
    assert.ok(owner, `${panel.attrs.id} を指すタブがある`);
    assert.equal(panel.attrs["aria-labelledby"], owner.attrs.id);
  }
});

test("プレビュー節と #all-off-note はタブパネル外にあり .tab-panel の付替対象に含まれない", () => {
  const panels = panelTags();
  const preview = tagsNamed(html, "section").filter((t) =>
    classListOf(t.attrs).includes("preview-section")
  );
  assert.equal(preview.length, 1);
  assert.equal(classListOf(preview[0].attrs).includes("tab-panel"), false);
  const note = tagsNamed(html, "p").find((t) => t.attrs.id === "all-off-note");
  assert.ok(note, "#all-off-note が存在する");
  const tablist = tagsNamed(html, "div").find((t) => t.attrs.role === "tablist");
  assert.ok(note.index < tablist.index, "警告はタブより前 (本文の先頭) にある");
  assert.ok(
    preview[0].index > panels[panels.length - 1].index,
    "プレビューはパネル群より後 (本文の末尾) にある"
  );
  assert.equal(
    tagsNamed(html, "section").filter((t) => classListOf(t.attrs).includes("tab-panel")).length,
    4,
    ".tab-panel は4パネルだけ"
  );
});

test("変更ファイルが prettier --check を通る", (t) => {
  // DESIGN.md is not part of this check: the repo lint scope
  // (lint:frontend) covers src/**/*.{js,html,css,json} only, and DESIGN.md
  // is outside that scope.
  const files = [
    "src/index.html",
    "src/main.js",
    "src/styles.css",
    "src-tauri/resources/locales/ja.yaml",
    "src-tauri/resources/locales/en.yaml",
  ];
  const prettier = path.join(repoRoot, "node_modules", ".bin", "prettier");
  if (!existsSync(prettier)) {
    // Clean checkout before `npm ci`: there is nothing to check against, so
    // skip with a reason instead of failing with a bare ENOENT. CI installs
    // dependencies (npm ci) before running npm test, so the check still
    // runs there.
    t.skip("node_modules/.bin/prettier が無いため skip (npm ci を実行すると有効になる)");
    return;
  }
  const out = execFileSync(prettier, ["--check", ...files], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.match(out, /All matched files use Prettier code style/);
});

test("タブ／パネルを含む HTML 全体の id に重複が無い", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(
    new Set(ids).size,
    ids.length,
    `重複 id: ${ids.filter((v, i) => ids.indexOf(v) !== i)}`
  );
});

test("ja.yaml・en.yaml 双方に HTML が参照する全 locale キーが存在し値が空でない", () => {
  // 参照キーは data-locale-key と data-locale-aria-label-key の両方から集める
  const keys = [
    ...new Set([
      ...[...html.matchAll(/data-locale-key="([^"]+)"/g)].map((m) => m[1]),
      ...[...html.matchAll(/data-locale-aria-label-key="([^"]+)"/g)].map((m) => m[1]),
    ]),
  ];
  assert.ok(keys.length > 0);
  for (const key of ["sectionMethods", "sectionEvents", "sectionToast", "sectionFlash"]) {
    assert.ok(keys.includes(key), `タブ用キー ${key} が HTML で参照されている`);
  }
  for (const [name, map] of [
    ["ja", ja],
    ["en", en],
  ]) {
    for (const key of keys) {
      assert.ok(map.has(key), `${name}.yaml に ${key} がある`);
      assert.notEqual(map.get(key), "", `${name}.yaml の ${key} が空でない`);
    }
  }
});

test("タブリストの aria-label は data-locale-aria-label-key でローカライズされ ja/en 両方にキーが存在する", () => {
  const tablist = tagsNamed(html, "div").find((t) => t.attrs.role === "tablist");
  const key = tablist.attrs["data-locale-aria-label-key"];
  assert.equal(key, "settingsTabsLabel", "tablist に data-locale-aria-label-key がある");
  for (const [name, map] of [
    ["ja", ja],
    ["en", en],
  ]) {
    assert.ok(map.has(key), `${name}.yaml に ${key} がある`);
    assert.notEqual(map.get(key), "", `${name}.yaml の ${key} が空でない`);
  }
});

test("単位の喪失が無い: (%) を外したラベルの分は HTML 側の % サフィックスが残り ms/px/s も残っている", () => {
  assert.doesNotMatch(ja.get("bandOpacityLabel"), /%/);
  assert.doesNotMatch(en.get("bandOpacityLabel"), /%/);
  assert.doesNotMatch(ja.get("screenOpacityLabel"), /%/);
  assert.doesNotMatch(en.get("screenOpacityLabel"), /%/);
  assert.match(html, /id="band-opacity-value"><\/span>%/, "帯の濃さに % サフィックス");
  assert.match(html, /id="screen-opacity-value"><\/span>%/, "画面の濃さに % サフィックス");
  assert.match(html, /id="flash-ms-value"><\/span>ms/, "フラッシュ長に ms");
  assert.match(html, /id="band-width-value"><\/span>px/, "帯の幅に px");
  assert.match(html, /id="seconds-preview"><\/span>s/, "表示時間に s");
  // 表示文字数の短縮でも単位は落とさない: en は (chars) を保持する
  assert.match(en.get("previewCharsLabel"), /\(chars\)/, "en の previewCharsLabel に (chars)");
});

test("タブ文言は既存 section* キーの再利用で、見出し削除後に未使用となったキーが残っていない", () => {
  const tabKeys = tabTags().map((t) => t.attrs["data-locale-key"]);
  assert.deepEqual(tabKeys.sort(), [
    "sectionEvents",
    "sectionFlash",
    "sectionMethods",
    "sectionToast",
  ]);
  // Judged from the current tree only (no git history): a key counts as used
  // when the current HTML references it via data-locale-key /
  // data-locale-aria-label-key or the current main.js looks it up via t("...").
  // menuSettings / menuQuit / hoverHint exist in the locale files but are
  // intentionally not referenced from anywhere in the current tree; they
  // are the explicit allowlist, and no other key may be unreferenced.
  const allowedUnused = ["hoverHint", "menuQuit", "menuSettings"];
  const used = new Set([
    ...[...html.matchAll(/data-locale-key="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/data-locale-aria-label-key="([^"]+)"/g)].map((m) => m[1]),
    ...[...mainJs.matchAll(/\bt\("([^"]+)"/g)].map((m) => m[1]),
  ]);
  const orphans = [...ja.keys()].filter((k) => !used.has(k) && !allowedUnused.includes(k));
  assert.deepEqual(orphans, [], `許容リスト以外の未使用キー: ${orphans}`);
});

test(".tab-panel.hidden { display: none } が .section の display:flex より特異度で勝つ", () => {
  assert.equal(rules.get(".tab-panel.hidden")?.display, "none");
  assert.equal(rules.get(".section")?.display, "flex");
  const [aClass, aEl] = specificity(".tab-panel.hidden");
  const [bClass, bEl] = specificity(".section");
  assert.ok(aClass > bClass || (aClass === bClass && aEl > bEl), "複合セレクタが特異度で勝つ");
});

test(".notification.preview に top/right/bottom/left: auto があり .corner-* より特異度が勝つ", () => {
  const preview = rules.get(".notification.preview");
  for (const prop of ["top", "right", "bottom", "left"]) {
    assert.equal(preview?.[prop], "auto", `${prop}: auto`);
  }
  assert.ok(specificity(".notification.preview")[0] > specificity(".corner-bottom-right")[0]);
});

test(".settings-tabs に flex: none がある", () => {
  assert.equal(rules.get(".settings-tabs")?.flex, "none");
});

test(".custom-image-grid が 1fr 1fr で子に min-width: 0 と .path の max-width: 100% がある", () => {
  assert.equal(rules.get(".custom-image-grid")?.["grid-template-columns"], "1fr 1fr");
  assert.equal(rules.get(".custom-image-grid .custom-image-picker")?.["min-width"], "0");
  assert.equal(rules.get(".custom-image-grid .custom-image-picker .path")?.["max-width"], "100%");
});

test(".row:has(input:disabled) .range-value { opacity: 0.45 } がある", () => {
  assert.equal(rules.get(".row:has(input:disabled) .range-value")?.opacity, "0.45");
});

test(".settings-tab:focus-visible のアウトラインが outline-offset: -2px である", () => {
  const rule = rules.get(".settings-tab:focus-visible");
  assert.equal(rule?.["outline-offset"], "-2px");
  assert.equal(rule?.outline, "2px solid #fff");
});

test("選択中タブの体裁が DESIGN.md 規定 (地 0.22 / 600 / 枠 0.4 1px / 角丸8px / 0.8rem) と一致する", () => {
  const selected = rules.get('.settings-tab[aria-selected="true"]');
  assert.equal(selected?.background, "rgba(255, 255, 255, 0.22)");
  assert.equal(selected?.["font-weight"], "600");
  const bar = rules.get(".settings-tabs");
  assert.equal(bar?.border, "1px solid rgba(255, 255, 255, 0.4)");
  assert.equal(bar?.["border-radius"], "8px");
  assert.equal(rules.get(".settings-tab")?.["font-size"], "0.8rem");
});

test("src/main.js の console.* 呼出は既存の許容リスト以外に無い", () => {
  // Judged from the current src/main.js only (no git history / diff).
  // The five calls below are the pre-existing error/fallback logging in
  // main.js (verified by reading the current file); anything else — in
  // particular new debug output such as console.log — fails this test.
  const allowed = [
    'console.error("Failed to load config", error)',
    'console.error("Failed to save config", error)',
    'console.error("flash failed", error)',
    'console.error("poll failed", error)',
    'console.warn("locale fallback", error)',
  ];
  const found = [...mainJs.matchAll(/console\.(?:log|debug|info|warn|error)\([^)]*\)/g)].map(
    (m) => m[0]
  );
  assert.ok(found.length > 0, "現行 main.js に console 呼出が存在する (抽出漏れでないこと)");
  const offenders = found.filter((call) => !allowed.includes(call));
  assert.deepEqual(offenders, [], `許容リスト以外の console.* 呼出: ${offenders}`);
});

test("setFormFromConfig は主要なタブ操作トークンを含まない（静的ガード）", () => {
  // The DOM-stub reopen test (settings-tabs.dom.test.js) injects a recorder
  // stub for setFormFromConfig instead of evaluating the real body, so tab
  // manipulation creeping into setFormFromConfig would go undetected there.
  // This static guard is the counterpart: it checks that the real body
  // contains none of the major tab-manipulation tokens — both the tab-button
  // side (initSettingsTabs / settings-tab / aria-selected / tab-target /
  // selectTab) and the panel side. Of the panel-side tokens, tabTarget and
  // tabIndex are ones the real selectTab actually uses (it finds each panel
  // via getElementById(other.dataset.tabTarget) and applies a roving
  // tabindex via tabIndex), while tab-panel does not appear in main.js at
  // all: it is the panels' class in index.html, included because it is the
  // selector panel-side manipulation would most naturally be written with.
  // It does NOT prove the absence of every possible tab-state manipulation;
  // it only fails when one of these known tokens appears.
  const body = extractFunction(mainJs, "setFormFromConfig");
  for (const token of [
    "initSettingsTabs",
    "settings-tab",
    "aria-selected",
    "tab-target",
    "selectTab",
    "tab-panel",
    "tabTarget",
    "tabIndex",
  ]) {
    assert.equal(body.includes(token), false, `setFormFromConfig が ${token} を含まない`);
  }
});

test("DESIGN.md の数値・記述が styles.css / index.html の実値と一致する", () => {
  // 余白: 行内ギャップ 16px・本文の要素間 16px
  assert.match(designMd, /行内ギャップ 16px/);
  assert.match(designMd, /本文の要素間（警告・タブ・パネル・プレビュー間）16px/);
  assert.equal(rules.get(".row")?.gap, "16px");
  assert.equal(rules.get(".settings .settings-body")?.gap, "16px");
  // 警告は先頭に常時表示: DESIGN の記述と HTML の配置 (タブより前)
  assert.match(designMd, /状態に関する警告は\*\*設定画面の先頭に常時表示\*\*/);
  const note = tagsNamed(html, "p").find((t) => t.attrs.id === "all-off-note");
  const tablist = tagsNamed(html, "div").find((t) => t.attrs.role === "tablist");
  assert.ok(note.index < tablist.index);
  assert.equal(rules.get(".callout")?.background, "rgba(255, 59, 48, 0.18)");
  // プレビューはタブに入れず末尾に常時表示
  assert.match(designMd, /タブに入れず、本文の末尾に常時表示する/);
  const preview = tagsNamed(html, "section").find((t) =>
    classListOf(t.attrs).includes("preview-section")
  );
  assert.equal(classListOf(preview.attrs).includes("hidden"), false);
  assert.equal(classListOf(preview.attrs).includes("tab-panel"), false);
});
