// Issue #23: language switching. Default is auto-detection; a manual choice
// is stored and wins. The web page reads the JSON generated from the same
// YAML the Rust side reads (src-tauri/resources/locales is the only source).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { extractFunction, mainJs, repoRoot } from "./helpers.js";
import { buildLocales, parseFlatYaml } from "../scripts/build-locales.mjs";

function evalMainFn(name, deps) {
  const code = `${extractFunction(mainJs, name)}\nreturn ${name};`;
  return new Function(...Object.keys(deps), code)(...Object.values(deps));
}

const SUPPORTED = ["en", "ja"];

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

// ---------- localeCandidates (mirrors the Rust fallback order) ----------

test("localeCandidates: Rust 側と同じく接頭辞を縮めながら en を最後に保証する", () => {
  const localeCandidates = evalMainFn("localeCandidates", {});
  assert.deepEqual(localeCandidates("ja-JP"), ["ja_jp", "ja", "en"]);
  assert.deepEqual(localeCandidates("en-US"), ["en_us", "en"]);
  assert.deepEqual(localeCandidates("fr-FR"), ["fr_fr", "fr", "en"]);
  assert.deepEqual(localeCandidates(""), ["en"]);
  assert.deepEqual(localeCandidates(undefined), ["en"]);
});

// ---------- stored choice ----------

function storageFns(storage) {
  const deps = {
    window: { localStorage: storage },
    SUPPORTED_LOCALES: SUPPORTED,
    LOCALE_STORAGE_KEY: "medroa.locale",
  };
  return {
    storedLocaleChoice: evalMainFn("storedLocaleChoice", deps),
    storeLocaleChoice: evalMainFn("storeLocaleChoice", deps),
  };
}

test("storedLocaleChoice: 保存済みの ja/en だけを返し、それ以外は null", () => {
  assert.equal(storageFns(fakeStorage({ "medroa.locale": "ja" })).storedLocaleChoice(), "ja");
  assert.equal(storageFns(fakeStorage({ "medroa.locale": "en" })).storedLocaleChoice(), "en");
  assert.equal(storageFns(fakeStorage({ "medroa.locale": "fr" })).storedLocaleChoice(), null);
  assert.equal(storageFns(fakeStorage()).storedLocaleChoice(), null);
});

test("storeLocaleChoice: 値を保存し、null で消す。例外時も投げない", () => {
  const storage = fakeStorage();
  const { storeLocaleChoice } = storageFns(storage);
  storeLocaleChoice("ja");
  assert.equal(storage.data["medroa.locale"], "ja");
  storeLocaleChoice(null);
  assert.equal("medroa.locale" in storage.data, false);

  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
    removeItem: () => {
      throw new Error("denied");
    },
  };
  const fns = storageFns(broken);
  assert.equal(fns.storedLocaleChoice(), null);
  assert.doesNotThrow(() => fns.storeLocaleChoice("ja"));
});

// ---------- loadLocaleMessages ----------

function loadLocaleMessagesWith({ stored = null, language = "en-US", tauri, fetchImpl }) {
  const localeCandidates = evalMainFn("localeCandidates", {});
  return evalMainFn("loadLocaleMessages", {
    storedLocaleChoice: () => stored,
    navigator: { language },
    localeCandidates,
    SUPPORTED_LOCALES: SUPPORTED,
    tauri,
    fetch: fetchImpl,
    console: { warn: () => {} },
  });
}

function jsonResponse(messages, ok = true) {
  return { ok, json: async () => messages };
}

test("loadLocaleMessages (Web): 初回は自動認識 — ja-JP なら ja の辞書を読む", async () => {
  const urls = [];
  const load = loadLocaleMessagesWith({
    language: "ja-JP",
    fetchImpl: async (url) => {
      urls.push(url);
      return jsonResponse({ copied: "コピーしました！" });
    },
  });
  const { messages, resolved } = await load();
  assert.equal(resolved, "ja");
  assert.equal(messages.copied, "コピーしました！");
  assert.deepEqual(urls, ["locales/ja.json"], "ja_jp は配布物に無いので候補から外れる");
});

test("loadLocaleMessages (Web): 保存済みの手動選択が自動認識より優先される", async () => {
  const urls = [];
  const load = loadLocaleMessagesWith({
    stored: "en",
    language: "ja-JP",
    fetchImpl: async (url) => {
      urls.push(url);
      return jsonResponse({ copied: "Copied to clipboard!" });
    },
  });
  const { messages, resolved } = await load();
  assert.equal(resolved, "en");
  assert.equal(messages.copied, "Copied to clipboard!");
  assert.deepEqual(urls, ["locales/en.json"]);
});

test("loadLocaleMessages (Web): 辞書が読めなければ en に落ち、それも無ければ空", async () => {
  const load404 = loadLocaleMessagesWith({
    language: "ja-JP",
    fetchImpl: async (url) =>
      url.includes("/ja.") ? jsonResponse({}, false) : jsonResponse({ copied: "Copied" }),
  });
  const fallback = await load404();
  assert.equal(fallback.resolved, "en");
  assert.equal(fallback.messages.copied, "Copied");

  const loadNone = loadLocaleMessagesWith({
    language: "ja-JP",
    fetchImpl: async () => {
      throw new Error("offline");
    },
  });
  const none = await loadNone();
  assert.deepEqual(none.messages, {});
  assert.equal(none.resolved, "en");
});

