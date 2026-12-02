// Zoom control (right edge, above the minimap): + / ladder of the named zoom levels / - / home compass. Also keys + - Home H.
import "./minimap.css";
import type { CameraController } from "./camera";
import { LANG, tr } from "./i18n";

const COMPASS = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M12 1.8l2.3 8.4L12 12l-2.3-1.8z" fill="currentColor"/><path d="M12 22.2l-2.3-8.4L12 12l2.3 1.8z" fill="currentColor" opacity=".45"/><path d="M1.8 12l8.4-2.3L12 12l-1.8 2.3zM22.2 12l-8.4 2.3L12 12l1.8-2.3z" fill="currentColor" opacity=".45"/><circle cx="12" cy="12" r="1.5" fill="#15130d"/></svg>`;

const SCROLL = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3.5 6.5l5-2 7 2 5-2v13l-5 2-7-2-5 2z"/><path d="M8.5 4.5v13M15.5 6.5v13" opacity=".6"/><path d="M10.6 10.2l1.4 1.4 2.4-2.6" stroke-width="1.4"/></svg>`;
const STRAT_KEY = "ksciv.strategic";

/** `onStrategic` is called with the Strategic View state at mount (restored from localStorage) and on every toggle. */
export function mountZoomControl(camCtl: CameraController, onStrategic?: (on: boolean) => void): void {
  const levels = camCtl.levels;
  const el = document.createElement("div");
  el.className = "zc";
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", tr("Zoom", "Zmadhimi"));
  const inL = tr("Zoom in", "Afro"), outL = tr("Zoom out", "Largo"), homeL = tr("Whole country", "E gjithë vendi"), stratL = tr("Strategic View", "Pamja strategjike");
  const rungs = levels.map((_, i) => i).reverse().map((i) => {
    const name = LANG === "sq" ? levels[i].sq : levels[i].en;
    return `<button class="zc-rung" data-i="${i}" data-label="${name}" aria-label="${tr("Zoom level", "Niveli")}: ${name}" title="${name}"></button>`;
  }).join("");
  el.innerHTML = `<button class="zc-step zc-in" aria-label="${inL}" title="${inL} (+)">+</button>
    <div class="zc-ladder">${rungs}</div>
    <button class="zc-step zc-out" aria-label="${outL}" title="${outL} (-)">&minus;</button>
    <button class="zc-home" aria-label="${homeL}" title="${homeL} (H)">${COMPASS}</button>
    <button class="zc-strat" aria-label="${stratL}" aria-pressed="false" title="${stratL} (V)">${SCROLL}</button>`;
  document.body.append(el);
  const stratB = el.querySelector<HTMLButtonElement>(".zc-strat")!;
  let strat = false;
  try { strat = localStorage.getItem(STRAT_KEY) === "1"; } catch { /* private mode */ }
  const setStrat = (on: boolean) => {
    strat = on;
    stratB.classList.toggle("on", on);
    stratB.setAttribute("aria-pressed", String(on));
    try { localStorage.setItem(STRAT_KEY, on ? "1" : "0"); } catch { /* ignore */ }
    onStrategic?.(on);
  };
  stratB.addEventListener("click", () => setStrat(!strat));

  const rungEls = Array.from(el.querySelectorAll<HTMLButtonElement>(".zc-rung"));
  const inB = el.querySelector<HTMLButtonElement>(".zc-in")!;
  const outB = el.querySelector<HTMLButtonElement>(".zc-out")!;
  let lit = -1;
  const sync = () => {
    const cur = camCtl.levelIndex(true);
    if (cur !== lit) {
      lit = cur;
      for (const r of rungEls) {
        const on = Number(r.dataset.i) === cur;
        r.classList.toggle("on", on);
        if (on) r.setAttribute("aria-current", "true"); else r.removeAttribute("aria-current");
      }
    }
    // disable +/- at the extremes (compare with the zoom being eased toward)
    const zs = camCtl.levelZooms(), tz = camCtl.targetZoom();
    outB.disabled = tz <= zs[0] * 1.03;
    inB.disabled = tz >= zs[zs.length - 1] / 1.03;
  };

  inB.addEventListener("click", () => camCtl.stepLevel(1));
  outB.addEventListener("click", () => camCtl.stepLevel(-1));
  el.querySelector(".zc-home")!.addEventListener("click", () => camCtl.home());
  for (const r of rungEls) r.addEventListener("click", () => { camCtl.zoomToLevel(Number(r.dataset.i)); sync(); });
  // clicking a rung/button then pressing a key shouldn't leave a focus ring fighting the map
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  el.addEventListener("wheel", (e) => { e.preventDefault(); camCtl.stepLevel(e.deltaY < 0 ? 1 : -1); }, { passive: false });

  window.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") { camCtl.stepLevel(1); sync(); }
    else if (e.key === "-" || e.key === "_") { camCtl.stepLevel(-1); sync(); }
    else if (e.key.toLowerCase() === "v") setStrat(!strat);
    else if (e.key === "Home" || e.key.toLowerCase() === "h") camCtl.home();
  });

  camCtl.onChange(sync);
  sync();
  if (strat) setStrat(true);
}
