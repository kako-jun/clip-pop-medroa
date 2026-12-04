/* clip-pop-medroa ブラウザ版デモ固有の結線。
 * 設定フォームの結線は本物の frontend/main.js（wireSettings / setFormFromConfig /
 * updateAllOffNote / configureVisual 相当）を踏襲するが、保存先は Tauri の
 * config.yaml ではなく localStorage、発火源はクリップボード監視ではなく
 * 「コピーを試す／空にするを試す」ボタン（疑似イベント）。
 * 純粋な判断（既定値・正規化・全オフ判定・プレビュー切り詰め・フラッシュ色）は
 * MedroaCore（medroa-core.js）に任せる。タブ切り替えは共通シェル（shell.js）が担当し、
 * ここでは実アプリと同じ「同一セッション内では最後のタブを保持」だけを足す。 */
(() => {
  "use strict";
  const { normalizeConfig, wantsEvent, isAllOff, truncatePreview, FLASH_COLORS, flashKeyframes } =
    MedroaCore;
  const CONFIG_KEY = "clip-pop-medroa-demo.config"; // デモ用（本物は config.yaml）
  const TAB_KEY = "clip-pop-medroa-demo.tab"; // セッション内タブ保持用（sessionStorage）
  const SAMPLE_TEXT =
    "これはデモ用のサンプル文字列です。コピーした文字列を表示する設定にすると、先頭だけがトーストに出ます。";
  const MESSAGES = { copy: "コピーしました！", clear: "消去しました。" };
  const $ = (id) => document.getElementById(id);

  // localStorage / sessionStorage が使えない環境でもデモ自体は止めない。
  function safeGet(storage, key) {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }
  function safeSet(storage, key, value) {
    try {
      storage.setItem(key, value);
    } catch {
      /* 保存できないだけ */
    }
  }

  let saved = null;
  try {
    saved = JSON.parse(safeGet(localStorage, CONFIG_KEY) || "null");
  } catch {
    saved = null;
  }
  let config = normalizeConfig(saved || undefined);
  // カスタム画像の実データ（デモではブラウザ内だけに保持し、パスは保存しない）
  const imageData = { copy: "", clear: "" };
  const imageName = { copy: "", clear: "" };

  const SWITCHES = {
    toast: $("toast"),
    edge_band: $("edge-band"),
    screen_flash: $("screen-flash"),
    notify_on_copy: $("notify-copy"),
    notify_on_clear: $("notify-clear"),
    show_preview: $("show-preview"),
  };
  // [config key, input id, value label id]（frontend/main.js と同じ組）
  const SLIDERS = [
    ["preview_chars", "preview-chars", "preview-chars-value"],
    ["flash_ms", "flash-ms", "flash-ms-value"],
    ["edge_band_width", "band-width", "band-width-value"],
  ];
  const PERCENT_SLIDERS = [
    ["edge_band_opacity", "band-opacity", "band-opacity-value"],
    ["screen_flash_opacity", "screen-opacity", "screen-opacity-value"],
  ];

  function updateCorner(element, corner) {
    element.classList.remove(
      "corner-bottom-right",
      "corner-bottom-left",
      "corner-top-right",
      "corner-top-left"
    );
    element.classList.add(`corner-${corner.replace("_", "-")}`);
  }

  // frontend/main.js の configureVisual 相当（kind のトースト見た目を config に合わせる）。
  // カスタム画像が無い custom テーマでは何も出さない（本物と同じく false を返す）。
  function configureToast(node, kind, nodes) {
    node.classList.remove("dark", "light", "custom");
    node.classList.add(config.theme);
    node.classList.remove("copy", "clear");
    updateCorner(node, config.corner);
    if (config.theme === "custom" && !imageData[kind]) {
      nodes.icon.classList.add("hidden");
      nodes.message.classList.add("hidden");
      nodes.image.classList.add("hidden");
      return false;
    }
    if (kind === "copy" || kind === "clear") {
      node.classList.add(kind);
    }
    if (config.theme === "custom") {
      const data = imageData[kind];
      nodes.image.src = data;
      nodes.image.classList.remove("hidden");
      nodes.icon.classList.add("hidden");
      nodes.message.classList.add("hidden");
      return true;
    }
    nodes.image.classList.add("hidden");
    nodes.icon.classList.remove("hidden");
    nodes.message.classList.remove("hidden");
    // 未知の kind は frontend の setIconKind と同じく "copy" にフォールバックする
    const safeKind = kind === "copy" || kind === "clear" ? kind : "copy";
    nodes.icon.setAttribute("data-icon", safeKind);
    nodes.message.textContent = MESSAGES[safeKind];
    return true;
  }

  // ---------- 静的プレビュー（本物と同じく常時表示・kind は copy 固定） ----------
  const previewNode = $("preview");
  const previewNodes = {
    icon: previewNode.querySelector(".icon"),
    message: previewNode.querySelector(".message"),
    image: previewNode.querySelector(".custom-image"),
  };
  function updatePreview() {
    previewNode.style.display = configureToast(previewNode, "copy", previewNodes)
      ? ""
      : "none";
  }

  // ---------- 全オフ警告・プレビュー文字数スライダーの有効化 ----------
  function updateNotes() {
    $("all-off-note").classList.toggle("hidden", !isAllOff(config));
    $("preview-chars").disabled = !config.show_preview;
  }

  // ---------- 保存（本物と同じ 400ms デバウンス。即反映が先、保存が後） ----------
  let saveTimer = null;
  function persist() {
    updateNotes();
    updatePreview();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      // 画像は保存しない（本物のパス保存に当たるものはデモには無いため、
      // custom_images は保存対象から外す）
      safeSet(
        localStorage,
        CONFIG_KEY,
        JSON.stringify({ ...config, custom_images: { copy: "", clear: "" } })
      );
    }, 400);
  }

  // ---------- フォームへ反映（frontend/main.js の setFormFromConfig 相当） ----------
  function setFormFromConfig() {
    for (const input of document.querySelectorAll("input[name='theme']")) {
      input.checked = input.value === config.theme;
    }
    $("corner-select").value = config.corner;
    $("display-seconds").value = config.display_time;
    $("seconds-preview").textContent = config.display_time;
    for (const [key, input] of Object.entries(SWITCHES)) input.checked = config[key];
    for (const [key, inputId, labelId] of SLIDERS) {
      $(inputId).value = config[key];
      $(labelId).textContent = config[key];
    }
    for (const [key, inputId, labelId] of PERCENT_SLIDERS) {
      const percent = Math.round(config[key] * 100);
      $(inputId).value = percent;
      $(labelId).textContent = percent;
    }
    updateNotes();
    updatePreview();
  }

  // ---------- フォームの結線（frontend/main.js の wireSettings 相当） ----------
  for (const [key, input] of Object.entries(SWITCHES)) {
    input.addEventListener("change", () => {
      config[key] = input.checked;
      persist();
    });
  }
  for (const [key, inputId, labelId] of [...SLIDERS]) {
    const input = $(inputId);
    input.addEventListener("input", () => {
      config[key] = Number(input.value);
      $(labelId).textContent = input.value;
      persist();
    });
  }
  for (const [key, inputId, labelId] of PERCENT_SLIDERS) {
    const input = $(inputId);
    input.addEventListener("input", () => {
      config[key] = Number(input.value) / 100;
      $(labelId).textContent = input.value;
      persist();
    });
  }
  $("theme-choices").addEventListener("change", (event) => {
    if (event.target?.value) {
      config.theme = event.target.value;
      persist();
    }
  });
  $("display-seconds").addEventListener("input", (event) => {
    config.display_time = Number(event.target.value);
    $("seconds-preview").textContent = event.target.value;
    persist();
  });
  $("corner-select").addEventListener("change", (event) => {
    config.corner = event.target.value;
    persist();
  });

  // カスタム画像: 本物は OS のファイル選択ダイアログ。デモではブラウザの
  // ファイル選択で読み込み、このページの中だけで使う（パスは保存しない）。
  let pickKind = "copy";
  const pickFile = $("pick-file");
  function pickImage(kind) {
    pickKind = kind;
    pickFile.click();
  }
  $("pick-copy").addEventListener("click", () => pickImage("copy"));
  $("pick-clear").addEventListener("click", () => pickImage("clear"));
  pickFile.addEventListener("change", () => {
    const file = pickFile.files && pickFile.files[0];
    pickFile.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      imageData[pickKind] = String(reader.result || "");
      imageName[pickKind] = file.name;
      $("copy-path").textContent = imageName.copy;
      $("clear-path").textContent = imageName.clear;
      persist();
    });
    reader.readAsDataURL(file);
  });

  // ---------- 試し打ち（疑似クリップボードイベント） ----------
  const stageToast = $("demo-toast");
  const stageNodes = {
    icon: $("demo-toast-icon"),
    message: $("demo-toast-message"),
    image: $("demo-toast-image"),
  };
  const bandEl = $("demo-band");
  const screenEl = $("demo-screen-flash");
  let toastTimer = null;
  let toastHover = false;

  function scheduleToastHide() {
    if (toastTimer) clearTimeout(toastTimer);
    if (toastHover) return;
    toastTimer = setTimeout(() => {
      stageToast.classList.remove("visible");
      setTimeout(() => stageToast.classList.add("hidden"), 420);
    }, config.display_time * 1000);
  }
  // 本物と同じく、ホバー中は消えず、離れると消えるタイマーが再開する
  stageToast.addEventListener("mouseenter", () => {
    toastHover = true;
    if (toastTimer) clearTimeout(toastTimer);
  });
  stageToast.addEventListener("mouseleave", () => {
    toastHover = false;
    if (stageToast.classList.contains("visible")) scheduleToastHide();
  });

  // 要素ごとに進行中のフラッシュを覚え、再発火時は前のものを打ち切る
  // （frontend/overlay.js の current.cancel() と同じ。再発火でアニメーションが重ならない）。
  // 終了した Animation を onfinish で掃除しないのは意図的: frontend/overlay.js も
  // current を消さないので、それと揃えている（掃除すると frontend と挙動がずれる）。
  // Map のキーは band / screen の固定2要素だけなので、増え続けることもない。
  const flashAnimations = new Map();
  function flash(el, opacity) {
    // frontend/overlay.js と同じ: 30% 地点がピークの 1 回だけ（連続点滅はしない）
    const current = flashAnimations.get(el);
    if (current) current.cancel();
    flashAnimations.set(
      el,
      el.animate(flashKeyframes(opacity), {
        duration: config.flash_ms,
        easing: "ease-in-out",
        fill: "none",
      })
    );
  }

  function fire(kind) {
    if (!wantsEvent(config, kind)) return; // 「通知するとき」がオフなら何も出ない
    const rgb = FLASH_COLORS[kind];
    if (config.edge_band) {
      bandEl.style.background = `rgb(${rgb})`;
      bandEl.style.width = `${config.edge_band_width}px`;
      flash(bandEl, config.edge_band_opacity);
    }
    if (config.screen_flash) {
      screenEl.style.background = `rgb(${rgb})`;
      flash(screenEl, config.screen_flash_opacity);
    }
    if (config.toast) {
      if (!configureToast(stageToast, kind, stageNodes)) return;
      const showText = kind === "copy" && config.show_preview;
      const previewEl = $("demo-toast-preview");
      previewEl.textContent = showText
        ? truncatePreview(SAMPLE_TEXT, config.preview_chars)
        : "";
      previewEl.classList.toggle("hidden", !showText);
      stageToast.classList.remove("hidden");
      // 表示アニメーション（360ms のフェード＋スライド）を毎回やり直す
      stageToast.classList.remove("visible");
      void stageToast.offsetWidth;
      stageToast.classList.add("visible");
      scheduleToastHide();
    }
  }
  $("try-copy").addEventListener("click", () => fire("copy"));
  $("try-clear").addEventListener("click", () => fire("clear"));

  // ---------- タブ保持（同一セッション内。本物の DESIGN.md の規則） ----------
  // 切り替え自体は shell.js が担当する。ここでは選択結果を sessionStorage に
  // 残し、開き直したときに shell.js の初期選択の後で復元するだけ。
  const tabs = [...document.querySelectorAll(".settings-tab[data-tab-target]")];
  for (const tab of tabs) {
    const record = () => safeSet(sessionStorage, TAB_KEY, tab.id);
    tab.addEventListener("click", record);
    tab.addEventListener("keydown", (event) => {
      if (["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) {
        // shell.js のハンドラが先に選択を移すので、記録はフォーカス先から取る
        requestAnimationFrame(() => {
          const current = document.querySelector(
            '.settings-tab[aria-selected="true"]'
          );
          if (current) safeSet(sessionStorage, TAB_KEY, current.id);
        });
      }
    });
  }
  const savedTab = tabs.find((t) => t.id === safeGet(sessionStorage, TAB_KEY));
  if (savedTab && savedTab.getAttribute("aria-selected") !== "true") savedTab.click();

  setFormFromConfig();
})();
