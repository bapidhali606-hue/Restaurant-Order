/* Premium Zoom controls: scales the whole page by changing the root font size (all layout uses rem), so fixed elements and scrolling keep working. */
(() => {
  const KEY = "rd_zoom", MIN = 0.7, MAX = 1.8, STEP = 0.1;
  let z = 1;
  try { z = parseFloat(localStorage.getItem(KEY)) || 1; } catch (e) {}
  const apply = () => {
    z = Math.min(MAX, Math.max(MIN, Math.round(z * 100) / 100));
    document.documentElement.style.fontSize = (16 * z) + "px";
    const l = document.getElementById("zoomLbl"); if (l) l.textContent = Math.round(z * 100) + "%";
    const i = document.getElementById("zIn"), o = document.getElementById("zOut");
    if (i) i.disabled = z >= MAX; if (o) o.disabled = z <= MIN;
    try { localStorage.setItem(KEY, String(z)); } catch (e) {}
  };
  document.documentElement.style.fontSize = (16 * z) + "px";
  window.addEventListener("DOMContentLoaded", () => {
    document.getElementById("zIn").onclick = () => { z += STEP; apply(); };
    document.getElementById("zOut").onclick = () => { z -= STEP; apply(); };
    document.getElementById("zReset").onclick = () => { z = 1; apply(); };
    apply();
  });
})();
