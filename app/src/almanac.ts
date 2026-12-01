// Almanac: a centred reference window (About, Yields, Municipalities, Terrain, Lenses, Resources, Sources).
import { fmtEur, type World } from "./data";
import type { CityViewData } from "./cityview";
import type { Lens } from "./lenses";
import type { SourcesFile } from "./help";
import { compact, nationalStats } from "./nationbar";
import { dec, LANG, nf, t, tr } from "./i18n";
import { esc } from "./ui";
import { icon, type IconName } from "./icons";
import { YIELD_COLOR } from "./cities";

export interface AlmanacHandlers {
  openCity: (muni: number) => void;
  showLens: (id: string) => void;
  flyTo: (hex: number) => void;
}

const Y = (n: IconName) => icon(n, "ic", YIELD_COLOR[n]);
const I = (n: IconName) => icon(n, "ic res");

type Section = { id: string; title: string; icon: IconName; html: () => string };

export class Almanac {
  private el: HTMLElement;
  private nav: HTMLElement;
  private body: HTMLElement;
  private sections: Section[];
  private sortKey = "pop";
  private sortDesc = true;
  current = "";

  private w: World;
  private cv: CityViewData;
  private lenses: Lens[];
  private src: SourcesFile;
  private h: AlmanacHandlers;

  constructor(w: World, cv: CityViewData, lenses: Lens[], src: SourcesFile, h: AlmanacHandlers) {
    this.w = w; this.cv = cv; this.lenses = lenses; this.src = src; this.h = h;
    this.el = document.createElement("div");
    this.el.className = "almanac-back";
    this.el.hidden = true;
    this.el.innerHTML = `<div class="almanac" role="dialog" aria-modal="true">
      <nav class="alm-nav"><div class="alm-title">${tr("ALMANAC", "ALMANAKU")}</div></nav>
      <section class="alm-body"></section>
      <button class="alm-close" title="${t("Close (Esc)")}">${icon("close")}</button></div>`;
    document.body.append(this.el);
    this.nav = this.el.querySelector(".alm-nav")!;
    this.body = this.el.querySelector(".alm-body")!;
    this.sections = [
      { id: "about", title: tr("About this map", "Rreth kësaj harte"), icon: "book", html: () => this.about() },
      { id: "yields", title: tr("Yields", "Rendimentet"), icon: "wheat", html: () => this.yields() },
      { id: "munis", title: tr("Municipalities", "Komunat"), icon: "landmark", html: () => this.munis() },
      { id: "terrain", title: tr("Terrain", "Terreni"), icon: "mountain", html: () => this.terrain() },
      { id: "lenses", title: tr("Lenses", "Lentet"), icon: "lens", html: () => this.lensList() },
      { id: "resources", title: tr("Resources", "Burimet natyrore"), icon: "bolt", html: () => this.resources() },
      { id: "sources", title: tr("Sources", "Burimet"), icon: "books", html: () => this.sources() },
    ];
    for (const s of this.sections) {
      const b = document.createElement("button");
      b.className = "alm-link";
      b.dataset.id = s.id;
      b.textContent = s.title;
      b.onclick = () => this.show(s.id);
      this.nav.append(b);
    }
    this.el.addEventListener("pointerdown", (e) => { if (e.target === this.el) this.close(); });
    this.el.querySelector(".alm-close")!.addEventListener("click", () => this.close());
    this.body.addEventListener("click", (e) => this.onBodyClick(e));
    // capture phase so Esc and shortcut keys don't also reach the map while the Almanac is open
    window.addEventListener("keydown", (e) => {
      if (this.el.hidden) return;
      const tg = e.target as HTMLElement;
      if (tg.tagName === "INPUT") return;
      if (e.key === "Escape" || e.key === "?") { e.preventDefault(); this.close(); }
      e.stopImmediatePropagation();
    }, true);
  }

  get isOpen(): boolean { return !this.el.hidden; }

  show(id = "about"): void {
    const s = this.sections.find((x) => x.id === id) ?? this.sections[0];
    this.current = s.id;
    this.nav.querySelectorAll<HTMLElement>(".alm-link").forEach((b) => b.classList.toggle("on", b.dataset.id === s.id));
    this.body.innerHTML = `<h1><span class="alm-icon">${icon(s.icon)}</span>${s.title}</h1>${s.html()}`;
    this.body.scrollTop = 0;
    this.el.hidden = false;
    document.querySelectorAll<HTMLButtonElement>(".topbar .tb").forEach((b) => b.classList.toggle("on", b.dataset.id === "help"));
  }

