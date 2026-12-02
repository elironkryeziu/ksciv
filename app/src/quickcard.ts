// Civ-style quick card: a small card anchored to a clicked hex or city. Full panels open from its buttons
// (or on a double click / Enter). Positioned in screen space; follows the camera through camCtl.onChange.
import "./quickcard.css";
import type { Camera, CameraController } from "./camera";
import { fmtEur, fmtPop, type World } from "./data";
import { nf, t, tr } from "./i18n";
import { fmtValue } from "./lenses";
import type { LensState } from "./lensui";
import { icon, type IconName } from "./icons";
import { YIELD_COLOR } from "./cities";
import { compact } from "./nationbar";
import { esc, isMobile, onOtherSheet } from "./ui";

const BASE_LABEL = ["Grassland", "Plains (cropland)", "Marsh", "Rocky", "Lake"];
const RELIEF_LABEL = ["", "Hills", "Mountains"];
const YIELDS: [IconName, "food" | "production" | "gold" | "science" | "culture", string, string][] = [
  ["wheat", "food", "Food", "Ushqim"], ["gear", "production", "Production", "Prodhim"], ["coins", "gold", "Gold", "Flori"],
  ["flask", "science", "Science", "Shkencë"], ["mask", "culture", "Culture", "Kulturë"],
];

export type CardTarget = { kind: "hex"; hex: number } | { kind: "city"; muni: number };

export interface QuickCardDeps {
  world: World;
  cam: Camera;
  camCtl: CameraController;
  lensState: LensState;
  yields: () => { food: number; production: number; gold: number; science: number; culture: number }[];
  openMuni: (muni: number, hex: number) => void;
  openCity: (muni: number) => void;
  /** the card went away (any reason); the drawer may already have taken over the selection */
  onHide: () => void;
  /** px insets of the visible map area, desktop only */
  topInset: () => number;
}

export interface QuickCard {
  show(target: CardTarget): void;
  hide(): void;
  readonly target: CardTarget | null;
  /** open the full panel for the current target (what a double click / Enter does) */
  commit(): void;
}

