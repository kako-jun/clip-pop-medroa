// Static tests for the settings tabs (Issue #8): structure of src/index.html,
// rules in src/styles.css, locale files, and DESIGN.md consistency.
// Node standard library only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

test("変更ファイルが prettier --check を通る", () => {
  // DESIGN.md is excluded: it was already not prettier-formatted before #8
  // (verified against the parent commit) and is outside the repo lint scope
  // (lint:frontend covers src/**/*.{js,html,css,json} only).
  const files = [
    "src/index.html",
    "src/main.js",
    "src/styles.css",
    "src-tauri/resources/locales/ja.yaml",
    "src-tauri/resources/locales/en.yaml",
  ];
  const prettier = path.join(repoRoot, "node_modules", ".bin", "prettier");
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

test("ja.yaml・en.yaml 双方に HTML が参照する全 data-locale-key が存在し値が空でない", () => {
  const keys = [...new Set([...html.matchAll(/data-locale-key="([^"]+)"/g)].map((m) => m[1]))];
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

test('タブの aria-label="Settings sections" は英語ハードコード (既知の未ローカライズ箇所) である', () => {
  const tablist = tagsNamed(html, "div").find((t) => t.attrs.role === "tablist");
  assert.equal(tablist.attrs["aria-label"], "Settings sections");
  assert.equal(
    tablist.attrs["data-locale-key"],
    undefined,
    "tablist に data-locale-key は無く、ローカライズ対象になっていない (現状固定)"
  );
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
});

test("タブ文言は既存 section* キーの再利用で、見出し削除後に未使用となったキーが残っていない", () => {
  const tabKeys = tabTags().map((t) => t.attrs["data-locale-key"]);
  assert.deepEqual(tabKeys.sort(), [
    "sectionEvents",
    "sectionFlash",
    "sectionMethods",
    "sectionToast",
  ]);
  // No locale key was newly orphaned by removing the per-panel <h2> headings:
  // the set of unreferenced keys must not grow versus the parent commit
  // (menuSettings / menuQuit / hoverHint were already unreferenced before #8).
  const usedKeys = (htmlText, jsText) =>
    new Set([
      ...[...htmlText.matchAll(/data-locale-key="([^"]+)"/g)].map((m) => m[1]),
      ...[...jsText.matchAll(/\bt\("([^"]+)"/g)].map((m) => m[1]),
    ]);
  const orphans = (used) => [...ja.keys()].filter((k) => !used.has(k));
  const baseHtml = execFileSync("git", ["show", "484d255:src/index.html"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const baseJs = execFileSync("git", ["show", "484d255:src/main.js"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const baseOrphans = new Set(orphans(usedKeys(baseHtml, baseJs)));
  const newOrphans = orphans(usedKeys(html, mainJs)).filter((k) => !baseOrphans.has(k));
  assert.deepEqual(newOrphans, [], `新たに未使用となったキー: ${newOrphans}`);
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

test("diff 内に新規の console.* 呼出・デバッグ出力が追加されていない", () => {
  // 484d255 is the parent commit of the three Issue #8 implementation commits.
  const diff = execFileSync(
    "git",
    ["diff", "484d255..HEAD", "--", "src/", "src-tauri/resources/"],
    {
      cwd: repoRoot,
      encoding: "utf8",
    }
  );
  const added = diff.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++"));
  const offenders = added.filter((line) => /console\.(log|debug|info|warn|error)/.test(line));
  assert.deepEqual(offenders, []);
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
