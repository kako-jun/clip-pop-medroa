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
    if (value.startsWith('"')) {
      value = JSON.parse(value);
    } else if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1).replace(/''/g, "'");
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
