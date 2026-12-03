// Flash overlay page. The Rust side resizes/positions the window and calls
// window.__flash(kind, opacity, durationMs) via eval for every flash.
// Colours: copy = red, clear = blue (see DESIGN.md).
const COLORS = {
  copy: "255, 59, 48",
  clear: "10, 132, 255",
};

const flashEl = document.getElementById("flash");
let current = null;

window.__flash = (kind, opacity, durationMs) => {
  const rgb = COLORS[kind] || COLORS.copy;
  flashEl.style.background = `rgb(${rgb})`;
  if (current) current.cancel();
  // Single smooth fade-in then fade-out (no repeated blinking).
  current = flashEl.animate([{ opacity: 0 }, { opacity, offset: 0.3 }, { opacity: 0 }], {
    duration: durationMs,
    easing: "ease-in-out",
    fill: "none",
  });
};
