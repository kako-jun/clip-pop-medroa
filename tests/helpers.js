// Shared helpers for the settings-tabs tests (Issue #8).
// Node standard library only: static source inspection plus a minimal DOM
// stub that can evaluate initSettingsTabs / updateAllOffNote extracted from
// frontend/main.js (main.js itself is a Tauri module and cannot be imported here).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readRepoFile(rel) {
  return readFileSync(path.join(repoRoot, rel), "utf8");
}

export const html = readRepoFile("frontend/index.html");
export const mainJs = readRepoFile("frontend/main.js");
export const css = readRepoFile("frontend/styles.css");
export const designMd = readRepoFile("DESIGN.md");
export const demoHtml = readRepoFile("demo/index.html");
export const demoShellJs = readRepoFile("demo/shell.js");
export const demoShellCss = readRepoFile("demo/shell.css");
export const demoAppJs = readRepoFile("demo/app.js");
export const demoAppCss = readRepoFile("demo/app.css");
export const demoSettingsCss = readRepoFile("demo/settings.css");
export const overlayJs = readRepoFile("frontend/overlay.js");

// Parse the COLORS table from frontend/overlay.js (the canonical event colours:
// copy = red, clear = blue, RGB only — no alpha). Shared by demo-core M-8
// and the toast colour-coding tests so the parsing regex lives in one place.
export function overlayColors() {
  const block = overlayJs.match(/const COLORS = \{([\s\S]*?)\};/)[1];
  return Object.fromEntries([...block.matchAll(/(\w+):\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]));
}

export function demoTabTags() {
  return tagsNamed(demoHtml, "button").filter((t) => classListOf(t.attrs).includes("settings-tab"));
}

export function demoPanelTags() {
  return tagsNamed(demoHtml, "section").filter((t) => classListOf(t.attrs).includes("tab-panel"));
}

// ---------- tiny HTML tag scanner (opening tags only) ----------

export function parseAttrs(tagText) {
  const attrs = {};
  const body = tagText.replace(/^<\/?[a-zA-Z0-9-]+/, "").replace(/\/?>$/, "");
  const re = /([a-zA-Z-]+)(?:\s*=\s*"([^"]*)")?/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    attrs[m[1]] = m[2] ?? "";
  }
  return attrs;
}

// All opening tags with the given name: [{ attrs, index, text }]
export function tagsNamed(source, name) {
  const re = new RegExp(`<${name}\\b[^>]*>`, "gs");
  const out = [];
  let m;
  while ((m = re.exec(source)) !== null) {
    out.push({ attrs: parseAttrs(m[0]), index: m.index, text: m[0] });
  }
  return out;
}

export function classListOf(attrs) {
  return (attrs.class || "").split(/\s+/).filter(Boolean);
}

export function tabTags() {
  return tagsNamed(html, "button").filter((t) => classListOf(t.attrs).includes("settings-tab"));
}

export function panelTags() {
  return tagsNamed(html, "section").filter((t) => classListOf(t.attrs).includes("tab-panel"));
}

// ---------- tiny CSS rule reader ----------

// Map of selector -> { property: value } (comments stripped, comma lists split).
export function cssRules() {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = new Map();
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripped)) !== null) {
    const decls = {};
    for (const part of m[2].split(";")) {
      const idx = part.indexOf(":");
      if (idx === -1) continue;
      decls[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
    for (const sel of m[1].split(",")) {
      rules.set(sel.trim(), decls);
    }
  }
  return rules;
}

// Specificity as [classLikeCount, elementCount] — enough for the comparisons
// these tests make (class selectors vs class selectors).
export function specificity(selector) {
  const classes = (selector.match(/\.[a-zA-Z-]+|\[[^\]]*\]|:[a-z-]+/g) || []).length;
  const elements = (
    selector.replace(/\.[a-zA-Z-]+|\[[^\]]*\]|:[a-z-]+(\([^)]*\))?/g, " ").match(/[a-zA-Z]+/g) || []
  ).length;
  return [classes, elements];
}

// ---------- flat YAML reader (locale files are flat key: value maps) ----------

export function parseFlatYaml(text) {
  const map = new Map();
  for (const line of text.split("\n")) {
    const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    map.set(m[1], value);
  }
  return map;
}

// ---------- extract a top-level function from frontend/main.js ----------