  close(): void {
    this.el.hidden = true;
    this.current = "";
    document.querySelector<HTMLButtonElement>('.topbar .tb[data-id="help"]')?.classList.remove("on");
  }

  private onBodyClick(e: MouseEvent): void {
    const tg = e.target as HTMLElement;
    const go = tg.closest<HTMLElement>("[data-go]");
    if (go) { e.preventDefault(); this.show(go.dataset.go); return; }
    const city = tg.closest<HTMLElement>("[data-city]");
    if (city) { this.close(); this.h.openCity(Number(city.dataset.city)); return; }
    const lens = tg.closest<HTMLElement>("[data-lens]");
    if (lens) { this.close(); this.h.showLens(lens.dataset.lens!); return; }
    const hex = tg.closest<HTMLElement>("[data-hex]");
    if (hex) { this.close(); this.h.flyTo(Number(hex.dataset.hex)); return; }
    const sort = tg.closest<HTMLElement>("[data-sort]");
    if (sort) {
      const k = sort.dataset.sort!;
      if (k === this.sortKey) this.sortDesc = !this.sortDesc; else { this.sortKey = k; this.sortDesc = k !== "name"; }
      const top = this.body.scrollTop;
      this.show("munis");
      this.body.scrollTop = top;
    }
  }

  // ---------------- sections ----------------

  private about(): string {
    const w = this.w;
    const link = (id: string, label: string) => `<a href="#" data-go="${id}"><i>${label}</i></a>`;
    return tr(`
      <p>This is the real Kosova, drawn like a strategy game. Nothing is invented: every tile, city and number comes from public data, listed under ${link("sources", "Sources")}.</p>
      <h2>How it's built</h2>
      <p>Kosova is projected (UTM zone 34N) and cut into ${nf(w.hex.count)} hexes, each 1.5 km across. Each hex belongs to the municipality under its centre.
      Terrain comes from 30 m elevation and land-cover samples inside each hex (rules under ${link("terrain", "Terrain")}).</p>
      <p><b>Cities</b> are the ${w.munis.length} municipalities, each placed at its seat. Their numbers cover the whole municipality, not just the town.
      Smaller towns and villages are the census settlements, placed on their OpenStreetMap location.</p>
      <p><b>Yields</b> are measured quantities, not game formulas: food is cropland, production is manufacturing workers, and so on (see ${link("yields", "Yields")}).
      Gold is the one modelled estimate, because Kosova publishes no GDP by municipality.</p>
      <p>Place names are shown in Albanian and Serbian, the two official languages. Switch the interface language with EN / SQ in the top bar.</p>
      <h2>Controls</h2>
      <p>Drag to pan · scroll or pinch to zoom · click a city banner for City View, anywhere else for Municipality View ·
      <span class="kbd">/</span> or <span class="kbd">⌘K</span> to search · <span class="kbd">L</span> lenses panel ·
      <span class="kbd">W</span> wonders · <span class="kbd">A</span> advisors · <span class="kbd">E</span> explorer ·
      <span class="kbd">?</span> this almanac · <span class="kbd">Esc</span> to close.</p>
      <p>Click any number in the top bar to see it broken down by municipality.</p>`, `
      <p>Kjo është Kosova e vërtetë, e vizatuar si një lojë strategjike. Asgjë nuk është e shpikur: çdo pllakë, qytet dhe numër vjen nga të dhëna publike, të listuara te ${link("sources", "Burimet")}.</p>
      <h2>Si është ndërtuar</h2>
      <p>Kosova është projektuar (UTM zona 34N) dhe ndarë në ${nf(w.hex.count)} gjashtëkëndësha, secili 1,5 km i gjerë. Çdo gjashtëkëndësh i përket komunës nën qendrën e tij.
      Terreni vjen nga mostrat 30 m të lartësisë dhe mbulesës së tokës brenda çdo gjashtëkëndëshi (rregullat te ${link("terrain", "Terreni")}).</p>
      <p><b>Qytetet</b> janë ${w.munis.length} komunat, secila e vendosur në selinë e saj. Numrat e tyre mbulojnë tërë komunën, jo vetëm qytetin.
      Qytezat dhe fshatrat janë vendbanimet e regjistrimit, të vendosura në vendndodhjen e tyre në OpenStreetMap.</p>
      <p><b>Rendimentet</b> janë sasi të matura, jo formula loje: ushqimi është toka bujqësore, prodhimi punëtorët në industri, e kështu me radhë (shih ${link("yields", "Rendimentet")}).
      Ari është i vetmi vlerësim i modeluar, sepse Kosova nuk publikon BPV sipas komunave.</p>
      <p>Emrat e vendeve shfaqen në shqip dhe serbisht, dy gjuhët zyrtare. Ndërro gjuhën e ndërfaqes me EN / SQ në shiritin e sipërm.</p>
      <h2>Kontrollet</h2>
      <p>Tërhiq për të lëvizur · rrota ose dy gishta për zmadhim · kliko flamurin e një qyteti për Pamjen e qytetit, kudo tjetër për Pamjen e komunës ·
      <span class="kbd">/</span> ose <span class="kbd">⌘K</span> për kërkim · <span class="kbd">L</span> paneli i lenteve ·
      <span class="kbd">W</span> mrekullitë · <span class="kbd">A</span> këshilltarët · <span class="kbd">E</span> eksploruesi ·
      <span class="kbd">?</span> ky almanak · <span class="kbd">Esc</span> për ta mbyllur.</p>
      <p>Kliko çdo numër në shiritin e sipërm për ta parë të ndarë sipas komunave.</p>`);
  }

