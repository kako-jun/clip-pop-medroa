const tauri = window.__TAURI__?.core;
// Dialog open() via Tauri plugin invoke (no CDN/npm import needed)
const dialog = {
  open: (options = {}) => tauri?.invoke("plugin:dialog|open", { options }),
};

const notification = document.getElementById("notification");
const messageEl = document.getElementById("message");
const iconEl = document.getElementById("icon");
const customImageEl = document.getElementById("custom-image");
const menuButton = document.getElementById("menu-button");
const menu = document.getElementById("menu");
const openSettingsBtn = document.getElementById("open-settings");
const quitBtn = document.getElementById("quit-app");
const settingsPanel = document.getElementById("settings-panel");
const closeSettingsBtn = document.getElementById("close-settings");
const themeChoices = document.getElementById("theme-choices");
const rangeInput = document.getElementById("display-seconds");
const rangeValue = document.getElementById("seconds-preview");
const previewTextEl = document.getElementById("preview-text");
const allOffNote = document.getElementById("all-off-note");
const localeSelect = document.getElementById("locale-select");
const toSettingsBtn = document.getElementById("to-settings");
const backToTopBtn = document.getElementById("back-to-top");
const sceneBand = document.getElementById("scene-band");
const demoBand = document.getElementById("demo-band");
const demoScreen = document.getElementById("demo-screen");
const SWITCHES = {
  toast: document.getElementById("toast"),
  edge_band: document.getElementById("edge-band"),
  screen_flash: document.getElementById("screen-flash"),
  notify_on_copy: document.getElementById("notify-copy"),
  notify_on_clear: document.getElementById("notify-clear"),
  show_preview: document.getElementById("show-preview"),
};
// [config key, input id, value label id]
const SLIDERS = [
  ["preview_chars", "preview-chars", "preview-chars-value"],
  ["flash_ms", "flash-ms", "flash-ms-value"],
  ["edge_band_width", "band-width", "band-width-value"],
];
// Opacity is stored as 0..1 in config and shown as percent in the UI.
const PERCENT_SLIDERS = [
  ["edge_band_opacity", "band-opacity", "band-opacity-value"],
  ["screen_flash_opacity", "screen-opacity", "screen-opacity-value"],
];
const DEFAULTS = {
  theme: "dark",
  display_time: 3,
  corner: "bottom_right",
  toast: true,
  edge_band: true,
  screen_flash: false,
  notify_on_copy: true,
  notify_on_clear: true,
  show_preview: false,
  preview_chars: 40,
  edge_band_width: 48,
  flash_ms: 400,
  edge_band_opacity: 0.35,
  screen_flash_opacity: 0.25,
};
const cornerSelect = document.getElementById("corner-select");
const previewNode = document.getElementById("preview");
const previewImage = previewNode.querySelector(".custom-image");
const copyPicker = document.getElementById("pick-copy");
const clearPicker = document.getElementById("pick-clear");
const copyPathLabel = document.getElementById("copy-path");
const clearPathLabel = document.getElementById("clear-path");

const ICON_KINDS = new Set(["copy", "clear", "settings", "power"]);

const state = {
  activeConfig: null,
  pendingConfig: null,
  messages: {},
  resolvedLocale: "en",
  hideTimer: null,
  pollTimer: null,
  saveTimer: null,
  hoverLock: false,
};

function normalizeConfig(config) {
  const normalized = { ...config };
  if (!normalized.custom_images) {
    normalized.custom_images = { copy: "", clear: "" };
  } else {
    normalized.custom_images.copy = normalized.custom_images.copy || "";
    normalized.custom_images.clear = normalized.custom_images.clear || "";
  }
  normalized.display_time = Math.max(1, Math.min(60, Number(normalized.display_time || 3)));
  normalized.corner = normalized.corner || DEFAULTS.corner;
  normalized.theme = normalized.theme || DEFAULTS.theme;
  for (const key of Object.keys(SWITCHES)) {
    normalized[key] = typeof normalized[key] === "boolean" ? normalized[key] : DEFAULTS[key];
  }
  for (const [key] of SLIDERS) {
    normalized[key] = Number(normalized[key] ?? DEFAULTS[key]);
  }
  for (const [key] of PERCENT_SLIDERS) {
    normalized[key] = Number(normalized[key] ?? DEFAULTS[key]);
  }
  return normalized;
}

