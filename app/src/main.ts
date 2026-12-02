import "./style.css";
import { Camera, CameraController } from "./camera";
import { fmtEur, fmtPop, getJSON, hexAt, loadWorld, type World } from "./data";
import { HexRenderer } from "./hexgl";
import { Overlay } from "./overlay";
import { fmtValue, localizeLenses, type Lens } from "./lenses";
import { LANG, nf, setLang, t, tr } from "./i18n";
import { esc, isMobile } from "./ui";
import { sectionName } from "./data";
import { mountLensUI } from "./lensui";
import { Drawer, topbarButton } from "./ui";
import { openWonders, WonderLayer } from "./wonders";
import { openCityView, type CityViewData } from "./cityview";
import { openAdvisors, type Advisor } from "./advisors";
import { buildColumns, openExplorer } from "./explorer";
import { type SourcesFile } from "./help";
import { Almanac } from "./almanac";
import { mountNationBar } from "./nationbar";
import { setIconLoadHandler } from "./icons";
import { openMuniView } from "./munview";
import { mountMinimap } from "./minimap";
import { mountZoomControl } from "./zoomctl";
import { mountQuickCard } from "./quickcard";
import { mountNav, type Nav, type Panel, type StepInfo } from "./nav";

const BASE_LABEL = ["Grassland", "Plains (cropland)", "Marsh", "Rocky", "Lake"].map((s) => t(s));
const RELIEF_LABEL = ["", "Hills", "Mountains"].map((s) => (s ? t(s) : s));

