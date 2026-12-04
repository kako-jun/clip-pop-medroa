// Public web page only: visit counter (left) and build version (right).
// The Tauri main window shares frontend/index.html, so nothing runs there.
export const VISIT_COUNTER_URL =
  "https://api.nostalgic.llll-ll.com/visit?action=increment&id=medroa-e0d973b0&format=text";

export function isTauri(win = globalThis.window) {
  return Boolean(win && win.__TAURI__);
}

// Returns the grouped count string, or null on failure / non-numeric body.
export async function fetchVisitCount(fetchFn = fetch) {
  try {
    const response = await fetchFn(VISIT_COUNTER_URL, { cache: "no-store" });
    if (!response.ok) return null;
    const count = (await response.text()).trim();
    if (!/^\d+$/.test(count)) return null;
    return Number(count).toLocaleString();
  } catch {
    return null;
  }
}

// Returns "vYYYY-MM-DD", or null when the file is missing / malformed.
export async function fetchBuildVersion(fetchFn = fetch) {
  try {
    const response = await fetchFn("build-date.json", { cache: "no-store" });
    if (!response.ok) return null;
    const { date } = await response.json();
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `v${date}` : null;
  } catch {
    return null;
  }
}

export async function initFooterMeta(doc = document, win = window, fetchFn = fetch) {
  if (isTauri(win)) return;
  const footer = doc.getElementById("footer-meta");
  if (!footer) return;
  footer.hidden = false;
  const [count, version] = await Promise.all([
    fetchVisitCount(fetchFn),
    fetchBuildVersion(fetchFn),
  ]);
  if (count !== null) {
    doc.getElementById("visit-count").textContent = count;
    doc.getElementById("visit-counter").hidden = false;
  }
  if (version !== null) doc.getElementById("build-version").textContent = version;
}

if (typeof document !== "undefined") initFooterMeta();