function t(key, fallback) {
  return state.messages[key] || fallback;
}

function applyLocaleToDom() {
  document.querySelectorAll("[data-locale-key]").forEach((el) => {
    const key = el.getAttribute("data-locale-key");
    if (key && state.messages[key]) {
      el.textContent = state.messages[key];
    }
  });
  // Some labels exist only as attributes (e.g. the tablist's aria-label has
  // no visible text to replace), so attribute keys are handled separately.
  document.querySelectorAll("[data-locale-aria-label-key]").forEach((el) => {
    const key = el.getAttribute("data-locale-aria-label-key");
    if (key && state.messages[key]) {
      el.setAttribute("aria-label", state.messages[key]);
    }
  });
}

// ---------- Locale (language) ----------
// The dictionary's single source of truth is src-tauri/resources/locales.
// Tauri reads it through the Rust `load_locale` command; the public web page
// fetches the JSON generated from the same YAML by scripts/build-locales.mjs.
// The default is auto-detection (browser / OS language); a manual choice in
// the settings header is stored and wins from the next start on.
const LOCALE_STORAGE_KEY = "medroa.locale";
const SUPPORTED_LOCALES = ["en", "ja"];

// Same fallback order as the Rust `locale_candidates`: progressively shorter
// prefixes of the lowercased code, with "en" guaranteed last.
function localeCandidates(raw) {
  const parts = String(raw || "en")
    .toLowerCase()
    .split(/[-_]/)
    .filter(Boolean);
  const result = [];
  while (parts.length) {
    result.push(parts.join("_"));
    parts.pop();
  }
  if (!result.includes("en")) result.push("en");
  return result;
}

function storedLocaleChoice() {
  try {
    const value = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return SUPPORTED_LOCALES.includes(value) ? value : null;
  } catch {
    return null;
  }
}

function storeLocaleChoice(choice) {
  try {
    if (choice) window.localStorage.setItem(LOCALE_STORAGE_KEY, choice);
    else window.localStorage.removeItem(LOCALE_STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode etc.): the choice still applies to
    // this session, it just is not remembered.
  }
}

async function loadLocaleMessages() {
  const choice = storedLocaleChoice();
  const wanted = choice || navigator.language || "en";
  const resolved = localeCandidates(wanted).find((c) => SUPPORTED_LOCALES.includes(c)) || "en";
  if (tauri) {
    try {
      const messages = await tauri.invoke("load_locale", { locale: wanted });
      return { messages, resolved };
    } catch (error) {
      console.warn("locale fallback", error);
      return { messages: {}, resolved };
    }
  }
  // Web: try the generated JSON per candidate, most specific first.
  for (const candidate of localeCandidates(wanted)) {
    if (!SUPPORTED_LOCALES.includes(candidate)) continue;
    try {
      const response = await fetch(`locales/${candidate}.json`, { cache: "no-store" });
      if (!response.ok) continue;
      return { messages: await response.json(), resolved: candidate };
    } catch {
      // Missing file (build step not run) or offline: try the next candidate.
    }
  }
  // No dictionary loaded: the UI falls back to the English strings baked
  // into the HTML, so report "en" as the resolved locale.
  return { messages: {}, resolved: "en" };
}

async function initLocale() {
  const { messages, resolved } = await loadLocaleMessages();
  state.messages = messages;
  state.resolvedLocale = resolved;
  if (localeSelect) localeSelect.value = storedLocaleChoice() || "auto";
  document.documentElement.lang = resolved;
  applyLocaleToDom();
}

