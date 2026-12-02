import { dec, LANG, t } from "./i18n";
// Cities, districts, power plants and mines drawn on the overlay canvas.
//
// Placement: a district backed by a facility (power plant, mine, aerodrome) sits on that facility's
// hex. An employment-based district goes on a free hex near the seat, in the same municipality,
// filled ring by ring and preferring hexes with more OSM buildings.
import type { Camera } from "./camera";
import { fmtEur, fmtPop, neighbours, type World } from "./data";
import { drawCity, drawVillage, SpriteCache } from "./citysprites";
import { drawIcon, type IconName } from "./icons";

export const DISTRICT_ICON: Record<string, { glyph: IconName; color: string }> = {
  "Farmland": { glyph: "wheat", color: "#8a9a2b" },
  "Mine": { glyph: "pick", color: "#7a5a3a" },
  "Industrial Zone": { glyph: "gear", color: "#b8651f" },
  "Power Plant": { glyph: "bolt", color: "#c9a01c" },
  "Utilities": { glyph: "drop", color: "#3a7fb0" },
  "Builders' Yard": { glyph: "bricks", color: "#9c5b3c" },
  "Commercial Hub": { glyph: "cart", color: "#2f8f6f" },
  "Logistics Hub": { glyph: "truck", color: "#5a6f8f" },
  "Tourism Quarter": { glyph: "bed", color: "#b04f7a" },
  "Tech Campus": { glyph: "laptop", color: "#3f6fd0" },
  "Financial District": { glyph: "coins", color: "#2e8a3e" },
  "Real Estate": { glyph: "house", color: "#8f6f4f" },
  "Science Campus": { glyph: "flask", color: "#3f5fc0" },
  "Business Services": { glyph: "clipboard", color: "#6a6a8a" },
  "Government Plaza": { glyph: "landmark", color: "#8a6fb8" },
  "Campus": { glyph: "cap", color: "#3f5fd0" },
  "Hospital": { glyph: "cross", color: "#c03a3a" },
  "Entertainment Complex": { glyph: "mask", color: "#c04fb0" },
  "Craft Quarter": { glyph: "spool", color: "#a0603a" },
  "Aerodrome": { glyph: "plane", color: "#4a7fa0" },
};

/** Yield colours, shared by banners, the top bar and the panels. */
export const YIELD_COLOR: Record<string, string> = {
  people: "#e6dcc4", wheat: "#9ccc5a", gear: "#e8883a", coins: "#e9c45c", flask: "#6fb0e8", mask: "#b48ae0", briefcase: "#e6dcc4",
};

/** City specialisation shown above the banner: the district type backed by the highest census LQ. */
const SPECIALITY: Record<string, string> = {
  "Farmland": "Farming", "Mine": "Mining", "Industrial Zone": "Industrial", "Power Plant": "Power",
  "Utilities": "Utilities", "Builders' Yard": "Builders", "Commercial Hub": "Market", "Logistics Hub": "Logistics",
  "Tourism Quarter": "Resort", "Tech Campus": "Tech", "Financial District": "Finance", "Real Estate": "Residential",
  "Science Campus": "Science", "Business Services": "Services", "Government Plaza": "Admin", "Campus": "College",
  "Hospital": "Health", "Entertainment Complex": "Arts", "Craft Quarter": "Craft",
};

