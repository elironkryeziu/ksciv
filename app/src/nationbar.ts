// National yields in the top bar (click one for a breakdown by municipality) and the search box.
import { fmtEur, type World } from "./data";
import type { CityViewData } from "./cityview";
import { dec, LANG, nf, tr } from "./i18n";
import { esc } from "./ui";
import { icon, type IconName } from "./icons";
import { YIELD_COLOR } from "./cities";

export interface NationBarHandlers {
  openCity: (muni: number) => void;
  openPlace: (muni: number, hex: number) => void;
}

interface Stat {
  id: string;
  icon: IconName;
  color: string;
  label: string;
  /** one value per municipality */
  per: number[];
  /** national value */
  total: number;
  fmt: (v: number) => string;
  /** rate stats are not shares of the national total */
  rate?: boolean;
  def: string;
  src: string;
}

/** 1602515 -> "1.60M", 205305 -> "205k", 56097 -> "56.1k" */
export function compact(v: number): string {
  const m = LANG === "sq" ? " mln" : "M";
  if (v >= 1e6) return dec(`${(v / 1e6).toFixed(2)}${m}`);
  if (v >= 1e5) return `${Math.round(v / 1e3)}k`;
  if (v >= 1e4) return dec(`${(v / 1e3).toFixed(1)}k`);
  return nf(v);
}