async function setLocaleChoice(choice) {
  storeLocaleChoice(choice === "auto" ? null : choice);
  await initLocale();
  updatePreviewText();
}

function updateCorner(element, corner) {
  element.classList.remove(
    "corner-bottom-right",
    "corner-bottom-left",
    "corner-top-right",
    "corner-top-left"
  );
  element.classList.add(`corner-${corner.replace("_", "-")}`);
}

function convertFileSrc(filePath) {
  return tauri?.convertFileSrc ? tauri.convertFileSrc(filePath) : filePath;
}

function setIconKind(iconNode, kind) {
  if (!iconNode) return;
  iconNode.setAttribute("data-icon", ICON_KINDS.has(kind) ? kind : "copy");
}

function configureVisual(element, config, kind, customImageNode) {
  element.classList.remove("dark", "light", "custom");
  element.classList.add(config.theme);
  element.classList.remove("copy", "clear");
  updateCorner(element, config.corner);

  const usingCustom = config.theme === "custom";
  const paths = config.custom_images || {};
  const path = paths[kind];
  const iconNode = element.querySelector(".icon") || iconEl;
  const messageNode = element.querySelector(".message") || messageEl;
  const imgNode = customImageNode || element.querySelector(".custom-image");

  if (usingCustom && !path) {
    if (imgNode) {
      imgNode.classList.add("hidden");
    }
    iconNode?.classList.add("hidden");
    messageNode?.classList.add("hidden");
    return false;
  }

  if (kind === "copy" || kind === "clear") {
    element.classList.add(kind);
  }

  if (usingCustom) {
    if (imgNode) {
      imgNode.src = convertFileSrc(path);
      imgNode.classList.remove("hidden");
    }
    iconNode?.classList.add("hidden");
    messageNode?.classList.add("hidden");
    return true;
  }

  if (imgNode) {
    imgNode.classList.add("hidden");
  }
  iconNode?.classList.remove("hidden");
  messageNode?.classList.remove("hidden");
  setIconKind(iconNode, kind);
  messageNode.textContent = kind === "copy" ? t("copied", "Copied!") : t("cleared", "Cleared");
  return true;
}

function scheduleHide() {
  if (state.hideTimer) {
    clearTimeout(state.hideTimer);
  }
  if (state.hoverLock || !state.activeConfig || !state.activeConfig.toast) {
    return;
  }
  state.hideTimer = setTimeout(
    () => {
      notification.classList.remove("visible");
      setTimeout(() => notification.classList.add("hidden"), 420);
    },
    (state.activeConfig.display_time || 3) * 1000
  );
}

function truncatePreview(text, limit) {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : flat;
}

// With the toast turned off the window still needs a way to reach the menu
// (settings / quit), so only the small menu handle stays on screen.
function applyIdleState() {
  if (!state.activeConfig) return;
  updateCorner(notification, state.activeConfig.corner);
  if (!state.activeConfig.toast) {
    if (state.hideTimer) clearTimeout(state.hideTimer);
    // The handle is a neutral menu entry point, not a notification: strip
    // the event colour so it never shows the last copy/clear tint.
    notification.classList.remove("copy", "clear");
    notification.classList.remove("hidden");
    notification.classList.add("visible", "handle-only");
  } else if (notification.classList.contains("handle-only")) {
    // Leaving handle-only strips the event colour too (same as entering
    // it above), so the last tint never leaks without a fresh configure.
    notification.classList.remove("copy", "clear");
    notification.classList.remove("handle-only", "visible");
    notification.classList.add("hidden");
  }
}

function showNotification(kind, text) {
  const cfg = state.activeConfig;
  if (!cfg || !cfg.toast) return;
  const rendered = configureVisual(notification, cfg, kind, customImageEl);
  if (!rendered) return;
  const showText = kind === "copy" && cfg.show_preview && text;
  previewTextEl.textContent = showText ? truncatePreview(text, cfg.preview_chars) : "";
  previewTextEl.classList.toggle("hidden", !showText);
  notification.classList.remove("hidden");
  notification.classList.add("visible");
  scheduleHide();
}

