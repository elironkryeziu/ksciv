import { LANG, t, tr } from "./i18n";
// "?" panel: every dataset with year and licence, what is estimated, what is missing, and controls.
import { esc, type Drawer } from "./ui";

export interface SourcesFile {
  sources: { id: string; name: string; publisher: string; year: string; licence: string; url: string; used: string; usedSq?: string }[];
  estimated: string[];
  missing: string[];
  estimatedSq?: string[];
  missingSq?: string[];
}

export function openHelp(drawer: Drawer, s: SourcesFile): void {
  const sq = LANG === "sq";
  drawer.open("help", t("Sources & notes"), `
    <p class="lead">${tr("A Civilization-style map of Kosovo. Every number traces to a public dataset below. Place names are shown in Albanian and Serbian, the two official languages.",
      "Një hartë e Kosovës në stilin e Civilization. Çdo numër vjen nga një burim publik i listuar më poshtë. Emrat e vendeve shfaqen në shqip dhe serbisht, dy gjuhët zyrtare.")}</p>
    <h3>${t("Datasets")} <small>${s.sources.length}</small></h3>
    ${s.sources.map((x) => `<div class="src-item">
      <div class="src-name"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></div>
      <div class="src-meta"><span>${esc(x.year)}</span><span class="lic">${esc(x.licence)}</span></div>
      <div class="muted">${esc(x.publisher)}</div>
      <div class="src-used">${t("Used for")}: ${esc(sq ? x.usedSq ?? x.used : x.used)}</div></div>`).join("")}
    <h3>${t("Estimated, not measured")}</h3><ul class="notes2">${(sq ? s.estimatedSq ?? s.estimated : s.estimated).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>${t("Missing or not used")}</h3><ul class="notes2">${(sq ? s.missingSq ?? s.missing : s.missing).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>${t("How missing data is shown")}</h3>
    <p>${tr(`<span class="chip hatch inline"></span> Dark hatching means the value is missing. <span class="chip hatch light inline"></span> Light hatching means it comes from the four municipalities where ASK published an estimate because census enumeration was low. A dimmed hex means there is nothing of that kind there (no plant, mine, road…). Nothing is filled in silently.`,
      `<span class="chip hatch inline"></span> Vijat e errëta tregojnë se vlera mungon. <span class="chip hatch light inline"></span> Vijat e lehta tregojnë se vlera vjen nga katër komunat ku ASK publikoi vlerësim sepse numërimi në regjistrim ishte i ulët. Një gjashtëkëndësh i zbehur do të thotë se aty nuk ka asgjë të atij lloji (central, minierë, rrugë…). Asgjë nuk plotësohet në heshtje.`)}</p>
    <h3>${t("Controls")}</h3>
    <table class="kv"><tr><td>${t("Pan / zoom")}</td><td>${t("drag · wheel · pinch")}</td></tr><tr><td>${t("Lenses panel")}</td><td>L</td></tr>
      <tr><td>${t("Wonders · Advisors · Explorer · this panel")}</td><td>W · A · E · ?</td></tr><tr><td>${t("Close panel / lens")}</td><td>Esc</td></tr>
      <tr><td>${t("City View")}</td><td>${t("click a city banner")}</td></tr></table>
    <p class="src">${t("Full methods: docs/METHODS.md in the repository. Pipeline: python pipeline/run_all.py.")}</p>`);
}