export function extractFunction(source, name) {
  let start = source.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found in frontend/main.js`);
  // Keep the `async ` prefix when present: openSettings / closeSettings are
  // async, and dropping it would leave their `await`s in a sync function.
  if (source.slice(start - 6, start) === "async ") start -= 6;
  const braceStart = source.indexOf("{", start);
  let depth = 0;
  let i = braceStart;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "/" && source[i + 1] === "/") {
      const nl = source.indexOf("\n", i);
      i = nl === -1 ? source.length : nl;
      continue;
    } else if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
    i += 1;
  }
  throw new Error(`function ${name} body not closed`);
}

// ---------- source scanners (string/comment aware) ----------

// Index just past the bracket that closes the one at `openIndex`, tracking
// nested brackets of the given kinds plus strings and comments. Template
// literals are scanned through their `${}` interpolations: the braces of an
// interpolation are counted on a separate per-interpolation counter (not
// the main bracket stack), so nested template literals and braces inside
// `${}` cannot corrupt the count. Throws an explicit Error when the closing
// bracket is missing (end of source reached first) instead of returning a
// silently wrong slice.
function scanBalanced(source, openIndex, openChars, closeChars) {
  const stack = [];
  const interpDepths = [];
  let quote = null;
  let i = openIndex;
  while (i < source.length) {
    const ch = source[i];
    if (quote === "`") {
      if (ch === "\\") i += 1;
      else if (ch === "`") quote = null;
      else if (ch === "$" && source[i + 1] === "{") {
        interpDepths.push(1);
        quote = null;
        i += 1; // also consume the `{` of `${`
      }
    } else if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
    } else if (ch === "/" && source[i + 1] === "/") {
      const nl = source.indexOf("\n", i);
      i = nl === -1 ? source.length : nl;
      continue;
    } else if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    } else if (interpDepths.length > 0 && (ch === "{" || ch === "}")) {
      // Braces belonging to a template interpolation: counted separately so
      // they neither push nor pop the main bracket stack.
      if (ch === "{") {
        interpDepths[interpDepths.length - 1] += 1;
      } else {
        interpDepths[interpDepths.length - 1] -= 1;
        if (interpDepths[interpDepths.length - 1] === 0) {
          interpDepths.pop();
          quote = "`"; // resume the template literal
        }
      }
    } else if (openChars.includes(ch)) {
      stack.push(closeChars[openChars.indexOf(ch)]);
    } else if (closeChars.includes(ch)) {
      if (stack.pop() !== ch) throw new Error(`unbalanced bracket at ${i}`);
      if (stack.length === 0) return i + 1;
    }
    i += 1;
  }
  throw new Error("balanced scan reached end of source");
}

// Extract one call statement starting at `marker` (e.g.
// `openSettingsBtn.addEventListener(`), up to and including the closing
// parenthesis of the call and the terminating `;`.
export function extractCallStatement(source, marker) {
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`marker not found: ${marker}`);
  const openIndex = source.indexOf("(", start);
  let end = scanBalanced(source, openIndex, "(", ")");
  while (source[end] === " " || source[end] === "\t") end += 1;
  if (source[end] === ";") end += 1;
  return source.slice(start, end);
}

// Extract a top-level `const NAME = ...` declaration (object / array
// literal) up to its closing bracket (and the terminating `;` when present).
// Contract: the target must be a const assigned a plain object/array
// literal — the forward scan for the opening bracket does not interpret
// strings or comments, so any other initializer can extract the wrong
// slice or fail with an explicit error. All current callers satisfy this
// (DEFAULTS / SLIDERS / PERCENT_SLIDERS are plain literals).
export function extractConst(source, name) {
  const start = source.indexOf(`const ${name} =`);
  if (start === -1) throw new Error(`const ${name} not found`);
  // Scan forward for the opening bracket of the literal, but fail loudly
  // instead of scanning unboundedly (or running off the end of the source)
  // when the declaration is not an object/array literal: a `;` reached
  // first means the statement ended without a literal.
  let openIndex = start;
  while (openIndex < source.length && source[openIndex] !== "{" && source[openIndex] !== "[") {
    if (source[openIndex] === ";") {
      throw new Error(
        `const ${name} is not an object/array literal (no opening bracket before ';')`
      );
    }
    openIndex += 1;
  }
  if (openIndex >= source.length) {
    throw new Error(`const ${name} is not an object/array literal (no opening bracket found)`);
  }
  let end = scanBalanced(source, openIndex, "{[", "}]");
  while (source[end] === " " || source[end] === "\t") end += 1;
  if (source[end] === ";") end += 1;
  return source.slice(start, end);
}