function toggleMenu(force) {
  const willShow = typeof force === "boolean" ? force : menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !willShow);
  menuButton.setAttribute("aria-expanded", willShow ? "true" : "false");
}

async function pollClipboard() {
  if (!tauri) return;
  try {
    const payload = await tauri.invoke("poll_clipboard");
    if (!payload || !payload.kind) return;
    const cfg = state.activeConfig;
    if (!cfg) return;
    if (payload.kind === "copy" || payload.kind === "clear") {
      const wanted = payload.kind === "copy" ? cfg.notify_on_copy : cfg.notify_on_clear;
      if (!wanted) return;
      showNotification(payload.kind, payload.text);
      // Band / full-screen flashes are driven by the Rust side (own settings).
      tauri.invoke("flash_notify", { kind: payload.kind }).catch((error) => {
        console.error("flash failed", error);
      });
    }
  } catch (error) {
    console.error("poll failed", error);
  }
}

function startPolling() {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
  }
  pollClipboard();
  state.pollTimer = setInterval(pollClipboard, 900);
}

async function closeSettings() {
  settingsPanel.classList.add("hidden");
  // Restore small window size for notification
  if (window.__TAURI__?.window?.getCurrentWindow) {
    const { getCurrentWindow, LogicalSize } = window.__TAURI__.window;
    const appWindow = getCurrentWindow();
    await appWindow.setSize(new LogicalSize(420, 260));
  }
}

async function openSettings() {
  settingsPanel.classList.remove("hidden");
  // Expand window size for settings panel
  if (window.__TAURI__?.window?.getCurrentWindow) {
    const { getCurrentWindow, LogicalSize } = window.__TAURI__.window;
    const appWindow = getCurrentWindow();
    await appWindow.setSize(new LogicalSize(460, 640));
  }
}

function updatePreviewText() {
  if (!state.pendingConfig) return;
  rangeValue.textContent = state.pendingConfig.display_time;
  updateCorner(previewNode, state.pendingConfig.corner);
  configureVisual(previewNode, state.pendingConfig, "copy", previewImage);
}

// The preview-length slider only matters while the preview is on.
function previewCharsRow(config) {
  document.getElementById("preview-chars").disabled = !config.show_preview;
}

function updateAllOffNote() {
  const c = state.pendingConfig;
  if (!c) return;
  const noMethod = !c.toast && !c.edge_band && !c.screen_flash;
  const noEvent = !c.notify_on_copy && !c.notify_on_clear;
  allOffNote.classList.toggle("hidden", !(noMethod || noEvent));
}

function setFormFromConfig(config) {
  const normalized = normalizeConfig(config);
  [...themeChoices.querySelectorAll("input[name='theme']")].forEach((input) => {
    input.checked = input.value === normalized.theme;
  });
  rangeInput.value = normalized.display_time;
  for (const [key, input] of Object.entries(SWITCHES)) {
    input.checked = normalized[key];
  }
  for (const [key, inputId, labelId] of SLIDERS) {
    document.getElementById(inputId).value = normalized[key];
    document.getElementById(labelId).textContent = normalized[key];
  }
  for (const [key, inputId, labelId] of PERCENT_SLIDERS) {
    const percent = Math.round(normalized[key] * 100);
    document.getElementById(inputId).value = percent;
    document.getElementById(labelId).textContent = percent;
  }
  previewCharsRow(normalized);
  updateAllOffNote();
  cornerSelect.value = normalized.corner;
  copyPathLabel.textContent = normalized.custom_images.copy || "";
  clearPathLabel.textContent = normalized.custom_images.clear || "";
  rangeValue.textContent = normalized.display_time;
  updatePreviewText();
}

