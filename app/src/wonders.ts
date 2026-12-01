// Wonders: medallions on the map and a ranked list in the drawer.
import type { Camera } from "./camera";
import type { World } from "./data";
import { esc, type Drawer } from "./ui";

export interface Wonder {
  kind: "natural" | "cultural";
  category: string;
  nameEn: string;
  nameSq: string | null;
  nameSr: string | null;
  qid: string;
  osm?: string;
  areaHa?: number | null;
  sitelinks: number;
  designations?: string[];
  hex: number;
  hexes: number[];
  score: { tier: number; size: number; fame: number; total: number };
  rank: number;
  note?: string;
}

const CATEGORY_LABEL: Record<string, string> = {
  national_park: "National park", protected: "Protected area", landmark: "Natural landmark",
  unesco: "UNESCO World Heritage component", heritage: "Listed heritage",
};

export class WonderLayer {
  selected: Wonder | null = null;
  private w: World;
  private list: Wonder[];
  readonly rule: string;

  constructor(w: World, data: { rule: string; wonders: Wonder[] }) {
    this.w = w;
    this.list = data.wonders;
    this.rule = data.rule;
  }

  all(): Wonder[] { return this.list; }

  /** Hex outline of the selected natural wonder, world coordinates. */
  drawArea(ctx: CanvasRenderingContext2D, cam: Camera, dpr: number): void {
    const s = this.selected;
    if (!s) return;
    const w = this.w;
    const px = 1 / (cam.zoom * dpr);
    ctx.save();
    ctx.fillStyle = "rgba(255,230,140,0.18)";
    ctx.strokeStyle = "rgba(255,236,170,0.9)";
    ctx.lineWidth = 1.5 * dpr * px;
    for (const h of s.hexes) {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = ((30 + 60 * k) * Math.PI) / 180;
        ctx[k ? "lineTo" : "moveTo"](w.cx[h] + Math.cos(a) * w.size, w.cy[h] + Math.sin(a) * w.size);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Medallions, screen space. */
  drawIcons(ctx: CanvasRenderingContext2D, cam: Camera): void {
    const w = this.w;
    const hexCss = w.hex.hexWidth * cam.zoom;
    for (const won of this.list) {
      // at country zoom only the top wonders are shown
      if (hexCss < 14 && won.rank > (won.kind === "natural" ? 3 : 4)) continue;
      const [sx, sy] = this.pos(cam, won);
      if (sx < -40 || sy < -40 || sx > cam.width + 40 || sy > cam.height + 40) continue;
      const r = Math.max(7, Math.min(15, hexCss * 0.3));
      const sel = this.selected === won;
      ctx.save();
      ctx.translate(sx, sy);
      // star-cut medallion
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const rr = k % 2 ? r * 0.82 : r * 1.08;
        const a = (k * Math.PI) / 8;
        ctx[k ? "lineTo" : "moveTo"](Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = won.kind === "natural" ? "#2f7d4a" : "#8a5a1e";
      ctx.fill();
      ctx.lineWidth = sel ? 2.5 : 1.5;
      ctx.strokeStyle = sel ? "#fff6c8" : "#f2cf68";
      ctx.stroke();
      ctx.fillStyle = "#fff4cc";
      ctx.font = `bold ${Math.round(r * 0.95)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(won.kind === "natural" ? "★" : "♜", 0, 1);
      if (sel) {
        ctx.font = `600 11px "Trebuchet MS", sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(10,12,16,.85)";
        const label = won.nameSq ?? won.nameEn;
        ctx.strokeText(label, 0, r + 10);
        ctx.fillStyle = "#ffe9a8";
        ctx.fillText(label, 0, r + 10);
      }
      ctx.restore();
    }
  }

  /** Screen position: cultural wonders sit at the lower-right of their hex so they don't cover cities. */
  private pos(cam: Camera, won: Wonder): [number, number] {
    const w = this.w;
    const [x, y] = cam.toScreen(w.cx[won.hex], w.cy[won.hex]);
    if (won.kind === "natural") return [x, y];
    const hexCss = w.hex.hexWidth * cam.zoom;
    // several cultural wonders on one hex fan out along its lower edge
    const same = this.list.filter((o) => o.kind === "cultural" && o.hex === won.hex);
    const k = same.indexOf(won);
    const spread = Math.min(hexCss * 0.16, 22);
    return [x + hexCss * 0.28 - k * spread, y + hexCss * 0.3 + (k % 2) * spread * 0.4];
  }

  /** Hit test in screen space (for clicks). */
  at(cam: Camera, sx: number, sy: number): Wonder | null {
    const w = this.w;
    const hexCss = w.hex.hexWidth * cam.zoom;
    const r = Math.max(7, Math.min(15, hexCss * 0.3)) + 3;
    for (const won of this.list) {
      if (hexCss < 14 && won.rank > (won.kind === "natural" ? 3 : 4)) continue;
      const [x, y] = this.pos(cam, won);
      if (Math.hypot(sx - x, sy - y) <= r) return won;
    }
    return null;
  }
}

export function wonderCard(w: World, won: Wonder): string {
  const muni = w.munis[w.hex.muni[won.hex]];
  const names = [won.nameSq, won.nameSr].filter(Boolean).map((n) => esc(n)).join(" · ");
  return `
    <div class="wonder-card ${won.kind}">
      <div class="wc-head"><span class="wc-rank">#${won.rank}</span><div>
        <div class="wc-name">${esc(won.nameEn)}</div>
        <div class="wc-sub">${names}</div>
        <div class="wc-sub">${CATEGORY_LABEL[won.category] ?? won.category} · ${esc(muni.nameSq)}</div>
      </div></div>
      <table class="score">
        <tr><td>Tier</td><td>${won.score.tier}</td></tr>
        ${won.kind === "natural" ? `<tr><td>Size (log₁₀ ha)</td><td>${won.score.size}${won.areaHa ? ` <small>${won.areaHa.toLocaleString()} ha</small>` : " <small>mapped as a line</small>"}</td></tr>` : ""}
        <tr><td>Fame (sitelinks ÷ 10)</td><td>${won.score.fame} <small>${won.sitelinks} wikis</small></td></tr>
        <tr class="tot"><td>Score</td><td>${won.score.total}</td></tr>
      </table>
      ${won.designations?.length ? `<div class="wc-des">Designations (as recorded in Wikidata): ${won.designations.map(esc).join("; ")}</div>` : ""}
      ${won.note ? `<div class="wc-des">${esc(won.note)}</div>` : ""}
      <div class="wc-src"><a href="https://www.wikidata.org/wiki/${won.qid}" target="_blank" rel="noopener">${won.qid}</a>${won.osm ? ` · <a href="https://www.openstreetmap.org/${won.osm[0] === "r" ? "relation" : "way"}/${won.osm.slice(1)}" target="_blank" rel="noopener">OSM ${won.osm}</a>` : ""}</div>
    </div>`;
}

export function openWonders(drawer: Drawer, w: World, layer: WonderLayer, flyTo: (hex: number, zoom?: number) => void, redraw: () => void): void {
  const section = (kind: "natural" | "cultural", title: string) => {
    const items = layer.all().filter((x) => x.kind === kind);
    return `<h3>${title} <small>${items.length}</small></h3>` + items.map((x) =>
      `<button class="wonder-row" data-qid="${x.qid}"><span class="wr-rank">${x.rank}</span><span class="wr-name">${esc(x.nameEn)}<small>${esc(x.nameSq ?? "")}</small></span><span class="wr-score">${x.score.total}</span></button>`).join("");
  };
  const body = drawer.open("wonders", "Wonders",
    `<p class="lead">Ranked by one rule: <b>tier + size + fame</b>. ${esc(layer.rule.split("\n")[0])}</p>
     <details class="rule"><summary>Full rule</summary><pre>${esc(layer.rule)}</pre></details>
     ${section("natural", "Natural wonders")}${section("cultural", "World wonders (cultural)")}
     <div id="wonder-detail"></div>`);
  body.querySelectorAll<HTMLButtonElement>(".wonder-row").forEach((b) => b.addEventListener("click", () => {
    const won = layer.all().find((x) => x.qid === b.dataset.qid)!;
    select(won);
  }));
  const select = (won: Wonder) => {
    layer.selected = won;
    body.querySelectorAll(".wonder-row").forEach((r) => r.classList.toggle("on", (r as HTMLElement).dataset.qid === won.qid));
    body.querySelector("#wonder-detail")!.innerHTML = wonderCard(w, won);
    body.querySelector("#wonder-detail")!.scrollIntoView({ behavior: "smooth", block: "nearest" });
    flyTo(won.hex, won.kind === "natural" && won.hexes.length > 40 ? 0.012 : 0.05);
    redraw();
  };
  drawer.onClose = () => { layer.selected = null; redraw(); };
  if (layer.selected) select(layer.selected);
}