  private yields(): string {
    const stats = nationalStats(this.w, this.cv);
    return `<p>${tr("Each city banner shows the five yields (food to culture) for its municipality; the top bar shows national totals, plus population and the employment rate. They are real measurements chosen to stand in for the game's yields.",
      "Flamuri i çdo qyteti tregon pesë rendimentet (nga ushqimi te kultura) për komunën e vet; shiriti i sipërm tregon totalet kombëtare, si dhe popullsinë dhe shkallën e punësimit. Janë matje reale të zgjedhura për të zëvendësuar rendimentet e lojës.")}</p>
      <div class="alm-yields">${stats.map((s) => `<div class="alm-yield">
        <div class="ay-icon">${icon(s.icon, "ic", s.color)}</div>
        <div><div class="ay-head"><b>${s.label}</b><span style="color:${s.color}">${s.fmt(s.total)}</span></div>
        <div>${s.def}</div><div class="alm-src">${tr("Source", "Burimi")}: ${s.src}</div></div></div>`).join("")}</div>`;
  }

  private munis(): string {
    const w = this.w, cv = this.cv;
    const cols: { k: string; label: string; v: (i: number) => number | string; f: (i: number) => string }[] = [
      { k: "name", label: tr("Municipality", "Komuna"), v: (i) => w.munis[i].nameSq, f: (i) => `${esc(w.munis[i].nameSq)}${w.munis[i].askEstimate ? "*" : ""} <small>${esc(w.munis[i].nameSrLatn)}</small>` },
      { k: "pop", label: tr("People", "Banorë"), v: (i) => w.munis[i].pop, f: (i) => nf(w.munis[i].pop) },
      { k: "growth", label: tr("Since 2011", "Nga 2011"), v: (i) => w.munis[i].growth ?? -9, f: (i) => {
        const g = w.munis[i].growth; return g === null ? "–" : `${g >= 0 ? "+" : "−"}${dec(Math.abs(g * 100).toFixed(1))}%`; } },
      { k: "area", label: "km²", v: (i) => w.munis[i].areaKm2, f: (i) => nf(w.munis[i].areaKm2) },
      { k: "food", label: Y("wheat"), v: (i) => cv.munis[i].food.value, f: (i) => compact(cv.munis[i].food.value) },
      { k: "production", label: Y("gear"), v: (i) => cv.munis[i].production.value, f: (i) => compact(cv.munis[i].production.value) },
      { k: "gold", label: Y("coins"), v: (i) => w.munis[i].gold, f: (i) => fmtEur(w.munis[i].gold) },
      { k: "gpc", label: tr("€ / person", "€ / banor"), v: (i) => w.munis[i].goldPerCapita, f: (i) => nf(w.munis[i].goldPerCapita) },
      { k: "science", label: Y("flask"), v: (i) => cv.munis[i].science.value, f: (i) => compact(cv.munis[i].science.value) },
      { k: "culture", label: Y("mask"), v: (i) => cv.munis[i].culture.value, f: (i) => nf(cv.munis[i].culture.value) },
    ];
    const col = cols.find((c) => c.k === this.sortKey) ?? cols[1];
    const ids = w.munis.map((m) => m.id).sort((a, b) => {
      const x = col.v(a), y = col.v(b);
      const c = typeof x === "string" ? x.localeCompare(y as string, LANG) : (x as number) - (y as number);
      return this.sortDesc ? -c : c;
    });
    return `<p>${tr("All 38 municipalities. Click a column to sort, a row to open its City View. Gold is a modelled estimate.",
      "Të 38 komunat. Kliko një kolonë për ta renditur, një rresht për të hapur Pamjen e qytetit. Ari është vlerësim i modeluar.")}</p>
      <table class="alm-table"><thead><tr>${cols.map((c) => `<th data-sort="${c.k}" class="${c.k === col.k ? "on" : ""}">${c.label}${c.k === col.k ? (this.sortDesc ? " ▾" : " ▴") : ""}</th>`).join("")}</tr></thead>
      <tbody>${ids.map((i) => `<tr data-city="${i}">${cols.map((c) => `<td>${c.f(i)}</td>`).join("")}</tr>`).join("")}</tbody></table>
      <p class="alm-src">* ${tr("population is ASK's estimate (low census enumeration).", "popullsia është vlerësim i ASK (numërim i ulët në regjistrim).")}</p>`;
  }

