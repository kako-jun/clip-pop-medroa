// Generate frontend/locales/<lang>.json from the canonical locale YAML in
// src-tauri/resources/locales — the single source of truth, also read by the
// Rust `load_locale` command. The public web page has no Tauri, so it fetches
// these JSON files instead. They are build artifacts (gitignored), produced
// by `npm run build:web` alongside build-date.json.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(repoRoot, "src-tauri", "resources", "locales");
const OUT_DIR = path.join(repoRoot, "frontend", "locales");

// The shipped locale files are flat `key: value` maps (the same shape the
// Rust side parses with serde_yml). A value may be double-quoted when it
// contains characters such as ":"; those quoted forms are JSON-compatible.
// Anything else on a line is a build error, not something to skip silently.
//
// Trailing comments follow YAML rules, matching serde_yml: in a plain
// scalar, a "#" preceded by whitespace (or starting the value, where the
// ": " separator precedes it) begins a comment and is dropped; a "#" inside
// a quoted scalar, or glued to a word (e.g. "C#"), is part of the value.
// Without this, `key: 値 # メモ` would silently give the web build a
// different string than the Tauri build.
function stripPlainComment(value) {
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "#" && (i === 0 || value[i - 1] === " " || value[i - 1] === "\t")) {
      return value.slice(0, i).trimEnd();
    }
  }
  return value;
}

// Split a value that starts with a quote into the quoted scalar and what
// follows it. Only whitespace and an optional comment may follow the
// closing quote, and the comment must be separated by whitespace (YAML
// requires the separation, and serde_yml rejects `"x"#c`); anything else
// is a build error. An unterminated scalar is a build error here too:
// serde_yml rejects it, and silently treating it as a plain scalar (the
// old single-quote fallback) would let the two builds diverge.
function splitQuoted(value, name, rawLine) {
  const quote = value[0];
  let i = 1;
  while (i < value.length) {
    const ch = value[i];
    if (quote === '"' && ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === quote) {
      if (quote === "'" && value[i + 1] === "'") {
        i += 2;
        continue;
      }
      const rest = value.slice(i + 1);
      if (!/^$|^\s+(#.*)?$/.test(rest)) throw new Error(`${name}: cannot parse line: ${rawLine}`);
      return value.slice(0, i + 1);
    }
    i++;
  }
  throw new Error(`${name}: cannot parse line: ${rawLine}`);
}

export function parseFlatYaml(text, name = "<yaml>") {
  const map = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Za-z0-9_]+):(?:\s+(.*))?$/);
    if (!m) throw new Error(`${name}: cannot parse line: ${rawLine}`);
    const key = m[1];
    if (Object.hasOwn(map, key)) throw new Error(`${name}: duplicate key: ${key}`);
    let value = (m[2] ?? "").trim();
    // A missing or comment-only value is an empty entry here, but serde_yml
    // reads it as null, which fails the Rust side's HashMap<String, String>
    // parse outright. Error at build time instead of silently shipping ""
    // to the web build only. A quoted "" is a real empty string on both
    // sides and stays allowed.
    if (value === "") throw new Error(`${name}: empty value for key: ${key}`);
    if (value.startsWith('"')) {
      value = JSON.parse(splitQuoted(value, name, rawLine));
    } else if (value.startsWith("'")) {
      value = splitQuoted(value, name, rawLine)
        .slice(1, -1)
        .replace(/''/g, "'");
    } else {
      value = stripPlainComment(value);
      if (value === "") throw new Error(`${name}: empty value for key: ${key}`);
    }
    map[key] = value;
  }
  return map;
}

export async function buildLocales(srcDir = SRC_DIR, outDir = OUT_DIR) {
  const files = (await readdir(srcDir)).filter((f) => f.endsWith(".yaml")).sort();
  if (!files.length) throw new Error(`no locale YAML files in ${srcDir}`);
  await mkdir(outDir, { recursive: true });
  const written = [];
  for (const file of files) {
    const text = await readFile(path.join(srcDir, file), "utf8");
    const messages = parseFlatYaml(text, file);
    const out = path.join(outDir, file.replace(/\.yaml$/, ".json"));
    await writeFile(out, JSON.stringify(messages, null, 2) + "\n");
    written.push(out);
  }
  return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const written = await buildLocales();
  for (const f of written) console.log(`wrote ${path.relative(repoRoot, f)}`);
}
