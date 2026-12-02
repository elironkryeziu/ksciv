// Interface language: English or Albanian. Strings are keyed by their English text; t() returns the
// Albanian translation when Albanian is active (or the English text if no translation exists).
// Data files carry their own Albanian fields (labelSq, textSq, sq: {...}); use pickSq() for those.

export type Lang = "en" | "sq";

function initialLang(): Lang {
  const q = new URLSearchParams(location.search).get("lang");
  if (q === "sq" || q === "en") return q;
  let saved: string | null = null;
  try { saved = localStorage.getItem("kosovo-civ-lang"); } catch { /* storage blocked (privacy mode, sandboxed iframe) */ }
  if (saved === "sq" || saved === "en") return saved;
  return navigator.language.toLowerCase().startsWith("sq") ? "sq" : "en";
}

export const LANG: Lang = initialLang();
document.documentElement.lang = LANG;

export function setLang(l: Lang): void {
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  try { localStorage.setItem("kosovo-civ-lang", l); } catch { u.searchParams.set("lang", l); /* storage blocked: carry it in the URL */ }
  location.href = u.toString();
}

const SQ: Record<string, string> = {
  // shell
  "Kosova on a 1.5 km hex grid, built from public data": "Kosova në një rrjet gjashtëkëndëshash 1,5 km, e ndërtuar nga të dhëna publike",
  "Loading map…": "Po ngarkohet harta…",
  "Wonders": "Mrekullitë", "Advisors": "Këshilltarët", "Explorer": "Eksploruesi", "Sources": "Burimet",
  "Close (Esc)": "Mbyll (Esc)", "Lenses": "Lentet", "municipal": "komunale",
  // terrain
  "Grassland": "Kullotë", "Plains (cropland)": "Fushë (tokë bujqësore)", "Marsh": "Moçal", "Rocky": "Shkëmbor", "Lake": "Liqen",
  "Hills": "Kodra", "Mountains": "Male", "forest": "pyll", "river": "lumë",
  // tooltip
  "Population": "Popullsia", "Gold": "Ari", "estimate": "vlerësim", "Main gold source": "Burimi kryesor i arit",
  "Power (net)": "Energjia (neto)", "Mine / quarry": "Minierë / gurore", "Buildings (OSM)": "Ndërtesa (OSM)",
  "Elevation": "Lartësia", "Tree / crop / built": "Drunj / bujqësi / ndërtim",
  "Most of this hex's population comes from the municipal remainder (unlocated settlements or ASK estimate), spread by building count":
    "Shumica e popullsisë së këtij gjashtëkëndëshi vjen nga mbetja komunale (vendbanime pa vendndodhje ose vlerësim i ASK), e shpërndarë sipas numrit të ndërtesave",
  "Low confidence: census counts here are enumerated-only": "Besueshmëri e ulët: këtu numërimi i regjistrimit është i paplotë",
  "ASK Census 2024 · ASK GDP 2024 (gold = modelled estimate) · ERO 2025 · Copernicus DEM · ESA WorldCover 2021 · © OpenStreetMap":
    "Regjistrimi ASK 2024 · BPV ASK 2024 (ari = vlerësim i modeluar) · ZRRE 2025 · Copernicus DEM · ESA WorldCover 2021 · © OpenStreetMap",
  'Could not load map data ({e}). Run "make data" first.': 'Të dhënat e hartës nuk u ngarkuan ({e}). Ekzekutoni fillimisht "make data".',
  // lens legend
  "none": "asnjë", "missing": "mungon", "none present: {n} hexes": "asnjë: {n} gjashtëkëndësha",
  "missing: {n} hexes": "mungon: {n} gjashtëkëndësha", "missing: {n} municipalities": "mungon: {n} komuna",
  "ASK estimate / low enumeration: {list}": "Vlerësim i ASK / numërim i ulët: {list}",
  "Source": "Burimi", "Group": "Grupi", "log scale": "shkallë logaritmike", "sqrt scale": "shkallë rrënjë katrore",
  // districts
  "Farmland": "Toka bujqësore", "Mine": "Minierë", "Industrial Zone": "Zonë industriale", "Power Plant": "Central energjetik",
  "Utilities": "Shërbime komunale", "Builders' Yard": "Kantier ndërtimi", "Commercial Hub": "Qendër tregtare",
  "Logistics Hub": "Qendër logjistike", "Tourism Quarter": "Lagje turistike", "Tech Campus": "Kampus teknologjik",
  "Financial District": "Distrikt financiar", "Real Estate": "Patundshmëri", "Science Campus": "Kampus shkencor",
  "Business Services": "Shërbime biznesi", "Government Plaza": "Sheshi i qeverisë", "Campus": "Kampus", "Hospital": "Spital",
  "Entertainment Complex": "Kompleks argëtimi", "Craft Quarter": "Lagje zejtare", "Aerodrome": "Aeroport",
  // wonders
  "National park": "Park kombëtar", "Protected area": "Zonë e mbrojtur", "Natural landmark": "Pikë natyrore",
  "UNESCO World Heritage component": "Pjesë e Trashëgimisë Botërore të UNESCO-s", "Listed heritage": "Trashëgimi e listuar",
  "Natural wonders": "Mrekullitë natyrore", "World wonders (cultural)": "Mrekullitë botërore (kulturore)",
  "Ranked by one rule:": "Renditen me një rregull:", "tier + size + fame": "niveli + madhësia + fama", "Full rule": "Rregulli i plotë",
  "Tier": "Niveli", "Size (log₁₀ ha)": "Madhësia (log₁₀ ha)", "Fame (sitelinks ÷ 10)": "Fama (lidhjet në Wikipedia ÷ 10)",
  "Score": "Pikët", "mapped as a line": "hartuar si vijë", "wikis": "wiki",
  "Designations (as recorded in Wikidata)": "Statuset (siç janë në Wikidata)",
  // city view
  "City View": "Pamja e qytetit", "people (2024)": "banorë (2024)", "Seat": "Selia", "counted": "të numëruar",
  "households": "ekonomi familjare", "settlements": "vendbanime", "on the map": "në hartë",
  "Food": "Ushqimi", "Production": "Prodhimi", "Science": "Shkenca", "Culture": "Kultura",
  "ha cropland & orchards": "ha tokë bujqësore dhe pemishte", "manufacturing workers": "punëtorë në industri",
  "GDP estimate": "BPV e vlerësuar", "tertiary-educated 15+": "me arsim të lartë 15+", "listed heritage sites": "vende trashëgimie",
  "of 38": "nga 38", "farm jobs": "punë në bujqësi", "ha mines": "ha miniera", "/ person": "/ banor", "low confidence": "besueshmëri e ulët",
  "university/college features (OSM)": "objekte universitare (OSM)", "wonder": "mrekulli", "wonders": "mrekulli",
  "Districts": "Zonat", "Gold by sector": "Ari sipas sektorëve", "People": "Njerëzit", "jobs": "vende pune",
  "workers in": "punëtorë në", "most specialised sector": "sektori më i specializuar", "MW net": "MW neto",
  "of mine/quarry land": "tokë minierash/guroresh",
  "Tertiary education (15+)": "Arsimi i lartë (15+)", "No completed level (15+)": "Pa shkollim të përfunduar (15+)",
  "Average household size": "Madhësia mesatare e ekonomisë familjare", "Employed residents 15–64": "Banorë të punësuar 15–64",
  "Hospital features (OSM)": "Objekte spitalore (OSM)", "Protected land": "Tokë e mbrojtur",
  "University / college features": "Objekte universitare / kolegje",
  "Census: ethnic affiliation (neutral census table)": "Regjistrimi: përkatësia etnike (tabelë neutrale e regjistrimit)",
  "ASK census2024_63 (with estimation). Shown for information only; not used in any game mechanic.":
    "ASK census2024_63 (me vlerësim). Shfaqet vetëm për informim; nuk përdoret në asnjë mekanikë të lojës.",
  "Power plants (ERO 2025)": "Centralet (ZRRE 2025)", "located by": "vendndodhja sipas", "Settlements": "Vendbanimet",
  "All {n} settlements": "Të gjitha {n} vendbanimet", "Data notes": "Shënime për të dhënat",
  "Not found on OpenStreetMap; its people are spread across the municipality by building count":
    "Nuk u gjet në OpenStreetMap; banorët e tij shpërndahen në komunë sipas numrit të ndërtesave",
  "Model: ASK GDP 2024 by sector, split by census employment (place of residence). Jobs = census 2024 employed residents aged 15–64. Commuting is not captured.":
    "Modeli: BPV e ASK 2024 sipas sektorëve, e ndarë sipas punësimit në regjistrim (vendbanimi). Vende pune = banorë të punësuar 15–64 në regjistrimin 2024. Udhëtimi për punë nuk përfshihet.",
  // advisors
  "Each advisor's lines are generated from the data by the pipeline (<code>s13_advisors.py</code>). Click one to see it on the map.":
    "Rreshtat e çdo këshilltari gjenerohen nga të dhënat (<code>s13_advisors.py</code>). Klikoni njërin për ta parë në hartë.",
  "lens": "lentja",
  // explorer
  "38 municipalities": "38 komuna", "Paint X on map": "Ngjyros X në hartë", "Show X as a lens on the map": "Shfaq X si lente në hartë",
  "Municipality": "Komuna", "correlation, not cause": "korrelacion, jo shkak", "municipalities": "komuna",
  "Hollow points: ASK-estimated municipalities (census breakdowns have low coverage).":
    "Pikat bosh: komunat me vlerësim të ASK (ndarjet e regjistrimit kanë mbulim të ulët).",
  "* ASK population estimate (low census enumeration). Click a row or point to open the City View.":
    "* Vlerësim i popullsisë nga ASK (numërim i ulët). Klikoni një rresht ose pikë për të hapur pamjen e qytetit.",
  "Painted from the Explorer.": "Ngjyrosur nga Eksploruesi.",
  // help
  "Sources & notes": "Burimet dhe shënimet", "Datasets": "Grupet e të dhënave", "Used for": "Përdoret për",
  "Estimated, not measured": "E vlerësuar, jo e matur", "Missing or not used": "Mungon ose nuk përdoret",
  "How missing data is shown": "Si shfaqen të dhënat që mungojnë", "Controls": "Kontrollet",
  "Pan / zoom": "Lëvizja / zmadhimi", "drag · wheel · pinch": "tërhiq · rrota · dy gishta", "Lenses panel": "Paneli i lenteve",
  "Wonders · Advisors · Explorer · this panel": "Mrekullitë · Këshilltarët · Eksploruesi · ky panel",
  "Close panel / lens": "Mbyll panelin / lenten", "click a city banner": "kliko flamurin e një qyteti", "Language": "Gjuha",
  "Full methods: docs/METHODS.md in the repository. Pipeline: python pipeline/run_all.py.":
    "Metodat e plota: docs/METHODS.md në depo. Procesi: python pipeline/run_all.py.",
};

export function t(en: string, vars?: Record<string, string | number>): string {
  let s = LANG === "sq" ? SQ[en] ?? en : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

/** obj[field + "Sq"] in Albanian mode when present, else obj[field]. */
export function pickSq<T extends object>(obj: T, field: string): string {
  const o = obj as Record<string, unknown>;
  const v = LANG === "sq" ? o[field + "Sq"] ?? o[field] : o[field];
  return v === null || v === undefined ? "" : String(v);
}

/** Number with locale separators: en 1,234.5 · sq 1.234,5 */
export function nf(v: number, digits = 0): string {
  const s = v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return LANG === "sq" ? s.replace(/,/g, "\u0001").replace(/\./g, ",").replace(/\u0001/g, ".") : s;
}

/** Decimal point for short numbers like "1.7" -> "1,7" in Albanian. */
export const dec = (s: string) => (LANG === "sq" ? s.replace(".", ",") : s);

/** Inline pair for one-off texts: tr("English", "Shqip"). */
export const tr = (en: string, sq: string): string => (LANG === "sq" ? sq : en);
