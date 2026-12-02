// Navigation: keyboard panning, edge scrolling, shareable URL state, copy link, toast, next/previous stepping keys
// and the "Tour of Kosova". Nothing here runs while idle: rAF loops exist only while a key is held / the pointer
// sits in the edge zone, and the URL write is a debounced timeout.
import "./nav.css";
import type { Camera, CameraController } from "./camera";
import type { World } from "./data";
import { LANG, tr } from "./i18n";
import { esc, isMobile, type Drawer } from "./ui";
import type { Wonder, WonderLayer } from "./wonders";

// ---------- toast ----------
let toastEl: HTMLDivElement | null = null;
let toastTimer = 0;
/** Small Civ-style message, bottom centre, hides after 1.6 s. */
export function toast(msg: string): void {
  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.className = "nav-toast";
    toastEl.setAttribute("role", "status");
    document.body.append(toastEl);
  }
  toastEl.textContent = msg;
  void toastEl.offsetWidth; // restart the transition when re-shown
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl?.classList.remove("show"), 1600);
}

// ---------- step bar (city / municipality arrows) ----------
export interface StepInfo { pos: number; total: number; go: (dir: 1 | -1) => void }

export function stepBarHtml(s: StepInfo, what: string): string {
  const p = tr("Previous (, or [)", "E mëparshmja (, ose [)"), n = tr("Next (. or ])", "Tjetra (. ose ])");
  return `<div class="cv-step"><button data-dir="-1" title="${esc(p)}" aria-label="${esc(p)}">◂</button>
    <div class="st-pos"><b>${s.pos} / ${s.total}</b><small>${esc(what)}</small></div>
    <button data-dir="1" title="${esc(n)}" aria-label="${esc(n)}">▸</button></div>`;
}
export function wireStepBar(root: HTMLElement, s: StepInfo): void {
  root.querySelectorAll<HTMLButtonElement>(".cv-step button").forEach((b) =>
    b.addEventListener("click", () => s.go(Number(b.dataset.dir) < 0 ? -1 : 1)));
}

// ---------- URL state ----------
export type Panel = { kind: "city"; muni: number } | { kind: "muni"; muni: number; hex: number } | { kind: "wonder"; qid: string } | null;
interface HashState { x: number; y: number; hexCss: number; lens: string | null; g: string | null; panel: Panel; noView?: boolean }

