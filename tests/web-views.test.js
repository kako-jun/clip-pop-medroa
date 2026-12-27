// Web views (top ⇄ settings): the entries must be visible from both sides
// and the switch must round-trip, mirroring the #settings hash so browser
// Back retraces it. The Tauri window never shows either entry element.
// Issue #32: the top view is a landing page — these tests also pin its
// composition (hero/demo/sections/CTA) and the demo's behaviour.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  StubElement,
  css,
  extractConst,
  extractFunction,
  html,
  mainJs,
  overlayColors,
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

test("showTopView: #settings 以外のハッシュ (#foo 等) は消さない", () => {
  // 消してよいのは導線自身が積んだ #settings だけ。ランディングの
  // セクションアンカー等の無関係なハッシュは残す。
  const w = viewWorld({ hash: "#foo" });
  w.showTopView();
  assert.ok(w.settingsPanel.classList.contains("hidden"));
  assert.equal(w.body.classList.contains("view-settings"), false);
  assert.deepEqual(w.pushes, [], "無関係なハッシュでは履歴を積まない");
});

// ---------- initWebViews の結線 ----------

function initWorld({ hash = "" } = {}) {
  const calls = [];
  const timers = [];
  const body = new StubElement("body", {});
  const toSettingsBtn = new StubElement("button", { id: "to-settings", "data-open-settings": "" });
  const editionsSettings = new StubElement("button", { "data-open-settings": "" });
  const footerSettings = new StubElement("button", { "data-open-settings": "" });
  const demoCopy = new StubElement("button", { id: "try-copy", "data-demo": "copy" });
  const demoBand = new StubElement("button", { "data-demo": "band" });
  let hashHandler = null;
  const document = {
    body,
    querySelectorAll: (selector) => {
      if (selector === "[data-open-settings]") return [toSettingsBtn, editionsSettings, footerSettings];
      if (selector === "[data-demo]") return [demoCopy, demoBand];
      return [];
    },
  };
  const initWebViews = evalMainFn("initWebViews", {
    toSettingsBtn,
    backToTopBtn: new StubElement("button", { id: "back-to-top" }),
    openSettingsBtn: new StubElement("button", { id: "open-settings" }),
    document,
    showSettingsView: (push = true) => calls.push(["toSettings", push]),
    showTopView: (push = true) => calls.push(["toTop", push]),
    runWebDemo: (kind) => calls.push(["demo", kind]),
    window: { addEventListener: (type, fn) => (hashHandler = { type, fn }) },
    location: { hash },
    setTimeout: (fn, ms) => timers.push([fn, ms]),
  });
  return {
    calls,
    timers,
    body,
    toSettingsBtn,
    editionsSettings,
    footerSettings,
    demoCopy,
    demoBand,
    initWebViews,
    hashHandler: () => hashHandler,
  };
}

test("initWebViews: 入口ボタンとデモと hashchange が結線され、初期表示はハッシュで決まる", () => {
  const w = initWorld();
  w.initWebViews();
  assert.ok(w.body.classList.contains("views"), "CSS の表示条件になる views を body に付ける");
  assert.deepEqual(w.calls, [["toTop", false]], "ハッシュ無しはトップビューが初期表示");

  w.calls.length = 0;
  w.toSettingsBtn.click();
  assert.deepEqual(w.calls, [["toSettings", true]]);
});

test("initWebViews: ランディング内の設定入口 (data-open-settings) はすべて設定ビューへつながる", () => {
  const w = initWorld();
  w.initWebViews();
  w.calls.length = 0;
  w.editionsSettings.click();
  w.footerSettings.click();
  assert.deepEqual(w.calls, [
    ["toSettings", true],
    ["toSettings", true],
  ]);
});

test("initWebViews: デモのトリガ (data-demo) は runWebDemo に kind を渡す", () => {
  const w = initWorld();
  w.initWebViews();
  w.calls.length = 0;
  w.demoCopy.click();
  w.demoBand.click();
  assert.deepEqual(w.calls, [
    ["demo", "copy"],
    ["demo", "band"],
  ]);
  assert.equal(w.hashHandler()?.type, "hashchange");
});

