/* デモ共通シェル（clip-pop-medroa の demo/ と同一コードで置く前提のファイル）。
 * ARIA タブ切り替えの共通実装。本アプリの設定画面（frontend/app-settings.js）の
 * タブ挙動と一致させる：role=tablist/tab/tabpanel、data-tab-target で対応付け、
 * 非選択パネルには hidden 属性を付け、矢印キー（と Home / End）で移動できる。
 * アプリ固有の前提（項目名・件数）は入れない。 */
(() => {
  "use strict";
  const tabs = [...document.querySelectorAll(".settings-tab[data-tab-target]")];
  function selectTab(tab, { focus = false } = {}) {
    if (!document.getElementById(tab.dataset.tabTarget)) return;
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", selected ? "true" : "false");
      other.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(other.dataset.tabTarget);
      if (panel) panel.hidden = !selected;
    }
    if (focus) tab.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", e => {
      let next = null;
      if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabs.length - 1;
      if (next !== null) { e.preventDefault(); selectTab(tabs[next], { focus: true }); }
    });
  });
  if (tabs.length) selectTab(tabs.find(t => t.getAttribute("aria-selected") === "true") || tabs[0]);
})();
