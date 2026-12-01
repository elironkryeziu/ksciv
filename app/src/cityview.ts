// City View: everything known about one municipality, with every number's source.
import { fmtEur, type World } from "./data";
import { DISTRICT_ICON } from "./cities";
import { esc, type Drawer } from "./ui";

export interface CityViewData {
  munis: {
    id: number;
    food: { value: number; unit: string; rank: number; agriWorkers: number };
    production: { value: number; unit: string; rank: number; mwNet: number; mineHa: number; miningWorkers: number };
    gold: { value: number; unit: string; rank: number; perCapita: number };
    science: { value: number; unit: string; rank: number; universities: number };
    culture: { value: number; unit: string; rank: number; wonders: { name: string; kind: string; rank: number; qid: string }[] };
    hospitals: number;
    protectedHa: number;
  }[];
  settlements: { m: number; n: string; sr: string | null; p: number | null; h: number | null; loc: string }[];
  universityNames: Record<string, string[]>;
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "–");
const n = (v: number | null | undefined) => (v === null || v === undefined ? "–" : Math.round(v).toLocaleString());

function bars(rows: { label: string; value: number; note?: string }[], fmt: (v: number) => string, color: string): string {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return `<div class="bars">${rows.map((r) => `
    <div class="bar-row"><span class="bar-label" title="${esc(r.label)}">${esc(r.label)}</span>
      <span class="bar-track"><span class="bar" style="width:${(100 * r.value) / max}%;background:${color}"></span></span>
      <span class="bar-val">${fmt(r.value)}${r.note ? `<small> ${r.note}</small>` : ""}</span></div>`).join("")}</div>`;
}