async function main(): Promise<void> {
  const glCanvas = document.querySelector<HTMLCanvasElement>("#map")!;
  const ovCanvas = document.querySelector<HTMLCanvasElement>("#overlay")!;
  const tip = document.querySelector<HTMLDivElement>("#tip")!;
  const status = document.querySelector<HTMLDivElement>("#status")!;

  // every file is requested at once; nothing waits for another download
  let world: World, lensFile: Lens[], wonderFile: ConstructorParameters<typeof WonderLayer>[1];
  let advisors: Advisor[], cityData: CityViewData, sources: SourcesFile;
  try {
    [world, lensFile, wonderFile, advisors, cityData, sources] = await Promise.all([
      loadWorld(),
      getJSON<Lens[]>("lenses.json"),
      getJSON<ConstructorParameters<typeof WonderLayer>[1]>("wonders.json"),
      getJSON<Advisor[]>("advisors.json"),
      getJSON<CityViewData>("cityview.json"),
      getJSON<SourcesFile>("sources.json"),
    ]);
  } catch (e) {
    status.textContent = t('Could not load map data ({e}). Run "make data" first.', { e: (e as Error).message });
    return;
  }

  const cam = new Camera();
  let hexR: HexRenderer;
  try {
    hexR = new HexRenderer(glCanvas, world, () => redraw());
  } catch (e) {
    status.textContent = (e as Error).message;
    return;
  }
  status.remove();
  const overlay = new Overlay(ovCanvas, world);
  const lenses = localizeLenses(lensFile);
  let nav: Nav | null = null; // mounted once everything it drives exists
  let minimap: { setLens(c: Float32Array | null): void } | null = null; // mounted after the camera exists
  const { state: lensState, select: selectLens, custom: customLens } = mountLensUI(world, lenses, (colors, st) => {
    hexR.setLens(colors);
    minimap?.setLens(colors);
    overlay.muniLens = st.lens?.level === "muni";
    nav?.dirty();
    redraw();
  });
  let dpr = 1;
  let glDpr = 1;
  let glDprHigh = 1;
  // Dynamic resolution: while the map moves, the (GPU-heavy) terrain renders at 1x; 200 ms after it
  // stops, it re-renders at full sharpness. Text and icons are on the overlay and stay crisp.
  const GL_DPR_MOVING = 0.85;
  let movingUntil = 0;
  const sizeGL = () => {
    glCanvas.width = Math.round(cam.width * glDpr);
    glCanvas.height = Math.round(cam.height * glDpr);
  };
  const moving = () => {
    movingUntil = performance.now() + 200;
    if (glDpr !== Math.min(GL_DPR_MOVING, glDprHigh)) { glDpr = Math.min(GL_DPR_MOVING, glDprHigh); sizeGL(); }
    redraw();
  };
  let hover = -1;
  // Rendering is on demand: redraw() schedules one frame; nothing runs while the map is idle.
  let framePending = false;
  const redraw = () => {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(frame);
  };

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cam.width = window.innerWidth;
    cam.height = window.innerHeight;
    // The procedural terrain renders at up to 1.5x (it is soft anyway); the overlay with text and
    // borders stays at the full device pixel ratio so labels are crisp. Halves fragment work on 2x screens.
    glDprHigh = Math.min(dpr, 1.5);
    glDpr = glDprHigh;
    sizeGL();
    ovCanvas.width = Math.round(cam.width * dpr);
    ovCanvas.height = Math.round(cam.height * dpr);
    redraw();
  };
  resize();
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (let i = 0; i < world.hex.count; i++) {
    minx = Math.min(minx, world.cx[i]); maxx = Math.max(maxx, world.cx[i]);
    miny = Math.min(miny, world.cy[i]); maxy = Math.max(maxy, world.cy[i]);
  }
  // Space taken by the top bar / bottom nav / lens panel, from the CSS variables set per breakpoint.
  const insets = () => {
    const cs = getComputedStyle(document.documentElement);
    const px = (v: string) => parseFloat(cs.getPropertyValue(v)) || 0;
    return { top: px("--top-h"), bottom: px("--bottom-h"), left: isMobile() ? 0 : 64 };
  };
  const fitArgs = () => {
    const ins = insets();
    return [minx, miny, maxx, maxy, isMobile() ? 12 : 30, ins.top, ins.left, ins.bottom] as const;
  };
  const fitAll = () => cam.fit(...fitArgs());
  fitAll();
  /** Camera animation: smooth/stepped zoom, flights, inertia, soft bounds. Other modules (zoom ladder, minimap) use this. */
  const camCtl = new CameraController(cam, {
    hexWidth: world.hex.hexWidth,
    bounds: { minx, miny, maxx, maxy },
    homeView: () => cam.fitView(...fitArgs()),
    moving,
  });
  // The map moves under a stationary mouse: drop the stale tooltip/hover, and redo the hit-test once it settles.
  camCtl.onMotion = () => clearHover();
  camCtl.onSettle = () => { if (lastPtr && pointers.size === 0) updateHover(lastPtr.x, lastPtr.y); };
  let touched = false; // refit on rotation until the user has moved the map themselves
  window.addEventListener("resize", () => { resize(); if (!touched) fitAll(); });

  // ---- drawer, wonders, camera animation ----
  const drawer = new Drawer();
  const wonders = new WonderLayer(world, wonderFile);
  overlay.wonders = wonders;
  setIconLoadHandler(redraw);
  /** Camera centre that puts `hex` clear of the drawer. */
  const viewFor = (hex: number, zoom: number) => {
    // keep the target left of the drawer (420 px wide); on phones, above the bottom sheet (~55% of the height)
    let to = { x: world.cx[hex] + 210 / zoom, y: world.cy[hex] };
    if (isMobile()) {
      const ins = insets();
      const sy = (ins.top + cam.height * 0.5 - ins.bottom) / 2; // middle of the strip between top bar and sheet (50dvh)
      to = { x: world.cx[hex], y: world.cy[hex] + (sy - cam.height / 2) / zoom };
    }
    return to;
  };
  const flyTo = (hex: number, zoom = 0.05) => {
    const to = viewFor(hex, zoom);
    camCtl.flyTo(to.x, to.y, zoom);
  };
  const openWondersUI = (won?: Parameters<typeof openWonders>[5]) => {
    openWonders(drawer, world, wonders, flyTo, redraw, won);
    nav?.decorateWonders();
    nav?.panelChanged();
  };
  const showWonders = () => drawer.current === "wonders" ? drawer.close() : openWondersUI();
  {
    // closing a panel (X, Esc, toggle key) updates the URL and ends a running tour
    const close = drawer.close.bind(drawer);
    drawer.close = () => { close(); nav?.onDrawerClose(); nav?.panelChanged(); };
  }
  topbarButton("wonders", t("Wonders"), "W", showWonders);
  const showAdvisors = () => drawer.current === "advisors" ? drawer.close()
    : openAdvisors(drawer, advisors, (lens, hex) => {
      if (lens) selectLens(lens);
      if (hex !== null) flyTo(hex, 0.03);
    });
  topbarButton("advisors", t("Advisors"), "A", showAdvisors);
  overlay.cities.yields = cityData.munis.map((y) => ({ food: y.food.value, production: y.production.value,
    gold: y.gold.value, science: y.science.value, culture: y.culture.value }));
  // Panels: open first (Drawer.open runs the previous panel's onClose), then set the map state.
  const cityHex = (muni: number) => world.cities.find((c) => c.muni === muni)?.hex ?? -1;
  // next / previous by population rank (wraps); the position shows as "3 / 38"
  const byPop = (ids: number[]) => ids.sort((a, b) => world.munis[b].pop - world.munis[a].pop);
  const cityOrder = byPop(world.cities.map((c) => c.muni));
  const muniOrder = byPop(world.munis.map((_, i) => i));
  const stepInfo = (order: number[], m: number, go: (m: number) => void): StepInfo => {
    const i = Math.max(0, order.indexOf(m));
    return { pos: i + 1, total: order.length, go: (dir) => go(order[(i + dir + order.length) % order.length]) };
  };
  let curCity = -1;
  let curMuni = { m: -1, hex: -1 };
  const stepMuni = (m: number) => {
    const hx = cityHex(m);
    showMuni(m, hx);
    if (hx >= 0) flyTo(hx, Math.max(cam.zoom, 0.03));
  };
  const showMuni = (muni: number, hex: number) => {
    openMuniView(drawer, world, cityData, lenses, muni, hex, { openCity: (m) => showCity(m), step: stepInfo(muniOrder, muni, stepMuni) });
    curMuni = { m: muni, hex };
    overlay.cities.selectedMuni = -1;
    overlay.highlightMuni = muni;
    overlay.selectedHex = hex;
    drawer.onClose = () => { overlay.highlightMuni = -1; overlay.selectedHex = -1; redraw(); };
    redraw();
    nav?.panelChanged();
  };
  const showCity = (muni: number, fly = true) => {
    openCityView(drawer, world, cityData, muni, stepInfo(cityOrder, muni, (m) => showCity(m)));
    curCity = muni;
    overlay.cities.selectedMuni = muni;
    overlay.highlightMuni = -1;
    overlay.selectedHex = -1;
    drawer.onClose = () => { overlay.cities.selectedMuni = -1; redraw(); };
    const city = world.cities.find((c) => c.muni === muni);
    if (fly && city) flyTo(city.hex, Math.max(cam.zoom, 0.03));
    redraw();
    nav?.panelChanged();
  };

  // Quick card: small selection card for map clicks (see quickcard.ts)
  let lastClick: { key: string; t: number } | null = null;
  const quickCard = mountQuickCard({
    world, cam, camCtl, lensState, yields: () => overlay.cities.yields ?? [],
    openMuni: (m, hx) => showMuni(m, hx), openCity: (m) => showCity(m, false),
    topInset: () => insets().top,
    onHide: () => {
      lastClick = null;
      if (drawer.current === "muni" || drawer.current === "city") return; // the panel owns the selection now
      overlay.selectedHex = -1; overlay.highlightMuni = -1; overlay.cities.selectedMuni = -1;
      redraw();
    },
  });

  // debug switches for performance probes (window.__dbg)
  const dbg = { skipGL: false, skipOverlay: false };
  (window as unknown as Record<string, unknown>).__dbg = dbg;

  // ---- frame: drawn only when redraw() asked for one ----
  const frameTimes: number[] = [];
  function frame(): void {
    framePending = false;
    const t0 = performance.now();
    if (glDpr !== glDprHigh) {
      if (t0 > movingUntil) { glDpr = glDprHigh; sizeGL(); }
      else redraw(); // keep ticking until the map has settled, then re-render sharp
    }
    if (!dbg.skipGL) hexR.draw(cam, glDpr);
    if (!dbg.skipOverlay) overlay.draw(cam, dpr, hover);
    camCtl.emit();
    frameTimes.push(performance.now() - t0);
    if (frameTimes.length > 600) frameTimes.shift();
  }
  redraw();

  // ---- input: drag to pan, wheel/pinch to zoom ----
  const pointers = new Map<number, { x: number; y: number }>();
  let downAt: { x: number; y: number } | null = null;
  const pinch = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  let lastPtr: { x: number; y: number } | null = null; // last mouse position over the canvas
  let tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tipTimer = 0; tip.hidden = true; };
  /** Drop hover state and tooltip (the map moved under the pointer). */
  const clearHover = () => {
    const dirty = hover !== -1 || overlay.hoverLink !== -1 || overlay.hoverMotorway !== -1 || overlay.cities.hoverMuni !== -1;
    hover = -1; overlay.hoverLink = -1; overlay.hoverMotorway = -1; overlay.cities.hoverMuni = -1;
    hideTip();
    if (dirty) redraw();
  };
  /** Hit-test the point under (sx, sy) and update hover highlight + tooltip. */
  function updateHover(sx: number, sy: number): void {
    if (camCtl.busy) return; // camera is moving; onSettle calls this again
    const mw = motorwayAt(sx, sy);
    if (mw !== overlay.hoverMotorway) { overlay.hoverMotorway = mw; redraw(); }
    if (mw >= 0) {
      if (overlay.hoverLink !== -1) { overlay.hoverLink = -1; redraw(); }
      hideTip(); showMotorwayTip(mw, sx, sy);
      return;
    }
    const link = linkAt(sx, sy);
    if (link !== overlay.hoverLink) { overlay.hoverLink = link; redraw(); }
    if (link >= 0) { hideTip(); showLinkTip(link, sx, sy); return; }
    const [wx, wy] = cam.toWorld(sx, sy);
    const h = hexAt(world, wx, wy);
    if (h !== hover) {
      hover = h;
      overlay.cities.hoverMuni = h >= 0 ? world.hex.muni[h] : -1;
      redraw();
    }
    if (h < 0 || !tip.hidden) { clearTimeout(tipTimer); tipTimer = 0; showTip(h, sx, sy); return; }
    // short delay when landing on a hex from no tooltip; keep the pending timer while the pointer drifts within it
    if (!tipTimer || pendingHex !== h) {
      clearTimeout(tipTimer);
      pendingHex = h;
      tipTimer = window.setTimeout(() => { tipTimer = 0; if (lastPtr && !camCtl.busy) showTip(h, lastPtr.x, lastPtr.y); }, 200);
    }
  }
  let pendingHex = -1;
  ovCanvas.addEventListener("pointerdown", (e) => {
    downAt = { x: e.clientX, y: e.clientY };
    touched = true;
    camCtl.beginDrag(); // cancels animations and inertia
    hideTip();
    ovCanvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ovCanvas.classList.add("dragging");
  });
  ovCanvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (prev) {
      moving();
      if (pointers.size === 2) {
        // two fingers: the midpoint pans and the spread zooms around it (direct, unsmoothed)
        const before = pinch();
        prev.x = e.clientX; prev.y = e.clientY;
        const after = pinch();
        camCtl.pinch(after.x - before.x, after.y - before.y, after.x, after.y, before.d > 0 ? after.d / before.d : 1);
      } else {
        if (pointers.size === 1) camCtl.dragBy(e.clientX - prev.x, e.clientY - prev.y);
        prev.x = e.clientX; prev.y = e.clientY;
      }
      redraw();
      hideTip();
      return;
    }
    lastPtr = { x: e.clientX, y: e.clientY };
    updateHover(e.clientX, e.clientY);
  });
  const endPointer = (e: PointerEvent) => {
    const slop = e.pointerType === "touch" ? 10 : 5; // fingers wobble more than a mouse
    if (e.type === "pointerup" && downAt && pointers.size === 1 && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < slop) {
      onClick(e.clientX, e.clientY);
    }
    downAt = null;
    if (pointers.delete(e.pointerId) && pointers.size === 0) {
      ovCanvas.classList.remove("dragging");
      camCtl.endDrag(); // inertia + ease back inside the bounds
    }
    if (e.pointerType === "mouse") lastPtr = { x: e.clientX, y: e.clientY };
  };
  ovCanvas.addEventListener("pointerup", endPointer);
  ovCanvas.addEventListener("pointercancel", endPointer);
  ovCanvas.addEventListener("pointerleave", () => {
    if (pointers.size) return; // captured drag: the pointer may leave the canvas box while dragging
    lastPtr = null;
    clearHover();
  });
  ovCanvas.addEventListener("wheel", (e) => camCtl.wheel(e), { passive: false });

  function onClick(sx: number, sy: number): void {
    hideTip();
    const won = overlay.cities.bannerAt(sx, sy) >= 0 ? null : wonders.at(cam, sx, sy); // banners beat wonder medallions
    if (won) {
      openWondersUI(won);
      return;
    }
    // City tile or banner / hex: first click selects and shows the quick card; a second click on the same target
    // within 350 ms (or Enter, or a card button) opens the full panel. With a muni/city panel open, selection follows the click.
    const muni = overlay.cities.cityAt(cam, sx, sy);
    const [wx, wy] = cam.toWorld(sx, sy);
    const h = muni >= 0 ? -1 : hexAt(world, wx, wy);
    if (muni < 0 && h < 0) { quickCard.hide(); lastClick = null; return; }
    const key = muni >= 0 ? `c${muni}` : `h${h}`;
    const now = performance.now();
    const dbl = lastClick !== null && lastClick.key === key && now - lastClick.t < 350;
    lastClick = { key, t: now };
    const panelOpen = drawer.current === "city" || drawer.current === "muni";
    if (dbl && quickCard.target) { quickCard.commit(); return; }
    if (panelOpen || (isMobile() && drawer.current)) {
      quickCard.hide();
      if (muni >= 0) showCity(muni, false); else showMuni(world.hex.muni[h], h);
      return;
    }
    quickCard.show(muni >= 0 ? { kind: "city", muni } : { kind: "hex", hex: h });
    if (muni >= 0) { overlay.cities.selectedMuni = muni; overlay.highlightMuni = -1; overlay.selectedHex = -1; }
    else { overlay.cities.selectedMuni = -1; overlay.highlightMuni = world.hex.muni[h]; overlay.selectedHex = h; }
    redraw();
  }

  /** Distance in px from a screen point to a polyline in world coords. */
  function distTo(L: number[], sx: number, sy: number): number {
    let best = Infinity;
    let [ax, ay] = cam.toScreen(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) {
      const [bx, by] = cam.toScreen(L[i], L[i + 1]);
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
      const tt = Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / len2));
      best = Math.min(best, Math.hypot(sx - (ax + tt * dx), sy - (ay + tt * dy)));
      ax = bx; ay = by;
    }
    return best;
  }

  /** Motorway under the pointer (within 7 px), or -1. */
  function motorwayAt(sx: number, sy: number): number {
    let best = -1, bestD = 7;
    world.roads.motorways.forEach((m, k) => {
      for (const L of m.lines) {
        const d = distTo(L, sx, sy);
        if (d < bestD) { bestD = d; best = k; }
      }
    });
    return best;
  }

  function showMotorwayTip(k: number, sx: number, sy: number): void {
    const m = world.roads.motorways[k];
    tip.innerHTML = `<div class="tip-title">${esc(m.ref)} · ${tr("Motorway", "Autostrada")}</div>
      <div class="tip-sub">${esc(m.name)}</div>
      <table><tr><td>${tr("Length in Kosova (approx.)", "Gjatësia në Kosovë (përafërsisht)")}</td><td>≈ ${m.km} km</td></tr></table>
      <div class="tip-src">© OpenStreetMap (highway=motorway, ref=${esc(m.ref)})</div>`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.min(sx + 16, window.innerWidth - r.width - 8)}px`;
    tip.style.top = `${Math.min(sy + 16, window.innerHeight - r.height - 8)}px`;
  }

  /** City road under the pointer (within 6 px), or -1. */
  function linkAt(sx: number, sy: number): number {
    const links = world.cityRoads.links;
    let best = -1, bestD = 6;
    for (let k = 0; k < links.length; k++) {
      const L = links[k].line;
      let [ax, ay] = cam.toScreen(L[0], L[1]);
      for (let i = 2; i < L.length; i += 2) {
        const [bx, by] = cam.toScreen(L[i], L[i + 1]);
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
        const tt = Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / len2));
        const d = Math.hypot(sx - (ax + tt * dx), sy - (ay + tt * dy));
        if (d < bestD) { bestD = d; best = k; }
        ax = bx; ay = by;
      }
    }
    return best;
  }

  function showLinkTip(k: number, sx: number, sy: number): void {
    const l = world.cityRoads.links[k];
    const A = world.munis[l.a].nameSq, B = world.munis[l.b].nameSq;
    tip.innerHTML = `<div class="tip-title">${A} ↔ ${B}</div>
      <table>
        <tr><td>${tr("Road distance", "Distanca rrugore")}</td><td>${nf(l.km, 1)} km</td></tr>
        <tr><td>${tr("Drive time", "Koha e udhëtimit")} <span class="est">${t("estimate")}</span></td><td>~${l.minutes} min</td></tr>
        <tr><td>${tr("Straight line", "Vijë e drejtë")}</td><td>${nf(l.straightKm, 1)} km</td></tr>
        <tr><td>${tr("On motorway / trunk road", "Në autostradë / rrugë magjistrale")}</td><td>${Math.round(l.fastShare * 100)}%</td></tr>
      </table>
      <div class="tip-src">${esc(LANG === "sq" ? world.cityRoads.noteSq : world.cityRoads.note)} © OpenStreetMap</div>`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.min(sx + 16, window.innerWidth - r.width - 8)}px`;
    tip.style.top = `${Math.min(sy + 16, window.innerHeight - r.height - 8)}px`;
  }

  function showTip(i: number, sx: number, sy: number): void {
    if (i < 0) { tip.hidden = true; return; }
    const h = world.hex;
    const relief = RELIEF_LABEL[h.relief[i]];
    const terrain = relief ? `${BASE_LABEL[h.base[i]]} ${relief.toLowerCase()}` : BASE_LABEL[h.base[i]];
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const st = world.stats;
    const m = world.munis[h.muni[i]];
    const sec = st.goldTop[i] >= 0 ? sectionName(world, st.enums.sections[st.goldTop[i]]) : "";
    const resid = st.popResidualShare[i];
    const L = lensState.lens;
    const lensRow = L && lensState.values
      ? `<div class="tip-lens"><span>${L.label}${lensState.group ? ` (${lensState.group})` : ""}</span><b>${
        L.scale === "categorical" ? (L.categories ?? [])[lensState.values[i] as number] : `${fmtValue(lensState.values[i], L)} ${L.share ? "" : L.unit}`}</b></div>`
      : "";
    tip.innerHTML = `
      <div class="tip-title">${m.nameSq} <span class="tip-sr">${m.nameSrLatn}</span></div>${lensRow}
      <div class="tip-sub">${terrain}${h.forest[i] ? ` · ${t("forest")}` : ""}${h.river[i] ? ` · ${t("river")}` : ""}</div>
      <table>
        <tr><td>${t("Population")}</td><td>${fmtPop(st.pop[i])}${resid > 0.5 ? ` <span class="warn" title="${t("Most of this hex's population comes from the municipal remainder (unlocated settlements or ASK estimate), spread by building count")}">≈</span>` : ""}</td></tr>
        <tr><td>${t("Gold")} <span class="est">${t("estimate")}</span></td><td>${fmtEur(st.gold[i])}${m.goldConfidence === "low" ? ` <span class="warn" title="${t("Low confidence: census counts here are enumerated-only")}">!</span>` : ""}</td></tr>
        ${sec ? `<tr><td>${t("Main gold source")}</td><td>${sec}</td></tr>` : ""}
        ${st.mwNet[i] > 0 ? `<tr><td>${t("Power (net)")}</td><td>${nf(st.mwNet[i], 1)} MW</td></tr>` : ""}
        ${st.mineHa[i] > 0 ? `<tr><td>${t("Mine / quarry")}</td><td>${Math.round(st.mineHa[i])} ha</td></tr>` : ""}
        <tr><td>${t("Buildings (OSM)")}</td><td>${nf(st.buildings[i])}</td></tr>
        <tr><td>${t("Elevation")}</td><td>${nf(h.elev[i])} m</td></tr>
        <tr><td>${t("Tree / crop / built")}</td><td>${pct(h.lcTree[i])} / ${pct(h.lcCrop[i])} / ${pct(h.lcBuilt[i])}</td></tr>
      </table>
      <div class="tip-src">${t("ASK Census 2024 · ASK GDP 2024 (gold = modelled estimate) · ERO 2025 · Copernicus DEM · ESA WorldCover 2021 · © OpenStreetMap")}</div>`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.min(sx + 16, window.innerWidth - r.width - 8)}px`;
    tip.style.top = `${Math.min(sy + 16, window.innerHeight - r.height - 8)}px`;
  }

  // Performance probe used by the automated check: drags the map programmatically for
  // `ms` milliseconds and reports frame render times.
  (window as unknown as Record<string, unknown>).__perf = async (ms = 3000) => {
    frameTimes.length = 0;
    const start = performance.now();
    const gaps: number[] = [];
    let last = start;
    await new Promise<void>((done) => {
      const step = (t: number) => {
        gaps.push(t - last); last = t;
        moving();
        cam.panPixels(Math.cos(t / 300) * 12, Math.sin(t / 400) * 9);
        cam.zoomAt(cam.width / 2, cam.height / 2, 1 + Math.sin(t / 500) * 0.01);
        redraw();
        if (t - start < ms) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    const s = [...frameTimes].sort((a, b) => a - b);
    const g = gaps.slice(2).sort((a, b) => a - b);
    return {
      frames: s.length,
      renderMsMedian: +s[Math.floor(s.length / 2)].toFixed(2),
      renderMsP95: +s[Math.floor(s.length * 0.95)].toFixed(2),
      frameGapMsMedian: +g[Math.floor(g.length / 2)].toFixed(2),
      frameGapMsP95: +g[Math.floor(g.length * 0.95)].toFixed(2),
      fps: +(1000 / g[Math.floor(g.length / 2)]).toFixed(1),
    };
  };
  const columns = buildColumns(world, cityData, lenses);
  const showExplorer = () => drawer.current === "explorer" ? drawer.close() : openExplorer(drawer, world, columns, {
    highlight: (m) => { overlay.highlightMuni = m; redraw(); },
    open: (m) => showCity(m),
    paint: (l) => customLens(l!),
  });
  topbarButton("explorer", t("Explorer"), "E", showExplorer);
  const almanac = new Almanac(world, cityData, lenses, sources, {
    openCity: (m) => showCity(m),
    showLens: (id) => selectLens(id),
    flyTo: (hex) => { flyTo(hex, 0.05); showMuni(world.hex.muni[hex], hex); },
  });
  const showHelp = (section?: string) => almanac.isOpen && !section ? almanac.close() : almanac.show(section);
  topbarButton("help", tr("Almanac", "Almanaku"), "?", () => showHelp());
  minimap = mountMinimap(world, camCtl, { minx, miny, maxx, maxy });
  mountZoomControl(camCtl, (on) => { hexR.setStrategic(on); overlay.setStrategic(on); redraw(); }); // Strategic View (V)
  mountNationBar(world, cityData, {
    openCity: (m) => showCity(m),
    openPlace: (m, hex) => { flyTo(hex, 0.06); showMuni(m, hex); },
  });
  mountLangSwitch();
  nav = mountNav({
    world, cam, camCtl, drawer, canvas: ovCanvas, wonders, lensIds: lenses.map((l) => l.id),
    currentLens: () => {
      const l = lensState.lens;
      return l && lenses.some((x) => x.id === l.id) ? { id: l.id, group: lensState.group ?? null } : { id: null, group: null };
    },
    selectLens: (id, g) => (window as unknown as { __lens?: (i: string | null, g?: string) => void }).__lens?.(id, g),
    getPanel: (): Panel => {
      if (drawer.current === "city" && curCity >= 0) return { kind: "city", muni: curCity };
      if (drawer.current === "muni" && curMuni.m >= 0) return { kind: "muni", muni: curMuni.m, hex: curMuni.hex };
      if (drawer.current === "wonders" && wonders.selected) return { kind: "wonder", qid: wonders.selected.qid };
      return null;
    },
    setPanel: (p) => {
      quickCard.hide();
      if (!p) { if (["city", "muni", "wonders"].includes(drawer.current)) drawer.close(); return; }
      if (p.kind === "city") showCity(p.muni, false);
      else if (p.kind === "muni") showMuni(p.muni, p.hex);
      else openWondersUI(wonders.all().find((x) => x.qid === p.qid));
    },
    openWonder: (w) => openWondersUI(w),
    selectionHex: () => {
      const tg = quickCard.target;
      if (tg) return tg.kind === "city" ? cityHex(tg.muni) : tg.hex;
      if (overlay.cities.selectedMuni >= 0) return cityHex(overlay.cities.selectedMuni);
      return overlay.selectedHex;
    },
    panToHex: (hex) => { const v = viewFor(hex, cam.zoom); camCtl.panTo(v.x, v.y); },
    stepPanel: (dir) => {
      if (drawer.current === "city" && curCity >= 0) { stepInfo(cityOrder, curCity, (m) => showCity(m)).go(dir); return true; }
      if (drawer.current === "muni" && curMuni.m >= 0) { stepInfo(muniOrder, curMuni.m, stepMuni).go(dir); return true; }
      return false;
    },
    touch: () => { touched = true; },
    redraw,
  });
  if (nav.restoreInitial()) touched = true;
  (window as unknown as Record<string, unknown>).__cam = cam;
  (window as unknown as Record<string, unknown>).__camCtl = camCtl;
  (window as unknown as Record<string, unknown>).__world = world;
  (window as unknown as Record<string, unknown>).__open = (id: string, arg?: number) => {
    if (id === "wonders") showWonders();
    if (id === "city") showCity(arg ?? 0);
    if (id === "advisors") showAdvisors();
    if (id === "explorer") showExplorer();
    if (id === "help") showHelp("sources");
    if (id === "almanac") showHelp(arg === undefined ? "about" : ["about", "yields", "munis", "terrain", "lenses", "resources", "sources"][arg]);
  };
  (window as unknown as Record<string, unknown>).__redraw = () => { redraw(); };
}

/** EN / SQ switch in the top bar. */
function mountLangSwitch(): void {
  // in the top bar itself (not .topbar-actions), so it stays at the top when the actions move to the bottom nav on phones
  const bar = document.querySelector(".topbar")!;
  const box = document.createElement("div");
  box.className = "lang";
  box.title = t("Language");
  for (const l of ["en", "sq"] as const) {
    const b = document.createElement("button");
    b.textContent = l.toUpperCase();
    b.className = l === LANG ? "on" : "";
    b.addEventListener("click", () => {
      if (l === LANG) return;
      const u = new URL(location.href);
      u.searchParams.delete("lang");
      const same = u.href === location.href;
      setLang(l);
      if (same && location.hash) location.reload(); // a same-URL assignment with a #hash would not reload
    });
    box.append(b);
  }
  bar.append(box);
}

// static text in index.html
document.querySelector("#status")!.textContent = t("Loading map…");

main();
