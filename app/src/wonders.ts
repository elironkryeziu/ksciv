import { LANG, nf, t } from "./i18n";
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
  national_park: t("National park"), protected: t("Protected area"), landmark: t("Natural landmark"),
  unesco: t("UNESCO World Heritage component"), heritage: t("Listed heritage"),
};

export class WonderLayer {
  selected: Wonder | null = null;
  private w: World;
  private list: Wonder[];
  /** position of each cultural wonder among the cultural wonders on its hex (they fan out) */
  private fan = new Map<Wonder, number>();
  /** hexes holding a city: wonders there are pushed clear of the city sprite and banner */
  private cityHexes: Set<number>;
  readonly rule: string;
  readonly ruleSq: string;

  constructor(w: World, data: { rule: string; ruleSq?: string; wonders: Wonder[] }) {
    this.ruleSq = data.ruleSq ?? data.rule;
    this.w = w;
    this.cityHexes = new Set(w.cities.map((c) => c.hex));
    this.list = data.wonders;
    this.rule = data.rule;
    const perHex = new Map<number, number>();
    for (const won of this.list) {
      if (won.kind !== "cultural") continue;
      const k = perHex.get(won.hex) ?? 0;
      this.fan.set(won, k);
      perHex.set(won.hex, k + 1);
    }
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
    const hexCss = w.hex.hexWidth * cam.zoom;
    // several cultural wonders on one hex fan out along its lower edge
    if (won.kind === "natural" && !this.cityHexes.has(won.hex)) return [x, y];
    const k = this.fan.get(won) ?? 0;
    if (this.cityHexes.has(won.hex)) {
      const r = Math.max(7, Math.min(15, hexCss * 0.3));
      return [x + hexCss * 0.5 + r * 0.8 + 2 - k * (r * 1.7), y + hexCss * 0.45 + r * 0.9 + (k % 2) * r * 0.7];
    }
    const spread = Math.min(hexCss * 0.16, 22);
    return [x + hexCss * 0.28 - k * spread, y + hexCss * 0.3 + (k % 2) * spread * 0.4];
  }

  /** Hit test in screen space (for clicks). */
  at(cam: Camera, sx: number, sy: number): Wonder | null {
    const w = this.w;
    const hexCss = w.hex.hexWidth * cam.zoom;
    const r = Math.max(7, Math.min(15, hexCss * 0.3)) + 1;   // only the medallion itself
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
  const names = [LANG === "sq" ? won.nameEn : won.nameSq, won.nameSr].filter(Boolean).map((n) => esc(n)).join(" · ");
  return `
    <div class="wonder-card ${won.kind}">
      <div class="wc-head"><span class="wc-rank">#${won.rank}</span><div>
        <div class="wc-name">${esc(LANG === "sq" ? won.nameSq ?? won.nameEn : won.nameEn)}</div>
        <div class="wc-sub">${names}</div>
        <div class="wc-sub">${CATEGORY_LABEL[won.category] ?? won.category} · ${esc(muni.nameSq)}</div>
      </div></div>
      <table class="score">
        <tr><td>${t("Tier")}</td><td>${won.score.tier}</td></tr>
        ${won.kind === "natural" ? `<tr><td>${t("Size (log₁₀ ha)")}</td><td>${nf(won.score.size, 2)}${won.areaHa ? ` <small>${nf(won.areaHa)} ha</small>` : ` <small>${t("mapped as a line")}</small>`}</td></tr>` : ""}
        <tr><td>${t("Fame (sitelinks ÷ 10)")}</td><td>${nf(won.score.fame, 1)} <small>${won.sitelinks} ${t("wikis")}</small></td></tr>
        <tr class="tot"><td>${t("Score")}</td><td>${nf(won.score.total, 2)}</td></tr>
      </table>
      ${won.designations?.length ? `<div class="wc-des">${t("Designations (as recorded in Wikidata)")}: ${won.designations.map(esc).join("; ")}</div>` : ""}
      ${won.note ? `<div class="wc-des">${esc(won.note)}</div>` : ""}
      <div class="wc-src"><a href="https://www.wikidata.org/wiki/${won.qid}" target="_blank" rel="noopener">${won.qid}</a>${won.osm ? ` · <a href="https://www.openstreetmap.org/${won.osm[0] === "r" ? "relation" : "way"}/${won.osm.slice(1)}" target="_blank" rel="noopener">OSM ${won.osm}</a>` : ""}</div>
    </div>`;
}

export function openWonders(drawer: Drawer, w: World, layer: WonderLayer, flyTo: (hex: number, zoom?: number) => void, redraw: () => void, initial?: Wonder): void {
  const section = (kind: "natural" | "cultural", title: string) => {
    const items = layer.all().filter((x) => x.kind === kind);
    return `<h3>${title} <small>${items.length}</small></h3>` + items.map((x) =>
      `<button class="wonder-row" data-qid="${x.qid}"><span class="wr-rank">${x.rank}</span><span class="wr-name">${esc(LANG === "sq" ? x.nameSq ?? x.nameEn : x.nameEn)}<small>${esc(LANG === "sq" ? x.nameEn : x.nameSq ?? "")}</small></span><span class="wr-score">${nf(x.score.total, 2)}</span></button>`).join("");
  };
  const body = drawer.open("wonders", t("Wonders"),
    `<p class="lead">${t("Ranked by one rule:")} <b>${t("tier + size + fame")}</b>. ${LANG === "sq" ? "" : esc(layer.rule.split("\n")[0])}</p>
     <details class="rule"><summary>${t("Full rule")}</summary><pre>${esc(LANG === "sq" ? layer.ruleSq : layer.rule)}</pre></details>
     ${section("natural", t("Natural wonders"))}${section("cultural", t("World wonders (cultural)"))}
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
  if (initial) select(initial);
}