test("initWebViews: トップが初期表示なら読み込み後にコピーのデモを1回自動で出す", () => {
  const w = initWorld();
  w.initWebViews();
  assert.equal(w.timers.length, 1, "自動デモのタイマが1つだけ張られる");
  assert.equal(w.timers[0][1], 900);
  w.calls.length = 0;
  w.timers[0][0]();
  assert.deepEqual(w.calls, [["demo", "copy"]]);
});

test("initWebViews: タイマ発火前に設定ビューへ移っていたら自動デモは出さない", () => {
  const w = initWorld();
  w.initWebViews();
  assert.equal(w.timers.length, 1, "自動デモのタイマは張られる");
  // 読み込み直後 (900ms 以内) に利用者が設定を開いた状態を再現する
  w.body.classList.add("view-settings");
  w.calls.length = 0;
  w.timers[0][0]();
  assert.deepEqual(w.calls, [], "設定ビュー表示中は発火時点で再確認して出さない");
});

test("initWebViews: #settings 付きで開いたら設定ビューが初期表示で、自動デモは出さない", () => {
  const w = initWorld({ hash: "#settings" });
  w.initWebViews();
  assert.deepEqual(w.calls, [["toSettings", false]]);
  assert.equal(w.timers.length, 0, "設定ビューでは自動デモを張らない");
});

// ---------- runWebDemo の振る舞い ----------

function flashLayer() {
  return {
    style: {},
    animations: [],
    animate(frames, options) {
      this.animations.push([frames, options]);
    },
  };
}

function demoWorld(configOverrides = {}) {
  const calls = [];
  const sceneBand = flashLayer();
  const demoBand = flashLayer();
  const demoScreen = flashLayer();
  const DEMO_COLORS = new Function(`${extractConst(mainJs, "DEMO_COLORS")}\nreturn DEMO_COLORS;`)();
  const animateDemoFlash = evalMainFn("animateDemoFlash", { DEMO_COLORS });
  const runWebDemo = evalMainFn("runWebDemo", {
    state: {
      activeConfig: {
        edge_band: true,
        screen_flash: true,
        edge_band_opacity: 0.35,
        screen_flash_opacity: 0.25,
        flash_ms: 400,
        edge_band_width: 48,
        ...configOverrides,
      },
    },
    DEFAULTS: {},
    showNotification: (kind, text) => calls.push(["notify", kind, text]),
    sceneBand,
    demoBand,
    demoScreen,
    animateDemoFlash,
  });
  return { calls, sceneBand, demoBand, demoScreen, runWebDemo };
}

test("デモの色表 DEMO_COLORS は正本 overlay.js COLORS と完全一致する (本物↔デモ同一性)", () => {
  // Issue #12 の受け入れ条件: デモ (現行は frontend/ に統合された Web 版) の
  // フラッシュ色が、本物の帯・全画面フラッシュの正本とずれていないこと。
  // DEMO_COLORS は overlay 窓を読めない Web ページのための複製なので、
  // ここで正本と一致を固定し、片方だけの変更で色が drift したら落とす。
  const demoColors = new Function(`${extractConst(mainJs, "DEMO_COLORS")}\nreturn DEMO_COLORS;`)();
  assert.deepEqual(demoColors, overlayColors());
  assert.deepEqual(Object.keys(demoColors).sort(), ["clear", "copy"]);
});

test("runWebDemo copy/clear: 実トーストを出し、シーンの帯が同じ色・濃さ・長さで光る", () => {
  const w = demoWorld();
  w.runWebDemo("copy");
  assert.deepEqual(w.calls, [["notify", "copy", ""]]);
  assert.equal(w.sceneBand.style.background, "rgb(255, 59, 48)");
  assert.equal(w.sceneBand.animations.length, 1);
  const [frames, options] = w.sceneBand.animations[0];
  assert.deepEqual(frames, [{ opacity: 0 }, { opacity: 0.35, offset: 0.3 }, { opacity: 0 }]);
  assert.equal(options.duration, 400);

  const w2 = demoWorld();
  w2.runWebDemo("clear");
  assert.deepEqual(w2.calls, [["notify", "clear", ""]]);
  assert.equal(w2.sceneBand.style.background, "rgb(10, 132, 255)");
});

