import { LANG, nf, t, tr } from "./i18n";
// Explorer: any municipal column as a sortable table and a scatter plot, linked to the map.
import type { World } from "./data";
import type { CityViewData } from "./cityview";
import type { Lens } from "./lenses";
import { esc, type Drawer } from "./ui";

interface Column {
  id: string;
  label: string;
  group: string;
  unit: string;
  source: string;
  values: (number | null)[];
  share?: boolean;      // format as %
  census?: boolean;     // derived from census breakdowns: low coverage in the 4 ASK-estimated municipalities
  estimate?: boolean;   // modelled
}

export function buildColumns(w: World, cv: CityViewData, lenses: Lens[]): Column[] {
  const M = w.munis;
  const cols: Column[] = [];
  const add = (c: Omit<Column, "values">, f: (i: number) => number | null) =>
    cols.push({ ...c, values: M.map((_, i) => { const v = f(i); return v === null || !Number.isFinite(v) ? null : v; }) });
  const ASK = "ASK Census 2024";
  add({ id: "pop", label: tr("Population", "Popullsia"), group: tr("People", "Njerëzit"), unit: "people", source: `${ASK} (with estimation)` }, (i) => M[i].pop);
  add({ id: "popEnum", label: tr("Population counted", "Popullsia e numëruar"), group: tr("People", "Njerëzit"), unit: "people", source: `${ASK} (enumerated)` }, (i) => M[i].popEnumerated);
  add({ id: "density", label: tr("Population density", "Dendësia e popullsisë"), group: tr("People", "Njerëzit"), unit: "people/km²", source: ASK }, (i) => M[i].pop / M[i].areaKm2);
  add({ id: "hhsize", label: tr("Average household size", "Madhësia mesatare e ekonomisë familjare"), group: tr("People", "Njerëzit"), unit: "people", source: `${ASK}, census2024_52`, census: true }, (i) => M[i].popEnumerated / M[i].households);
  add({ id: "young", label: tr("Aged 0–14", "Mosha 0–14"), group: tr("People", "Njerëzit"), unit: "share", share: true, source: `${ASK}, tab04census` }, (i) => M[i].age["0-14"] / M[i].pop);
  add({ id: "old", label: tr("Aged 65+", "Mosha 65+"), group: tr("People", "Njerëzit"), unit: "share", share: true, source: `${ASK}, tab04census` }, (i) => M[i].age["65+"] / M[i].pop);
  add({ id: "tertiary", label: tr("Tertiary education (15+)", "Arsimi i lartë (15+)"), group: tr("People", "Njerëzit"), unit: "share", share: true, source: `${ASK}, tabcensusedu3`, census: true }, (i) => M[i].edu.tertiary / M[i].edu.pop15);
  add({ id: "noedu", label: tr("No completed education (15+)", "Pa shkollim të përfunduar (15+)"), group: tr("People", "Njerëzit"), unit: "share", share: true, source: `${ASK}, tabcensusedu3`, census: true }, (i) => M[i].edu.none / M[i].edu.pop15);
  add({ id: "emprate", label: tr("Employed / population 15–64", "Të punësuar / popullsia 15–64"), group: tr("Economy", "Ekonomia"), unit: "share", share: true, source: `${ASK}, lc13ensus`, census: true }, (i) => M[i].employmentTotal / M[i].age["15-64"]);
  add({ id: "gold", label: tr("Gold (GDP estimate)", "Ari (BPV e vlerësuar)"), group: tr("Economy", "Ekonomia"), unit: "k€", source: "Gold model (estimate)", estimate: true }, (i) => M[i].gold);
  add({ id: "goldpc", label: tr("Gold per person (estimate)", "Ari për banor (vlerësim)"), group: tr("Economy", "Ekonomia"), unit: "€", source: "Gold model (estimate)", estimate: true }, (i) => M[i].goldPerCapita);
  for (const [s, name] of Object.entries(w.sections.names)) {
    add({ id: `emp_${s}`, label: `${tr("Jobs share", "Pjesa e punësimit")}: ${LANG === "sq" ? w.sections.namesSq?.[s] ?? name : name}`, group: tr("Jobs by sector", "Punësimi sipas sektorëve"), unit: "share", share: true, source: `${ASK}, lc13ensus`, census: true },
      (i) => M[i].employment[s] / M[i].employmentTotal);
  }
  add({ id: "food", label: tr("Cropland & orchards", "Tokë bujqësore dhe pemishte"), group: tr("Land", "Toka"), unit: "ha", source: "ESA WorldCover 2021 + OSM" }, (i) => cv.munis[i].food.value);
  add({ id: "mw", label: tr("Power capacity (net)", "Kapaciteti energjetik (neto)"), group: tr("Infrastructure", "Infrastruktura"), unit: "MW", source: "ERO 2025, located units" }, (i) => M[i].powerMwNet);
  add({ id: "mines", label: tr("Mine & quarry land", "Tokë minierash dhe guroresh"), group: tr("Infrastructure", "Infrastruktura"), unit: "ha", source: "OpenStreetMap" }, (i) => cv.munis[i].production.mineHa);
  add({ id: "bdens", label: tr("Buildings per km²", "Ndërtesa për km²"), group: tr("Land", "Toka"), unit: "/km²", source: "OpenStreetMap" }, (i) => M[i].buildings / M[i].areaKm2);
  add({ id: "protected", label: tr("Protected land", "Tokë e mbrojtur"), group: tr("Land", "Toka"), unit: "share", share: true, source: "OpenStreetMap" }, (i) => cv.munis[i].protectedHa / 100 / M[i].areaKm2);
  add({ id: "heritage", label: tr("Listed heritage sites", "Vende trashëgimie"), group: tr("Culture", "Kultura"), unit: "sites", source: "Wikidata" }, (i) => cv.munis[i].culture.value);
  add({ id: "unis", label: tr("University/college features", "Objekte universitare"), group: tr("Culture", "Kultura"), unit: "features", source: "OpenStreetMap" }, (i) => cv.munis[i].science.universities);
  add({ id: "hosp", label: tr("Hospital features", "Objekte spitalore"), group: tr("Culture", "Kultura"), unit: "features", source: "OpenStreetMap" }, (i) => cv.munis[i].hospitals);
  // municipal means of hex lenses
  const mean = (id: string, label: string, group: string, weightByPop = false) => {
    const l = lenses.find((x) => x.id === id);
    if (!l || !l.values) return;
    const sum = new Float64Array(M.length), wsum = new Float64Array(M.length);
    for (let h = 0; h < w.hex.count; h++) {
      const v = l.values[h];
      if (v === null) continue;
      const wt = weightByPop ? w.stats.pop[h] : 1;
      sum[w.hex.muni[h]] += v * wt; wsum[w.hex.muni[h]] += wt;
    }
    add({ id: `mean_${id}`, label, group, unit: l.unit, source: l.source, share: l.share }, (i) => (wsum[i] ? sum[i] / wsum[i] : null));
  };
  mean("temperature", tr("Mean temperature (area mean)", "Temperatura mesatare (mesatare e sipërfaqes)"), tr("Climate", "Klima"));
  mean("precipitation", tr("Precipitation (area mean)", "Reshjet (mesatare e sipërfaqes)"), tr("Climate", "Klima"));
  mean("flood", tr("Flood-prone land (area mean)", "Toka e rrezikuar nga përmbytjet (mesatare)"), tr("Hazards", "Rreziqet"));
  mean("seismic", tr("Earthquake PGA (population-weighted)", "PGA e tërmeteve (e peshuar me popullsinë)"), tr("Hazards", "Rreziqet"), true);
  mean("nightlights", tr("Night lights (area mean)", "Dritat e natës (mesatare e sipërfaqes)"), tr("Economy", "Ekonomia"));
  const eth = lenses.find((x) => x.id === "ethnicity");
  for (const [g, v] of Object.entries(eth?.groups ?? {})) {
    add({ id: `eth_${g}`, label: tr(`Census: ${g.replace(/_/g, " ")} share`, `Regjistrimi: pjesa ${g.replace(/_/g, " ")}`), group: tr("Census (neutral)", "Regjistrimi (neutral)"), unit: "share", share: true, source: `${ASK}, census2024_63` }, (i) => v[i]);
  }
  return cols;
}

