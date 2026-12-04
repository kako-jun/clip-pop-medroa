// Static tests for the browser demo (Issue #10): demo/ shell sharing,
// frontend↔demo structural/default parity, demo/settings.css copy integrity,
// and demo hygiene (no external resources, no debug output).
//
// NOT covered by this repo's tests (declared here so the gap is explicit):
// - Cross-repo byte-identity of demo/shell.css / demo/shell.js with
//   keyboardrum's copies. That is a human / cross-repo CI responsibility;
//   this repo can only pin a SHA-256 snapshot of its own copies (C-2 below)
//   so drift is detected, not silently accepted.
// - demo/app.js runtime behaviour (firing, persistence, tab restore).
//   app.js is a classic browser script wired to real DOM / localStorage /
//   FileReader / Web Animations; its behaviour is manual/browser-verified.
//   Only its static wiring (keys, ids, debounce) is guarded here (A-1/A-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  repoRoot,
  readRepoFile,
  html as srcHtml,
  mainJs,
  demoHtml,
  demoShellJs,
  demoShellCss,
  demoAppJs,
  demoAppCss,
  demoSettingsCss,
  tagsNamed,
  classListOf,
  tabTags,
  panelTags,
  demoTabTags,
  demoPanelTags,
  parseFlatYaml,
  parseAttrs,
  extractConst,
  extractFunction,
} from "./helpers.js";

// UMD の demo/medroa-core.js は "type": "module" 配下では require できない
// ため、CommonJS 風の module を注入して評価する (demo-core.test.js と同じ)。
const coreModule = { exports: {} };
new Function("module", "exports", "self", readRepoFile("demo/medroa-core.js"))(
  coreModule,
  coreModule.exports,
  {}
);
const core = coreModule.exports;
const ja = parseFlatYaml(readRepoFile("src-tauri/resources/locales/ja.yaml"));
const srcCss = readRepoFile("frontend/styles.css");

function evalConst(source, name) {
  const decl = extractConst(source, name);
  return new Function(decl.replace(`const ${name} =`, "return "))();
}
const srcDefaults = evalConst(mainJs, "DEFAULTS");
const srcSliders = evalConst(mainJs, "SLIDERS");
const srcPercentSliders = evalConst(mainJs, "PERCENT_SLIDERS");

// Inner text of the element whose opening tag matches `re` (no nested tags
// with text other than a single level, which is all demo/index.html uses).
function innerText(source, re) {
  const m = source.match(re);
  assert.ok(m, `要素が見つかる: ${re}`);
  return m[1].replace(/<[^>]*>/g, "").trim();
}
function demoInput(id) {
  const t = tagsNamed(demoHtml, "input").find((x) => x.attrs.id === id);
  assert.ok(t, `demo に input#${id} がある`);
  return t.attrs;
}
function srcInput(id) {
  const t = tagsNamed(srcHtml, "input").find((x) => x.attrs.id === id);
  assert.ok(t, `frontend に input#${id} がある`);
  return t.attrs;
}

// ---------- C-2: shell snapshot ----------
test("C-2: shell.css / shell.js の SHA-256 スナップショットが固定値と一致する", () => {
  // Drift detector: if this fails, a human decides whether the change is
  // intentional. An intentional change must be ported to keyboardrum's copy
  // and only then may the hash below be updated — hash updates require
  // review, they are not a routine "make the test pass" step.
  const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
  assert.equal(sha(demoShellCss), "6d7e5acfacea20bf52c69085f7a4b13a769c40bbec9de4e5bd948b06661c5373");
  assert.equal(sha(demoShellJs), "1dd3fdbb9b5a3bbef11a0cec033626648fc0766832ae4cd61fcd56269b9d50e8");
});