test("runWebDemo band/flash: ページ全体の帯・全画面が設定の濃さで光り、対応するトーストも出る", () => {
  const w = demoWorld();
  w.runWebDemo("band");
  assert.deepEqual(w.calls, [["notify", "copy", ""]]);
  assert.equal(w.demoBand.style.width, "48px", "帯の幅は設定値を使う");
  assert.equal(w.demoBand.animations.length, 1);
  assert.deepEqual(w.demoBand.animations[0][0][1], { opacity: 0.35, offset: 0.3 });

  const w2 = demoWorld();
  w2.runWebDemo("flash");
  assert.deepEqual(w2.calls, [["notify", "clear", ""]]);
  assert.equal(w2.demoScreen.animations.length, 1);
  assert.deepEqual(w2.demoScreen.animations[0][0][1], { opacity: 0.25, offset: 0.3 });
});

test("runWebDemo: 帯・全画面のスイッチがオフなら発火自体をしない (トーストは出る)", () => {
  // 実物と同じく、方式のスイッチがオフならその方式は光らない。
  // 長さ・濃さ・帯幅だけ設定値で、オン/オフを見ない非対称を防ぐ。
  const w = demoWorld({ edge_band: false });
  w.runWebDemo("copy");
  assert.deepEqual(w.calls, [["notify", "copy", ""]], "トーストは従来どおり出る");
  assert.equal(w.sceneBand.animations.length, 0, "帯オフならシーンの帯は光らない");
  w.runWebDemo("band");
  assert.equal(w.demoBand.animations.length, 0, "帯オフならページの帯も光らない");
  assert.equal(w.demoBand.style.width, undefined, "帯オフなら幅も設定しない");

  const w2 = demoWorld({ screen_flash: false });
  w2.runWebDemo("flash");
  assert.deepEqual(w2.calls, [["notify", "clear", ""]]);
  assert.equal(w2.demoScreen.animations.length, 0, "全画面オフなら光らない");
});

test("runWebDemo: 未知の kind では何もしない", () => {
  const w = demoWorld();
  w.runWebDemo("bogus");
  assert.deepEqual(w.calls, []);
  assert.equal(w.sceneBand.animations.length, 0);
});

// ---------- 静的確認: 入口の置き場所と表示条件 ----------