const fmt = (c: Column, v: number | null) => {
  if (v === null) return "–";
  if (c.share) return `${nf(v * 100, 1)}%`;
  if (Math.abs(v) >= 100) return nf(v);
  if (Math.abs(v) >= 10) return nf(v, 1);
  return nf(v, 2);
};

export function openExplorer(
  drawer: Drawer, w: World, cols: Column[],
  hooks: { highlight: (m: number) => void; open: (m: number) => void; paint: (l: Lens | null) => void },
): void {
  let xId = "tertiary", yId = "goldpc", sortBy: "name" | "x" | "y" = "x", desc = true, hover = -1;
  const low = new Set(w.munis.filter((m) => m.askEstimate).map((m) => m.id));
  const opts = (sel: string) => {
    const groups = [...new Set(cols.map((c) => c.group))];
    return groups.map((g) => `<optgroup label="${esc(g)}">${cols.filter((c) => c.group === g)
      .map((c) => `<option value="${c.id}"${c.id === sel ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</optgroup>`).join("");
  };
  const body = drawer.open("explorer", `${t("Explorer")} <small>${t("38 municipalities")}</small>`, `
    <div class="ex-controls">
      <label>X <select class="ex-x">${opts(xId)}</select></label>
      <label>Y <select class="ex-y">${opts(yId)}</select></label>
      <button class="ex-paint" title="${t("Show X as a lens on the map")}">${t("Paint X on map")}</button>
    </div>
    <div class="ex-plot"></div><div class="ex-meta"></div><div class="ex-table"></div>`);
  drawer.el.classList.add("wide");
  const prevClose = drawer.onClose;
  drawer.onClose = () => { drawer.el.classList.remove("wide"); hooks.highlight(-1); prevClose?.(); };

  const col = (id: string) => cols.find((c) => c.id === id)!;
  const render = () => {
    const X = col(xId), Y = col(yId);
    // scatter
    const W = 560, H = 300, P = { l: 56, r: 14, t: 12, b: 38 };
    const pts = w.munis.map((m, i) => ({ i, x: X.values[i], y: Y.values[i], m }))
      .filter((p): p is { i: number; x: number; y: number; m: typeof p.m } => p.x !== null && p.y !== null);
    // pad the range, but never below zero for data that can't be negative
    const ext = (a: number[]) => {
      const lo = Math.min(...a), hi = Math.max(...a), pad = (hi - lo || 1) * 0.06;
      return [lo >= 0 ? Math.max(0, lo - pad) : lo - pad, hi + pad];
    };
    const [x0, x1] = ext(pts.map((p) => p.x)), [y0, y1] = ext(pts.map((p) => p.y));
    const sx = (v: number) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r);
    const sy = (v: number) => H - P.b - ((v - y0) / (y1 - y0)) * (H - P.t - P.b);
    const ticks = (a: number, b: number) => [0, 0.25, 0.5, 0.75, 1].map((t) => a + t * (b - a));
    // Pearson correlation (on points shown)
    const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
    const r = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) /
      Math.sqrt(pts.reduce((s, p) => s + (p.x - mx) ** 2, 0) * pts.reduce((s, p) => s + (p.y - my) ** 2, 0) || 1);
    body.querySelector(".ex-plot")!.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="scatter">
        ${ticks(x0, x1).map((v) => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${P.t}" y2="${H - P.b}" class="grid"/><text x="${sx(v)}" y="${H - P.b + 14}" class="tick" text-anchor="middle">${fmt(X, v)}</text>`).join("")}
        ${ticks(y0, y1).map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${sy(v)}" y2="${sy(v)}" class="grid"/><text x="${P.l - 5}" y="${sy(v) + 3}" class="tick" text-anchor="end">${fmt(Y, v)}</text>`).join("")}
        <text x="${(P.l + W - P.r) / 2}" y="${H - 4}" class="axis" text-anchor="middle">${esc(X.label)}</text>
        <text x="12" y="${(P.t + H - P.b) / 2}" class="axis" text-anchor="middle" transform="rotate(-90 12 ${(P.t + H - P.b) / 2})">${esc(Y.label)}</text>
        ${pts.map((p) => `<circle data-i="${p.i}" cx="${sx(p.x)}" cy="${sy(p.y)}" r="${p.i === hover ? 7 : 4.5}"
          class="pt${low.has(p.i) && (X.census || Y.census || X.estimate || Y.estimate) ? " low" : ""}${p.i === hover ? " hov" : ""}"><title>${esc(p.m.nameSq)}: ${fmt(X, p.x)} · ${fmt(Y, p.y)}</title></circle>`).join("")}
        ${hover >= 0 && X.values[hover] !== null && Y.values[hover] !== null ? `<text x="${sx(X.values[hover]!) + 9}" y="${sy(Y.values[hover]!) - 8}" class="lbl">${esc(w.munis[hover].nameSq)}</text>` : ""}
      </svg>`;
    body.querySelector(".ex-meta")!.innerHTML = `
      <div>r = ${nf(r, 2)} <span class="muted">(Pearson, ${n} ${t("municipalities")}; ${t("correlation, not cause")})</span></div>
      <div class="src">X: ${esc(X.source)}${X.estimate ? ` · ${t("estimate")}` : ""} · Y: ${esc(Y.source)}${Y.estimate ? ` · ${t("estimate")}` : ""}</div>
      ${(X.census || Y.census || X.estimate || Y.estimate) ? `<div class="src">${t("Hollow points: ASK-estimated municipalities (census breakdowns have low coverage).")}</div>` : ""}`;
    // table
    const rows = w.munis.map((m, i) => ({ i, name: m.nameSq, x: X.values[i], y: Y.values[i] }));
    rows.sort((a, b) => {
      const k = sortBy;
      const va = k === "name" ? a.name : a[k], vb = k === "name" ? b.name : b[k];
      if (va === null) return 1;
      if (vb === null) return -1;
      const c = typeof va === "string" ? va.localeCompare(vb as string) : (va as number) - (vb as number);
      return desc ? -c : c;
    });
    const arrow = (k: string) => (sortBy === k ? (desc ? " ▼" : " ▲") : "");
    body.querySelector(".ex-table")!.innerHTML = `<table class="ex">
      <thead><tr><th>#</th><th data-k="name">${t("Municipality")}${arrow("name")}</th><th data-k="x">${esc(X.label)}${arrow("x")}</th><th data-k="y">${esc(Y.label)}${arrow("y")}</th></tr></thead>
      <tbody>${rows.map((r, k) => `<tr data-i="${r.i}" class="${r.i === hover ? "hov" : ""}"><td>${k + 1}</td><td>${esc(r.name)}${low.has(r.i) ? " *" : ""}</td><td>${fmt(X, r.x)}</td><td>${fmt(Y, r.y)}</td></tr>`).join("")}</tbody></table>
      <p class="src">${t("* ASK population estimate (low census enumeration). Click a row or point to open the City View.")}</p>`;
    body.querySelectorAll<HTMLElement>("th[data-k]").forEach((th) => th.addEventListener("click", () => {
      const k = th.dataset.k as typeof sortBy;
      desc = sortBy === k ? !desc : k !== "name";
      sortBy = k;
      render();
    }));
    body.querySelectorAll<SVGElement | HTMLElement>("[data-i]").forEach((el) => {
      el.addEventListener("mouseenter", () => setHover(Number(el.dataset.i)));
      el.addEventListener("click", () => hooks.open(Number(el.dataset.i)));
    });
  };
  const setHover = (i: number) => {
    if (i === hover) return;
    hover = i;
    hooks.highlight(i);
    render();
  };
  body.querySelector(".ex-x")!.addEventListener("change", (e) => { xId = (e.target as HTMLSelectElement).value; render(); });
  body.querySelector(".ex-y")!.addEventListener("change", (e) => { yId = (e.target as HTMLSelectElement).value; render(); });
  body.querySelector(".ex-paint")!.addEventListener("click", () => {
    const X = col(xId);
    hooks.paint({
      id: `explorer_${X.id}`, label: X.label, group: "Explorer", level: "muni", values: X.values, unit: X.share ? tr("share", "pjesë") : X.unit, share: X.share,
      scale: "linear", palette: "gold", source: X.source, note: t("Painted from the Explorer."), missing: X.values.filter((v) => v === null).length,
      min: null, max: null, nullMeans: "missing", lowCoverage: X.census || X.estimate ? [...low] : [],
    });
  });
  render();
  (body as HTMLElement & { setHover?: (i: number) => void }).setHover = setHover;
}