// Evaluate initSettingsTabs (and updateAllOffNote / openSettings /
// closeSettings when needed) against a stub document. The functions only
// close over `document` (tabs), `state` / `allOffNote` (all-off note) and
// `settingsPanel` / `window` (open/close), which are injected here. The
// default window stub has no __TAURI__, so open/close only toggle the
// panel's hidden class and never touch the real window size.
export function loadMainFunctions(
  doc,
  { state = { pendingConfig: null }, allOffNote = null, settingsPanel = null, windowStub = {} } = {}
) {
  const panel =
    settingsPanel ?? new StubElement("section", { id: "settings", class: "settings hidden" });
  const code = [
    extractFunction(mainJs, "initSettingsTabs"),
    extractFunction(mainJs, "updateAllOffNote"),
    extractFunction(mainJs, "openSettings"),
    extractFunction(mainJs, "closeSettings"),
    "return { initSettingsTabs, updateAllOffNote, openSettings, closeSettings };",
  ].join("\n");
  const factory = new Function("document", "state", "allOffNote", "settingsPanel", "window", code);
  return factory(doc, state, allOffNote, panel, windowStub);
}

// Register stub open-settings / close-settings buttons on `doc` and wire
// them with the REAL addEventListener statements extracted from frontend/main.js,
// so tests can drive the actual reopen path (not just direct calls to
// openSettings / closeSettings). The handler dependencies are evaluated for
// real (DEFAULTS / SLIDERS / PERCENT_SLIDERS / cloneConfig / normalizeConfig
// / openSettings / closeSettings), with two exceptions:
// - SWITCHES: normalizeConfig only reads Object.keys(SWITCHES), so a dummy
//   with the same six keys as the real one is injected.
// - setFormFromConfig / toggleMenu: recorder stubs that only record their
//   arguments. The real setFormFromConfig drives ~20 form parts (theme
//   radios, switches, sliders, corner select, path labels, preview), so
//   evaluating it for real would need the whole settings form stubbed;
//   toggleMenu only opens/closes the menu and is unrelated to the tabs.
//   A static guard test checks that setFormFromConfig contains none of
//   the major tab-manipulation tokens.
export function loadSettingsButtons(doc, { state, settingsPanel, windowStub = {} } = {}) {
  const openSettingsBtn = doc.register(
    new StubElement("button", { id: "open-settings", class: "menu-item" })
  );
  const closeSettingsBtn = doc.register(
    new StubElement("button", { id: "close-settings", class: "close" })
  );
  const calls = { setFormFromConfig: [], toggleMenu: [] };
  const setFormFromConfig = (config) => {
    calls.setFormFromConfig.push(config);
  };
  const toggleMenu = (...args) => {
    calls.toggleMenu.push(args);
  };
  const SWITCHES = {
    toast: {},
    edge_band: {},
    screen_flash: {},
    notify_on_copy: {},
    notify_on_clear: {},
    show_preview: {},
  };
  const panel =
    settingsPanel ?? new StubElement("section", { id: "settings-panel", class: "settings hidden" });
  const code = [
    extractConst(mainJs, "DEFAULTS"),
    extractConst(mainJs, "SLIDERS"),
    extractConst(mainJs, "PERCENT_SLIDERS"),
    extractFunction(mainJs, "cloneConfig"),
    extractFunction(mainJs, "normalizeConfig"),
    extractFunction(mainJs, "openSettings"),
    extractFunction(mainJs, "closeSettings"),
    extractCallStatement(mainJs, "openSettingsBtn.addEventListener("),
    extractCallStatement(mainJs, "closeSettingsBtn.addEventListener("),
  ].join("\n");
  const factory = new Function(
    "document",
    "state",
    "settingsPanel",
    "window",
    "openSettingsBtn",
    "closeSettingsBtn",
    "SWITCHES",
    "setFormFromConfig",
    "toggleMenu",
    code
  );
  factory(
    doc,
    state,
    panel,
    windowStub,
    openSettingsBtn,
    closeSettingsBtn,
    SWITCHES,
    setFormFromConfig,
    toggleMenu
  );
  return { openSettingsBtn, closeSettingsBtn, calls };
}

