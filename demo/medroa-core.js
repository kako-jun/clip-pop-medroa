/* clip-pop-medroa デモ共有コア（kr-core.js と同じ命名規則: アプリ固有の純粋ロジック）。
 * DOM にも Tauri にも触れない純粋な部分だけを置く。
 * 既定値・範囲は本物の frontend/main.js の DEFAULTS と README の設定リファレンスが正本。
 * 色は DESIGN.md の規定: 赤 rgb(255,59,48) = コピー、青 rgb(10,132,255) = クリア。
 * 本物では帯／全画面フラッシュは frontend/overlay.js（Rust 側から呼ばれる）が担当するが、
 * デモには Rust 側が無いため、その色・タイミングの知識もここに集約する。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MedroaCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // frontend/main.js の DEFAULTS と一致させること。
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
    custom_images: { copy: "", clear: "" },
  };

  // [キー, 最小, 最大]（README の設定リファレンス／設定画面スライダーの範囲）
  const RANGES = [
    ["display_time", 1, 60],
    ["preview_chars", 1, 200],
    ["flash_ms", 150, 1500],
    ["edge_band_width", 8, 400],
    ["edge_band_opacity", 0.05, 0.8],
    ["screen_flash_opacity", 0.05, 0.5],
  ];
  const THEMES = ["dark", "light", "custom"];
  const CORNERS = ["bottom_right", "bottom_left", "top_right", "top_left"];
  const SWITCH_KEYS = [
    "toast",
    "edge_band",
    "screen_flash",
    "notify_on_copy",
    "notify_on_clear",
    "show_preview",
  ];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /** 欠けたキー・範囲外の値を既定値と範囲で丸める（frontend/main.js の normalizeConfig 相当）。
   * 意図的な差異: frontend 側はスライダー値を Number() 化するだけでクランプしないが、
   * デモ側は保存済み設定（localStorage）への防御として RANGES でクランプする
   * （スライダー操作では範囲外の値にはならないため、通常この防御は効かない）。 */
  function normalizeConfig(config) {
    const src = config && typeof config === "object" ? config : {};
    const normalized = { ...DEFAULTS, ...src };
    normalized.custom_images = {
      copy: (src.custom_images && src.custom_images.copy) || "",
      clear: (src.custom_images && src.custom_images.clear) || "",
    };
    if (!THEMES.includes(normalized.theme)) normalized.theme = DEFAULTS.theme;
    if (!CORNERS.includes(normalized.corner)) normalized.corner = DEFAULTS.corner;
    for (const key of SWITCH_KEYS) {
      normalized[key] =
        typeof normalized[key] === "boolean" ? normalized[key] : DEFAULTS[key];
    }
    for (const [key, min, max] of RANGES) {
      const n = Number(normalized[key]);
      normalized[key] = clamp(Number.isNaN(n) ? DEFAULTS[key] : n, min, max);
    }
    return normalized;
  }

  /** そのイベント種別を通知するか（「通知するとき」タブのスイッチ）。 */
  function wantsEvent(config, kind) {
    return kind === "copy" ? !!config.notify_on_copy : !!config.notify_on_clear;
  }

  /** 全オフ警告を出すか: 気づかせ方がすべてオフ、または通知するときがすべてオフ。 */
  function isAllOff(config) {
    const noMethod = !config.toast && !config.edge_band && !config.screen_flash;
    const noEvent = !config.notify_on_copy && !config.notify_on_clear;
    return noMethod || noEvent;
  }

  /** frontend/main.js の truncatePreview と同じ: 空白を畳んで先頭 limit 文字＋「…」。 */
  function truncatePreview(text, limit) {
    const flat = String(text).replace(/\s+/g, " ").trim();
    const chars = Array.from(flat);
    return chars.length > limit ? chars.slice(0, limit).join("") + "…" : flat;
  }

  // frontend/overlay.js の COLORS と同じ（"r, g, b" 形式）。
  const FLASH_COLORS = { copy: "255, 59, 48", clear: "10, 132, 255" };

  /** フラッシュ 1 回分のキーフレーム（overlay.js と同じ: 30% 地点がピークの 1 回だけ）。 */
  function flashKeyframes(opacity) {
    return [{ opacity: 0 }, { opacity, offset: 0.3 }, { opacity: 0 }];
  }

  return {
    DEFAULTS,
    RANGES,
    THEMES,
    CORNERS,
    SWITCH_KEYS,
    normalizeConfig,
    wantsEvent,
    isAllOff,
    truncatePreview,
    FLASH_COLORS,
    flashKeyframes,
  };
});