  private terrain(): string {
    const h = this.w.hex;
    const n = h.count;
    const count = (f: (i: number) => boolean) => { let c = 0; for (let i = 0; i < n; i++) if (f(i)) c++; return c; };
    const pct = (c: number) => `${dec(((100 * c) / n).toFixed(1))}%`;
    const row = (color: string, name: string, rule: string, c: number) =>
      `<tr><td><span class="alm-sw" style="background:${color}"></span>${name}</td><td>${rule}</td><td>${nf(c)}</td><td>${pct(c)}</td></tr>`;
    const base: [string, string, string][] = [
      ["#789e45", tr("Grassland", "Kullotë"), tr("grass, shrub or tree cover is the largest land class", "bari, shkurret ose drurët janë klasa më e madhe e tokës")],
      ["#bdb061", tr("Plains (cropland)", "Fushë (tokë bujqësore)"), tr("cropland is the largest land class", "toka bujqësore është klasa më e madhe")],
      ["#5c7d5c", tr("Marsh", "Moçal"), tr("herbaceous wetland is the largest class", "ligatina barishtore është klasa më e madhe")],
      ["#999185", tr("Rocky", "Shkëmbor"), tr("bare ground, snow or moss is the largest class", "toka e zhveshur, bora ose myshku është klasa më e madhe")],
      ["#2e70b3", tr("Lake", "Liqen"), tr("open water covers at least half the hex", "uji mbulon të paktën gjysmën e gjashtëkëndëshit")],
    ];
    const head = `<thead><tr><th>${tr("Type", "Lloji")}</th><th>${tr("Rule", "Rregulli")}</th><th>${tr("Hexes", "Gjashtëk.")}</th><th></th></tr></thead>`;
    return `<p>${tr("Every hex gets one base terrain, a relief and two flags, all from measurements inside the hex: elevation from Copernicus DEM (30 m), land cover from ESA WorldCover 2021 (10 m) and rivers from OpenStreetMap.",
      "Çdo gjashtëkëndësh merr një terren bazë, një reliev dhe dy shenja, të gjitha nga matjet brenda tij: lartësia nga Copernicus DEM (30 m), mbulesa e tokës nga ESA WorldCover 2021 (10 m) dhe lumenjtë nga OpenStreetMap.")}</p>
      <h2>${tr("Base terrain", "Terreni bazë")}</h2>
      <table class="alm-table plain">${head}<tbody>${base.map(([c, nm, r], b) => row(c, nm, r, count((i) => h.base[i] === b))).join("")}</tbody></table>
      <h2>${tr("Relief", "Relievi")}</h2>
      <table class="alm-table plain">${head}<tbody>
        ${row("#c7c2a0", tr("Flat", "I rrafshët"), tr("everything else", "gjithçka tjetër"), count((i) => h.relief[i] === 0))}
        ${row("#8faa4f", tr("Hills", "Kodra"), tr("mean slope ≥ 9°, or local relief ≥ 180 m", "pjerrësia mesatare ≥ 9°, ose relievi lokal ≥ 180 m"), count((i) => h.relief[i] === 1))}
        ${row("#877a6b", tr("Mountains", "Male"), tr("mean slope ≥ 20°, or local relief ≥ 450 m above 1,400 m", "pjerrësia mesatare ≥ 20°, ose relievi lokal ≥ 450 m mbi 1.400 m"), count((i) => h.relief[i] === 2))}
      </tbody></table>
      <h2>${tr("Features", "Veçoritë")}</h2>
      <table class="alm-table plain">${head}<tbody>
        ${row("#2b5c2b", tr("Forest", "Pyll"), tr("tree cover ≥ 45% of the hex", "mbulesa me drurë ≥ 45% e gjashtëkëndëshit"), count((i) => h.forest[i] === 1))}
        ${row("#4a90d0", tr("River", "Lumë"), tr("crossed by an OSM river", "e kalon një lumë në OSM"), count((i) => h.river[i] === 1))}
      </tbody></table>
      <p class="alm-src">${tr("Snow caps are drawn only on mountains whose mean elevation is above about 1,400 m. Highest hex", "Majat me borë vizatohen vetëm në malet me lartësi mesatare mbi rreth 1.400 m. Gjashtëkëndëshi më i lartë")}:
        ${nf(Math.max(...h.elev))} m · ${tr("full rules: pipeline/s03_terrain.py", "rregullat e plota: pipeline/s03_terrain.py")}</p>`;
  }