export function openCityView(drawer: Drawer, w: World, cv: CityViewData, muniId: number): void {
  const m = w.munis[muniId];
  const y = cv.munis[muniId];
  const city = w.cities.find((c) => c.muni === muniId)!;
  const names = w.sections.names;
  const yieldTile = (icon: string, label: string, value: string, unit: string, rank: number, extra = "") =>
    `<div class="yield"><div class="y-icon">${icon}</div><div class="y-val">${value}</div><div class="y-label">${label}</div>
     <div class="y-unit">${unit}</div><div class="y-rank">#${rank} of 38</div>${extra ? `<div class="y-extra">${extra}</div>` : ""}</div>`;

  const districts = m.districts.length
    ? m.districts.map((d) => {
      const ic = DISTRICT_ICON[d.type] ?? { glyph: "?", color: "#666" };
      const ev = d.evidence.map((e) => {
        if (String(e.basis).startsWith("employment")) return `${n(e.workers as number)} workers in ${esc(e.sectionName)} · LQ ${e.lq}${e.basis !== "employment" ? " (most specialised sector)" : ""}`;
        if (e.mwNet) return `${esc(e.facility)} · ${e.mwNet} MW net · ${esc(e.source)}`;
        if (e.iata) return `${esc(e.facility)} (${esc(e.iata)}) · ${esc(e.source)}`;
        if (e.mineHa) return `${e.mineHa} ha of mine/quarry land${e.resource ? ` · ${esc(e.resource)}` : ""} · ${esc(e.source)}`;
        return "";
      }).filter(Boolean).join("<br>");
      return `<div class="district"><span class="d-icon" style="background:${ic.color}">${ic.glyph}</span><div><b>${esc(d.type)}</b><div class="d-ev">${ev}</div></div></div>`;
    }).join("")
    : `<p class="muted">No sector reaches 100 workers in the census count here${m.askEstimate ? " (low enumeration, see the data notes)" : ""}, so no district is granted.</p>`;

  const goldRows = Object.entries(m.goldBySector).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([s, v]) => ({ label: names[s], value: v, note: `${n(m.employment[s])} jobs` }));
  const sett = cv.settlements.filter((s) => s.m === muniId).sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
  const plants = w.plants.filter((p) => p.hex !== null && w.hex.muni[p.hex] === muniId);
  const eth = Object.entries(m.ethnicity).filter(([, v]) => (v ?? 0) > 0).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const unis = cv.universityNames[String(muniId)] ?? [];

  const html = `
    <div class="cv-head">
      <div class="cv-names"><div class="cv-sq">${esc(m.nameSq)}</div><div class="cv-sr">${esc(m.nameSrLatn)} · ${esc(m.nameSr)}</div></div>
      <div class="cv-pop"><div class="cv-pop-n">${n(m.pop)}${m.askEstimate ? "*" : ""}</div><div class="cv-pop-l">people (2024)</div></div>
    </div>
    ${m.askEstimate ? `<div class="flag">* ASK estimate. The 2024 census counted ${n(m.popEnumerated)} people here; ASK publishes ${n(m.pop)} "with estimation". Breakdowns below use the counted figures and have low coverage.</div>` : ""}
    <p class="muted">Seat: ${esc(city.seat)} (${n(city.seatPop)} counted) · ${m.areaKm2} km² · ${n(m.households)} households · ${m.settlements} settlements (${m.settlementsLocated} on the map)</p>

    <div class="yields">
      ${yieldTile("🌾", "Food", n(y.food.value), y.food.unit, y.food.rank, `${n(y.food.agriWorkers)} farm jobs`)}
      ${yieldTile("⚒", "Production", n(y.production.value), y.production.unit, y.production.rank,
        `${y.production.mwNet ? `${y.production.mwNet} MW · ` : ""}${y.production.mineHa ? `${n(y.production.mineHa)} ha mines` : ""}`)}
      ${yieldTile("💰", "Gold", fmtEur(y.gold.value), "GDP estimate", y.gold.rank, `€${n(y.gold.perCapita)} / person${m.goldConfidence === "low" ? " · low confidence" : ""}`)}
      ${yieldTile("🔬", "Science", n(y.science.value), "tertiary-educated 15+", y.science.rank, `${y.science.universities} university/college features (OSM)`)}
      ${yieldTile("🎭", "Culture", n(y.culture.value), "listed heritage sites", y.culture.rank, y.culture.wonders.length ? `${y.culture.wonders.length} wonder${y.culture.wonders.length > 1 ? "s" : ""}` : "")}
    </div>

    <h3>Districts</h3>${districts}
    ${y.culture.wonders.length ? `<h3>Wonders</h3><ul class="plain">${y.culture.wonders.map((x) => `<li>${x.kind === "natural" ? "★" : "♜"} ${esc(x.name)} <small>#${x.rank} ${x.kind}</small></li>`).join("")}</ul>` : ""}

    <h3>Gold by sector <span class="est">estimate</span></h3>
    ${bars(goldRows, fmtEur, "#d9a630")}
    <p class="src">Model: ASK GDP 2024 by sector, split by census employment (place of residence). Jobs = census 2024 employed residents aged 15–64. Commuting is not captured.</p>

    <h3>People</h3>
    ${bars([
      { label: "0–14", value: m.age["0-14"], note: pct(m.age["0-14"], m.pop) },
      { label: "15–64", value: m.age["15-64"], note: pct(m.age["15-64"], m.pop) },
      { label: "65+", value: m.age["65+"], note: pct(m.age["65+"], m.pop) },
    ], (v) => n(v), "#8fb0d8")}
    <table class="kv">
      <tr><td>Tertiary education (15+)</td><td>${pct(m.edu.tertiary, m.edu.pop15)}</td></tr>
      <tr><td>No completed level (15+)</td><td>${pct(m.edu.none, m.edu.pop15)}</td></tr>
      <tr><td>Average household size</td><td>${m.households ? (m.popEnumerated / m.households).toFixed(2) : "–"}</td></tr>
      <tr><td>Employed residents 15–64</td><td>${n(m.employmentTotal)}</td></tr>
      <tr><td>Hospital features (OSM)</td><td>${y.hospitals}</td></tr>
      <tr><td>Protected land</td><td>${n(y.protectedHa)} ha</td></tr>
    </table>
    ${unis.length ? `<details><summary>University / college features (${unis.length})</summary><ul class="plain">${unis.map((u) => `<li>${esc(u)}</li>`).join("")}</ul></details>` : ""}
    <details><summary>Census: ethnic affiliation (neutral census table)</summary>
      ${bars(eth.map(([k, v]) => ({ label: k.replace(/_/g, " "), value: v ?? 0, note: pct(v ?? 0, m.pop) })), n, "#9a86c2")}
      <p class="src">ASK census2024_63 (with estimation). Shown for information only; not used in any game mechanic.</p></details>

    ${plants.length ? `<h3>Power plants (ERO 2025)</h3><table class="kv">${plants.map((p) => `<tr><td>${esc(p.unit)} <small>${esc(p.source)} · ${p.year}${p.precision !== "OSM feature" ? ` · located by ${esc(p.precision)}` : ""}</small></td><td>${p.netMw} MW</td></tr>`).join("")}</table>` : ""}

    <h3>Settlements <small>${sett.length}</small></h3>
    <table class="kv sett">${sett.slice(0, 15).map((s) => `<tr><td>${esc(s.n)}${s.sr ? ` <small>${esc(s.sr)}</small>` : ""}${s.loc === "unlocated" ? ' <span class="warn" title="Not found on OpenStreetMap; its people are spread across the municipality by building count">≈</span>' : ""}</td><td>${n(s.p)}</td></tr>`).join("")}</table>
    ${sett.length > 15 ? `<details><summary>All ${sett.length} settlements</summary><table class="kv sett">${sett.slice(15).map((s) => `<tr><td>${esc(s.n)}</td><td>${n(s.p)}</td></tr>`).join("")}</table></details>` : ""}

    <h3>Data notes</h3>
    <ul class="plain notes">
      <li>Population: ASK Census 2024${m.askEstimate ? " (ASK estimate, low enumeration)" : ""}. Settlements: ASK 2024 settlement tables.</li>
      <li>Gold is a modelled estimate (Kosovo publishes no municipal GDP). Total for all 38 municipalities = ASK 2024 GDP €${(w.munis.reduce((a, x) => a + x.gold, 0) / 1e6).toFixed(2)}bn.</li>
      <li>${m.settlements - m.settlementsLocated} settlement(s) could not be placed on the map.</li>
    </ul>`;
  drawer.open("city", `${esc(m.nameSq)} <small>City View</small>`, html);
}
