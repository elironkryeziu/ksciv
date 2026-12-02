// Civ-style minimap (bottom right): terrain cache rendered once, lens recolour on demand, viewport rectangle, click/drag to pan.
import "./minimap.css";
import type { CameraController } from "./camera";
import type { World } from "./data";
import { tr } from "./i18n";
import { isMobile } from "./ui";

const BASE: [number, number, number][] = [[.47, .62, .27], [.74, .69, .38], [.36, .49, .36], [.60, .57, .52], [.18, .44, .70]];
const mixc = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

const MAP_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></svg>`;
const MIN_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 17l6-6 6 6"/></svg>`;

const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export interface Minimap { setLens(colors: Float32Array | null): void }

export function mountMinimap(world: World, camCtl: CameraController, b: { minx: number; miny: number; maxx: number; maxy: number }): Minimap {
  const cam = camCtl.cam;
  const root = document.documentElement;
  const el = document.createElement("div");
  el.className = "mm";
  const label = tr("Minimap", "Harta e vogël");
  el.innerHTML = `<div class="mm-view" role="img" aria-label="${label}"><canvas></canvas><canvas></canvas></div>
    <button class="mm-toggle" aria-label="${tr("Toggle minimap", "Shfaq/fshih hartën e vogël")}" title="${tr("Minimap", "Harta e vogël")} (M)"></button>`;
  document.body.append(el);
  const view = el.querySelector<HTMLElement>(".mm-view")!;
  const [base, top] = Array.from(view.querySelectorAll("canvas")) as HTMLCanvasElement[];
  const toggle = el.querySelector<HTMLButtonElement>(".mm-toggle")!;

  // Map frame: the country box plus one hex of margin, scaled into the panel
  const hw = world.hex.hexWidth, size = world.size;
  const wx0 = b.minx - hw, wx1 = b.maxx + hw, wy0 = b.miny - size * 1.2, wy1 = b.maxy + size * 1.2;
  const aspect = (wx1 - wx0) / (wy1 - wy0);
  let W = 0, H = 0, S = 1, dpr = 1;
  const px = (x: number) => (x - wx0) * S;
  const py = (y: number) => (wy1 - y) * S;

  let lens: Float32Array | null = null;

  const key = () => (isMobile() ? "ksciv.minimap.m" : "ksciv.minimap");
  let collapsed = (store.get(key()) ?? (isMobile() ? "0" : "1")) === "0";
  const syncToggle = () => {
    el.classList.toggle("collapsed", collapsed);
    toggle.innerHTML = collapsed ? MAP_SVG : MIN_SVG;
    toggle.setAttribute("aria-expanded", String(!collapsed));
  };

  const hexPath = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    const rx = r * 0.8660254;
    ctx.moveTo(x, y - r); ctx.lineTo(x + rx, y - r / 2); ctx.lineTo(x + rx, y + r / 2);
    ctx.lineTo(x, y + r); ctx.lineTo(x - rx, y + r / 2); ctx.lineTo(x - rx, y - r / 2); ctx.closePath();
  };

  const terrain = (i: number): number[] => {
    const h = world.hex;
    let c: number[] = BASE[h.base[i]] ?? BASE[0];
    if (h.forest[i]) c = mixc(c, [.17, .36, .17], .55);
    if (h.relief[i] >= 2) c = mixc(c, [.53, .48, .42], .7).map((v) => (h.elev[i] > 1900 ? Math.min(1, v + .28) : v));
    else if (h.relief[i] === 1) c = c.map((v) => v * .9);
    return c;
  };
  const css = (c: number[]) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

  const paintBase = () => {
    const ctx = base.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const r = size * S * 1.08; // slight overlap hides seams
    // bucket by colour so we issue few fills
    const buckets = new Map<string, number[]>();
    for (let i = 0; i < world.hex.count; i++) {
      let c = terrain(i);
      if (lens) {
        const f = lens[4 * i + 3];
        if (f === 2) c = [.27, .27, .29];
        else if (f !== 0) c = [lens[4 * i], lens[4 * i + 1], lens[4 * i + 2]];
        else c = c.map((v) => v * .45);
      }
      const k = css(c);
      let a = buckets.get(k);
      if (!a) buckets.set(k, (a = []));
      a.push(i);
    }
    for (const [k, idx] of buckets) {
      ctx.fillStyle = k;
      ctx.beginPath();
      for (const i of idx) hexPath(ctx, px(world.cx[i]), py(world.cy[i]), r);
      ctx.fill();
    }
    const line = (pl: number[]) => { for (let j = 0; j + 1 < pl.length; j += 2) (j ? ctx.lineTo : ctx.moveTo).call(ctx, px(pl[j]), py(pl[j + 1])); };
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const m of world.borders.munis) for (const pl of m as unknown as number[][]) line(pl);
    ctx.strokeStyle = "rgba(10,14,18,.28)"; ctx.lineWidth = 0.5; ctx.stroke();
    ctx.beginPath();
    for (const pl of world.borders.country) line(pl);
    ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = "#e9c45c"; ctx.lineWidth = 1.3; ctx.stroke();
    // cities
    for (const c of world.cities) {
      const x = px(world.cx[c.hex]), y = py(world.cy[c.hex]);
      const rr = c.pop > 150000 ? 3.4 : c.pop > 40000 ? 2.6 : 1.9;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, 7);
      ctx.fillStyle = "#fff3cf"; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "#241b0a"; ctx.stroke();
    }
  };

  const paintView = () => {
    const ctx = top.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const [ax, ay] = cam.toWorld(0, 0), [bx, by] = cam.toWorld(cam.width, cam.height);
    let x0 = px(Math.min(ax, bx)), x1 = px(Math.max(ax, bx)), y0 = py(Math.max(ay, by)), y1 = py(Math.min(ay, by));
    if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) return; // viewport entirely off the map
    x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
    ctx.fillStyle = "rgba(233,196,92,.14)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 3; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = "#f3d98a"; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  };

  const layout = () => {
    const maxW = isMobile() ? 150 : 200, maxH = isMobile() ? 150 : 200;
    W = Math.round(Math.min(maxW, maxH * aspect)); H = Math.round(W / aspect);
    if (H > maxH) { H = maxH; W = Math.round(H * aspect); }
    S = W / (wx1 - wx0);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.style.width = `${W}px`; view.style.height = `${H}px`;
    for (const c of [base, top]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    syncDock();
    if (!collapsed) { paintBase(); paintView(); }
  };

  /** Publish the dock's position/size as CSS vars (the zoom control stacks above it) and clear the drawer / legend. */
  let lastDock = "";
  const syncDock = () => {
    const mobile = isMobile();
    let right = 12, bottom = mobile ? 0 : 14;
    const drawer = document.querySelector<HTMLElement>(".drawer:not([hidden])");
    if (!mobile && drawer) right = Math.round(window.innerWidth - drawer.getBoundingClientRect().left + 12);
    if (mobile) {
      right = 8;
      let lift = 8;
      const lg = document.querySelector<HTMLElement>(".legend:not([hidden])");
      if (lg && !drawer) lift = Math.max(lift, Math.round(lg.offsetHeight + 16));
      const qc = document.querySelector<HTMLElement>(".qcard:not([hidden])"); // quick-card strip docked above the nav
      if (qc && !drawer) lift = Math.max(lift, Math.round(qc.offsetHeight + 16));
      bottom = lift;
    }
    root.classList.toggle("mm-hide", mobile && !!drawer); // bottom sheet open on a phone: get out of the way
    const h = collapsed ? 36 : Math.round(H + 10);
    const s = `${right}|${bottom}|${h}|${mobile}`;
    if (s === lastDock) return;
    lastDock = s;
    root.style.setProperty("--mm-right", `${right}px`);
    root.style.setProperty("--mm-bottom", mobile ? `calc(var(--bottom-h) + ${bottom}px)` : `${bottom}px`);
    root.style.setProperty("--mm-h", `${h}px`);
  };
  let dockRaf = 0;
  const scheduleDock = () => { if (!dockRaf) dockRaf = requestAnimationFrame(() => { dockRaf = 0; syncDock(); }); };
  new MutationObserver((recs) => {
    if (recs.some((r) => (r.target as HTMLElement).matches?.(".drawer, .legend, .qcard"))) scheduleDock();
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });

  const setCollapsed = (v: boolean) => {
    collapsed = v;
    store.set(key(), v ? "0" : "1");
    syncToggle();
    if (!v) { layout(); } else syncDock();
  };
  toggle.addEventListener("click", () => setCollapsed(!collapsed));
  window.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
    if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) setCollapsed(!collapsed);
  });

  // ---- interaction ----
  const toWorld = (e: PointerEvent): [number, number] => {
    const r = view.getBoundingClientRect();
    const x = Math.min(W, Math.max(0, e.clientX - r.left)), y = Math.min(H, Math.max(0, e.clientY - r.top));
    return [wx0 + x / S, wy1 - y / S];
  };
  let dragging = false;
  view.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    view.setPointerCapture(e.pointerId);
    e.preventDefault();
    camCtl.panTo(...toWorld(e));
  });
  view.addEventListener("pointermove", (e) => { if (dragging) camCtl.panTo(...toWorld(e)); });
  const end = () => { dragging = false; };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointercancel", end);
  view.addEventListener("wheel", (e) => {
    e.preventDefault();
    const notch = e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (notch) camCtl.stepLevel(e.deltaY < 0 ? 1 : -1);
    else camCtl.zoomBy(Math.exp(-Math.max(-0.45, Math.min(0.45, e.deltaY * 0.0015))));
  }, { passive: false });

  syncToggle();
  layout();
  window.addEventListener("resize", () => { layout(); });
  camCtl.onChange(() => { if (!collapsed) paintView(); });

  return {
    setLens(colors) {
      lens = colors;
      if (!collapsed) paintBase();
    },
  };
}
