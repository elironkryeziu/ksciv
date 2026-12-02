// City View: everything known about one municipality, with every number's source.
import { fmtEur, sectionName, type World } from "./data";
import { DISTRICT_ICON, YIELD_COLOR } from "./cities";
import { icon, type IconName } from "./icons";
import { dec, LANG, nf, pickSq, t, tr } from "./i18n";
import { esc, type Drawer } from "./ui";
import { stepBarHtml, wireStepBar, type StepInfo } from "./nav";

export interface CityViewData {
  munis: {
    id: number;
    food: { value: number; unit: string; rank: number; agriWorkers: number };
    production: { value: number; unit: string; rank: number; mwNet: number; mineHa: number; miningWorkers: number };
    gold: { value: number; unit: string; rank: number; perCapita: number };
    science: { value: number; unit: string; rank: number; universities: number };
    culture: { value: number; unit: string; rank: number; wonders: { name: string; nameSq?: string; kind: string; rank: number; qid: string }[] };
    hospitals: number;
    protectedHa: number;
    roadsKm: { motorway: number; trunk: number; primary: number; rail: number };
    protectedNames: string[];
  }[];
  settlements: { m: number; n: string; sr: string | null; p: number | null; h: number | null; loc: string }[];
  universityNames: Record<string, string[]>;
}

const pct = (a: number, b: number) => (b ? `${nf((100 * a) / b, 1)}%` : "–");
const n = (v: number | null | undefined) => (v === null || v === undefined ? "–" : nf(v));

function bars(rows: { label: string; value: number; note?: string }[], fmt: (v: number) => string, color: string): string {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return `<div class="bars">${rows.map((r) => `
    <div class="bar-row"><span class="bar-label" title="${esc(r.label)}">${esc(r.label)}</span>
      <span class="bar-track"><span class="bar" style="width:${(100 * r.value) / max}%;background:${color}"></span></span>
      <span class="bar-val">${fmt(r.value)}${r.note ? `<small> ${r.note}</small>` : ""}</span></div>`).join("")}</div>`;
}

const sq = LANG === "sq";

