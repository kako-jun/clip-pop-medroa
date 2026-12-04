// Static tests for the settings tabs (Issue #8): structure of frontend/index.html,
// rules in frontend/styles.css, locale files, and DESIGN.md consistency.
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
  overlayColors,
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
  // (lint:frontend) covers frontend/**/*.{js,html,css,json} only, and DESIGN.md
  // is outside that scope.
  const files = [
    "frontend/index.html",
    "frontend/main.js",
    "frontend/styles.css",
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

test("frontend/main.js の console.* 呼出は既存の許容リスト以外に無い", () => {
  // Judged from the current frontend/main.js only (no git history / diff).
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
  // T-16: 通知色の位置づけ (色の主役はトースト / 帯・全画面は補助 /
  // ハンドルは無色) が DESIGN.md の記述と実装で矛盾しない。
  // T-16 は独立したテストではなく、この既存 DESIGN 整合テスト内の
  // アサート追加として置かれている (観点番号の所在メモ)。
  assert.match(designMd, /色の主役は右下のトースト/, "色の主役はトースト");
  assert.match(designMd, /視認性の補助/, "帯・全画面は視認性の補助");
  assert.match(designMd, /色の主役ではない/, "帯・全画面は色の主役ではない");
  assert.match(designMd, /帯・全画面の色は `frontend\/overlay\.js` の `COLORS` が正本/);
  assert.match(designMd, /ハンドルは通知ではないので\*\*無色（中立）\*\*/);
  assert.match(designMd, /handle-only に入るとき kind クラスを外して保証する/);
  assert.match(designMd, /`rgba\(0,0,0,0\.35\)` の小さなハンドル/);
  assert.equal(
    rules.get(".notification.handle-only .notification-surface")?.background,
    "rgba(0, 0, 0, 0.35)",
    "ハンドルの地色は DESIGN どおり中立の rgba(0,0,0,0.35)"
  );
});

// ---------- トーストのイベント色付け (copy=赤 / clear=青) ----------
// 期待値の正本は3つとも実装外から導出する: RGB は frontend/overlay.js の
// COLORS (overlayColors)、α は DESIGN.md §2/§4 の記述、土台色は
// styles.css の土台規則そのもの。styles.css に色リテラルを写経しない。

const EVENT_COLORS = overlayColors();
const EVENT_KINDS = ["copy", "clear"];
const otherKind = (kind) => (kind === "copy" ? "clear" : "copy");
const normCss = (value) => value?.replace(/\s+/g, " ").trim();

// α を DESIGN.md から導出する: §4 の "dark: event colour at 0.45 over the
// base; light: 0.35 over the base" と、§2 の custom リング記述
// "box-shadow: 0 0 0 2px rgba(255,59,48,0.9) (copy) / rgba(10,132,255,0.9) (clear)"。
function designAlphas() {
  const tint = designMd.match(
    /dark: event colour at ([\d.]+) over the base; light: ([\d.]+) over the base/
  );
  assert.ok(tint, "DESIGN.md §4 に dark/light の tint α 記述がある");
  const ring = designMd.match(
    /box-shadow: 0 0 0 2px rgba\(([^)]+)\)` \(copy\) \/ `rgba\(([^)]+)\)` \(clear\)/
  );
  assert.ok(ring, "DESIGN.md §2 に custom リングの記述がある");
  const ringParts = {};
  for (const [i, kind] of EVENT_KINDS.entries()) {
    const parts = ring[i + 1].split(",").map((s) => s.trim());
    // リング記述の RGB も COLORS (空白区切り) と一致することを併せて固定する
    assert.equal(parts.slice(0, 3).join(", "), EVENT_COLORS[kind], `DESIGN の ${kind} リング RGB`);
    ringParts[kind] = parts[3];
  }
  assert.equal(ringParts.copy, ringParts.clear, "リング α は copy/clear 共通");
  return { dark: tint[1], light: tint[2], ring: ringParts.copy };
}

const tintSelector = (theme, kind) => `.notification.${theme}.${kind} .notification-surface`;

test("T-1/T-2/T-3: dark/light の tint は COLORS 由来の色・DESIGN 由来の α で土台色の上に二層に重なる", () => {
  const alphas = designAlphas();
  const bases = {
    dark: normCss(rules.get(".notification-surface")?.background),
    light: normCss(rules.get(".notification.light .notification-surface")?.background),
  };
  for (const theme of ["dark", "light"]) {
    assert.ok(bases[theme], `${theme} の土台色が土台規則から導出できる`);
    for (const kind of EVENT_KINDS) {
      const sel = tintSelector(theme, kind);
      const bg = normCss(rules.get(sel)?.background);
      assert.ok(bg, `${sel} がある`);
      const rgb = EVENT_COLORS[kind];
      const layer = `linear-gradient(rgba(${rgb}, ${alphas[theme]}), rgba(${rgb}, ${alphas[theme]}))`;
      assert.equal(bg, `${layer}, ${bases[theme]}`, `${sel}: 二層構造 (tint over 土台)`);
      assert.equal(
        bg.includes(EVENT_COLORS[otherKind(kind)]),
        false,
        `${sel}: 相手 kind (${otherKind(kind)}) の色が混入していない`
      );
    }
  }
});

test("T-4/T-2: custom のリングは background を上書きせず box-shadow 第1層が kind 色リング・第2層が土台の影と一致する", () => {
  const { ring } = designAlphas();
  const dropShadow = normCss(rules.get(".notification-surface")?.["box-shadow"]);
  assert.ok(dropShadow, "土台のドロップシャドウが土台規則から導出できる");
  for (const kind of EVENT_KINDS) {
    const sel = tintSelector("custom", kind);
    const rule = rules.get(sel);
    assert.ok(rule, `${sel} がある`);
    assert.equal(rule.background, undefined, `${sel}: background は上書きしない`);
    const expected = `0 0 0 2px rgba(${EVENT_COLORS[kind]}, ${ring}), ${dropShadow}`;
    assert.equal(normCss(rule["box-shadow"]), expected, `${sel}: リング + 土台の影`);
    assert.equal(
      normCss(rule["box-shadow"]).includes(EVENT_COLORS[otherKind(kind)]),
      false,
      `${sel}: 相手 kind の色が混入していない`
    );
  }
});

test("T-5/T-18: イベント色の6規則が揃い各規則は正しいプロパティだけを持ち、.copy/.clear を使う規則はこの6つ以外に無い", () => {
  const expectedProps = {
    dark: ["background"],
    light: ["background"],
    custom: ["box-shadow"],
  };
  const expectedSelectors = [];
  for (const theme of ["dark", "light", "custom"]) {
    for (const kind of EVENT_KINDS) {
      const sel = tintSelector(theme, kind);
      expectedSelectors.push(sel);
      const rule = rules.get(sel);
      assert.ok(rule, `${sel} がある`);
      assert.deepEqual(
        Object.keys(rule).sort(),
        [...expectedProps[theme]].sort(),
        `${sel} のプロパティは ${expectedProps[theme]} だけ`
      );
    }
  }
  const kindSelectors = [...rules.keys()].filter((s) => s.includes(".copy") || s.includes(".clear"));
  // S-1 で追加された handle-only 上書き2セレクタはイベント色規則では
  // なく、kind が漏れてもハンドルを中立に戻すための例外として明示する
  // (値・詳細度・出現位置の固定は直後の S-1 テストで行う)。
  const handleOnlyOverrides = EVENT_KINDS.map(
    (kind) => `.notification.handle-only.${kind} .notification-surface`
  );
  assert.deepEqual(
    kindSelectors.sort(),
    [...expectedSelectors, ...handleOnlyOverrides].sort(),
    ".copy/.clear を使う規則はイベント色6規則＋handle-only 上書き2規則 (S-1) だけ"
  );
});

test("S-1: handle-only 上書き2規則は中立値を持ち、kind 規則と同等以上の詳細度で後方にある (CSS でも handle-only が優先される)", () => {
  const cssText = readRepoFile("frontend/styles.css");
  // 詳細度は [classLike, element] の辞書式比較で「同等以上」を判定する。
  const ge = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);
  for (const kind of EVENT_KINDS) {
    const sel = `.notification.handle-only.${kind} .notification-surface`;
    const rule = rules.get(sel);
    assert.ok(rule, `${sel} がある`);
    assert.equal(normCss(rule.background), "rgba(0, 0, 0, 0.35)", `${sel}: 中立の地色で kind 色を打ち消す`);
    assert.equal(normCss(rule["box-shadow"]), "none", `${sel}: box-shadow も中立化する`);
    for (const theme of ["dark", "light", "custom"]) {
      const kindSel = tintSelector(theme, kind);
      assert.ok(
        ge(specificity(sel), specificity(kindSel)),
        `${sel} (${specificity(sel)}) >= ${kindSel} (${specificity(kindSel)})`
      );
      assert.ok(
        cssText.indexOf(sel) > cssText.indexOf(kindSel),
        `${sel} は ${kindSel} より後方にある (同詳細度でも後勝ちで優先される)`
      );
    }
  }
  // demo/settings.css は S-1/S-2 (demo.static.test.js) で frontend/styles.css と
  // バイト同一が固定されているため、この検証はデモ側にもそのまま及ぶ。
});

test("T-6: イベント色6規則の詳細度が土台規則と handle-only 規則より大きい", () => {
  const gt = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const bases = [
    ".notification-surface",
    ".notification.light .notification-surface",
    ".notification.dark .notification-surface",
    ".notification.custom .notification-surface",
    ".notification.handle-only .notification-surface",
  ];
  for (const base of bases) assert.ok(rules.has(base), `土台規則 ${base} がある`);
  for (const theme of ["dark", "light", "custom"]) {
    for (const kind of EVENT_KINDS) {
      const sel = tintSelector(theme, kind);
      for (const base of bases) {
        assert.ok(
          gt(specificity(sel), specificity(base)),
          `${sel} (${specificity(sel)}) > ${base} (${specificity(base)})`
        );
      }
    }
  }
});

test('T-10: プレビューの configureVisual 呼び出しは2箇所とも kind が "copy" 固定である', () => {
  const calls = [...mainJs.matchAll(/configureVisual\(previewNode, [^)]*\)/g)].map((m) => m[0]);
  assert.equal(calls.length, 2, "プレビュー呼び出しは updatePreviewText と hydrate の2箇所");
  for (const call of calls) {
    assert.match(call, /, "copy", previewImage\)$/, `${call} の kind は "copy"`);
  }
});