  private lensList(): string {
    const groups = [...new Set(this.lenses.map((l) => l.group))];
    return `<p>${tr("Lenses repaint every hex (or municipality) with one dataset. Missing values are hatched and never filled in. Click one to show it on the map, or press L for the lens panel.",
      "Lentet ringjyrosin çdo gjashtëkëndësh (ose komunë) me një grup të dhënash. Vlerat që mungojnë vizatohen me vija dhe nuk plotësohen kurrë. Kliko një për ta shfaqur në hartë, ose shtyp L për panelin e lenteve.")}</p>
      ${groups.map((g) => `<h2>${esc(g)}</h2>${this.lenses.filter((l) => l.group === g).map((l) => `
        <button class="alm-lens" data-lens="${l.id}"><b>${esc(l.label)}</b>${l.level === "muni" ? ` <small>${t("municipal")}</small>` : ""}
          <span>${esc(l.note)}</span><span class="alm-src">${esc(l.source)}${l.unit ? ` · ${esc(l.unit)}` : ""}</span></button>`).join("")}`).join("")}`;
  }

  private resources(): string {
    const w = this.w;
    const plants = w.plants.filter((p) => p.inEroTotal);
    const bySrc = new Map<string, { n: number; mw: number; located: number }>();
    for (const p of plants) {
      const e = bySrc.get(p.source) ?? { n: 0, mw: 0, located: 0 };
      e.n++; e.mw += p.netMw; if (p.hex !== null) e.located++;
      bySrc.set(p.source, e);
    }
    const SRC: Record<string, [string, string]> = {
      coal: [I("factory"), tr("Lignite (coal)", "Linjit (qymyr)")], hydro: [I("drop"), tr("Hydro", "Hidro")], wind: [I("wind"), tr("Wind", "Erë")],
      solar: [I("sun"), tr("Solar", "Diellore")], biogas: [I("bolt"), tr("Biogas", "Biogaz")],
    };
    const totalMw = plants.reduce((a, p) => a + p.netMw, 0);
    const big = [...plants].filter((p) => p.hex !== null).sort((a, b) => b.netMw - a.netMw).slice(0, 8);
    const st = w.stats;
    const mines: { hex: number; res: string; ha: number }[] = [];
    for (let i = 0; i < w.hex.count; i++) if (st.resource[i] >= 0 || st.mineHa[i] >= 50) mines.push({ hex: i, res: st.resource[i] >= 0 ? st.enums.resource[st.resource[i]] : "", ha: st.mineHa[i] });
    mines.sort((a, b) => b.ha - a.ha);
    const RES: Record<string, string> = { coal: tr("lignite", "linjit"), "lead;zinc": tr("lead & zinc", "plumb dhe zink"), sand: tr("sand", "rërë"), gravel: tr("gravel", "zhavorr") };
    return `<h2>${tr("Power", "Energjia")} <small>${nf(totalMw)} MW ${tr("net", "neto")}</small></h2>
      <table class="alm-table plain"><thead><tr><th>${tr("Source", "Burimi")}</th><th>${tr("Units", "Njësi")}</th><th>${tr("on map", "në hartë")}</th><th>MW ${tr("net", "neto")}</th><th></th></tr></thead><tbody>
      ${[...bySrc.entries()].sort((a, b) => b[1].mw - a[1].mw).map(([s, e]) => `<tr><td>${SRC[s]?.[0] ?? I("bolt")} ${SRC[s]?.[1] ?? esc(s)}</td><td>${e.n}</td><td>${e.located}</td><td>${nf(e.mw, 1)}</td><td>${dec(((100 * e.mw) / totalMw).toFixed(1))}%</td></tr>`).join("")}
      </tbody></table>
      <h2>${tr("Largest plants", "Centralet më të mëdha")}</h2>
      ${big.map((p) => `<button class="alm-row" data-hex="${p.hex}"><span>${SRC[p.source]?.[0] ?? I("bolt")} ${esc(p.unit)}</span><span class="muted">${p.year} · ${esc(w.munis[w.hex.muni[p.hex!]].nameSq)}</span><b>${nf(p.netMw, 1)} MW</b></button>`).join("")}
      <h2>${tr("Mines & quarries", "Minierat dhe guroret")}</h2>
      ${mines.slice(0, 10).map((m) => `<button class="alm-row" data-hex="${m.hex}"><span>${I("pick")} ${m.res ? RES[m.res] ?? esc(m.res) : tr("mine / quarry", "minierë / gurore")}</span><span class="muted">${esc(w.munis[w.hex.muni[m.hex]].nameSq)}</span><b>${nf(m.ha)} ha</b></button>`).join("")}
      <p class="alm-src">${tr("Power: ERO Annual Report 2025, located from OpenStreetMap; units that could not be located are counted but not drawn. Mines: OpenStreetMap landuse=quarry and mine features. Click a row to fly there.",
        "Energjia: Raporti vjetor i ZRRE 2025, vendndodhja nga OpenStreetMap; njësitë pa vendndodhje numërohen por nuk vizatohen. Minierat: objektet landuse=quarry dhe mine në OpenStreetMap. Kliko një rresht për të fluturuar atje.")}</p>`;
  }