export interface NavDeps {
  world: World;
  cam: Camera;
  camCtl: CameraController;
  drawer: Drawer;
  canvas: HTMLElement;
  wonders: WonderLayer;
  lensIds: string[];
  currentLens: () => { id: string | null; group: string | null };
  selectLens: (id: string | null, group?: string) => void;
  getPanel: () => Panel;
  setPanel: (p: Panel) => void;      // open or close drawer panels without animating the camera
  openWonder: (w: Wonder) => void;   // open the wonders drawer on a wonder (camera flies)
  selectionHex: () => number;        // -1 when nothing is selected
  panToHex: (hex: number) => void;
  stepPanel: (dir: 1 | -1) => boolean; // next/previous city or municipality; false if no such panel is open
  touch: () => void;                 // user moved the map: stop refitting on resize
  redraw: () => void;
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Nav {
  /** Call after a panel opened / closed / changed so the URL follows (pushes one history entry when a panel opens). */
  panelChanged(): void;
  dirty(): void;
  flush(): void;
  /** Apply the URL hash on startup. True if there was a valid one. */
  restoreInitial(): boolean;
  /** Add the Tour button to the Wonders drawer (call after openWonders). */
  decorateWonders(): void;
  onDrawerClose(): void;
}

export function mountNav(d: NavDeps): Nav {
  const { cam, camCtl, drawer, world } = d;

  // ===== hash =====
  const fmt = (v: number, dp = 0) => String(+v.toFixed(dp));
  function serialize(withPanel = true): string {
    const p = new URLSearchParams();
    const hexCss = camCtl.zoomToHexCss(cam.zoom);
    p.set("v", `${fmt(cam.x)},${fmt(cam.y)},${fmt(hexCss, 1)}`);
    const l = d.currentLens();
    if (l.id) { p.set("lens", l.id); if (l.group) p.set("g", l.group); }
    const pn = withPanel ? d.getPanel() : null;
    if (pn?.kind === "city") p.set("city", String(pn.muni));
    else if (pn?.kind === "muni") { p.set("muni", String(pn.muni)); p.set("hex", String(pn.hex)); }
    else if (pn?.kind === "wonder") p.set("w", pn.qid);
    return "#" + p.toString().replace(/%2C/g, ",");
  }
  function parse(hash: string): HashState | null {
    try {
      const p = new URLSearchParams(hash.replace(/^#/, ""));
      const v = (p.get("v") ?? "").split(",").map(Number);
      const num = (s: string | null) => (s !== null && /^-?\d+$/.test(s) ? Number(s) : NaN);
      const haveView = v.length === 3 && v.every(Number.isFinite) && v[2] > 0 && v[2] < 5000;
      const lensId = p.get("lens");
      const lens = lensId && d.lensIds.includes(lensId) ? lensId : null;
      let panel: Panel = null;
      const city = num(p.get("city")), muni = num(p.get("muni")), hex = num(p.get("hex"));
      const nM = world.munis.length;
      if (city >= 0 && city < nM && world.cities.some((c) => c.muni === city)) panel = { kind: "city", muni: city };
      else if (muni >= 0 && muni < nM && hex >= 0 && hex < world.hex.count) panel = { kind: "muni", muni, hex };
      else {
        const w = p.get("w");
        if (w && d.wonders.all().some((x) => x.qid === w)) panel = { kind: "wonder", qid: w };
      }
      if (!haveView && !lens && !panel) return null;
      const cur = haveView ? { x: v[0], y: v[1], hexCss: v[2] } : { x: cam.x, y: cam.y, hexCss: camCtl.zoomToHexCss(cam.zoom) };
      return { ...cur, lens, g: lens ? p.get("g") : null, panel, noView: !haveView };
    } catch { return null; }
  }

  let restoring = false;
  let timer = 0;
  let hadPanel = false;
  const write = (push = false, withPanel = true) => {
    clearTimeout(timer); timer = 0;
    try {
      const url = location.pathname + location.search + serialize(withPanel);
      if (push) history.pushState(null, "", url); else history.replaceState(history.state, "", url);
    } catch { /* sandboxed iframe / file: URL */ }
  };
  const dirty = () => {
    if (restoring) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => { timer = 0; hadPanel = !!d.getPanel(); write(); }, 400);
  };
  const flush = () => { if (timer) write(); };
  camCtl.onChange(dirty);

  function apply(h: HashState, instant: boolean): void {
    restoring = true;
    try {
      const l = d.currentLens();
      if (h.lens !== l.id || (h.lens && h.g !== null && h.g !== l.group)) d.selectLens(h.lens, h.g ?? undefined);
      d.setPanel(h.panel);
      if (!h.noView) {
        const z = Math.min(cam.maxZoom, Math.max(cam.minZoom, camCtl.hexCssToZoom(h.hexCss)));
        if (instant) { camCtl.cancel(); cam.x = h.x; cam.y = h.y; cam.zoom = z; d.redraw(); }
        else camCtl.flyTo(h.x, h.y, z);
      }
      hadPanel = !!h.panel;
    } finally { restoring = false; }
  }
  window.addEventListener("popstate", () => {
    const h = parse(location.hash);
    if (!h) { restoring = true; try { d.setPanel(null); } finally { restoring = false; } hadPanel = false; return; }
    d.touch();
    apply(h, false);
  });

  const nav: Nav = {
    dirty, flush,
    panelChanged() {
      if (restoring) return;
      const has = !!d.getPanel();
      if (has && !hadPanel) { write(false, false); write(true); } // keep the pre-panel view as its own entry; Back closes the panel
      else write();
      hadPanel = has;
    },
    restoreInitial() {
      const h = parse(location.hash);
      if (!h) return false;
      d.touch();
      apply(h, true);
      return true;
    },
    decorateWonders() { decorate(); },
    onDrawerClose() { if (tourOn) stopTour(); dirty(); },
  };
  // wonder rows are clicked inside the drawer: the debounced write picks the new selection up
  drawer.el.addEventListener("click", () => dirty());

  // ===== keyboard =====
  const held = new Set<string>();
  let shift = false, holdStart = 0, kRaf = 0, kLast = 0;
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const KEY_SPEED = 900, RAMP_MS = 250;
  function stopKeyLoop(): void {
    held.clear();
    if (kRaf) { cancelAnimationFrame(kRaf); kRaf = 0; camCtl.release(); }
  }
  function keyTick(t: number): void {
    kRaf = 0;
    if (!held.size) { camCtl.release(); return; }
    const dt = Math.min(0.05, Math.max(0.001, (t - kLast) / 1000));
    kLast = t;
    let dx = 0, dy = 0;
    for (const k of held) { dx += ARROWS[k][0]; dy += ARROWS[k][1]; }
    const r = reduced() ? 1 : Math.min(1, (t - holdStart) / RAMP_MS);
    const sp = KEY_SPEED * (shift ? 2 : 1) * (r * r * (3 - 2 * r));
    const n = Math.hypot(dx, dy);
    if (n) { camCtl.nudge((dx / n) * sp * dt, (dy / n) * sp * dt); d.touch(); }
    kRaf = requestAnimationFrame(keyTick);
  }
  window.addEventListener("keydown", (e) => {
    shift = e.shiftKey;
    if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const tg = e.target as HTMLElement;
    if (e.key in ARROWS) {
      if (tg.closest?.(".drawer-body, .alm-body")) return; // let panels scroll
      e.preventDefault();
      if (tourOn) stopTour();
      if (!held.has(e.key)) {
        if (!held.size) holdStart = performance.now();
        held.add(e.key);
      }
      if (!kRaf) { kLast = performance.now(); kRaf = requestAnimationFrame(keyTick); }
      return;
    }
    if (e.repeat && e.key !== " ") return;
    if (e.key === " ") {
      if (["BUTTON", "A", "SUMMARY"].includes(tg.tagName)) return;
      const h = d.selectionHex();
      if (h >= 0) { e.preventDefault(); d.panToHex(h); d.touch(); }
    } else if (e.key === "," || e.key === "[") { if (d.stepPanel(-1)) e.preventDefault(); }
    else if (e.key === "." || e.key === "]") { if (d.stepPanel(1)) e.preventDefault(); }
    else if (e.key === "\\") { setEdge(!edgeOn); toast(edgeOn ? tr("Edge scroll: on", "Lëvizja te skajet: aktive") : tr("Edge scroll: off", "Lëvizja te skajet: joaktive")); }
    else if (e.key.toLowerCase() === "c") copyLink();
  });
  window.addEventListener("keyup", (e) => {
    shift = e.shiftKey;
    if (held.delete(e.key) && !held.size) stopKeyLoop();
  });
  window.addEventListener("blur", () => { stopKeyLoop(); stopEdge(); });

  function copyLink(): void {
    flush();
    const url = location.href;
    const ok = () => toast(tr("Link copied", "Lidhja u kopjua"));
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = url; ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
        document.body.append(ta); ta.select();
        const done = document.execCommand("copy");
        ta.remove();
        if (done) ok(); else toast(tr("Copy the link from the address bar", "Kopjo lidhjen nga shiriti i adresës"));
      } catch { toast(tr("Copy the link from the address bar", "Kopjo lidhjen nga shiriti i adresës")); }
    };
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(ok, fallback);
      else fallback();
    } catch { fallback(); }
  }

  // ===== edge scrolling (opt-in) =====
  const EDGE = 12, EDGE_SPEED = 1000;
  let edgeOn = false;
  try { edgeOn = localStorage.getItem("kosovo-civ-edge") === "1"; } catch { /* storage blocked */ }
  function setEdge(on: boolean): void {
    edgeOn = on;
    try { localStorage.setItem("kosovo-civ-edge", on ? "1" : "0"); } catch { /* storage blocked */ }
    if (!on) stopEdge();
  }
  let ePos: { x: number; y: number } | null = null, eRaf = 0, eLast = 0, eStart = 0;
  function edgeVec(): [number, number] {
    if (!ePos) return [0, 0];
    const w = window.innerWidth, h = window.innerHeight;
    const k = (dist: number) => Math.min(1, Math.max(0, (EDGE - dist) / EDGE));
    return [k(w - 1 - ePos.x) - k(ePos.x), k(h - 1 - ePos.y) - k(ePos.y)];
  }
  function stopEdge(): void {
    ePos = null;
    if (eRaf) { cancelAnimationFrame(eRaf); eRaf = 0; camCtl.release(); }
  }
  function edgeTick(t: number): void {
    eRaf = 0;
    const [vx, vy] = edgeVec();
    if (!ePos || (!vx && !vy)) { camCtl.release(); return; }
    const dt = Math.min(0.05, Math.max(0.001, (t - eLast) / 1000));
    eLast = t;
    const r = reduced() ? 1 : Math.min(1, (t - eStart) / 200);
    camCtl.nudge(vx * EDGE_SPEED * r * dt, vy * EDGE_SPEED * r * dt);
    d.touch();
    eRaf = requestAnimationFrame(edgeTick);
  }
  window.addEventListener("pointermove", (e) => {
    if (!edgeOn || e.pointerType !== "mouse" || isMobile()) return;
    const w = window.innerWidth, h = window.innerHeight;
    const inZone = e.buttons === 0 && e.target === d.canvas
      && (e.clientX < EDGE || e.clientY < EDGE || e.clientX >= w - EDGE || e.clientY >= h - EDGE);
    if (!inZone) { if (ePos) stopEdge(); return; }
    ePos = { x: e.clientX, y: e.clientY };
    if (!eRaf) { eStart = eLast = performance.now(); eRaf = requestAnimationFrame(edgeTick); }
  }, { passive: true });
  document.documentElement.addEventListener("mouseleave", stopEdge);
  d.canvas.addEventListener("pointerdown", stopEdge);

  // ===== tour =====
  let tourOn = false, tourIdx = 0, tourTimer = 0;
  let stops: Wonder[] = [];
  let pill: HTMLDivElement | null = null;
  const dwell = () => (reduced() ? 2500 : 4000);
  const wName = (w: Wonder) => (LANG === "sq" ? w.nameSq ?? w.nameEn : w.nameEn);

  function buildStops(): Wonder[] {
    const all = d.wonders.all();
    const nat = all.filter((w) => w.kind === "natural").sort((a, b) => a.rank - b.rank).slice(0, 5);
    const cul = all.filter((w) => w.kind === "cultural").sort((a, b) => a.rank - b.rank).slice(0, 5);
    const out: Wonder[] = [];
    for (let i = 0; i < 5; i++) { if (nat[i]) out.push(nat[i]); if (cul[i]) out.push(cul[i]); }
    return out;
  }
  function showPill(): void {
    if (!pill) {
      pill = document.createElement("div");
      pill.className = "tour-pill";
      pill.setAttribute("role", "status");
      document.body.append(pill);
      pill.addEventListener("pointerdown", (e) => e.stopPropagation());
      pill.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("button")) stopTour(); });
    }
    pill.hidden = false;
    pill.style.setProperty("--tp-dwell", `${dwell()}ms`);
    pill.innerHTML = `<b>${tr("Tour", "Turi")} ${tourIdx + 1}/${stops.length}</b><span class="tp-name">${esc(wName(stops[tourIdx]))}</span>
      <span class="tp-esc">${tr("Esc to stop", "Esc për ta ndalur")}</span><button>${tr("Stop", "Ndalo")}</button><span class="tp-bar"><i></i></span>`;
    const bar = pill.querySelector<HTMLElement>(".tp-bar i")!;
    void bar.offsetWidth;
    bar.classList.add("run");
  }
  function step(): void {
    clearTimeout(tourTimer);
    if (!tourOn) return;
    if (tourIdx >= stops.length) { stopTour(true); return; }
    d.openWonder(stops[tourIdx]);
    showPill();
    tourTimer = window.setTimeout(() => {
      if (!tourOn) return;
      if (drawer.current !== "wonders") { stopTour(); return; }
      tourIdx++;
      step();
    }, dwell());
  }
  const tourKey = (e: KeyboardEvent) => { if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) stopTour(); };
  const tourPointer = () => stopTour();
  const tourDrawerPointer = (e: Event) => { if (!(e.target as HTMLElement).closest(".tour-btn")) stopTour(); };
  function startTour(): void {
    stops = buildStops();
    if (!stops.length) return;
    tourOn = true; tourIdx = 0;
    d.touch();
    window.addEventListener("keydown", tourKey, true);
    d.canvas.addEventListener("pointerdown", tourPointer);
    d.canvas.addEventListener("wheel", tourPointer, { passive: true });
    drawer.el.addEventListener("pointerdown", tourDrawerPointer);
    step();
  }
  function stopTour(done = false): void {
    if (!tourOn) return;
    tourOn = false;
    clearTimeout(tourTimer);
    window.removeEventListener("keydown", tourKey, true);
    d.canvas.removeEventListener("pointerdown", tourPointer);
    d.canvas.removeEventListener("wheel", tourPointer);
    drawer.el.removeEventListener("pointerdown", tourDrawerPointer);
    if (pill) pill.hidden = true;
    drawer.el.querySelector(".tour-btn")?.classList.remove("on");
    syncTourBtn();
    if (done) toast(tr("Tour complete", "Turi përfundoi"));
  }
  function syncTourBtn(): void {
    const b = drawer.el.querySelector<HTMLButtonElement>(".tour-btn");
    if (!b) return;
    b.classList.toggle("on", tourOn);
    b.textContent = tourOn ? `■ ${tr("Stop tour", "Ndalo turin")}` : `▶ ${tr("Tour of Kosova", "Turi i Kosovës")}`;
  }
  function decorate(): void {
    if (drawer.current !== "wonders") return;
    const body = drawer.el.querySelector<HTMLElement>(".drawer-body");
    if (!body || body.querySelector(".tour-btn")) return;
    const b = document.createElement("button");
    b.className = "tour-btn";
    b.addEventListener("click", () => { if (tourOn) stopTour(); else startTour(); });
    body.prepend(b);
    syncTourBtn();
  }

  return nav;
}
