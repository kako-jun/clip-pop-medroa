// Shared helpers for the settings-tabs tests (Issue #8).
// Node standard library only: static source inspection plus a minimal DOM
// stub that can evaluate initSettingsTabs / updateAllOffNote extracted from
// src/main.js (main.js itself is a Tauri module and cannot be imported here).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readRepoFile(rel) {
  return readFileSync(path.join(repoRoot, rel), "utf8");
}

export const html = readRepoFile("src/index.html");
export const mainJs = readRepoFile("src/main.js");
export const css = readRepoFile("src/styles.css");
export const designMd = readRepoFile("DESIGN.md");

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

// ---------- extract a top-level function from src/main.js ----------

export function extractFunction(source, name) {
  let start = source.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`function ${name} not found in src/main.js`);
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