function persistConfig() {
  if (!tauri || !state.pendingConfig) return;
  const normalized = normalizeConfig(state.pendingConfig);
  state.pendingConfig = normalized;
  updatePreviewText();
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
  }
  state.saveTimer = setTimeout(() => {
    tauri
      .invoke("save_config", { config: state.pendingConfig })
      .then((saved) => {
        // Apply immediately (no restart needed).
        state.activeConfig = normalizeConfig(saved);
        applyIdleState();
      })
      .catch((error) => {
        console.error("Failed to save config", error);
      });
  }, 400);
}

function cloneConfig(config) {
  return JSON.parse(JSON.stringify(config));
}

function wireSettings() {
  for (const [key, inputId, labelId] of PERCENT_SLIDERS) {
    const input = document.getElementById(inputId);
    input.addEventListener("input", () => {
      if (!state.pendingConfig) return;
      state.pendingConfig[key] = Number(input.value) / 100;
      document.getElementById(labelId).textContent = input.value;
      persistConfig();
    });
  }
  for (const [key, input] of Object.entries(SWITCHES)) {
    input.addEventListener("change", () => {
      if (!state.pendingConfig) return;
      state.pendingConfig[key] = input.checked;
      previewCharsRow(state.pendingConfig);
      updateAllOffNote();
      persistConfig();
    });
  }
  for (const [key, inputId, labelId] of SLIDERS) {
    const input = document.getElementById(inputId);
    input.addEventListener("input", () => {
      if (!state.pendingConfig) return;
      state.pendingConfig[key] = Number(input.value);
      document.getElementById(labelId).textContent = input.value;
      persistConfig();
    });
  }

  themeChoices.addEventListener("change", (event) => {
    if (!state.pendingConfig) return;
    const value = event.target?.value;
    if (value) {
      state.pendingConfig.theme = value;
      persistConfig();
    }
  });

  rangeInput.addEventListener("input", (event) => {
    if (!state.pendingConfig) return;
    const value = Number(event.target.value);
    state.pendingConfig.display_time = value;
    rangeValue.textContent = value;
    persistConfig();
  });

  cornerSelect.addEventListener("change", (event) => {
    if (!state.pendingConfig) return;
    const value = event.target.value;
    state.pendingConfig.corner = value;
    persistConfig();
  });

  if (localeSelect) {
    localeSelect.addEventListener("change", () => {
      setLocaleChoice(localeSelect.value);
    });
  }

  async function pickImage(kind) {
    if (!state.pendingConfig || !dialog?.open) return;
    const selected = await dialog.open({
      multiple: false,
      filters: [
        {
          name: "Images",
          extensions: ["png", "webp", "gif"],
        },
      ],
    });
    if (!selected) return;
    state.pendingConfig.custom_images[kind] = Array.isArray(selected) ? selected[0] : selected;
    copyPathLabel.textContent = state.pendingConfig.custom_images.copy || "";
    clearPathLabel.textContent = state.pendingConfig.custom_images.clear || "";
    persistConfig();
  }

  copyPicker.addEventListener("click", () => pickImage("copy"));
  clearPicker.addEventListener("click", () => pickImage("clear"));

  openSettingsBtn.addEventListener("click", () => {
    state.pendingConfig = normalizeConfig(cloneConfig(state.activeConfig));
    setFormFromConfig(state.pendingConfig);
    openSettings();
    toggleMenu(false);
  });

  closeSettingsBtn.addEventListener("click", () => {
    closeSettings();
  });
}