  private sources(): string {
    const s = this.src, sq = LANG === "sq";
    return `<p>${tr("Every number traces to one of these public datasets. Full methods are in docs/METHODS.md in the repository.",
      "Çdo numër vjen nga një prej këtyre grupeve publike të të dhënave. Metodat e plota janë në docs/METHODS.md në depo.")}</p>
      ${s.sources.map((x) => `<div class="src-item">
        <div class="src-name"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></div>
        <div class="src-meta"><span>${esc(x.year)}</span><span class="lic">${esc(x.licence)}</span></div>
        <div class="muted">${esc(x.publisher)}</div>
        <div class="src-used">${t("Used for")}: ${esc(sq ? x.usedSq ?? x.used : x.used)}</div></div>`).join("")}
      <h2>${t("Estimated, not measured")}</h2><ul>${(sq ? s.estimatedSq ?? s.estimated : s.estimated).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <h2>${t("Missing or not used")}</h2><ul>${(sq ? s.missingSq ?? s.missing : s.missing).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <h2>${t("How missing data is shown")}</h2>
      <p>${tr(`<span class="chip hatch inline"></span> Dark hatching means the value is missing. <span class="chip hatch light inline"></span> Light hatching means it comes from the four municipalities where ASK published an estimate. A dimmed hex means there is nothing of that kind there. Nothing is filled in silently.`,
        `<span class="chip hatch inline"></span> Vijat e errëta tregojnë se vlera mungon. <span class="chip hatch light inline"></span> Vijat e lehta tregojnë se vlera vjen nga katër komunat ku ASK publikoi vlerësim. Një gjashtëkëndësh i zbehur do të thotë se aty nuk ka asgjë të atij lloji. Asgjë nuk plotësohet në heshtje.`)}</p>`;
  }
}