export function openCityView(drawer: Drawer, w: World, cv: CityViewData, muniId: number, step?: StepInfo): void {
  const m = w.munis[muniId];
  const y = cv.munis[muniId];
  const city = w.cities.find((c) => c.muni === muniId)!;
  const yieldTile = (ic: IconName, label: string, value: string, unit: string, rank: number, extra = "") =>
    `<div class="yield"><div class="y-icon">${icon(ic, "ic", YIELD_COLOR[ic])}</div><div class="y-val">${value}</div><div class="y-label">${t(label)}</div>
     <div class="y-unit">${t(unit)}</div><div class="y-rank">#${rank} ${t("of 38")}</div>${extra ? `<div class="y-extra">${extra}</div>` : ""}</div>`;

  const districts = m.districts.length
    ? m.districts.map((d) => {
      const ic = DISTRICT_ICON[d.type] ?? { glyph: "dot" as IconName, color: "#666" };
      const ev = d.evidence.map((e) => {
        if (String(e.basis).startsWith("employment")) {
          const sec = sectionName(w, String(e.section));
          return `${n(e.workers as number)} ${t("workers in")} ${esc(sec)} · LQ ${dec(String(e.lq))}${e.basis !== "employment" ? ` (${t("most specialised sector")})` : ""}`;
        }
        if (e.mwNet) return `${esc(e.facility)} · ${nf(Number(e.mwNet), 1)} ${t("MW net")} · ${esc(e.source)}`;
        if (e.iata) return `${esc(e.facility)} (${esc(e.iata)}) · ${esc(e.source)}`;
        if (e.mineHa) return `${nf(Number(e.mineHa), 1)} ha ${t("of mine/quarry land")}${e.resource ? ` · ${esc(e.resource)}` : ""} · ${esc(e.source)}`;
        return "";
      }).filter(Boolean).join("<br>");
      return `<div class="district"><span class="d-icon" style="background:${ic.color}">${icon(ic.glyph)}</span><div><b>${esc(t(d.type))}</b><div class="d-ev">${ev}</div></div></div>`;
    }).join("")
    : `<p class="muted">${sq
      ? `Asnjë sektor nuk arrin 100 punëtorë në numërimin e regjistrimit këtu${m.askEstimate ? " (numërim i ulët, shih shënimet)" : ""}, prandaj nuk jepet asnjë zonë.`
      : `No sector reaches 100 workers in the census count here${m.askEstimate ? " (low enumeration, see the data notes)" : ""}, so no district is granted.`}</p>`;

  const goldRows = Object.entries(m.goldBySector).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([s, v]) => ({ label: sectionName(w, s), value: v, note: `${n(m.employment[s])} ${t("jobs")}` }));
  const sett = cv.settlements.filter((s) => s.m === muniId).sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
  const plants = w.plants.filter((p) => p.hex !== null && w.hex.muni[p.hex] === muniId);
  const eth = Object.entries(m.ethnicity).filter(([, v]) => (v ?? 0) > 0).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const unis = cv.universityNames[String(muniId)] ?? [];
  const nW = y.culture.wonders.length;
  const roads = w.cityRoads.links.filter((l) => l.a === muniId || l.b === muniId).sort((a, b) => a.minutes - b.minutes);
  const askNote = sq
    ? `* Vlerësim i ASK. Regjistrimi 2024 numëroi ${n(m.popEnumerated)} banorë këtu; ASK publikon ${n(m.pop)} "me vlerësim". Ndarjet më poshtë përdorin shifrat e numëruara dhe kanë mbulim të ulët.`
    : `* ASK estimate. The 2024 census counted ${n(m.popEnumerated)} people here; ASK publishes ${n(m.pop)} "with estimation". Breakdowns below use the counted figures and have low coverage.`;
  const totalGold = (w.munis.reduce((a, x) => a + x.gold, 0) / 1e6).toFixed(2);

  const html = `
    ${step ? stepBarHtml(step, tr("by population", "sipas popullsisë")) : ""}
    <div class="cv-head">
      <div class="cv-names"><div class="cv-sq">${esc(m.nameSq)}</div><div class="cv-sr">${esc(m.nameSrLatn)} · ${esc(m.nameSr)}</div></div>
      <div class="cv-pop"><div class="cv-pop-n">${n(m.pop)}${m.askEstimate ? "*" : ""}</div><div class="cv-pop-l">${t("people (2024)")}</div></div>
    </div>
    ${m.askEstimate ? `<div class="flag">${askNote}</div>` : ""}
    <p class="muted">${t("Seat")}: ${esc(city.seat)} (${n(city.seatPop)} ${t("counted")}) · ${dec(String(m.areaKm2))} km² · ${n(m.households)} ${t("households")} · ${m.settlements} ${t("settlements")} (${m.settlementsLocated} ${t("on the map")})</p>

    <div class="yields">
      ${yieldTile("wheat", "Food", n(y.food.value), y.food.unit, y.food.rank, `${n(y.food.agriWorkers)} ${t("farm jobs")}`)}
      ${yieldTile("gear", "Production", n(y.production.value), y.production.unit, y.production.rank,
        `${y.production.mwNet ? `${nf(y.production.mwNet, 1)} MW · ` : ""}${y.production.mineHa ? `${n(y.production.mineHa)} ${t("ha mines")}` : ""}`)}
      ${yieldTile("coins", "Gold", fmtEur(y.gold.value), "GDP estimate", y.gold.rank, `€${n(y.gold.perCapita)} ${t("/ person")}${m.goldConfidence === "low" ? ` · ${t("low confidence")}` : ""}`)}
      ${yieldTile("flask", "Science", n(y.science.value), "tertiary-educated 15+", y.science.rank, `${y.science.universities} ${t("university/college features (OSM)")}`)}
      ${yieldTile("mask", "Culture", n(y.culture.value), "listed heritage sites", y.culture.rank, nW ? `${nW} ${t(nW > 1 ? "wonders" : "wonder")}` : "")}
    </div>

    <h3>${t("Districts")}</h3>${districts}
    ${roads.length ? `<h3>${tr("Roads to neighbouring cities", "Rrugët drejt qyteteve fqinje")}</h3>
      <table class="kv">${roads.map((l) => `<tr><td>${esc(w.munis[l.a === muniId ? l.b : l.a].nameSq)}</td><td>${nf(l.km, 1)} km · ~${l.minutes} min</td></tr>`).join("")}</table>
      <p class="src">${esc(LANG === "sq" ? w.cityRoads.noteSq : w.cityRoads.note)}</p>` : ""}
    ${nW ? `<h3>${t("Wonders")}</h3><ul class="plain">${y.culture.wonders.map((x) => `<li>${x.kind === "natural" ? "★" : "♜"} ${esc(pickSq(x, "name"))} <small>#${x.rank}</small></li>`).join("")}</ul>` : ""}

    <h3>${t("Gold by sector")} <span class="est">${t("estimate")}</span></h3>
    ${bars(goldRows, fmtEur, "#d9a630")}
    <p class="src">${t("Model: ASK GDP 2024 by sector, split by census employment (place of residence). Jobs = census 2024 employed residents aged 15–64. Commuting is not captured.")}</p>

    <h3>${t("People")}</h3>
    ${bars([
      { label: "0–14", value: m.age["0-14"], note: pct(m.age["0-14"], m.pop) },
      { label: "15–64", value: m.age["15-64"], note: pct(m.age["15-64"], m.pop) },
      { label: "65+", value: m.age["65+"], note: pct(m.age["65+"], m.pop) },
    ], (v) => n(v), "#8fb0d8")}
    <table class="kv">
      <tr><td>${t("Tertiary education (15+)")}</td><td>${pct(m.edu.tertiary, m.edu.pop15)}</td></tr>
      <tr><td>${t("No completed level (15+)")}</td><td>${pct(m.edu.none, m.edu.pop15)}</td></tr>
      <tr><td>${t("Average household size")}</td><td>${m.households ? nf(m.popEnumerated / m.households, 2) : "–"}</td></tr>
      <tr><td>${t("Employed residents 15–64")}</td><td>${n(m.employmentTotal)}</td></tr>
      <tr><td>${t("Hospital features (OSM)")}</td><td>${y.hospitals}</td></tr>
      <tr><td>${t("Protected land")}</td><td>${n(y.protectedHa)} ha</td></tr>
    </table>
    ${unis.length ? `<details><summary>${t("University / college features")} (${unis.length})</summary><ul class="plain">${unis.map((u) => `<li>${esc(u)}</li>`).join("")}</ul></details>` : ""}
    <details><summary>${t("Census: ethnic affiliation (neutral census table)")}</summary>
      ${bars(eth.map(([k, v]) => ({ label: k.replace(/_/g, " "), value: v ?? 0, note: pct(v ?? 0, m.pop) })), n, "#9a86c2")}
      <p class="src">${t("ASK census2024_63 (with estimation). Shown for information only; not used in any game mechanic.")}</p></details>

    ${plants.length ? `<h3>${t("Power plants (ERO 2025)")}</h3><table class="kv">${plants.map((p) => `<tr><td>${esc(p.unit)} <small>${esc(p.source)} · ${p.year}${p.precision !== "OSM feature" ? ` · ${t("located by")} ${esc(p.precision)}` : ""}</small></td><td>${nf(p.netMw, 2)} MW</td></tr>`).join("")}</table>` : ""}

    <h3>${t("Settlements")} <small>${sett.length}</small></h3>
    <table class="kv sett">${sett.slice(0, 15).map((s) => `<tr><td>${esc(s.n)}${s.sr ? ` <small>${esc(s.sr)}</small>` : ""}${s.loc === "unlocated" ? ` <span class="warn" title="${t("Not found on OpenStreetMap; its people are spread across the municipality by building count")}">≈</span>` : ""}</td><td>${n(s.p)}</td></tr>`).join("")}</table>
    ${sett.length > 15 ? `<details><summary>${t("All {n} settlements", { n: sett.length })}</summary><table class="kv sett">${sett.slice(15).map((s) => `<tr><td>${esc(s.n)}</td><td>${n(s.p)}</td></tr>`).join("")}</table></details>` : ""}

    <h3>${t("Data notes")}</h3>
    <ul class="plain notes">${sq ? `
      <li>Popullsia: Regjistrimi ASK 2024${m.askEstimate ? " (vlerësim i ASK, numërim i ulët)" : ""}. Vendbanimet: tabelat e vendbanimeve ASK 2024.</li>
      <li>Ari është vlerësim i modeluar (Kosova nuk publikon BPV komunale). Totali për të 38 komunat = BPV e ASK 2024 €${dec(totalGold)} mld.</li>
      <li>${m.settlements - m.settlementsLocated} vendbanim(e) nuk u vendosën dot në hartë.</li>` : `
      <li>Population: ASK Census 2024${m.askEstimate ? " (ASK estimate, low enumeration)" : ""}. Settlements: ASK 2024 settlement tables.</li>
      <li>Gold is a modelled estimate (Kosova publishes no municipal GDP). Total for all 38 municipalities = ASK 2024 GDP €${totalGold}bn.</li>
      <li>${m.settlements - m.settlementsLocated} settlement(s) could not be placed on the map.</li>`}
    </ul>`;
  const body = drawer.open("city", `${esc(m.nameSq)} <small>${t("City View")}</small>`, html);
  if (step) wireStepBar(body, step);
}
