// Municipality View: opened by clicking any hex outside a city. About the territory: the clicked tile,
// land, climate, hazards, nature, economy summary, infrastructure and settlements.
import { fmtEur, fmtPop, sectionName, type World } from "./data";
import type { CityViewData } from "./cityview";
import type { Lens } from "./lenses";
import { LANG, nf, t, tr } from "./i18n";
import { esc, type Drawer } from "./ui";
import { icon } from "./icons";
import { stepBarHtml, wireStepBar, type StepInfo } from "./nav";

const BASE = () => ["Grassland", "Plains (cropland)", "Marsh", "Rocky", "Lake"].map((s) => t(s));

export function openMuniView(
  drawer: Drawer, w: World, cv: CityViewData, lenses: Lens[], muniId: number, hex: number,
  hooks: { openCity: (m: number) => void; step?: StepInfo },
): void {
  const m = w.munis[muniId];
  const y = cv.munis[muniId];
  const H = w.hex, st = w.stats;
  const hs: number[] = [];
  for (let i = 0; i < H.count; i++) if (H.muni[i] === muniId) hs.push(i);
  const share = (f: (i: number) => number) => hs.reduce((a, i) => a + f(i), 0) / hs.length;
  const pct = (v: number) => `${nf(v * 100, 1)}%`;
  const lensVal = (id: string) => lenses.find((l) => l.id === id)?.values as (number | null)[] | undefined;
  const mean = (id: string, weightPop = false) => {
    const v = lensVal(id);
    if (!v) return null;
    let s = 0, n = 0;
    for (const i of hs) { const x = v[i]; if (x === null) continue; const wt = weightPop ? st.pop[i] : 1; s += x * wt; n += wt; }
    return n ? s / n : null;
  };
  const elev = hs.map((i) => H.elev[i]);
  const relief = [0, 1, 2].map((r) => share((i) => (H.relief[i] === r ? 1 : 0)));
  const temp = mean("temperature"), prec = mean("precipitation"), flood = mean("flood"), pga = mean("seismic", true);
  const city = w.cities.find((c) => c.muni === muniId)!;
  const sett = cv.settlements.filter((s) => s.m === muniId).sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
  const plants = w.plants.filter((p) => p.hex !== null && H.muni[p.hex] === muniId);
  const wonders = y.culture.wonders;
  const topSec = Object.entries(m.goldBySector).sort((a, b) => b[1] - a[1]).slice(0, 3);

  // the clicked tile
  const reliefName = ["", t("Hills"), t("Mountains")][H.relief[hex]];
  const terrain = `${BASE()[H.base[hex]]}${reliefName ? ` · ${reliefName.toLowerCase()}` : ""}${H.forest[hex] ? ` · ${t("forest")}` : ""}${H.river[hex] ? ` · ${t("river")}` : ""}`;
  const tile = `
    <div class="tile-card">
      <div class="tile-h">${tr("Selected tile", "Pllaka e zgjedhur")}</div>
      <div class="tile-terrain">${terrain}</div>
      <div class="tile-grid">
        <div><b>${nf(H.elev[hex])} m</b><span>${t("Elevation")}</span></div>
        <div><b>${fmtPop(st.pop[hex])}</b><span>${t("Population")}</span></div>
        <div><b>${fmtEur(st.gold[hex])}</b><span>${t("Gold")} (${t("estimate")})</span></div>
        <div><b>${nf(st.buildings[hex])}</b><span>${t("Buildings (OSM)")}</span></div>
      </div>
    </div>`;

  const row = (k: string, v: string) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const html = `
    ${hooks.step ? stepBarHtml(hooks.step, tr("by population", "sipas popullsisë")) : ""}
    <div class="cv-head">
      <div class="cv-names"><div class="cv-sq">${esc(m.nameSq)}</div><div class="cv-sr">${esc(m.nameSrLatn)} · ${esc(m.nameSr)}</div></div>
      <div class="cv-pop"><div class="cv-pop-n">${nf(m.pop)}${m.askEstimate ? "*" : ""}</div><div class="cv-pop-l">${t("people (2024)")}</div></div>
    </div>
    <p class="muted">${tr("Municipality", "Komuna")} · ${nf(m.areaKm2, 1)} km² · ${nf(m.pop / m.areaKm2, 0)} ${tr("people/km²", "banorë/km²")} · ${hs.length} ${tr("hexes", "gjashtëkëndësha")}</p>
    <button class="go-city">${icon("landmark")} ${tr("Open City View", "Hap pamjen e qytetit")}: ${esc(city.name)} →</button>
    ${tile}

    <h3>${tr("Land", "Toka")}</h3>
    <div class="stack">
      <span style="width:${relief[0] * 100}%;background:#9bb86a" title="${tr("Flat", "Rrafsh")}"></span>
      <span style="width:${relief[1] * 100}%;background:#7f8f4e" title="${t("Hills")}"></span>
      <span style="width:${relief[2] * 100}%;background:#8a7f72" title="${t("Mountains")}"></span>
    </div>
    <div class="stack-legend"><span>■ ${tr("Flat", "Rrafsh")} ${pct(relief[0])}</span><span style="color:#a9b878">■ ${t("Hills")} ${pct(relief[1])}</span><span style="color:#b0a597">■ ${t("Mountains")} ${pct(relief[2])}</span></div>
    <table class="kv">
      ${row(tr("Elevation range", "Shtrirja e lartësisë"), `${nf(Math.min(...elev))}–${nf(Math.max(...elev))} m`)}
      ${row(tr("Tree cover", "Mbulesa me drunj"), pct(share((i) => H.lcTree[i])))}
      ${row(tr("Cropland", "Tokë bujqësore"), pct(share((i) => H.lcCrop[i])))}
      ${row(tr("Built-up", "E ndërtuar"), pct(share((i) => H.lcBuilt[i])))}
      ${row(t("Protected land"), `${nf(y.protectedHa)} ha`)}
    </table>
    ${y.protectedNames.length ? `<p class="src">${tr("Protected areas", "Zonat e mbrojtura")}: ${y.protectedNames.map(esc).join(" · ")}</p>` : ""}
    ${wonders.length ? `<p>${wonders.map((x) => `${x.kind === "natural" ? "★" : "♜"} ${esc(LANG === "sq" ? x.nameSq ?? x.name : x.name)}`).join("<br>")}</p>` : ""}

    <h3>${tr("Climate & hazards", "Klima dhe rreziqet")}</h3>
    <table class="kv">
      ${row(t("Mean temperature"), temp === null ? t("missing") : `${nf(temp, 1)} °C`)}
      ${row(t("Precipitation"), prec === null ? t("missing") : `${nf(prec)} mm/${tr("year", "vit")}`)}
      ${row(tr("Land in 100-year flood zone", "Tokë në zonë përmbytjeje 100-vjeçare"), flood === null ? t("missing") : pct(flood))}
      ${row(tr("Earthquake PGA (475-yr, population-weighted)", "PGA e tërmeteve (475 vjet, e peshuar me popullsinë)"), pga === null ? t("missing") : `${nf(pga, 2)} g`)}
    </table>
    <p class="src">CHELSA V2.1 · JRC GloFAS v2.1.2 · GEM GSHM v2023.1</p>

    <h3>${tr("Economy", "Ekonomia")} <span class="est">${t("estimate")}</span></h3>
    <table class="kv">
      ${row(t("Gold"), `${fmtEur(m.gold)} · €${nf(m.goldPerCapita)} ${t("/ person")}`)}
      ${topSec.map(([s, v]) => row(esc(sectionName(w, s)), fmtEur(v))).join("")}
      ${row(t("Employed residents 15–64"), nf(m.employmentTotal))}
    </table>

    <h3>${tr("Infrastructure", "Infrastruktura")}</h3>
    <table class="kv">
      ${row(tr("Motorway (both carriageways)", "Autostradë (të dy karrexhatat)"), `${nf(y.roadsKm.motorway, 1)} km`)}
      ${row(tr("Trunk / primary roads", "Rrugë magjistrale / kryesore"), `${nf(y.roadsKm.trunk, 1)} / ${nf(y.roadsKm.primary, 1)} km`)}
      ${row(tr("Railway", "Hekurudhë"), `${nf(y.roadsKm.rail, 1)} km`)}
      ${row(tr("Power plants (ERO 2025, located)", "Centrale (ZRRE 2025, të gjetura)"), plants.length ? `${plants.length} · ${nf(m.powerMwNet, 1)} MW` : "–")}
      ${row(tr("Mine & quarry land", "Tokë minierash dhe guroresh"), `${nf(y.production.mineHa)} ha`)}
    </table>

    <h3>${t("Settlements")} <small>${sett.length}</small></h3>
    <table class="kv sett">${sett.slice(0, 8).map((s) => `<tr><td>${esc(s.n)}${s.sr ? ` <small>${esc(s.sr)}</small>` : ""}</td><td>${s.p === null ? "–" : nf(s.p)}</td></tr>`).join("")}</table>
    ${m.askEstimate ? `<p class="src">* ${tr("ASK population estimate (low census enumeration).", "Vlerësim i popullsisë nga ASK (numërim i ulët në regjistrim).")}</p>` : ""}`;
  const body = drawer.open("muni", `${esc(m.nameSq)} <small>${tr("Municipality", "Komuna")}</small>`, html);
  if (hooks.step) wireStepBar(body, hooks.step);
  body.querySelector(".go-city")!.addEventListener("click", () => hooks.openCity(muniId));
}