// ---------- C-3 / C-5: shared shell, no app-specific content ----------
test("C-3/C-5: demo/index.html は共通シェルのクラスを使い shell.css/js にアプリ固有の内容が無い", () => {
  for (const cls of [
    "demo-shell", "demo-intro", "demo-intro-header", "demo-app-name", "demo-lead",
    "demo-section", "demo-list", "demo-mapping", "demo-link",
  ]) {
    assert.ok(demoHtml.includes(`class="${cls}"`) || demoHtml.includes(cls), `demo HTML に .${cls}`);
    assert.ok(demoShellCss.includes(`.${cls}`), `shell.css に .${cls} の規則`);
  }
  assert.doesNotMatch(demoShellCss, /#0a84ff/i, "shell.css に medroa 固有色 #0a84ff が無い");
  assert.doesNotMatch(demoShellCss, /#[0-9a-fA-F]{3,8}\b/, "shell.css に色リテラルが無い");
  assert.doesNotMatch(demoShellCss, /rgba?\(/, "shell.css に rgb() リテラルが無い");
  for (const v of ["--demo-accent", "--demo-text", "--demo-muted"]) {
    assert.ok(demoShellCss.includes(`var(${v}`), `shell.css が var(${v}) を使う`);
  }
  for (const word of ["toast", "edge_band", "flash", "MedroaCore"]) {
    assert.equal(demoShellJs.toLowerCase().includes(word.toLowerCase()), false, `shell.js に ${word} が無い`);
  }
});

// ---------- C-4 (static part) ----------
test("C-4(静的): shell.js は .settings-tab[data-tab-target] を対象に aria-selected / roving tabindex / hidden / 矢印キーを扱う", () => {
  assert.ok(demoShellJs.includes('".settings-tab[data-tab-target]"'));
  assert.ok(demoShellJs.includes('setAttribute("aria-selected"'));
  assert.ok(demoShellJs.includes("tabIndex"), "roving tabindex (tabIndex 代入)");
  assert.ok(demoShellJs.includes(".hidden ="), "hidden 属性でパネルを隠す");
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) {
    assert.ok(demoShellJs.includes(`"${key}"`), `shell.js が ${key} を扱う`);
  }
  assert.ok(demoShellJs.includes("preventDefault()"));
});

// ---------- R-1: tab structure mirrors frontend ----------
test("R-1: demo のタブ構造 (4タブ/4パネル, target・aria の 1対1) が frontend と一致する", () => {
  const tabs = demoTabTags();
  const panels = demoPanelTags();
  assert.equal(tabs.length, 4);
  assert.equal(panels.length, 4);
  assert.deepEqual(tabs.map((t) => t.attrs.id), tabTags().map((t) => t.attrs.id));
  assert.deepEqual(panels.map((p) => p.attrs.id), panelTags().map((p) => p.attrs.id));
  assert.deepEqual(
    tabs.map((t) => t.attrs["data-tab-target"]).sort(),
    panels.map((p) => p.attrs.id).sort()
  );
  for (const tab of tabs) assert.equal(tab.attrs["aria-controls"], tab.attrs["data-tab-target"]);
  for (const panel of panels) {
    const owner = tabs.find((t) => t.attrs["aria-controls"] === panel.attrs.id);
    assert.ok(owner);
    assert.equal(panel.attrs["aria-labelledby"], owner.attrs.id);
  }
  const tablists = tagsNamed(demoHtml, "div").filter((t) => t.attrs.role === "tablist");
  assert.equal(tablists.length, 1);
  for (const tab of tabs) assert.equal(tab.attrs.role, "tab");
  for (const panel of panels) assert.equal(panel.attrs.role, "tabpanel");
});

// ---------- R-2: tab labels from ja.yaml ----------
test("R-2: demo のタブラベルと tablist aria-label は ja.yaml の section* / settingsTabsLabel と一致する", () => {
  const srcKeys = tabTags().map((t) => t.attrs["data-locale-key"]);
  assert.deepEqual([...srcKeys].sort(), ["sectionEvents", "sectionFlash", "sectionMethods", "sectionToast"]);
  const demoTabs = demoTabTags();
  srcKeys.forEach((key, i) => {
    // frontend のタブ順と demo のタブ順は同じ並び (R-1) なので位置で対応付ける。
    const label = innerText(demoHtml, new RegExp(`<button[^>]*id="${demoTabs[i].attrs.id}"[^>]*>([\\s\\S]*?)</button>`));
    assert.equal(label, ja.get(key), `タブ ${key} のラベル`);
  });
  const tablist = tagsNamed(demoHtml, "div").find((t) => t.attrs.role === "tablist");
  assert.equal(tablist.attrs["aria-label"], ja.get("settingsTabsLabel"));
});

// ---------- R-3: row labels from ja.yaml ----------
test("R-3: demo の行ラベルが frontend の data-locale-key 順に対応する ja.yaml 値と一致する", () => {
  // frontend の .row-label が参照するキーを文書順に集め、demo の .row-label
  // テキストと 1対1 で突き合わせる (日本語リテラルを正本にしない)。
  const srcKeys = [...srcHtml.matchAll(/class="row-label"[^>]*data-locale-key="([^"]+)"/g)].map((m) => m[1]);
  // frontend では data-locale-key が class より前に来る行ラベルもあるため両順序を拾う
  const srcKeysAlt = [...srcHtml.matchAll(/data-locale-key="([^"]+)"[^>]*class="row-label"|class="row-label"[^>]*data-locale-key="([^"]+)"/g)]
    .map((m) => m[1] || m[2]);
  const keys = srcKeysAlt.length >= srcKeys.length ? srcKeysAlt : srcKeys;
  assert.ok(keys.length >= 15, `frontend の行ラベルキーを拾えている (${keys.length})`);
  const demoLabels = [...demoHtml.matchAll(/class="row-label"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
  assert.equal(demoLabels.length, keys.length, "行ラベルの個数が frontend と一致する");
  // デモ固有の補足 (括弧書き等) を許す場合はここに明示する。現行 demo の
  // 行ラベルはすべて locale 値そのもので、補足は無い。
  const ALLOWED_SUPPLEMENTS = [];
  keys.forEach((key, i) => {
    const expected = ja.get(key);
    const actual = demoLabels[i];
    const ok =
      actual === expected ||
      ALLOWED_SUPPLEMENTS.some((s) => actual === expected + s);
    assert.ok(ok, `${key}: demo ラベル「${actual}」は ja 値「${expected}」(+許容補足) と一致する`);
  });
  // カスタム画像ボタンの文言も locale 由来
  assert.equal(innerText(demoHtml, /<button[^>]*id="pick-copy"[^>]*>([\s\S]*?)<\/button>/), ja.get("copyImage"));
  assert.equal(innerText(demoHtml, /<button[^>]*id="pick-clear"[^>]*>([\s\S]*?)<\/button>/), ja.get("clearImage"));
});

// ---------- R-8: all-off note text / toast messages from ja.yaml ----------
test("R-8: #all-off-note 本文と app.js の MESSAGES が ja.yaml の allOffNote / copied / cleared と一致する", () => {
  // R-2/R-3 と同じく、期待値は ja.yaml から引く（日本語リテラルを正本にしない）。
  assert.equal(
    innerText(demoHtml, /<p[^>]*id="all-off-note"[^>]*>([\s\S]*?)<\/p>/),
    ja.get("allOffNote"),
    "#all-off-note 本文は ja.allOffNote"
  );
  const messages = evalConst(demoAppJs, "MESSAGES");
  assert.equal(messages.copy, ja.get("copied"), "MESSAGES.copy は ja.copied");
  assert.equal(messages.clear, ja.get("cleared"), "MESSAGES.clear は ja.cleared");
});

// ---------- R-4: defaults ----------
test("R-4: demo の初期状態 (checked/selected/value/表示ラベル) が frontend DEFAULTS 由来である", () => {
  // custom_images は frontend の DEFAULTS リテラルには存在しない (frontend では
  // normalizeConfig / hydrate 側で補われる) ため、DEFAULTS 比較の対象外。
  assert.equal("custom_images" in srcDefaults, false, "前提: frontend DEFAULTS に custom_images は無い");
  const switchIds = { toast: "toast", edge_band: "edge-band", screen_flash: "screen-flash", notify_on_copy: "notify-copy", notify_on_clear: "notify-clear", show_preview: "show-preview" };
  for (const [key, id] of Object.entries(switchIds)) {
    const attrs = demoInput(id);
    assert.equal("checked" in attrs, srcDefaults[key], `${id} の checked は DEFAULTS.${key}`);
  }
  const themeChecked = tagsNamed(demoHtml, "input").filter((t) => t.attrs.name === "theme" && "checked" in t.attrs);
  assert.equal(themeChecked.length, 1);
  assert.equal(themeChecked[0].attrs.value, srcDefaults.theme);
  const options = tagsNamed(demoHtml, "option");
  const selected = options.filter((o) => "selected" in o.attrs);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].attrs.value, srcDefaults.corner);
  // display_time は専用スライダー + 表示ラベル
  assert.equal(demoInput("display-seconds").value, String(srcDefaults.display_time));
  assert.equal(innerText(demoHtml, /<span id="seconds-preview">([^<]*)<\/span>/), String(srcDefaults.display_time));
  for (const [key, inputId, labelId] of srcSliders) {
    assert.equal(demoInput(inputId).value, String(srcDefaults[key]), `${inputId} の value`);
    assert.equal(innerText(demoHtml, new RegExp(`<span id="${labelId}">([^<]*)</span>`)), String(srcDefaults[key]), `${labelId} の表示`);
  }
  for (const [key, inputId, labelId] of srcPercentSliders) {
    const percent = Math.round(srcDefaults[key] * 100);
    assert.equal(demoInput(inputId).value, String(percent), `${inputId} の value (%)`);
    assert.equal(innerText(demoHtml, new RegExp(`<span id="${labelId}">([^<]*)</span>`)), String(percent), `${labelId} の表示 (%)`);
  }
});

// ---------- R-5: range attributes ----------
test("R-5: range の min/max/step が frontend と demo で一致し demo コア RANGES (% は /100) とも整合する", () => {
  const ids = ["display-seconds", "preview-chars", "flash-ms", "band-width", "band-opacity", "screen-opacity"];
  for (const id of ids) {
    const s = srcInput(id);
    const d = demoInput(id);
    for (const attr of ["min", "max", "step"]) assert.equal(d[attr], s[attr], `${id} の ${attr}`);
  }
  const rangeOf = (key) => core.RANGES.find((r) => r[0] === key);
  const idToKey = { "display-seconds": "display_time", "preview-chars": "preview_chars", "flash-ms": "flash_ms", "band-width": "edge_band_width", "band-opacity": "edge_band_opacity", "screen-opacity": "screen_flash_opacity" };
  for (const [id, key] of Object.entries(idToKey)) {
    const d = demoInput(id);
    const [, min, max] = rangeOf(key);
    const scale = id === "band-opacity" || id === "screen-opacity" ? 100 : 1;
    assert.equal(Number(d.min), min * scale, `${id} min vs RANGES.${key}`);
    assert.equal(Number(d.max), max * scale, `${id} max vs RANGES.${key}`);
  }
});

// ---------- R-6: switch ids / theme / corner / preview-chars disabled ----------
test("R-6: スイッチ id 対応・テーマ値・表示位置の値と順序が frontend と一致し preview-chars は初期 disabled", () => {
  const srcSwitchIds = [...extractConst(mainJs, "SWITCHES").matchAll(/document\.getElementById\("([^"]+)"\)/g)].map((m) => m[1]).sort();
  const demoSwitchIds = tagsNamed(demoHtml, "input").filter((t) => classListOf(t.attrs).includes("switch")).map((t) => t.attrs.id).sort();
  assert.deepEqual(demoSwitchIds, srcSwitchIds);
  const srcThemeValues = tagsNamed(srcHtml, "input").filter((t) => t.attrs.name === "theme").map((t) => t.attrs.value);
  const demoThemeValues = tagsNamed(demoHtml, "input").filter((t) => t.attrs.name === "theme").map((t) => t.attrs.value);
  assert.deepEqual(demoThemeValues, ["dark", "light", "custom"]);
  assert.deepEqual(demoThemeValues, srcThemeValues);
  const srcOptions = tagsNamed(srcHtml, "option").map((o) => o.attrs.value);
  const demoOptions = tagsNamed(demoHtml, "option").map((o) => o.attrs.value);
  assert.deepEqual(demoOptions, srcOptions);
  assert.equal(srcDefaults.show_preview, false, "前提: show_preview の既定は false");
  assert.ok("disabled" in demoInput("preview-chars"), "preview-chars は初期 disabled");
});

// ---------- nesting-aware scan (for placement guards) ----------
// tagsNamed は平坦なタグ一覧しか返さないため、「どの要素の子か」という
// 配置の検証には祖先チェーン付きの走査が要る。空要素はスタックに積まない。
const VOID_TAGS = new Set(["meta", "link", "input", "img", "br", "hr"]);
// 注意: elementEntries は汎用 HTML パーサではない。HTML コメント内や
// script 文字列内のタグ風文字列、属性値内の ">" は扱えず、閉じタグの
// 巻き戻しは不正なネストを静かに吸収する。現在の demo/index.html には
// これらのパターンが無い前提で使う（将来デモ HTML にコメント等を
// 足すと配置ガードが誤判定し得るので、その際はここを見直すこと）。
function elementEntries(source) {
  const entries = [];
  const stack = [];
  const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const tag = m[2].toLowerCase();
    if (m[1] === "/") {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const entry = { tag, attrs: parseAttrs(m[0]), index: m.index, ancestors: [...stack] };
    entries.push(entry);
    if (!VOID_TAGS.has(tag) && !m[3].trimEnd().endsWith("/")) stack.push(entry);
  }
  return entries;
}

// ---------- R-7 / Q-(b) static ----------
test("R-7/Q-(b): #all-off-note は tablist より前に1個だけ (role=alert)、プレビュー節はパネル後で .tab-panel を持たず、初期表示パネルは methods のみ", () => {
  const notes = tagsNamed(demoHtml, "p").filter((t) => t.attrs.id === "all-off-note");
  assert.equal(notes.length, 1);
  assert.equal(notes[0].attrs.role, "alert");
  const tablist = tagsNamed(demoHtml, "div").find((t) => t.attrs.role === "tablist");
  assert.ok(notes[0].index < tablist.index, "#all-off-note は tablist より前");
  const panels = demoPanelTags();
  const preview = tagsNamed(demoHtml, "section").filter((t) => classListOf(t.attrs).includes("preview-section"));
  assert.equal(preview.length, 1);
  assert.ok(preview[0].index > panels[panels.length - 1].index, "プレビュー節はパネル群より後");
  assert.equal(classListOf(preview[0].attrs).includes("tab-panel"), false);
  const visible = panels.filter((p) => !("hidden" in p.attrs));
  assert.deepEqual(visible.map((p) => p.attrs.id), ["panel-methods"], "初期表示は methods パネルのみ");
});

// ---------- R-7b / Q-(b) placement (authoritative guard) ----------
// #all-off-note の「配置」の正本ガードはこの静的テストである。以前
// demo.dom.test.js にあった Q-(b) DOM テストは、その場で作ったスタブ要素の
// 性質を主張するだけで実 HTML の配置を守れていなかったため削除した
// （DOM テストは shell.js のタブ挙動だけを担当する）。
test("R-7b/Q-(b): #all-off-note は .settings-body の直接の子で tablist より前にあり、どのパネルの子でもない", () => {
  const entries = elementEntries(demoHtml);
  const notes = entries.filter((e) => e.attrs.id === "all-off-note");
  assert.equal(notes.length, 1);
  const note = notes[0];
  const parent = note.ancestors[note.ancestors.length - 1];
  assert.ok(parent, "#all-off-note に親要素がある");
  assert.equal(parent.tag, "div");
  assert.ok(classListOf(parent.attrs).includes("settings-body"), "直接の親は .settings-body");
  assert.equal(
    note.ancestors.some((a) => classListOf(a.attrs).includes("tab-panel")),
    false,
    "#all-off-note はどの .tab-panel の子でもない"
  );
  const tablist = entries.find((e) => e.attrs.role === "tablist");
  assert.ok(tablist, "tablist がある");
  assert.ok(note.index < tablist.index, "#all-off-note は tablist より前");
});

// ---------- S-1 / S-2 ----------
// T-12 (デモ CSS の同一性) は新規テストを設けず、この S-1/S-2 が担う。
test("S-1/S-2: demo/settings.css は先頭3行コメントを除き frontend/styles.css とバイト同一で .demo- セレクタを含まない", () => {
  const lines = demoSettingsCss.split("\n");
  assert.ok(lines[0].startsWith("/* コピー:"), "1行目はコピー注記コメントで始まる");
  assert.ok(lines[2].trimEnd().endsWith("*/"), "コメントは3行目で閉じる");
  assert.equal(lines.slice(3).join("\n"), srcCss, "4行目以降が frontend/styles.css とバイト同一");
  assert.doesNotMatch(demoSettingsCss, /\.demo-/, "settings.css に .demo- セレクタが無い");
});

// ---------- A-1 ----------
test("A-1: app.js の保存キー・デバウンス・保存時 custom_images 空化・sessionStorage 用途が仕様どおり", () => {
  assert.ok(demoAppJs.includes('CONFIG_KEY = "clip-pop-medroa-demo.config"'));
  assert.ok(demoAppJs.includes('TAB_KEY = "clip-pop-medroa-demo.tab"'));
  assert.ok(/setTimeout\(\(\) => \{[\s\S]*?\}, 400\)/.test(demoAppJs), "保存デバウンスは 400ms");
  assert.ok(demoAppJs.includes('custom_images: { copy: "", clear: "" }'), "保存時に custom_images を空にする");
  // sessionStorage / localStorage の直接利用は safeGet/safeSet 経由の呼び出し
  // だけを見て、キー定数が用途どおりかを確認する (コメント中の言及は除く)。
  const codeOnly = demoAppJs.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  const sessionKeys = [...codeOnly.matchAll(/(?:safeGet|safeSet)\(sessionStorage,\s*([A-Z_]+)/g)].map((m) => m[1]);
  assert.ok(sessionKeys.length > 0, "sessionStorage の利用がある");
  assert.deepEqual([...new Set(sessionKeys)], ["TAB_KEY"], "sessionStorage は TAB_KEY 専用");
  const localKeys = [...codeOnly.matchAll(/(?:safeGet|safeSet)\(localStorage,\s*([A-Z_]+)/g)].map((m) => m[1]);
  assert.ok(localKeys.length > 0, "localStorage の利用がある");
  assert.deepEqual([...new Set(localKeys)], ["CONFIG_KEY"], "localStorage は CONFIG_KEY 専用");
});

// ---------- A-2 ----------
test("A-2: app.js が参照する id は demo HTML に実在し、設定コントロールの id は app.js から参照される", () => {
  const htmlIds = new Set([...demoHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const referenced = new Set([...demoAppJs.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]));
  // SLIDERS / PERCENT_SLIDERS テーブルの id 列も参照として数える
  for (const m of demoAppJs.matchAll(/\["[a-z_]+",\s*"([^"]+)",\s*"([^"]+)"\]/g)) {
    referenced.add(m[1]);
    referenced.add(m[2]);
  }
  for (const id of referenced) assert.ok(htmlIds.has(id), `app.js の参照 id #${id} が demo HTML にある`);
  // 逆向き: 設定コントロール (input/select と id 付き button) は app.js 参照集合に含まれる。
  // タブボタンは shell.js の担当なので除外する。
  const controls = [
    ...tagsNamed(demoHtml, "input"),
    ...tagsNamed(demoHtml, "select"),
    ...tagsNamed(demoHtml, "button").filter((t) => !classListOf(t.attrs).includes("settings-tab")),
  ];
  for (const c of controls) {
    if (!c.attrs.id) continue;
    assert.ok(referenced.has(c.attrs.id), `コントロール #${c.attrs.id} が app.js から参照される`);
  }
});

// ---------- H-1 / H-2 / H-3 ----------
test("H-1: demo の Web 資産 (html/css/js) に外部 URL は GitHub リンク1件だけで url(/ @import が無い", () => {
  // demo/README.md のローカル起動手順 (http://localhost:...) は Web 資産では
  // ないため対象外。ページが読み込む html/css/js のみを検査する。
  const assets = ["demo/index.html", "demo/shell.css", "demo/shell.js", "demo/app.css", "demo/app.js", "demo/medroa-core.js", "demo/settings.css"];
  const urls = [];
  for (const rel of assets) {
    const text = readRepoFile(rel);
    urls.push(...[...text.matchAll(/https?:\/\/[^\s"')]+/g)].map((m) => m[0]));
    if (rel.endsWith(".css")) {
      assert.doesNotMatch(text, /url\(/, `${rel} に url() が無い`);
      assert.doesNotMatch(text, /@import/, `${rel} に @import が無い`);
    }
  }
  assert.deepEqual(urls, ["https://github.com/kako-jun/clip-pop-medroa"]);
});

test("H-2: demo/index.html の link/script は相対パスで実在し、読み込み順が core→shell→app", () => {
  const links = tagsNamed(demoHtml, "link").map((t) => t.attrs.href);
  const scripts = tagsNamed(demoHtml, "script").map((t) => t.attrs.src).filter(Boolean);
  for (const ref of [...links, ...scripts]) {
    assert.ok(!ref.startsWith("/") && !/^[a-z]+:/.test(ref), `${ref} は相対パス`);
    assert.ok(existsSync(path.join(repoRoot, "demo", ref)), `demo/${ref} が実在する`);
  }
  assert.deepEqual(scripts, ["medroa-core.js", "shell.js", "app.js"], "script の読み込み順");
});

test("H-3: demo/index.html の id に重複が無い", () => {
  const ids = [...demoHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `重複 id: ${ids.filter((v, i) => ids.indexOf(v) !== i)}`);
});

// ---------- H-4 / H-5 ----------
test("H-4: [hidden] 規則は demo/app.css にあり demo/settings.css には無い", () => {
  assert.ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/.test(demoAppCss), "app.css に [hidden] { display: none !important }");
  assert.equal(demoSettingsCss.includes("[hidden]"), false, "settings.css に [hidden] は無い");
});

test("H-5: demo/*.js に console.log / console.debug が無い", () => {
  for (const rel of ["demo/shell.js", "demo/app.js", "demo/medroa-core.js"]) {
    assert.doesNotMatch(readRepoFile(rel), /console\.(log|debug)/, rel);
  }
});

// ---------- A-3: トーストのイベント色付けの frontend↔demo 同型性 ----------
test("A-3 (T-13/T-14): demo configureToast の classList 操作列が frontend configureVisual と同型で、デモのプレビュー呼び出しは \"copy\" 固定", () => {
  // テーマ/kind の付け替えは updateCorner までの操作列で比較する
  // (それ以降は子要素の hidden 付け替えで frontend/demo の構造が異なる)。
  const classOps = (body) => {
    const head = body.slice(0, body.indexOf("updateCorner("));
    return [...head.matchAll(/classList\.(remove|add)\(([^)]*)\)/g)].map((m) => `${m[1]}(${m[2]})`);
  };
  const srcOps = classOps(extractFunction(mainJs, "configureVisual"));
  const demoOps = classOps(extractFunction(demoAppJs, "configureToast"));
  assert.deepEqual(demoOps, srcOps, "classList 操作列が frontend と同型");
  // 並びの要点を明示する: テーマ付け替えの直後に remove("copy","clear")、
  // その後は M-1 の新順序で 除去 → updateCorner → (早期 return を挟み)
  // N-1 ガード付きで add(kind) となる。head の操作列 (updateCorner まで)
  // では kind 除去が最後であり、add(kind) は head には現れない。
  const kindRemove = demoOps.indexOf('remove("copy", "clear")');
  assert.ok(kindRemove > 0, 'remove("copy", "clear") がある');
  assert.match(demoOps[kindRemove - 1], /^add\(/, "kind 除去はテーマ add の直後");
  assert.equal(kindRemove, demoOps.length - 1, "head の操作列では kind 除去が最後 (付与は updateCorner の後)");
  const orderOf = (body) => ({
    removeAt: body.indexOf('classList.remove("copy", "clear")'),
    cornerAt: body.indexOf("updateCorner("),
    returnAt: body.indexOf("return false"),
    guardAt: body.indexOf('kind === "copy"'),
    addAt: body.indexOf("classList.add(kind)"),
  });
  for (const [label, body] of [
    ["frontend configureVisual", extractFunction(mainJs, "configureVisual")],
    ["demo configureToast", extractFunction(demoAppJs, "configureToast")],
  ]) {
    const o = orderOf(body);
    assert.ok(o.removeAt !== -1 && o.cornerAt !== -1 && o.returnAt !== -1 && o.guardAt !== -1 && o.addAt !== -1, `${label}: 順序判定の材料が揃う`);
    assert.ok(o.removeAt < o.cornerAt, `${label}: kind 除去 → updateCorner の順`);
    assert.ok(o.cornerAt < o.returnAt, `${label}: updateCorner の後に早期 return (描画しない経路) がある`);
    assert.ok(o.returnAt < o.guardAt && o.guardAt < o.addAt, `${label}: 早期 return の後、copy/clear ガードを経て add(kind)`);
  }
  // T-14: デモのプレビュー呼び出しは frontend と同じく "copy" 固定
  const previewCalls = [...demoAppJs.matchAll(/configureToast\(previewNode, [^)]*\)/g)].map(
    (m) => m[0]
  );
  assert.deepEqual(previewCalls, ['configureToast(previewNode, "copy", previewNodes)']);
});

// ---------- T-15(a): 試し打ちボタンの結線 ----------
test('T-15(a): try-copy / try-clear ボタンが fire("copy") / fire("clear") に結線されている', () => {
  assert.match(
    demoAppJs,
    /\$\("try-copy"\)\.addEventListener\("click", \(\) => fire\("copy"\)\)/,
    'try-copy → fire("copy")'
  );
  assert.match(
    demoAppJs,
    /\$\("try-clear"\)\.addEventListener\("click", \(\) => fire\("clear"\)\)/,
    'try-clear → fire("clear")'
  );
});

// ---------- Q-(a) ----------
test("Q-(a): demo HTML に id=close-settings が無く .demo-pill (ブラウザ版デモ) がちょうど1個", () => {
  assert.equal(demoHtml.includes('id="close-settings"'), false);
  const pills = [...demoHtml.matchAll(/class="[^"]*demo-pill[^"]*"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
  assert.deepEqual(pills, ["ブラウザ版デモ"]);
});
