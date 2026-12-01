// "?" panel: every dataset with year and licence, what is estimated, what is missing, and controls.
import { esc, type Drawer } from "./ui";

export interface SourcesFile {
  sources: { id: string; name: string; publisher: string; year: string; licence: string; url: string; used: string }[];
  estimated: string[];
  missing: string[];
}

export function openHelp(drawer: Drawer, s: SourcesFile): void {
  drawer.open("help", "Sources & notes", `
    <p class="lead">A Civilization-style map of Kosovo. Every number traces to a public dataset below. Place names are shown in Albanian and Serbian, the two official languages.</p>
    <h3>Datasets <small>${s.sources.length}</small></h3>
    ${s.sources.map((x) => `<div class="src-item">
      <div class="src-name"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a></div>
      <div class="src-meta"><span>${esc(x.year)}</span><span class="lic">${esc(x.licence)}</span></div>
      <div class="muted">${esc(x.publisher)}</div>
      <div class="src-used">Used for: ${esc(x.used)}</div></div>`).join("")}
    <h3>Estimated, not measured</h3><ul class="notes2">${s.estimated.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>Missing or not used</h3><ul class="notes2">${s.missing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>How missing data is shown</h3>
    <p><span class="chip hatch inline"></span> Dark hatching means the value is missing. <span class="chip hatch light inline"></span> Light hatching means it comes from the four municipalities where ASK published an estimate because census enumeration was low. A dimmed hex means there is nothing of that kind there (no plant, mine, road…). Nothing is filled in silently.</p>
    <h3>Controls</h3>
    <table class="kv"><tr><td>Pan / zoom</td><td>drag · wheel · pinch</td></tr><tr><td>Lenses panel</td><td>L</td></tr>
      <tr><td>Wonders · Advisors · Explorer · this panel</td><td>W · A · E · ?</td></tr><tr><td>Close panel / lens</td><td>Esc</td></tr>
      <tr><td>City View</td><td>click a city banner</td></tr></table>
    <p class="src">Full methods: docs/METHODS.md in the repository. Pipeline: python pipeline/run_all.py.</p>`);
}