/** Albanian tags: [city (qytet, masc.), town (qytezë, fem.)] */
const SPECIALITY_SQ: Record<string, [string, string]> = {
  "Farmland": ["Qytet bujqësor", "Qytezë bujqësore"], "Mine": ["Qytet minerar", "Qytezë minerare"],
  "Industrial Zone": ["Qytet industrial", "Qytezë industriale"], "Power Plant": ["Qytet i energjisë", "Qytezë e energjisë"],
  "Utilities": ["Qytet i shërbimeve", "Qytezë e shërbimeve"], "Builders' Yard": ["Qytet i ndërtuesve", "Qytezë e ndërtuesve"],
  "Commercial Hub": ["Qytet tregtar", "Qytezë tregtare"], "Logistics Hub": ["Qytet logjistik", "Qytezë logjistike"],
  "Tourism Quarter": ["Qytet turistik", "Qytezë turistike"], "Tech Campus": ["Qytet teknologjik", "Qytezë teknologjike"],
  "Financial District": ["Qytet financiar", "Qytezë financiare"], "Real Estate": ["Qytet rezidencial", "Qytezë rezidenciale"],
  "Science Campus": ["Qytet shkencor", "Qytezë shkencore"], "Business Services": ["Qytet shërbimesh", "Qytezë shërbimesh"],
  "Government Plaza": ["Qytet administrativ", "Qytezë administrative"], "Campus": ["Qytet universitar", "Qytezë universitare"],
  "Hospital": ["Qytet i shëndetësisë", "Qytezë e shëndetësisë"], "Entertainment Complex": ["Qytet i arteve", "Qytezë e arteve"],
  "Craft Quarter": ["Qytet zejtar", "Qytezë zejtare"],
};

export interface BannerYields { food: number; production: number; gold: number; science: number; culture: number }

export interface PlacedDistrict { muni: number; type: string; hex: number }

export function placeDistricts(w: World): PlacedDistrict[] {
  const out: PlacedDistrict[] = [];
  const used = new Set<number>(w.cities.map((c) => c.hex));
  for (const m of w.munis) for (const d of m.districts) if (d.hex !== undefined) used.add(d.hex);
  for (const city of w.cities) {
    const m = w.munis[city.muni];
    // candidate rings around the seat, same municipality only
    const rings: number[][] = [];
    let frontier = [city.hex];
    const seen = new Set<number>([city.hex]);
    for (let r = 0; r < 4; r++) {
      const next: number[] = [];
      for (const h of frontier) for (const n of neighbours(w, h)) {
        if (seen.has(n)) continue;
        seen.add(n);
        next.push(n);
      }
      // hexes north of the seat sit under the city banner, so they are used last
      const underBanner = (h: number) => (w.cy[h] > w.cy[city.hex] + 1 ? 1 : 0);
      rings.push(next.filter((h) => w.hex.muni[h] === city.muni && w.hex.base[h] !== 4)
        .sort((a, b) => underBanner(a) - underBanner(b) || w.stats.buildings[b] - w.stats.buildings[a]));
      frontier = next;
    }
    const free = rings.flat().filter((h) => !used.has(h));
    for (const d of m.districts) {
      let hex = d.hex;
      if (hex === undefined) {
        hex = free.shift();
        if (hex === undefined) continue;
      }
      used.add(hex);
      out.push({ muni: city.muni, type: d.type, hex });
    }
  }
  return out;
}

interface Rect { x: number; y: number; w: number; h: number }