// ---------- minimal DOM stub ----------

export class StubElement {
  constructor(tagName, attrs = {}) {
    this.tagName = tagName.toUpperCase();
    this.attrs = { ...attrs };
    this.classes = new Set(classListOf(attrs));
    this.listeners = new Map();
    this.children = [];
    this.ownerDocument = null;
    this.focusCount = 0;
    this.checked = false;
    // demo/shell.js toggles panels via the `hidden` property (demo panels use
    // the hidden attribute, not the .hidden class frontend panels use).
    this.hidden = Object.prototype.hasOwnProperty.call(attrs, "hidden");
    this.tabIndex = attrs.tabindex !== undefined ? Number(attrs.tabindex) : 0;
    const self = this;
    this.classList = {
      add: (...names) => names.forEach((n) => self.classes.add(n)),
      remove: (...names) => names.forEach((n) => self.classes.delete(n)),
      contains: (n) => self.classes.has(n),
      toggle: (n, force) => {
        const want = force === undefined ? !self.classes.has(n) : Boolean(force);
        if (want) self.classes.add(n);
        else self.classes.delete(n);
        return want;
      },
    };
    this.dataset = {};
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith("data-")) {
        const prop = key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[prop] = value;
      }
    }
  }

  // configureVisual (frontend/main.js) probes element.querySelector(".icon") etc.
  // and falls back to the module-level nodes when it finds nothing, so the
  // stub answers null (no descendants) instead of being undefined.
  querySelector() {
    return null;
  }

  getAttribute(name) {
    return name in this.attrs ? this.attrs[name] : null;
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatch(type, init = {}) {
    const event = {
      type,
      target: this,
      key: init.key,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
    };
    for (const fn of [...(this.listeners.get(type) || [])]) fn(event);
    return event;
  }

  click() {
    return this.dispatch("click");
  }

  keydown(key) {
    return this.dispatch("keydown", { key });
  }

  focus() {
    this.focusCount += 1;
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }
}

export class StubDocument {
  constructor() {
    this.elements = [];
    this.byId = new Map();
    this.activeElement = null;
  }

  register(el) {
    el.ownerDocument = this;
    this.elements.push(el);
    const id = el.getAttribute("id");
    if (id) this.byId.set(id, el);
    return el;
  }

  getElementById(id) {
    return this.byId.get(id) ?? null;
  }

  querySelectorAll(selector) {
    if (selector.includes(".settings-tab")) {
      let result = this.elements.filter((el) => el.classes.has("settings-tab"));
      if (selector.includes("[data-tab-target]")) {
        result = result.filter((el) => el.getAttribute("data-tab-target") !== null);
      }
      return result;
    }
    return [];
  }
}

// Build a stub DOM mirroring the demo index.html tab structure (demo panels
// carry the hidden attribute instead of the .hidden class).
export function buildDemoTabDom({ tabSpecs, panelSpecs } = {}) {
  const doc = new StubDocument();
  const tabs = (tabSpecs ?? demoTabTags().map((t) => t.attrs)).map((attrs) =>
    doc.register(new StubElement("button", attrs))
  );
  const panels = (panelSpecs ?? demoPanelTags().map((t) => t.attrs)).map((attrs) =>
    doc.register(new StubElement("section", attrs))
  );
  return { doc, tabs, panels };
}

// Evaluate demo/shell.js (a classic IIFE script, not a module) against a stub
// document, the same way loadMainFunctions evaluates extracted frontend functions:
// the script only closes over `document`, which is injected here.
export function loadShellJs(doc) {
  const factory = new Function("document", demoShellJs);
  factory(doc);
}

// Build a stub DOM mirroring the real index.html tab structure.
// `tabSpecs` / `panelSpecs` can override the parsed structure for edge cases.
export function buildTabDom({ tabSpecs, panelSpecs } = {}) {
  const doc = new StubDocument();
  const tabs = (tabSpecs ?? tabTags().map((t) => t.attrs)).map((attrs) =>
    doc.register(new StubElement("button", attrs))
  );
  const panels = (panelSpecs ?? panelTags().map((t) => t.attrs)).map((attrs) =>
    doc.register(new StubElement("section", attrs))
  );
  return { doc, tabs, panels };
}