// Settings groups are switched with tabs: only the selected group's panel is
// shown, so the panel no longer stacks every group into one long scroll.
// The preview below the panels is not a group and stays visible (live demo).
function initSettingsTabs() {
  // Guard against double initialization: hydrate() is the only caller today,
  // but without this flag a second call would register the click/keydown
  // handlers again, and one ArrowRight would then advance two tabs. Do not
  // rely on the call site never changing.
  if (initSettingsTabs.initialized) return;
  const tabs = [...document.querySelectorAll(".settings-tab[data-tab-target]")];
  if (!tabs.length) return;
  initSettingsTabs.initialized = true;

  function selectTab(tab, { focus = false } = {}) {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", selected ? "true" : "false");
      other.tabIndex = selected ? 0 : -1;
      document.getElementById(other.dataset.tabTarget)?.classList.toggle("hidden", !selected);
    }
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      let next = null;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      if (next !== null) {
        event.preventDefault();
        selectTab(tabs[next], { focus: true });
      }
    });
  });

  selectTab(tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0]);
}

function initMenu() {
  menuButton.addEventListener("click", () => {
    toggleMenu();
  });

  document.addEventListener("click", (event) => {
    if (menu.contains(event.target) || menuButton.contains(event.target)) {
      return;
    }
    toggleMenu(false);
  });

  quitBtn.addEventListener("click", () => {
    toggleMenu(false);
    tauri?.invoke("exit_app");
  });
}

function initHoverBehaviour() {
  notification.addEventListener("mouseenter", () => {
    state.hoverLock = true;
    if (state.hideTimer) {
      clearTimeout(state.hideTimer);
    }
  });
  notification.addEventListener("mouseleave", () => {
    state.hoverLock = false;
    scheduleHide();
  });
}

// ---------- Web views: top (normal) ⇄ settings ----------
// Public web page only. The page has two views: the top view (what the app
// does, a live toast demo, and the always-visible entry to settings) and the
// settings view (with its own always-visible entry back to the top). The URL
// hash mirrors the settings view (#settings), so the browser Back button
// retraces the switch. The Tauri window never uses these: there the settings
// open over the notification and close back to it, as before.
function showSettingsView(pushHash = true) {
  settingsPanel.classList.remove("hidden");
  document.body.classList.add("view-settings");
  if (pushHash && location.hash !== "#settings") {
    history.pushState(null, "", "#settings");
  }
}

function showTopView(pushHash = true) {
  settingsPanel.classList.add("hidden");
  document.body.classList.remove("view-settings");
  // Only the #settings hash is this switch's own to remove. Unrelated
  // hashes (the landing page's section anchors, e.g. #demo) are not ours
  // and must survive the trip back to the top view.
  if (pushHash && location.hash === "#settings") {
    history.pushState(null, "", location.pathname + location.search);
  }
}

// ---------- Web demo (landing page) ----------
// The real band / full-screen flashes are driven by the Rust side through a
// separate overlay window, which the web page does not have. The demo
// replays the same recipe (frontend/overlay.js: the event colour peaking at
// 30% of the duration) on page-level layers, so visitors can feel all three
// notification methods. Strengths come from the live config, like the real
// thing: flash length and opacities are the settings' own values, and the
// band / full-screen methods fire only while their switch is on (the toast
// itself is gated by cfg.toast inside showNotification, as in the app).
// Mirror of the canonical event colours in frontend/overlay.js (COLORS).
// The web page has no overlay window to read them from, so the table is
// duplicated here — tests pin the two tables equal, so they cannot drift.
const DEMO_COLORS = { copy: "255, 59, 48", clear: "10, 132, 255" };

function animateDemoFlash(el, kind, peak, durationMs) {
  if (!el || typeof el.animate !== "function") return;
  el.style.background = `rgb(${DEMO_COLORS[kind] || DEMO_COLORS.copy})`;
  el.animate([{ opacity: 0 }, { opacity: peak, offset: 0.3 }, { opacity: 0 }], {
    duration: durationMs,
    easing: "ease-in-out",
    fill: "none",
  });
}

