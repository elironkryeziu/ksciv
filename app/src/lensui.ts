// Lens picker: slim icon rail + flyout (desktop/tablet), bottom sheet (phones), legend (bottom left), lens wheel.
import "./lensui.css";
import type { World } from "./data";
import { nf, t } from "./i18n";
import { icon, type IconName } from "./icons";
import { fmtValue, gradientCss, lensColors, PALETTES, type Lens, type LensScale } from "./lenses";
import { announceSheet, isMobile, onOtherSheet } from "./ui";
import { fullSheetPx, sheetDrag } from "./gestures";

export interface LensState {
  lens: Lens | null;
  group?: string;
  values: (number | null)[] | null;
  scale: LensScale | null;
}

/** Group icon, chosen by the first lens of the group (group names are localized, ids are not). */
const GROUP_ICON: Record<string, IconName> = {
  population: "people", gold: "coins", energy: "factory", protected: "mountain",
  heritage: "landmark", temperature: "sun", flood: "drop", coverage: "clipboard",
};

export function mountLensUI(
  w: World,
  lenses: Lens[],
  onChange: (colors: Float32Array | null, state: LensState) => void,
): { state: LensState; select: (id: string | null) => void; custom: (l: Lens) => void } {
  const state: LensState = { lens: null, values: null, scale: null };
  const panel = document.createElement("nav");
  panel.className = "lens-panel"; // phones: bottom sheet
  panel.innerHTML = `<div class="sheet-grab" title="${t("Drag to resize")}"></div><div class="panel-title">${t("Lenses")}</div>`;
  document.body.append(panel);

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
  const lensSnap = (i: number) => { panel.classList.toggle("snap-peek", i === 0); panel.classList.toggle("snap-full", i === 2); if (i === 2) fullSheetPx(); };
  sheetDrag(panel, panel.querySelector<HTMLElement>(".sheet-grab")!, {
    snaps: () => [window.innerHeight * 0.28, window.innerHeight * 0.6, fullSheetPx()],
    enabled: isMobile, onSnap: lensSnap, close: () => { setOpen(false); lensSnap(1); },
    tap: () => lensSnap(panel.classList.contains("snap-full") ? 1 : 2),
  });
  onOtherSheet("lenses", () => setOpen(false));
  document.querySelector(".topbar-actions")?.prepend(toggle);

  const groups = [...new Set(lenses.map((l) => l.group))];
  const groupLenses = (g: string) => lenses.filter((x) => x.group === g);
  const groupIcon = (g: string): IconName => GROUP_ICON[groupLenses(g)[0]?.id] ?? "star";
  const buttons = new Map<string, HTMLButtonElement[]>();
  const lensBtn = (l: Lens, reg = true): HTMLButtonElement => {
    
    const b = document.createElement("button");
    b.className = "lens-btn";
    b.innerHTML = `<span class="sw" style="background:${gradientCss(l.palette)}"></span><span>${l.label}</span>${l.level === "muni" ? `<span class="lvl">${t("municipal")}</span>` : ""}`;
    b.onclick = () => {
      select(state.lens?.id === l.id ? null : l);
      if (isMobile()) setOpen(false); // show the painted map
      else closeFly();
    };
    b.dataset.id = l.id;
    if (reg) (buttons.get(l.id) ?? buttons.set(l.id, []).get(l.id)!).push(b);
    return b;
  };
  for (const g of groups) { // phone sheet: the full grouped list
    const h = document.createElement("div");
    h.className = "lens-group";
    h.textContent = g;
    panel.append(h);
    for (const l of groupLenses(g)) panel.append(lensBtn(l));
  }

  // ---- desktop rail + flyout ----
  const rail = document.createElement("div");
  rail.className = "lens-rail";
  rail.setAttribute("role", "toolbar");
  rail.setAttribute("aria-orientation", "vertical");
  rail.setAttribute("aria-label", t("Lenses"));
  const railBtn = (cls: string, ic: IconName, label: string): HTMLButtonElement => {
    const b = document.createElement("button");
    b.className = `rail-btn ${cls}`;
    b.innerHTML = icon(ic);
    b.title = b.ariaLabel = label;
    return b;
  };
  const noneBtn = railBtn("none", "layers", t("No lens (terrain)"));
  noneBtn.onclick = () => { select(null); closeFly(); };
  rail.append(noneBtn);
  const sep = document.createElement("div");
  sep.className = "rail-sep";
  rail.append(sep);
  const groupBtns = new Map<string, HTMLButtonElement>();
  for (const g of groups) {
    const b = railBtn("grp", groupIcon(g), g);
    b.setAttribute("aria-haspopup", "true");
    b.setAttribute("aria-expanded", "false");
    groupBtns.set(g, b);
    rail.append(b);
  }
  const fly = document.createElement("div");
  fly.className = "lens-fly";
  fly.setAttribute("role", "menu");
  const chip = document.createElement("div");
  chip.className = "lens-chip";
  chip.hidden = true;
  const legend = document.createElement("div");
  legend.className = "legend";
  legend.hidden = true;
  document.body.append(rail, fly, chip, legend);
  const chipClear = document.createElement("button");
  chipClear.innerHTML = icon("close");
  chipClear.title = chipClear.ariaLabel = t("Clear lens (Esc)");
  chipClear.onclick = () => select(null);
  const chipTxt = document.createElement("span");
  chipTxt.style.display = "contents";
  chip.append(chipTxt, chipClear);

  let flyGroup: string | null = null;
  let closeTimer = 0;
  function openFly(g: string, focus = false): void {
    clearTimeout(closeTimer);
    if (flyGroup !== g) {
      flyGroup = g;
      fly.innerHTML = `<div class="fly-title">${icon(groupIcon(g), "ic")}${g}<span class="kbd">L</span></div>`;
      for (const l of groupLenses(g)) fly.append(lensBtn2(l));
    }
    for (const [k, b] of groupBtns) { b.classList.toggle("open", k === g); b.setAttribute("aria-expanded", String(k === g)); }
    const r = groupBtns.get(g)!.getBoundingClientRect();
    fly.style.top = `${Math.max(8, Math.min(r.top - 4, innerHeight - 12 - Math.min(fly.scrollHeight, innerHeight - 80)))}px`;
    fly.classList.add("show");
    if (focus) (fly.querySelector<HTMLElement>(".lens-btn.on") ?? fly.querySelector<HTMLElement>(".lens-btn"))?.focus();
  }
  // flyout buttons are rebuilt per group, so keep their "on" state in sync through lensBtn registry
  function lensBtn2(l: Lens): HTMLButtonElement {
    const b = lensBtn(l, false);
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", String(state.lens?.id === l.id));
    b.classList.toggle("on", state.lens?.id === l.id);
    return b;
  }
  function closeFly(): void {
    clearTimeout(closeTimer);
    fly.classList.remove("show");
    flyGroup = null;
    for (const b of groupBtns.values()) { b.classList.remove("open"); b.setAttribute("aria-expanded", "false"); }
  }
  const scheduleClose = () => { clearTimeout(closeTimer); closeTimer = window.setTimeout(closeFly, 280); };
  for (const [g, b] of groupBtns) {
    b.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") openFly(g); });
    b.addEventListener("click", () => (flyGroup === g ? closeFly() : openFly(g, true)));
  }
  for (const el of [rail, fly]) {
    el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") clearTimeout(closeTimer); });
    el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && flyGroup) scheduleClose(); });
  }
  // arrow-key navigation: rail (up/down, right opens) and flyout (up/down, left/esc closes)
  rail.addEventListener("keydown", (e) => {
    const all = [noneBtn, ...groupBtns.values()];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length];
      n.focus();
      const g = [...groupBtns].find(([, b]) => b === n)?.[0];
      if (g && flyGroup) openFly(g); else if (flyGroup) closeFly();
    } else if (e.key === "ArrowRight" && i > 0) {
      e.preventDefault();
      openFly([...groupBtns.keys()][i - 1], true);
    }
  });
  fly.addEventListener("keydown", (e) => {
    const items = [...fly.querySelectorAll<HTMLElement>(".lens-btn")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const g = flyGroup;
      closeFly();
      if (g) groupBtns.get(g)?.focus();
    }
  });

  function select(l: Lens | null, group?: string): void {
    state.lens = l;
    for (const [id, bs] of buttons) for (const b of bs) { b.classList.toggle("on", id === l?.id); b.setAttribute("aria-checked", String(id === l?.id)); }
    for (const b of fly.querySelectorAll<HTMLButtonElement>(".lens-btn")) { const on = b.dataset.id === l?.id; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }
    syncRail(l);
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

  function syncRail(l: Lens | null): void {
    noneBtn.classList.toggle("active", !l);
    for (const [g, b] of groupBtns) b.classList.toggle("active", g === l?.group);
    chip.hidden = !l;
    if (l) chipTxt.innerHTML = `<span class="sw" style="background:${gradientCss(l.palette)}"></span><span class="nm">${l.label}</span>`;
    // custom lenses (explorer) may not be in the list; fall back to the generic lens icon
    chip.title = l ? `${l.group} · ${l.label}` : "";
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

  // ---- lens wheel: Shift+wheel / Alt+Up/Down cycle through [none, ...lenses] with a toast ----
  const cycleList: (Lens | null)[] = [null, ...groups.flatMap(groupLenses)]; // same order as the rail
  const toast = document.createElement("div");
  toast.className = "lens-toast";
  toast.setAttribute("role", "status");
  document.body.append(toast);
  let toastTimer = 0;
  function showToast(l: Lens | null): void {
    let ramp = "";
    if (l?.scale === "categorical") ramp = (l.categories ?? []).map((_, i) => `<i style="background:${PALETTES.categorical[i]}"></i>`).join("");
    else if (l) ramp = `<i style="background:${gradientCss(l.palette)}"></i>`;
    toast.innerHTML = `${icon(l ? groupIcon(l.group) : "layers")}<div class="tn">${l ? l.label : t("No lens (terrain)")}</div>
      <div class="tg">${l ? l.group : t("Lenses")}</div>${ramp ? `<div class="tr">${ramp}</div>` : ""}`;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 1200);
  }
  function cycle(dir: 1 | -1): void {
    let i = cycleList.findIndex((l) => l?.id === state.lens?.id);
    if (i < 0) i = state.lens ? 0 : 0; // custom lens: restart from "none"
    const l = cycleList[(i + dir + cycleList.length) % cycleList.length];
    select(l);
    showToast(l);
  }
  let acc = 0, accT = 0;
  window.addEventListener("wheel", (e) => {
    if (!e.shiftKey || (e.target as HTMLElement | null)?.id !== "overlay") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const mul = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const d = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * mul;
    const now = performance.now();
    if (now - accT > 250) acc = 0;
    accT = now;
    acc += d;
    if (Math.abs(acc) >= 60) { cycle(acc > 0 ? 1 : -1); acc = 0; accT = now + 120; } // brief dead time so one notch = one step
  }, { capture: true, passive: false });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (flyGroup) { const g = flyGroup; const had = fly.contains(document.activeElement); closeFly(); if (had) groupBtns.get(g)?.focus(); return; }
      select(null);
    }
    const tg = e.target as HTMLElement;
    if (tg.tagName === "INPUT" || tg.tagName === "SELECT" || tg.tagName === "TEXTAREA") return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      cycle(e.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isMobile()) setOpen(!panel.classList.contains("open"));
      else if (flyGroup) closeFly();
      else openFly(state.lens && groups.includes(state.lens.group) ? state.lens.group : groups[0], true);
    }
  });
  const selectById = (id: string | null, g?: string) => select(id ? lenses.find((l) => l.id === id) ?? null : null, g);
  (window as unknown as Record<string, unknown>).__lens = selectById;
  return { state, select: (id) => selectById(id), custom: (l) => select(l) };
}