test("HTML: トップビューに設定への入口、設定の先頭に戻る入口がある", () => {
  assert.match(html, /<main id="top-view">/);
  assert.match(html, /id="to-settings"[^>]*>/);
  assert.match(html, /id="back-to-top"[^>]*>/);
  assert.match(html, /data-locale-key="backToTop"/);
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

// ---------- 静的確認: ランディングページの構成 (Issue #32) ----------

test("HTML: ランディングの構成要素 (ヒーロー/色分け/特徴/使い方/比較/FAQ/締め/フッタ) が揃う", () => {
  for (const id of ["demo", "colours", "features", "how", "editions", "faq"]) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} セクションがある`);
  }
  assert.match(html, /class="lp-header"/);
  assert.match(html, /class="lp-hero"/);
  assert.match(html, /class="lp-closing"/);
  assert.match(html, /class="lp-footer"/);
  // 旧トップビューの部品は残っていない
  assert.doesNotMatch(html, /top-title|top-lead|top-demo|top-settings-button/);
});

test("HTML: 主CTAは GitHub Releases へのダウンロードで、ページ内に繰り返し置かれる", () => {
  const links = html.match(/href="https:\/\/github\.com\/kako-jun\/clip-pop-medroa\/releases"/g);
  assert.ok(links.length >= 3, `ダウンロードリンクが3つ以上ある (実際: ${links.length})`);
  assert.match(html, /data-locale-key="downloadDesktop"/);
});

test("HTML: 設定への入口はランディング内に複数あり、すべて data-open-settings で結線される", () => {
  const entries = html.match(/data-open-settings/g);
  assert.ok(entries.length >= 3, `設定入口が3つ以上ある (実際: ${entries.length})`);
  assert.match(mainJs, /querySelectorAll\("\[data-open-settings\]"\)/);
  assert.match(mainJs, /querySelectorAll\("\[data-demo\]"\)/);
});

test("HTML: ヒーローのデモシーンと色分けカードのサンプルトーストは実物の部品で組む", () => {
  assert.match(html, /id="scene-band"/);
  assert.match(html, /id="try-copy"[^>]*data-demo="copy"/);
  assert.match(html, /id="try-clear"[^>]*data-demo="clear"/);
  // サンプルトーストは .notification.preview (実トーストの部品) + kind クラス
  assert.match(html, /notification preview dark copy/);
  assert.match(html, /notification preview dark clear/);
  // ページ全体の帯・全画面フラッシュのデモ層
  assert.match(html, /id="demo-band"/);
  assert.match(html, /id="demo-screen"/);
});

test("CSS: ページ地は壁紙グラデーションで、Web でのみ敷かれる", () => {
  assert.match(css, /\.lp-wallpaper \{\s*display: none;/);
  assert.match(css, /body\.views \.lp-wallpaper \{\s*display: block;/);
  assert.match(css, /linear-gradient\(160deg, #1b2340/);
  // 旧トップビューの白地前提スタイルは残っていない
  assert.doesNotMatch(css, /\.top-title|\.top-lead|\.top-demo-button/);
});

test("locale: トップビューの文言キーが ja/en 両方にある", () => {
  const ja = parseFlatYaml(readRepoFile("src-tauri/resources/locales/ja.yaml"));
  const en = parseFlatYaml(readRepoFile("src-tauri/resources/locales/en.yaml"));
  for (const key of ["tryCopy", "tryClear", "backToTop"]) {
    assert.ok(ja.get(key), `ja.${key} がある`);
    assert.ok(en.get(key), `en.${key} がある`);
  }
  assert.equal(ja.get("backToTop"), "トップへ戻る");
  assert.equal(en.get("backToTop"), "Back to top");
});

test("locale: ランディングの文言キーが ja/en 両方にあり、旧 webLead は廃止された", () => {
  const ja = parseFlatYaml(readRepoFile("src-tauri/resources/locales/ja.yaml"));
  const en = parseFlatYaml(readRepoFile("src-tauri/resources/locales/en.yaml"));
  const landingKeys = [
    "navColours",
    "navFeatures",
    "navHow",
    "navEditions",
    "navFaq",
    "download",
    "downloadDesktop",
    "heroEyebrow",
    "heroTitlePre",
    "heroTitleCopy",
    "heroTitleMid",
    "heroTitleClearPre",
    "heroTitleClear",
    "heroTitlePost",
    "heroSub",
    "tryWeb",
    "proofFree",
    "proofOs",
    "proofLocal",
    "openSettingsWeb",
    "sceneLabel",
    "sceneLine1",
    "sceneLine2",
    "sceneMuted",
    "sceneCaption",
    "coloursTitle",
    "coloursLead",
    "copyCardEq",
    "copyCardBody",
    "clearCardEq",
    "clearCardBody",
    "sampleClearPreview",
    "featuresTitle",
    "featuresLead",
    "feature1Title",
    "feature1Body",
    "chipToast",
    "chipBand",
    "chipFlash",
    "feature2Title",
    "feature2Body",
    "feature3Title",
    "feature3Body",
    "feature4Title",
    "feature4Body",
    "howTitle",
    "howLead",
    "step1Title",
    "step1Body",
    "step2Title",
    "step2Body",
    "step3Title",
    "step3Body",
    "editionsTitle",
    "editionsLead",
    "editionsWeb",
    "editionsDesktop",
    "rowToastLabel",
    "rowToastWeb",
    "rowToastDesktop",
    "rowWatchLabel",
    "rowWatchWeb",
    "rowWatchDesktop",
    "rowSettingsLabel",
    "rowSettingsWeb",
    "rowSettingsDesktop",
    "rowEnvLabel",
    "rowEnvWeb",
    "rowEnvDesktop",
    "faqTitle",
    "faq1Q",
    "faq1A",
    "faq2Q",
    "faq2A",
    "faq3Q",
    "faq3A",
    "faq4Q",
    "faq4A",
    "faq5Q",
    "faq5A",
    "closingLead",
    "footerSettings",
  ];
  for (const key of landingKeys) {
    assert.ok(ja.get(key), `ja.${key} がある`);
    assert.ok(en.get(key), `en.${key} がある`);
    // HTML 側もそのキーで引いている (辞書だけあって未使用、は不可)
    assert.match(
      html,
      new RegExp(`data-locale(?:-aria-label)?-key="${key}"`),
      `HTML が ${key} を使う`
    );
  }
  assert.equal(ja.has("webLead"), false, "旧 webLead は ja から消えている");
  assert.equal(en.has("webLead"), false, "旧 webLead は en から消えている");
  assert.equal(ja.get("heroTitleCopy"), "赤");
  assert.equal(ja.get("heroTitleClear"), "青");
});