export function mountQuickCard(d: QuickCardDeps): QuickCard {
  const { world, cam } = d;
  const el = document.createElement("div");
  el.className = "qcard";
  el.setAttribute("role", "dialog");
  el.hidden = true;
  document.body.append(el);

  let target: CardTarget | null = null;
  let offCam: (() => void) | null = null;
  let notchAt = 24;

  const cityHex = (muni: number) => world.cities.find((c) => c.muni === muni)?.hex ?? -1;
  const muniOf = (tg: CardTarget) => tg.kind === "hex" ? world.hex.muni[tg.hex] : tg.muni;
  const hexOf = (tg: CardTarget) => tg.kind === "hex" ? tg.hex : cityHex(tg.muni);

  function terrain(i: number): string {
    const h = world.hex;
    const relief = RELIEF_LABEL[h.relief[i]];
    const base = t(BASE_LABEL[h.base[i]]);
    return [relief ? `${base} ${t(relief).toLowerCase()}` : base, h.forest[i] ? t("forest") : "", h.river[i] ? t("river") : ""]
      .filter(Boolean).join(" · ");
  }

  function build(tg: CardTarget): string {
    const m = world.munis[muniOf(tg)];
    const hasCity = cityHex(m.id) >= 0;
    const st = world.stats;
    const btnMuni = `<button class="qc-btn" data-act="muni">${tr("Municipality", "Komuna")} ▸</button>`;
    const btnCity = `<button class="qc-btn qc-primary" data-act="city">${t("City View")} ▸</button>`;
    const close = `<button class="qc-x" data-act="close" title="${t("Close (Esc)")}" aria-label="${t("Close (Esc)")}">×</button>`;
    el.setAttribute("aria-label", m.nameSq);
    el.classList.toggle("qc-city", tg.kind === "city");
    if (tg.kind === "city") {
      const y = d.yields()[m.id];
      const row = y ? `<div class="qc-yields">${YIELDS.map(([ic, k, en, sq]) => {
        const v = k === "gold" ? fmtEur(y[k]) : compact(y[k]);
        return `<span title="${tr(en, sq)}">${icon(ic, "ic", YIELD_COLOR[ic])}<b>${v}</b></span>`;
      }).join("")}</div>` : "";
      return `<header><div class="qc-title">${icon("star", "ic qc-star")}${esc(m.nameSq)}<span class="qc-sr">${esc(m.nameSrLatn)}</span></div>${close}</header>
        <div class="qc-sub">${tr("City", "Qyteti")} · ${icon("people", "ic")} ${fmtPop(m.pop)} ${tr("people", "banorë")}</div>${row}
        <footer>${btnCity}${btnMuni}</footer>`;
    }
    const i = tg.hex;
    const L = d.lensState.lens;
    const lens = L && d.lensState.values
      ? `<div class="qc-lens"><span>${esc(L.label)}${d.lensState.group ? ` (${esc(d.lensState.group)})` : ""}</span><b>${
        L.scale === "categorical" ? esc((L.categories ?? [])[d.lensState.values[i] as number] ?? "–") : `${fmtValue(d.lensState.values[i], L)} ${L.share ? "" : esc(L.unit)}`}</b></div>`
      : "";
    const stat = (ic: IconName, label: string, v: string) => `<div class="qc-stat">${icon(ic, "ic")}<span>${label}</span><b>${v}</b></div>`;
    return `<header><div class="qc-title">${esc(m.nameSq)}<span class="qc-sr">${esc(m.nameSrLatn)}</span></div>${close}</header>
      <div class="qc-sub">${terrain(i)}</div>${lens}
      <div class="qc-stats">${stat("people", t("Population"), fmtPop(st.pop[i]))}${stat("coins", t("Gold"), fmtEur(st.gold[i]))}${stat("mountain", t("Elevation"), `${nf(world.hex.elev[i])} m`)}</div>
      <footer>${btnMuni}${hasCity ? btnCity : ""}</footer>`;
  }

  /** Screen point the card points at (top of the hex; above the banner for cities). */
  function anchor(tg: CardTarget): [number, number] {
    const h = hexOf(tg);
    const [x, y] = cam.toScreen(world.cx[h], world.cy[h]);
    const r = world.hex.hexWidth * 0.58 * cam.zoom;
    return [x, y - r - (tg.kind === "city" ? 30 : 2)];
  }

  function place(): void {
    if (!target) return;
    if (isMobile()) { el.classList.remove("flip"); el.style.cssText = ""; return; }
    const [ax, ay] = anchor(target);
    const top = d.topInset();
    if (ax < 0 || ax > innerWidth || ay < top || ay > innerHeight + 40) { el.classList.add("away"); return; }
    el.classList.remove("away");
    const W = el.offsetWidth, H = el.offsetHeight;
    const drawerOpen = [...document.querySelectorAll<HTMLElement>(".drawer")].some((n) => !n.hidden);
    const minL = 230 + 10, maxL = innerWidth - (drawerOpen ? 440 : 10) - W;
    const left = Math.max(minL, Math.min(ax - 26, Math.max(minL, maxL)));
    const above = ay - H - 12 >= top + 4;
    el.classList.toggle("flip", !above);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(above ? ay - H - 12 : ay + 22)}px`;
    notchAt = Math.max(16, Math.min(W - 16, ax - left));
    el.style.setProperty("--notch", `${Math.round(notchAt)}px`);
  }

  function hide(): void {
    if (!target) return;
    target = null;
    el.hidden = true;
    offCam?.(); offCam = null;
    d.onHide();
  }

  function commit(): void {
    const tg = target;
    if (!tg) return;
    if (tg.kind === "city") d.openCity(tg.muni);
    else d.openMuni(world.hex.muni[tg.hex], tg.hex);
    hide();
  }

  function show(tg: CardTarget): void {
    const first = !target;
    target = tg;
    el.innerHTML = build(tg);
    el.hidden = false;
    el.classList.remove("away");
    document.querySelector<HTMLElement>("#tip")?.setAttribute("hidden", "");
    place();
    if (first || true) { el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
    offCam ??= d.camCtl.onChange(place);
  }

  el.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
    const tg = target;
    if (!b || !tg) return;
    const act = b.dataset.act;
    if (act === "close") hide();
    else if (act === "city") { const m = muniOf(tg); d.openCity(m); hide(); }
    else if (act === "muni") { d.openMuni(muniOf(tg), hexOf(tg)); hide(); }
  });
  // buttons must not take the map's pointer handling; wheel over the card does nothing
  el.addEventListener("pointerdown", (e) => e.stopPropagation());

  window.addEventListener("keydown", (e) => {
    if (!target) return;
    if (e.key === "Escape") { hide(); return; }
    const tgt = e.target as HTMLElement;
    if (e.key === "Enter" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey
      && !["INPUT", "SELECT", "TEXTAREA", "BUTTON", "A"].includes(tgt.tagName) && !tgt.isContentEditable) {
      e.preventDefault();
      commit();
    }
  });
  window.addEventListener("resize", place);
  // opening any drawer panel closes the card; on phones any other bottom sheet does too
  window.addEventListener("sheet-open", (e) => { if ((e as CustomEvent).detail === "drawer") hide(); });
  onOtherSheet("quickcard", hide);

  return { show, hide, commit, get target() { return target; } };
}