function runWebDemo(kind) {
  const cfg = state.activeConfig || DEFAULTS;
  if (kind === "copy" || kind === "clear") {
    showNotification(kind, "");
    // The hero scene's own edge band flashes too, like the real overlay —
    // and only while the band method is switched on, like the real thing.
    if (cfg.edge_band) {
      animateDemoFlash(sceneBand, kind, cfg.edge_band_opacity, cfg.flash_ms);
    }
  } else if (kind === "band") {
    showNotification("copy", "");
    if (cfg.edge_band) {
      demoBand.style.width = `${cfg.edge_band_width}px`;
      animateDemoFlash(demoBand, "copy", cfg.edge_band_opacity, cfg.flash_ms);
    }
  } else if (kind === "flash") {
    showNotification("clear", "");
    if (cfg.screen_flash) {
      animateDemoFlash(demoScreen, "clear", cfg.screen_flash_opacity, cfg.flash_ms);
    }
  }
}

function initWebViews() {
  // CSS keys both views' visibility off this class (styles.css). It is set
  // only here, and initWebViews runs only on the web page (hydrateWeb), so
  // the Tauri window never shows either view.
  document.body.classList.add("views");
  const applyHash = () => {
    if (location.hash === "#settings") showSettingsView(false);
    else showTopView(false);
  };
  toSettingsBtn.addEventListener("click", () => showSettingsView());
  // The landing page repeats the settings entry (hero / editions / footer);
  // every element marked data-open-settings is the same way in.
  document.querySelectorAll("[data-open-settings]").forEach((el) => {
    if (el !== toSettingsBtn) el.addEventListener("click", () => showSettingsView());
  });
  backToTopBtn.addEventListener("click", () => showTopView());
  // The toast menu's Settings entry is another way in; keep the views in
  // sync when it opens the panel (wireSettings' own handler unhides it too).
  openSettingsBtn.addEventListener("click", () => showSettingsView());
  // Every demo trigger on the landing page (hero demo buttons, colour
  // cards, feature chips) carries data-demo with the demo kind.
  document.querySelectorAll("[data-demo]").forEach((el) => {
    el.addEventListener("click", () => runWebDemo(el.dataset.demo));
  });
  window.addEventListener("hashchange", applyHash);
  applyHash();
  // First impression: fire the copy toast once shortly after load, so the
  // first screen already shows what the app does — but only when the top
  // view is what is on screen. The visitor may have opened the settings
  // within the delay, so the view is re-checked when the timer fires, not
  // just when it is armed.
  if (location.hash !== "#settings") {
    setTimeout(() => {
      if (!document.body.classList.contains("view-settings")) runWebDemo("copy");
    }, 900);
  }
}

// Public web page (no Tauri): the page is two views — a top view and the
// settings view — switched with initWebViews. Nothing is persisted or polled.
// The settings panel keeps the same window frame as the Tauri window
// (Issue #29): web mode does not restyle it. The settings close button is
// hidden: the way back is the "back to top" entry, not a window close.
async function hydrateWeb() {
  await initLocale();
  state.activeConfig = normalizeConfig({
    ...DEFAULTS,
    custom_images: { copy: "", clear: "" },
  });
  state.pendingConfig = normalizeConfig(cloneConfig(state.activeConfig));
  setFormFromConfig(state.pendingConfig);
  wireSettings();
  initSettingsTabs();
  closeSettingsBtn.hidden = true;
  initWebViews();
}

async function hydrate() {
  if (!tauri) {
    hydrateWeb();
    return;
  }
  await initLocale();

  try {
    const config = await tauri.invoke("load_config");
    state.activeConfig = normalizeConfig(config);
  } catch (error) {
    console.error("Failed to load config", error);
    state.activeConfig = normalizeConfig({
      ...DEFAULTS,
      custom_images: { copy: "", clear: "" },
    });
  }
  state.pendingConfig = normalizeConfig(cloneConfig(state.activeConfig));
  setFormFromConfig(state.pendingConfig);
  configureVisual(previewNode, state.pendingConfig, "copy", previewImage);
  applyIdleState();
  initHoverBehaviour();
  initMenu();
  wireSettings();
  initSettingsTabs();
  startPolling();
}

hydrate();