test("loadLocaleMessages (Tauri): load_locale に自動認識のコードを渡す", async () => {
  const calls = [];
  const load = loadLocaleMessagesWith({
    language: "ja-JP",
    tauri: {
      invoke: async (cmd, args) => {
        calls.push([cmd, args]);
        return { copied: "コピーしました！" };
      },
    },
    fetchImpl: async () => {
      throw new Error("web fetch must not run under Tauri");
    },
  });
  const { messages, resolved } = await load();
  assert.deepEqual(calls, [["load_locale", { locale: "ja-JP" }]]);
  assert.equal(resolved, "ja");
  assert.equal(messages.copied, "コピーしました！");
});

// ---------- build-locales: YAML (正本) → JSON (Web 配布物) ----------

test("parseFlatYaml: 引用符内のコロンも値として読む。重複キーと読めない行はエラー", () => {
  const map = parseFlatYaml('a: 1\nb: "x: y"\nc: plain\n');
  assert.deepEqual(map, { a: "1", b: "x: y", c: "plain" });
  assert.throws(() => parseFlatYaml("a: 1\na: 2\n"), /duplicate key/);
  assert.throws(() => parseFlatYaml("- just a list\n"), /cannot parse line/);
});

test("parseFlatYaml: 行末コメントは Rust (serde_yml) と同じく値に含めない", () => {
  // serde_yml は `key: 値 # メモ` を「値」と読む。生成 JSON 側も一致させる
  // （食い違うと Tauri 版と Web 版で表示文言が黙って変わる）。
  const map = parseFlatYaml("a: 値 # メモ\nb: plain # note\nc: 値\t# タブの後のコメント\n");
  assert.deepEqual(map, { a: "値", b: "plain", c: "値" });
});

test("parseFlatYaml: 空白を伴わない # は値の一部として保持する", () => {
  const map = parseFlatYaml("a: C# はシャープ\nb: a#b\n");
  assert.deepEqual(map, { a: "C# はシャープ", b: "a#b" });
});

test("parseFlatYaml: 引用符内の # は値の一部、閉じ引用符の後のコメントは除く", () => {
  const map = parseFlatYaml("a: \"x # y\" # メモ\nb: 'it''s #1' # note\n");
  assert.deepEqual(map, { a: "x # y", b: "it's #1" });
  assert.throws(() => parseFlatYaml('a: "x" 余計な字\n'), /cannot parse line/);
});

test("parseFlatYaml: 閉じ引用符の直後のコメントには空白が要る (serde_yml と一致)", () => {
  // `"x"#c` は YAML では分離の空白が無いため不正で、serde_yml もエラーにする。
  // 空白を挟んだ形は従来どおり読める。
  assert.throws(() => parseFlatYaml('a: "x"#c\n'), /cannot parse line/);
  assert.throws(() => parseFlatYaml("a: 'x'#c\n"), /cannot parse line/);
  assert.deepEqual(parseFlatYaml('a: "x" #c\n'), { a: "x" });
});

test("parseFlatYaml: 閉じていない引用符はエラー (単一引用符も黙って通さない)", () => {
  assert.throws(() => parseFlatYaml("a: 'unterminated\n"), /cannot parse line/);
  assert.throws(() => parseFlatYaml('a: "unterminated\n'), /cannot parse line/);
});

test("parseFlatYaml: 空値はエラー (serde_yml は null と読み Rust 側で失敗する)", () => {
  assert.throws(() => parseFlatYaml("a:\n"), /empty value for key: a/);
  assert.throws(() => parseFlatYaml("a: # コメントだけ\n"), /empty value for key: a/);
  // 引用符で明示した空文字列は両側とも正規の値として通る
  assert.deepEqual(parseFlatYaml('a: ""\n'), { a: "" });
});

test("buildLocales: 実 YAML から ja/en の JSON を生成し、キー集合が一致する", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "medroa-locales-"));
  try {
    const written = await buildLocales(
      path.join(repoRoot, "src-tauri", "resources", "locales"),
      outDir
    );
    assert.equal(written.length, 2);
    const ja = JSON.parse(await readFile(path.join(outDir, "ja.json"), "utf8"));
    const en = JSON.parse(await readFile(path.join(outDir, "en.json"), "utf8"));
    assert.deepEqual(Object.keys(ja).sort(), Object.keys(en).sort());
    for (const [lang, dict] of [
      ["ja", ja],
      ["en", en],
    ]) {
      for (const [key, value] of Object.entries(dict)) {
        assert.equal(typeof value, "string", `${lang}.${key} は文字列`);
        assert.notEqual(value.trim(), "", `${lang}.${key} は空でない`);
      }
    }
    assert.equal(ja.copied, "コピーしました！");
    assert.equal(en.copied, "Copied to clipboard!");
    assert.match(en.allOffNote, /^No notification will be shown: every/);
    assert.equal(ja.languageLabel, "言語");
    assert.equal(en.languageLabel, "Language");
    assert.equal(ja.languageAuto, "自動（システム）");
    assert.equal(en.languageAuto, "Auto (system)");
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

// ---------- 配線の静的確認 ----------

test("main.js: 言語セレクトの変更が setLocaleChoice に結線され、初期化は initLocale 経由", () => {
  assert.match(mainJs, /localeSelect\.addEventListener\("change"/);
  assert.match(mainJs, /setLocaleChoice\(localeSelect\.value\)/);
  const hydrate = extractFunction(mainJs, "hydrate");
  assert.match(hydrate, /await initLocale\(\);/);
  assert.doesNotMatch(hydrate, /load_locale/, "辞書読み込みは initLocale に一本化");
});
