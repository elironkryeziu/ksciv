// HUD strips: the breadcrumb under the top bar (KOSOVA › municipality › nearest settlement + zoom level) and the
// bottom-left scale bar with hover coordinates. Both update from camCtl.onChange (≤ 1x per frame); nothing runs while idle.
import "./hud.css";
import type { Camera, CameraController } from "./camera";
import { hexAt, type World } from "./data";
import { LANG, nf, tr } from "./i18n";
import { esc, isMobile } from "./ui";

export interface HudDeps {
  world: World;
  cam: Camera;
  camCtl: CameraController;
  /** named places (hex index) for the nearest-place crumb: seat cities and towns */
  places: { m: number; n: string; h: number; city: boolean }[];
  /** the part of the screen that is not covered by bars / rail / drawer, in CSS px */
  freeArea: () => { l: number; t: number; r: number; b: number };
  drawerEl: HTMLElement;
  home: () => void;
  flyMuni: (muni: number) => void;
  flyPlace: (hex: number) => void;
}

export interface Hud {
  /** the hovered hex changed (-1 = none) */
  setHover(hex: number): void;
}

const NICE = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
type Place = { n: string; h: number; city: boolean };
const MAX_PLACE_HEXES = 6; // a settlement further than this from the centre is not "nearby"

export function mountHud(d: HudDeps): Hud {
  const { world, cam, camCtl } = d;
  const hexW = world.hex.hexWidth;

  // ---------- breadcrumb ----------
  const crumbs = document.createElement("nav");
  crumbs.className = "crumbs";
  crumbs.setAttribute("aria-label", tr("Map position", "Pozicioni në hartë"));
  document.body.append(crumbs);
  const byMuni = new Map<number, Place[]>();
  for (const s of d.places) {
    if (s.h < 0) continue;
    let l = byMuni.get(s.m);
    if (!l) byMuni.set(s.m, (l = []));
    l.push(s);
  }
  let key = "";
  const render = (level: number, muni: number, place: Place | null) => {
    const lv = camCtl.levels[level];
    const mname = muni >= 0 ? world.munis[muni].nameSq : "";
    const k = `${level}|${muni}|${place?.h ?? -1}|${place?.city ?? ''}|${LANG}`;
    if (k === key) return;
    key = k;
    const sep = `<span class="sep" aria-hidden="true">›</span>`;
    let h = `<button class="cr cr-root" data-a="home" title="${esc(tr("Whole country", "E gjithë vendi"))}">KOSOVA</button>`;
    if (muni >= 0 && level > 0) {
      h += sep + `<button class="cr" data-a="muni" title="${esc(tr("Fly to the municipality", "Shko te komuna"))}"><span class="nm">${esc(mname)}</span><i>${tr("municipality", "komuna")}</i></button>`;
      if (place) h += sep + `<button class="cr" data-a="place" title="${esc(tr("Fly to this place", "Shko te ky vend"))}"><span class="nm">${esc(place.n)}</span><i>${place.city ? tr("city", "qyteti") : tr("town", "qyteza")}</i></button>`;
    }
    h += `<span class="lvl" title="${esc(tr("Zoom level", "Niveli i zmadhimit"))}">${esc(LANG === "sq" ? lv.sq : lv.en)}</span>`;
    crumbs.innerHTML = h;
    crumbs.dataset.muni = String(muni);
    crumbs.dataset.place = String(place?.h ?? -1);
  };
  crumbs.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button.cr");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "home") d.home();
    else if (a === "muni") d.flyMuni(+crumbs.dataset.muni!);
    else if (a === "place") d.flyPlace(+crumbs.dataset.place!);
  });
  const placeCrumbs = () => {
    const a = d.freeArea();
    const mobile = isMobile();
    const chip = document.querySelector<HTMLElement>(".lens-chip");
    const rail = document.querySelector<HTMLElement>(".lens-rail");
    let L = mobile ? 8 : Math.max(a.l, rail ? rail.getBoundingClientRect().right + 8 : 0);
    if (chip && !chip.hidden && !mobile) L = Math.max(L, chip.getBoundingClientRect().right + 10);
    const R = mobile ? window.innerWidth - 8 : a.r - 8;
    const cx = mobile ? window.innerWidth / 2 : Math.max((a.l + a.r) / 2, (L + R) / 2 - 0);
    const half = Math.max(80, Math.min(cx - L, R - cx));
    // on phones the top bar wraps onto extra rows: hang below its real bottom edge
    let barBottom = 0;
    for (const el of document.querySelectorAll<HTMLElement>(".topbar, .nation-stats")) barBottom = Math.max(barBottom, el.getBoundingClientRect().bottom);
    crumbs.style.top = mobile && barBottom ? `${Math.round(barBottom) + 6}px` : "";
    crumbs.style.left = `${cx}px`;
    crumbs.style.maxWidth = `${half * 2}px`;
  };

  // ---------- scale bar ----------
  const sb = document.createElement("div");
  sb.className = "scalebar";
  sb.innerHTML = `<div class="sb-row"><span class="sb-bar"></span><span class="sb-lab"></span><span class="sb-hex"></span></div>
    <div class="sb-at"><span class="sb-elev"></span><span class="sb-muni"></span></div>`;
  document.body.append(sb);
  const bar = sb.querySelector<HTMLElement>(".sb-bar")!;
  const lab = sb.querySelector<HTMLElement>(".sb-lab")!;
  const hexEl = sb.querySelector<HTMLElement>(".sb-hex")!;
  const elevEl = sb.querySelector<HTMLElement>(".sb-elev")!;
  const muniEl = sb.querySelector<HTMLElement>(".sb-muni")!;
  let sbKey = "";
  const updateScale = () => {
    const mPerPx = 1 / cam.zoom;
    const maxPx = isMobile() ? 90 : 130;
    let m = NICE[0];
    for (const v of NICE) if (v / mPerPx <= maxPx) m = v;
    const px = Math.round(m / mPerPx);
    const hexes = m / hexW;
    const hx = hexes < 1 ? `${nf(hexes, 1)}` : hexes < 10 ? nf(hexes, 1) : nf(Math.round(hexes));
    const k = `${m}|${px}|${hx}`;
    if (k === sbKey) return;
    sbKey = k;
    bar.style.width = `${px}px`;
    lab.textContent = m >= 1000 ? `${nf(m / 1000)} km` : `${m} m`;
    hexEl.textContent = `≈ ${hx} ${tr(hexes === 1 ? "hex" : "hexes", "hekse")}`;
  };
  // sit above the lens legend when it is showing
  const legend = () => document.querySelector<HTMLElement>(".legend");
  const placeScale = () => {
    const lg = legend();
    const gap = 8;
    const h = lg && !lg.hidden ? lg.getBoundingClientRect().height + gap : 0;
    const base = isMobile() ? "var(--bottom-h) + 8px" : "14px";
    sb.style.bottom = `calc(${base} + ${h}px)`;
  };
  const lg0 = legend();
  if (lg0) {
    new ResizeObserver(placeScale).observe(lg0);
    new MutationObserver(placeScale).observe(lg0, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
  }
  window.addEventListener("resize", () => { placeScale(); placeCrumbs(); });

  // ---------- update ----------
  const update = () => {
    updateScale();
    const [sx, sy] = (() => { const a = d.freeArea(); return [(a.l + a.r) / 2, (a.t + a.b) / 2]; })();
    const [wx, wy] = cam.toWorld(sx, sy);
    const level = camCtl.levelIndex();
    let muni = -1;
    let place: Place | null = null;
    if (level > 0) {
      const h = hexAt(world, wx, wy);
      if (h >= 0) {
        muni = world.hex.muni[h];
        if (level >= 2) {
          let best = Infinity;
          const lim = (MAX_PLACE_HEXES * hexW) ** 2;
          for (const s of byMuni.get(muni) ?? []) {
            const dx = world.cx[s.h] - wx, dy = world.cy[s.h] - wy;
            const dd = dx * dx + dy * dy;
            if (dd < best && dd < lim) { best = dd; place = s; }
          }
        }
      }
    }
    render(level, muni, place);
    placeCrumbs();
  };
  camCtl.onChange(update);
  new MutationObserver(() => { placeCrumbs(); update(); }).observe(d.drawerEl, { attributes: true, attributeFilter: ["hidden", "class"] });
  placeScale();
  update();

  // ---------- hover coordinates ----------
  return {
    setHover(hex: number) {
      if (hex < 0) { sb.classList.remove("hov"); return; }
      elevEl.textContent = `▲ ${nf(world.hex.elev[hex])} m`;
      muniEl.textContent = world.munis[world.hex.muni[hex]].nameSq;
      sb.classList.add("hov");
    },
  };
}