// measureText is slow enough to show up in profiles when ~50 banners are laid out per frame
const widthCache = new Map<string, number>();
function textWidth(ctx: CanvasRenderingContext2D, font: string, text: string): number {
  const k = font + "|" + text;
  let v = widthCache.get(k);
  if (v === undefined) {
    ctx.font = font;
    v = ctx.measureText(text).width;
    widthCache.set(k, v);
  }
  return v;
}
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export class CityLayer {
  private districts: PlacedDistrict[];
  private plantHexes: { hex: number; mw: number; source: string }[];
  private mineHexes: { hex: number; resource: string | null }[];
  private w: World;
  selectedMuni = -1;
  hoverMuni = -1;
  /** banner rectangles drawn last frame, for click hit-testing */
  private hits: { muni: number; rect: Rect }[] = [];
  private sprites = new SpriteCache();
  private villages: { hex: number; density: number }[] = [];
  private speciality = new Map<number, { tag: string; type: string }>();
  yields: BannerYields[] | null = null;
  /** Strategic View: plain city discs instead of isometric sprites */
  strategic = false;
  private capital = -1;

  constructor(w: World) {
    this.w = w;
    let best = -1;
    for (const c of w.cities) if (c.pop > best) { best = c.pop; this.capital = c.muni; }
    this.districts = placeDistricts(w);
    const byHex = new Map<number, { mw: number; source: string; best: number }>();
    for (const p of w.plants) {
      if (p.hex === null || p.netMw <= 0) continue;
      const e = byHex.get(p.hex) ?? { mw: 0, source: p.source, best: 0 };
      e.mw += p.netMw;
      if (p.netMw > e.best) { e.best = p.netMw; e.source = p.source; }
      byHex.set(p.hex, e);
    }
    this.plantHexes = [...byHex].map(([hex, e]) => ({ hex, mw: e.mw, source: e.source }));
    this.mineHexes = [];
    for (let i = 0; i < w.hex.count; i++) {
      const r = w.stats.resource[i];
      if (r >= 0 || w.stats.mineHa[i] >= 50) this.mineHexes.push({ hex: i, resource: r >= 0 ? w.stats.enums.resource[r] : null });
    }
    const special = new Set([...w.cities.map((c) => c.hex), ...w.towns.map((t) => t.hex)]);
    for (let i = 0; i < w.hex.count; i++) {
      const b = w.hex.lcBuilt[i];
      if (b >= 0.1 && !special.has(i)) this.villages.push({ hex: i, density: b < 0.2 ? 1 : b < 0.4 ? 2 : 3 });
    }
    for (const m of w.munis) {
      let best: { lq: number; type: string } | null = null;
      for (const d of m.districts) for (const e of d.evidence) {
        const lq = Number(e.lq ?? 0);
        if (String(e.basis).startsWith("employment") && (!best || lq > best.lq)) best = { lq, type: d.type };
      }
      if (best && SPECIALITY[best.type]) {
        const big = m.pop >= 50000;
        const tag = LANG === "sq" ? SPECIALITY_SQ[best.type][big ? 0 : 1] : `${SPECIALITY[best.type]} ${big ? "city" : "town"}`;
        this.speciality.set(m.id, { type: best.type, tag });
      }
    }
  }

  /** Cities, towns and villages as isometric sprites, screen space, back to front. */
  drawSprites(ctx: CanvasRenderingContext2D, cam: Camera, dpr: number): void {
    const w = this.w;
    const hexCss = w.hex.hexWidth * cam.zoom;
    if (hexCss < 5 && !this.strategic) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.strategic) { this.drawDiscs(ctx, cam, hexCss); return; }
    const on = (sx: number, sy: number, pad: number) => sx > -pad && sy > -pad && sx < cam.width + pad && sy < cam.height + pad;
    type S = { y: number; draw: () => void };
    const list: S[] = [];
    const hexR = w.size * cam.zoom;              // centre-to-corner, CSS px
    const hexPath = (sx: number, sy: number, k = 1) => {
      ctx.beginPath();
      for (let a = 0; a < 6; a++) {
        const t = ((30 + 60 * a) * Math.PI) / 180;
        ctx[a ? "lineTo" : "moveTo"](sx + Math.cos(t) * hexR * k, sy - Math.sin(t) * hexR * k);
      }
      ctx.closePath();
    };
    if (hexCss >= 22) {
      for (const v of this.villages) {
        const [sx, sy] = cam.toScreen(w.cx[v.hex], w.cy[v.hex]);
        if (!on(sx, sy, hexCss)) continue;
        list.push({ y: sy, draw: () => {
          const size = hexCss * 0.95;
          const img = this.sprites.get(`v${v.hex % 7}-${v.density}`, size * dpr, (px) => drawVillage(px, v.hex % 7, v.density));
          ctx.drawImage(img, sx - size / 2, sy - size / 2, size, size);
        } });
      }
      for (const t of w.towns) {
        const [sx, sy] = cam.toScreen(w.cx[t.hex], w.cy[t.hex]);
        if (!on(sx, sy, hexCss)) continue;
        list.push({ y: sy, draw: () => {
          const size = hexCss * 0.95;
          const img = this.sprites.get(`t${t.hex}`, size * dpr, (px) => drawCity(px, { seed: t.hex, pop: Math.min(t.pop, 9000) }));
          ctx.drawImage(img, sx - size / 2, sy - size / 2, size, size);
        } });
      }
    }
    for (const c of w.cities) {
      const [sx, sy] = cam.toScreen(w.cx[c.hex], w.cy[c.hex]);
      if (!on(sx, sy, hexCss * 1.5)) continue;
      list.push({ y: sy + 0.5, draw: () => {
        if (hexCss >= 12) {
          // darkened city hex with a faint gold rim
          hexPath(sx, sy, 0.985);
          const g = ctx.createRadialGradient(sx, sy, hexR * 0.1, sx, sy, hexR);
          g.addColorStop(0, "rgba(10,14,8,0.42)");
          g.addColorStop(1, "rgba(10,14,8,0.18)");
          ctx.fillStyle = g;
          ctx.fill();
          ctx.strokeStyle = c.muni === this.selectedMuni ? "rgba(255,240,180,0.9)" : "rgba(255,236,170,0.35)";
          ctx.lineWidth = c.muni === this.selectedMuni ? 2 : 1;
          ctx.stroke();
        }
        const size = hexCss * (hexCss < 12 ? 1.6 : c.pop >= 70000 ? 1.22 : 1.1);
        const img = this.sprites.get(`c${c.muni}`, size * dpr, (px) => drawCity(px, { seed: c.muni + 1, pop: c.pop }));
        ctx.drawImage(img, sx - size / 2, sy - size / 2, size, size);
      } });
    }
    list.sort((a, b) => a.y - b.y).forEach((s2) => s2.draw());
  }

  /** Strategic View: a flat parchment disc with an inked rim per city (a star for the capital), small dots for towns. */
  private drawDiscs(ctx: CanvasRenderingContext2D, cam: Camera, hexCss: number): void {
    const w = this.w;
    const pad = 40;
    const disc = (hex: number, r: number, cap: boolean, sel: boolean) => {
      const [sx, sy] = cam.toScreen(w.cx[hex], w.cy[hex]);
      if (sx < -pad || sy < -pad || sx > cam.width + pad || sy > cam.height + pad) return;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = "#f5e8c2"; ctx.fill();
      ctx.lineWidth = Math.max(1.5, r * 0.2); ctx.strokeStyle = sel ? "#e9c45c" : "#4a3318"; ctx.stroke();
      if (r >= 6) {
        ctx.beginPath();
        if (cap) {
          for (let k = 0; k < 10; k++) {
            const rr = k % 2 ? r * 0.36 : r * 0.78, a = -Math.PI / 2 + (k * Math.PI) / 5;
            ctx[k ? "lineTo" : "moveTo"](sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
          }
          ctx.closePath();
        } else ctx.arc(sx, sy, r * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = cap ? "#b8860b" : "#6b4a22"; ctx.fill();
      }
    };
    if (hexCss >= 14) for (const t of w.towns) disc(t.hex, Math.max(3.5, Math.min(7, hexCss * 0.14)), false, false);
    for (const c of w.cities) disc(c.hex, Math.max(4.5, Math.min(14, hexCss * 0.3)) * (c.muni === this.capital ? 1.2 : 1), c.muni === this.capital, c.muni === this.selectedMuni);
  }

  /** Icons and banners in screen space. */
  drawIcons(ctx: CanvasRenderingContext2D, cam: Camera, dpr: number): void {
    const w = this.w;
    const hexCss = w.hex.hexWidth * cam.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const onScreen = (sx: number, sy: number, pad = 60) =>
      sx > -pad && sy > -pad && sx < cam.width + pad && sy < cam.height + pad;

    // resources and districts appear once hexes are big enough to hold an icon
    if (hexCss >= 16) {
      const r = Math.min(16, hexCss * 0.28);
      const disc = (sx: number, sy: number, color: string, glyph: IconName, ring = "#f3e4b0") => {
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = ring;
        ctx.stroke();
        drawIcon(ctx, glyph, sx, sy, r * 1.25);
      };
      for (const m of this.mineHexes) {
        const [sx, sy] = cam.toScreen(w.cx[m.hex], w.cy[m.hex]);
        if (!onScreen(sx, sy)) continue;
        disc(sx + r * 0.9, sy - r * 0.9, "#5b4630", "pick", "#c8b48a");
        if (m.resource && hexCss >= 50) this.label(ctx, sx + r * 0.9, sy - r * 2.4, m.resource.replace(/;/g, ", "), 10);
      }
      for (const p of this.plantHexes) {
        const [sx, sy] = cam.toScreen(w.cx[p.hex], w.cy[p.hex]);
        if (!onScreen(sx, sy)) continue;
        const glyph: IconName = p.source === "wind" ? "wind" : p.source === "solar" ? "sun" : p.source === "hydro" ? "drop" : p.source === "coal" ? "factory" : "bolt";
        disc(sx - r * 0.9, sy - r * 0.9, "#c9a01c", glyph);
        if (hexCss >= 36) this.label(ctx, sx - r * 0.9, sy + r * 0.6, `${p.mw >= 10 ? Math.round(p.mw) : dec(p.mw.toFixed(1))} MW`, 10);
      }
      if (hexCss >= 26) {
        for (const d of this.districts) {
          const [sx, sy] = cam.toScreen(w.cx[d.hex], w.cy[d.hex]);
          if (!onScreen(sx, sy)) continue;
          const ic = DISTRICT_ICON[d.type] ?? { glyph: "dot" as IconName, color: "#666" };
          if (d.type === "Aerodrome") this.runway(ctx, sx, sy, hexCss);
          else disc(sx, sy, ic.color, ic.glyph);
          if (hexCss >= 70) this.label(ctx, sx, sy + r + 9, t(d.type), 10);
        }
      }
    }

    // banners, biggest first; skip any that would overlap an already drawn one
    const placed: Rect[] = [];
    this.hits = [];
    const items = [
      ...w.cities.map((c) => ({ kind: "city" as const, c })),
      ...(hexCss >= 30 ? w.towns.map((t) => ({ kind: "town" as const, c: t })) : []),
    ].sort((a, b) => b.c.pop - a.c.pop);
    for (const it of items) {
      const [sx, sy0] = cam.toScreen(w.cx[it.c.hex], w.cy[it.c.hex]);
      if (!onScreen(sx, sy0, 200)) continue;
      const sy = sy0 - Math.max(14, hexCss * (it.kind === "city" ? 0.7 : 0.5));
      const measure = (yy: number) => it.kind === "city" ? this.cityBanner(ctx, sx, yy, it.c as World["cities"][0], hexCss, true)
        : this.townBanner(ctx, sx, yy, it.c, true);
      const gap = hexCss < 14 ? 3 : 0;      // breathing room between crowded country-zoom labels
      const clash = (r: Rect) => placed.some((p) => overlaps(p, { x: r.x - gap, y: r.y - gap, w: r.w + 2 * gap, h: r.h + 2 * gap }));
      let by = sy, rect = measure(by);
      if (clash(rect) && it.kind === "city" && hexCss < 30) {
        // crowded: try just below the city instead, otherwise leave the least important label out
        by = sy0 + Math.max(14, hexCss * 0.7);
        rect = measure(by);
      }
      if (clash(rect)) continue;
      placed.push(rect);
      if (it.kind === "city") this.hits.push({ muni: it.c.muni, rect });
      if (it.kind === "city") this.cityBanner(ctx, sx, by, it.c as World["cities"][0], hexCss, false);
      else this.townBanner(ctx, sx, by, it.c, false);
    }
  }

  /** Municipality whose banner (not the tile) is under a screen point, or -1. */
  bannerAt(sx: number, sy: number): number {
    for (const h of this.hits) {
      const r = h.rect;
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) return h.muni;
    }
    return -1;
  }

  /** Municipality whose banner or city tile is under a screen point, or -1. */
  cityAt(cam: Camera, sx: number, sy: number): number {
    for (const h of this.hits) {
      const r = h.rect;
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) return h.muni;
    }
    const w = this.w;
    const rad = w.size * 0.62 * cam.zoom;
    for (const c of w.cities) {
      const [x, y] = cam.toScreen(w.cx[c.hex], w.cy[c.hex]);
      if (Math.hypot(sx - x, sy - y) <= Math.max(rad, 6)) return c.muni;
    }
    return -1;
  }

  private label(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, size: number): void {
    ctx.font = `600 ${size}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(10,12,16,0.85)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = "#f6edd2";
    ctx.fillText(text, x, y);
  }

  private runway(ctx: CanvasRenderingContext2D, x: number, y: number, hexCss: number): void {
    const L = hexCss * 0.42;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(60,80,40,0.35)";
    ctx.beginPath(); ctx.ellipse(0, 0, L * 0.75, L * 0.38, -0.45, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(-0.45);
    ctx.fillStyle = "#4a4d52";
    ctx.fillRect(-L * 0.6, -L * 0.07, L * 1.2, L * 0.14);
    ctx.strokeStyle = "#f2f2f2"; ctx.lineWidth = Math.max(1, L * 0.02);
    ctx.setLineDash([L * 0.08, L * 0.06]);
    ctx.beginPath(); ctx.moveTo(-L * 0.52, 0); ctx.lineTo(L * 0.52, 0); ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(0.45);
    ctx.fillStyle = "#dfe6ee"; ctx.fillRect(-L * 0.42, -L * 0.42, L * 0.28, L * 0.1);
    ctx.fillStyle = "#c8d2dc"; ctx.fillRect(-L * 0.06, -L * 0.6, L * 0.06, L * 0.24);
    ctx.fillStyle = "#7fb0d8"; ctx.fillRect(-L * 0.09, -L * 0.64, L * 0.12, L * 0.06);
    ctx.restore();
  }

  /** Two-row banner: [pop ▲] NAME +growth (icon) / yields row; a speciality tag above. */
  private cityBanner(ctx: CanvasRenderingContext2D, x: number, y: number, c: World["cities"][0], hexCss: number, measureOnly: boolean): Rect {
    const m = this.w.munis[c.muni];
    const level = hexCss < 14 ? 0 : hexCss < 30 ? 1 : hexCss < 45 ? 2 : 3;
    const fs = level === 0 ? 12 : 15;
    const nameFont = `small-caps 600 ${fs}px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;
    const popFont = `bold ${fs - 2}px "Trebuchet MS", sans-serif`;
    // country zoom: small cities show just the name; the capital gets a star
    const showPop = !(level === 0 && c.pop < 20000);
    const star = level === 0 && c.muni === this.capital;
    const starW = star ? fs + 2 : 0;
    const pop = showPop ? fmtPop(c.pop).toUpperCase() + (c.askEstimate ? "*" : "") : "";
    const growth = m.growth;
    const arrow = growth === null || !showPop ? "" : growth >= 0 ? " ▲" : " ▼";
    const pw = showPop ? textWidth(ctx, popFont, pop + arrow) + 14 : 0;
    const nw = textWidth(ctx, nameFont, c.name);
    const gText = level >= 1 ? (growth === null ? "—" : `${growth >= 0 ? "+" : "−"}${dec(Math.abs(growth * 100).toFixed(1))}%`) : "";
    const gw = gText ? textWidth(ctx, `bold ${fs - 3}px "Trebuchet MS", sans-serif`, gText) + 12 : 0;
    const iconW = level >= 2 ? fs * 1.6 + 6 : 0;
    const h = fs * 1.75;
    const W = (showPop ? pw + nw + 22 : nw + 20) + starW + gw + iconW;
    const spec = this.speciality.get(c.muni);
    const y2 = this.yields?.[c.muni];
    const yieldItems = level >= 3 && y2 ? [
      ["wheat", fmtK(y2.food)], ["gear", fmtK(y2.production)], ["coins", "~" + fmtEur(y2.gold)],
      ["flask", fmtK(y2.science)], ["mask", fmtK(y2.culture)],
    ] as [IconName, string][] : [];
    const yFont = `bold 11px "Trebuchet MS", sans-serif`;
    const yw = yieldItems.reduce((a, [, v]) => a + textWidth(ctx, yFont, v) + 30, 0) + 6;
    const tagH = level >= 2 && spec ? 14 : 0;
    const rowH = yieldItems.length ? 19 : 0;
    const rect = { x: x - Math.max(W, yw) / 2, y: y - h / 2 - tagH, w: Math.max(W, yw), h: h + tagH + rowH };
    if (measureOnly) return rect;
    const sel = c.muni === this.selectedMuni || c.muni === this.hoverMuni;
    const left = x - W / 2, top = y - h / 2;
    // yields row (behind the main plate)
    if (yieldItems.length) {
      const yl = x - yw / 2;
      ctx.beginPath(); ctx.roundRect(yl, top + h - 4, yw, rowH + 4, [0, 0, 5, 5]);
      ctx.fillStyle = "rgba(14,18,24,0.94)"; ctx.fill();
      ctx.strokeStyle = "rgba(233,196,92,0.55)"; ctx.lineWidth = 1; ctx.stroke();
      let cx = yl + 8;
      ctx.textBaseline = "middle";
      yieldItems.forEach(([g, v], k) => {
        drawIcon(ctx, g, cx + 5.5, top + h + rowH / 2, 12, YIELD_COLOR[g]);
        ctx.font = yFont; ctx.fillStyle = "#f1e6c6"; ctx.textAlign = "left";
        ctx.fillText(v, cx + 15, top + h + rowH / 2 + 0.5);
        cx += textWidth(ctx, yFont, v) + 30;
        if (k < yieldItems.length - 1) { ctx.fillStyle = "#8a7a52"; ctx.fillText("•", cx - 10, top + h + rowH / 2); }
      });
    }
    // speciality tag
    if (tagH && spec) {
      const tf = `bold 9.5px "Trebuchet MS", sans-serif`;
      const text = spec.tag.toUpperCase();
      const tw = textWidth(ctx, tf, text) * 1.12 + 14;
      ctx.beginPath(); ctx.roundRect(x - tw / 2, top - tagH, tw, tagH + 2, [4, 4, 0, 0]);
      ctx.fillStyle = DISTRICT_ICON[spec.type]?.color ?? "#7a5a9a"; ctx.fill();
      ctx.strokeStyle = "rgba(255,240,200,0.6)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = tf; ctx.fillStyle = "#fff8e6"; ctx.textAlign = "center";
      ctx.letterSpacing = "1px";
      ctx.fillText(text, x, top - tagH / 2 + 1);
      ctx.letterSpacing = "0px";
    }
    // main plate
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath(); ctx.roundRect(left + 1.5, top + 2, W, h, 6); ctx.fill();
    const g = ctx.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, sel ? "#34475f" : "#273647"); g.addColorStop(1, sel ? "#1c2a3a" : "#121b25");
    ctx.beginPath(); ctx.roundRect(left, top, W, h, 6);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = sel ? 2 : 1.5; ctx.strokeStyle = sel ? "#fff2b8" : "#d9b45a"; ctx.stroke();
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    // population pill with a pointed right edge
    if (showPop) {
    const pg = ctx.createLinearGradient(0, top, 0, top + h);
    pg.addColorStop(0, c.askEstimate ? "#8a7440" : "#e0b54e"); pg.addColorStop(1, c.askEstimate ? "#5e4d28" : "#9a7222");
    ctx.beginPath();
    ctx.moveTo(left + 6, top + 2); ctx.lineTo(left + pw, top + 2); ctx.lineTo(left + pw + 8, top + h / 2);
    ctx.lineTo(left + pw, top + h - 2); ctx.lineTo(left + 6, top + h - 2);
    ctx.quadraticCurveTo(left + 2, top + h - 2, left + 2, top + h - 6); ctx.lineTo(left + 2, top + 6);
    ctx.quadraticCurveTo(left + 2, top + 2, left + 6, top + 2); ctx.closePath();
    ctx.fillStyle = pg; ctx.fill();
    ctx.font = popFont; ctx.fillStyle = "#fffaf0";
    ctx.fillText(pop, left + 8, y + 0.5);
    if (arrow) {
      ctx.fillStyle = growth! >= 0 ? "#2d5a1e" : "#6a1e14";
      ctx.font = `bold ${fs - 5}px "Trebuchet MS", sans-serif`;
      ctx.fillText(arrow, left + 8 + textWidth(ctx, popFont, pop), y + 0.5);
    }
    }
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
    // name (and the capital star)
    const nameX = showPop ? left + pw + 14 : left + 10 + starW;  // (with a pop pill the star goes after the name)
    if (star) {
      const sr = fs * 0.5, scx = showPop ? nameX + nw + 4 + sr : left + 10 + sr, scy = y + 0.5;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rr = k % 2 ? sr * 0.45 : sr, a = -Math.PI / 2 + (k * Math.PI) / 5;
        ctx[k ? "lineTo" : "moveTo"](scx + Math.cos(a) * rr, scy + Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fillStyle = "#f0c850"; ctx.fill();
    }
    ctx.font = nameFont; ctx.fillStyle = "#fbf1d6";
    ctx.fillText(c.name, nameX, y + 1);
    // growth
    if (gText) {
      ctx.font = `bold ${fs - 3}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = growth === null ? "#9a9280" : growth >= 0 ? "#8fe08a" : "#f08a78";
      ctx.fillText(gText, nameX + nw + 10, y + 0.5);
    }
    // speciality icon
    if (iconW) {
      const ix = left + W - iconW / 2 - 3, r = fs * 0.78;
      ctx.beginPath(); ctx.arc(ix, y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#3b3326"; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#d9b45a"; ctx.stroke();
      drawIcon(ctx, spec ? DISTRICT_ICON[spec.type]?.glyph ?? "landmark" : "landmark", ix, y, r * 1.2);
    }
    return rect;
  }

  private townBanner(ctx: CanvasRenderingContext2D, x: number, y: number, t: { name: string; pop: number }, measureOnly: boolean): Rect {
    const text = `${t.name} · ${fmtPop(t.pop)}`;
    const w = textWidth(ctx, `10px "Trebuchet MS", sans-serif`, text) + 10, h = 15;
    ctx.font = `10px "Trebuchet MS", sans-serif`;
    const rect = { x: x - w / 2, y: y - h / 2, w, h };
    if (measureOnly) return rect;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, w, h, 3);
    ctx.fillStyle = "rgba(29,48,72,0.85)";
    ctx.fill();
    ctx.strokeStyle = "rgba(233,196,92,0.6)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#e8e0c8";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    return rect;
  }
}

function fmtK(v: number): string {
  if (v >= 1e6) return dec(`${(v / 1e6).toFixed(1)}M`);
  if (v >= 1e4) return `${Math.round(v / 1e3)}K`;
  if (v >= 1e3) return dec(`${(v / 1e3).toFixed(1)}K`);
  return `${Math.round(v)}`;
}
