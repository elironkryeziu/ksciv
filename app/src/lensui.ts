// Lens picker (left panel) and legend (bottom left).
import type { World } from "./data";
import { nf, t } from "./i18n";
import { fmtValue, gradientCss, lensColors, PALETTES, type Lens, type LensScale } from "./lenses";
import { announceSheet, isMobile, onOtherSheet } from "./ui";

export interface LensState {
  lens: Lens | null;
  group?: string;
  values: (number | null)[] | null;
  scale: LensScale | null;
}

export function mountLensUI(
  w: World,
  lenses: Lens[],
  onChange: (colors: Float32Array | null, state: LensState) => void,
): { state: LensState; select: (id: string | null) => void; custom: (l: Lens) => void } {
  const state: LensState = { lens: null, values: null, scale: null };
  const panel = document.createElement("nav");
  panel.className = "lens-panel";
  panel.innerHTML = `<div class="panel-title">${t("Lenses")} <span class="kbd">L</span></div>`;
  const legend = document.createElement("div");
  legend.className = "legend";
  legend.hidden = true;
  document.body.append(panel, legend);

  // Phones: the panel is a bottom sheet opened from a "Lenses" button in the bottom nav.
  const toggle = document.createElement("button");
  toggle.className = "tb lens-toggle";
  toggle.textContent = t("Lenses");
  const setOpen = (open: boolean) => {
    panel.classList.toggle("open", open);
    toggle.classList.toggle("active", open);
    if (open) announceSheet("lenses");
  };
  toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
  onOtherSheet("lenses", () => setOpen(false));
  document.querySelector(".topbar-actions")?.prepend(toggle);

  const groups = [...new Set(lenses.map((l) => l.group))];
  const buttons = new Map<string, HTMLButtonElement>();
  for (const g of groups) {
    const h = document.createElement("div");
    h.className = "lens-group";
    h.textContent = g;
    panel.append(h);
    for (const l of lenses.filter((x) => x.group === g)) {
      const b = document.createElement("button");
      b.className = "lens-btn";
      b.innerHTML = `<span class="sw" style="background:${gradientCss(l.palette)}"></span>${l.label}${l.level === "muni" ? ` <span class="lvl">${t("municipal")}</span>` : ""}`;
      b.onclick = () => {
        select(state.lens?.id === l.id ? null : l);
        if (isMobile()) setOpen(false); // show the painted map
      };
      buttons.set(l.id, b);
      panel.append(b);
    }
  }

  function select(l: Lens | null, group?: string): void {
    state.lens = l;
    for (const [id, b] of buttons) b.classList.toggle("on", id === l?.id);
    if (!l) {
      state.values = null; state.scale = null;
      legend.hidden = true;
      onChange(null, state);
      return;
    }
    // keep the chosen group across re-selects, but only if this lens has it
    const keep = (g?: string) => (g !== undefined && l.groups && g in l.groups ? g : undefined);
    state.group = l.groups ? keep(group) ?? keep(state.group) ?? Object.keys(l.groups)[0] : undefined;
    const { colors, scale, values } = lensColors(w, l, state.group);
    state.values = values; state.scale = scale;
    renderLegend(l);
    onChange(colors, state);
  }

  function renderLegend(l: Lens): void {
    legend.hidden = false;
    let body = "";
    if (l.scale === "categorical") {
      body = (l.categories ?? []).map((c, i) => {
        const n = (l.values as number[]).filter((v) => v === i).length;
        const hatch = l.hatched?.includes(i) ? " hatch" : "";
        return `<div class="cat"><span class="chip${hatch}" style="background:${PALETTES.categorical[i]}"></span>${c} <b>${nf(n)}</b></div>`;
      }).join("");
    } else if (state.scale) {
      const s = state.scale;
      const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => `<span>${fmtValue(s.inv(t), l)}</span>`).join("");
      body = `<div class="ramp" style="background:${gradientCss(l.palette)}"></div><div class="ticks">${ticks}</div>
        <div class="unit">${l.unit}${l.scale !== "linear" ? ` · ${t(`${l.scale} scale`)}` : ""}</div>`;
    }
    const select = l.groups
      ? `<label class="grp">${t("Group")} <select>${Object.keys(l.groups).map((g) => `<option${g === state.group ? " selected" : ""}>${g}</option>`).join("")}</select></label>`
      : "";
    const missing = l.nullMeans === "none"
      ? `<div class="miss"><span class="chip dim"></span>${t("none present: {n} hexes", { n: nf(l.missing) })}</div>`
      : `<div class="miss"><span class="chip hatch"></span>${t(l.level === "muni" ? "missing: {n} municipalities" : "missing: {n} hexes", { n: nf(l.missing) })}</div>`;
    const low = l.lowCoverage?.length
      ? `<div class="miss"><span class="chip hatch light"></span>${t("ASK estimate / low enumeration: {list}", { list: l.lowCoverage.map((i) => w.munis[i].nameSq).join(", ") })}</div>`
      : "";
    legend.innerHTML = `<div class="legend-title">${l.label}</div>${select}${body}${l.scale !== "categorical" ? missing : ""}${low}
      ${l.note ? `<div class="note">${l.note}</div>` : ""}<div class="src">${t("Source")}: ${l.source}</div>`;
    legend.querySelector("select")?.addEventListener("change", (e) => select2((e.target as HTMLSelectElement).value));
  }
  const select2 = (g: string) => select(state.lens, g);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") select(null);
    const tg = e.target as HTMLElement;
    if (tg.tagName === "INPUT" || tg.tagName === "SELECT" || tg.tagName === "TEXTAREA") return;
    if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.metaKey && !e.altKey) panel.classList.toggle("collapsed");
  });
  const selectById = (id: string | null, g?: string) => select(id ? lenses.find((l) => l.id === id) ?? null : null, g);
  (window as unknown as Record<string, unknown>).__lens = selectById;
  return { state, select: (id) => selectById(id), custom: (l) => select(l) };
}