export function nationalStats(w: World, cv: CityViewData): Stat[] {
  const M = w.munis;
  const Y = cv.munis;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const emp = M.map((m) => m.employmentTotal);
  const work = M.map((m) => m.age["15-64"] ?? 0);
  const stats: Omit<Stat, "total">[] = [
    { id: "pop", icon: "people", color: "#f3ead2", label: tr("Population", "Popullsia"), per: M.map((m) => m.pop), fmt: compact,
      def: tr("Residents in 2024, with ASK's estimate for the four northern municipalities where the census count was low.",
        "Banorët në 2024, me vlerësimin e ASK për katër komunat veriore ku numërimi ishte i ulët."),
      src: tr("ASK Census 2024", "Regjistrimi ASK 2024") },
    { id: "food", icon: "wheat", color: "#9ccc5a", label: tr("Food", "Ushqimi"), per: Y.map((y) => y.food.value), fmt: (v) => `${compact(v)} ha`,
      def: tr("Hectares of cropland and orchards.", "Hektarë tokë bujqësore dhe pemishte."),
      src: "ESA WorldCover 2021" },
    { id: "production", icon: "gear", color: "#e8883a", label: tr("Production", "Prodhimi"), per: Y.map((y) => y.production.value), fmt: compact,
      def: tr("People working in manufacturing.", "Të punësuar në industrinë përpunuese."),
      src: tr("ASK Census 2024, jobs by sector", "Regjistrimi ASK 2024, vendet e punës sipas sektorëve") },
    { id: "gold", icon: "coins", color: "#e9c45c", label: tr("Gold", "Ari"), per: M.map((m) => m.gold), fmt: fmtEur,
      def: tr("GDP in 2024. The national total is ASK's figure; the split by municipality is a modelled estimate, because Kosova publishes no municipal GDP.",
        "BPV në 2024. Totali kombëtar është shifra e ASK; ndarja sipas komunave është vlerësim i modeluar, sepse Kosova nuk publikon BPV komunale."),
      src: tr("ASK GDP 2024 (gdp09)", "BPV ASK 2024 (gdp09)") },
    { id: "science", icon: "flask", color: "#6fb0e8", label: tr("Science", "Shkenca"), per: Y.map((y) => y.science.value), fmt: compact,
      def: tr("Residents aged 15+ with a university or college degree.", "Banorë 15+ me arsim universitar ose kolegj."),
      src: tr("ASK Census 2024", "Regjistrimi ASK 2024") },
    { id: "culture", icon: "mask", color: "#b48ae0", label: tr("Culture", "Kultura"), per: Y.map((y) => y.culture.value), fmt: (v) => nf(v),
      def: tr("Listed heritage sites (Wikidata heritage designations).", "Vende të trashëgimisë së listuar (statuset në Wikidata)."),
      src: "Wikidata" },
    { id: "employment", icon: "briefcase", color: "#f3ead2", label: tr("Employment rate", "Shkalla e punësimit"),
      per: M.map((_, i) => (work[i] ? emp[i] / work[i] : 0)), fmt: (v) => `${dec((v * 100).toFixed(1))}%`, rate: true,
      def: tr("Employed residents as a share of everyone aged 15–64.", "Banorët e punësuar si pjesë e të gjithëve 15–64 vjeç."),
      src: tr("ASK Census 2024", "Regjistrimi ASK 2024") },
  ];
  return stats.map((s) => ({ ...s, total: s.rate ? sum(emp) / sum(work) : sum(s.per) }));
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function mountNationBar(w: World, cv: CityViewData, h: NationBarHandlers): void {
  const bar = document.querySelector<HTMLElement>(".topbar")!;
  const brand = bar.querySelector<HTMLElement>(".brand")!;
  brand.innerHTML = `<span class="emblem">${icon("star")}</span>KOSOVA`;
  brand.title = tr("Kosova on a 1.5 km hex grid, built from public data", "Kosova në një rrjet gjashtëkëndëshash 1,5 km, e ndërtuar nga të dhëna publike");
  bar.querySelector(".sub")?.remove();

  // ---- yields ----
  const stats = nationalStats(w, cv);
  const row = document.createElement("div");
  row.className = "nation-stats";
  const pop = document.createElement("div");
  pop.className = "stat-pop";
  pop.hidden = true;
  document.body.append(pop);
  let openId = "";
  const closePop = () => {
    pop.hidden = true; openId = "";
    row.querySelectorAll(".stat").forEach((b) => b.classList.remove("on"));
  };
  for (const s of stats) {
    const b = document.createElement("button");
    b.className = "stat";
    b.title = s.label;
    b.innerHTML = `<span class="st-icon">${icon(s.icon, "ic", YIELD_COLOR[s.icon])}</span><span class="st-val" style="color:${s.color}">${s.fmt(s.total)}</span><span class="st-caret">▾</span>`;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (openId === s.id) { closePop(); return; }
      openId = s.id;
      row.querySelectorAll(".stat").forEach((x) => x.classList.toggle("on", x === b));
      const order = s.per.map((_, i) => i).sort((a, c) => s.per[c] - s.per[a]);
      const max = s.per[order[0]] || 1;
      const line = (i: number) => `<button class="sp-row" data-m="${i}"><span class="sp-name">${esc(w.munis[i].nameSq)}${w.munis[i].askEstimate && (s.id === "pop" || s.id === "employment") ? "*" : ""}</span>
        <span class="sp-track"><span class="sp-bar" style="width:${(100 * s.per[i]) / max}%;background:${s.color}"></span></span>
        <span class="sp-val">${s.fmt(s.per[i])}${s.rate ? "" : `<small>${dec(((100 * s.per[i]) / s.total).toFixed(1))}%</small>`}</span></button>`;
      pop.innerHTML = `<div class="sp-head"><span class="st-icon">${icon(s.icon, "ic", YIELD_COLOR[s.icon])}</span><b>${s.label}</b><span class="sp-total" style="color:${s.color}">${s.fmt(s.total)}</span></div>
        <p class="sp-def">${s.def}</p>
        <div class="sp-sub">${tr("Highest", "Më të lartat")}</div>${order.slice(0, 6).map(line).join("")}
        <div class="sp-sub">${tr("Lowest", "Më të ulëtat")}</div>${order.slice(-3).map(line).join("")}
        <div class="sp-src">${tr("Source", "Burimi")}: ${s.src} · ${tr("click a municipality to open it", "kliko një komunë për ta hapur")}</div>`;
      const r = b.getBoundingClientRect();
      pop.hidden = false;
      pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8))}px`;
    });
    row.append(b);
  }
  pop.addEventListener("click", (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>(".sp-row");
    if (r) { closePop(); h.openCity(Number(r.dataset.m)); }
  });
  document.addEventListener("pointerdown", (e) => {
    if (!pop.hidden && !pop.contains(e.target as Node) && !row.contains(e.target as Node)) closePop();
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
  brand.after(row);

  // ---- search ----
  type Item = { kind: "muni" | "place"; name: string; alt: string; muni: number; pop: number; hex: number; key: string };
  const townHex = new Map(w.towns.map((x) => [`${x.muni}|${x.name}`, x.hex]));
  const items: Item[] = [
    ...w.munis.map((m) => ({ kind: "muni" as const, name: m.nameSq, alt: m.nameSrLatn, muni: m.id, pop: m.pop, hex: -1,
      key: fold(`${m.nameSq} ${m.nameSrLatn} ${m.nameSr}`) })),
    ...cv.settlements.map((s) => ({ kind: "place" as const, name: s.n, alt: s.sr ?? "", muni: s.m, pop: s.p ?? 0,
      hex: townHex.get(`${s.m}|${s.n}`) ?? -1, key: fold(`${s.n} ${s.sr ?? ""}`) })),
  ];
  const box = document.createElement("div");
  box.className = "search";
  box.innerHTML = `<span class="s-icon">${icon("search")}</span><input type="search" spellcheck="false" autocomplete="off"
    placeholder="${tr("Search municipalities & places", "Kërko komuna dhe vendbanime")}"><span class="kbd">/</span><div class="s-results" hidden></div>`;
  const input = box.querySelector("input")!;
  const results = box.querySelector<HTMLElement>(".s-results")!;
  let hits: Item[] = [];
  let sel = 0;
  const render = () => {
    results.innerHTML = hits.map((x, i) => `<button class="s-row${i === sel ? " on" : ""}" data-i="${i}">
      <span class="s-kind">${icon(x.kind === "muni" ? "landmark" : "dot")}</span>
      <span class="s-name">${esc(x.name)} <small>${esc(x.alt)}</small></span>
      <span class="s-meta">${x.kind === "muni" ? tr("municipality", "komunë") : esc(w.munis[x.muni].nameSq)} · ${compact(x.pop)}</span></button>`).join("")
      || `<div class="s-none">${tr("No match", "Asnjë përputhje")}</div>`;
    results.hidden = !input.value.trim();
  };
  const search = () => {
    const q = fold(input.value.trim());
    if (!q) { hits = []; results.hidden = true; return; }
    const score = (x: Item) => {
      const i = x.key.indexOf(q);
      if (i < 0) return -1;
      const word = i === 0 || x.key[i - 1] === " ";
      return (i === 0 ? 3 : word ? 2 : 1) * 1e8 + (x.kind === "muni" ? 5e7 : 0) + x.pop;
    };
    hits = items.map((x) => [x, score(x)] as const).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([x]) => x);
    sel = 0;
    render();
  };
  const choose = (x: Item | undefined) => {
    if (!x) return;
    input.value = ""; hits = []; results.hidden = true; input.blur();
    if (x.kind === "muni" || x.hex < 0) h.openCity(x.muni);
    else h.openPlace(x.muni, x.hex);
  };
  input.addEventListener("input", search);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length; render(); }
    } else if (e.key === "Enter") choose(hits[sel]);
    else if (e.key === "Escape") { input.value = ""; search(); input.blur(); }
    e.stopPropagation();
  });
  results.addEventListener("pointerdown", (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>(".s-row");
    if (r) { e.preventDefault(); choose(hits[Number(r.dataset.i)]); }
  });
  input.addEventListener("blur", () => setTimeout(() => { results.hidden = true; }, 100));
  input.addEventListener("focus", () => { if (input.value.trim()) search(); });
  window.addEventListener("keydown", (e) => {
    const tg = e.target as HTMLElement;
    if (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT") return;
    if (e.key === "/" || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); input.focus(); }
  });
  bar.querySelector(".topbar-actions")!.before(box);
}
