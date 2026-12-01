// Cities, districts, power plants and mines drawn on the overlay canvas.
//
// Placement: a district backed by a facility (power plant, mine, aerodrome) sits on that facility's
// hex. An employment-based district goes on a free hex near the seat, in the same municipality,
// filled ring by ring and preferring hexes with more OSM buildings.
import type { Camera } from "./camera";
import { fmtPop, neighbours, type World } from "./data";

export const DISTRICT_ICON: Record<string, { glyph: string; color: string }> = {
  "Farmland": { glyph: "🌾", color: "#8a9a2b" },
  "Mine": { glyph: "⛏", color: "#7a5a3a" },
  "Industrial Zone": { glyph: "⚙", color: "#b8651f" },
  "Power Plant": { glyph: "⚡", color: "#c9a01c" },
  "Utilities": { glyph: "💧", color: "#3a7fb0" },
  "Builders' Yard": { glyph: "🧱", color: "#9c5b3c" },
  "Commercial Hub": { glyph: "🛒", color: "#2f8f6f" },
  "Logistics Hub": { glyph: "🚚", color: "#5a6f8f" },
  "Tourism Quarter": { glyph: "🏨", color: "#b04f7a" },
  "Tech Campus": { glyph: "💻", color: "#3f6fd0" },
  "Financial District": { glyph: "💰", color: "#2e8a3e" },
  "Real Estate": { glyph: "🏠", color: "#8f6f4f" },
  "Science Campus": { glyph: "🔬", color: "#3f5fc0" },
  "Business Services": { glyph: "📋", color: "#6a6a8a" },
  "Government Plaza": { glyph: "🏛", color: "#8a6fb8" },
  "Campus": { glyph: "🎓", color: "#3f5fd0" },
  "Hospital": { glyph: "✚", color: "#c03a3a" },
  "Entertainment Complex": { glyph: "🎭", color: "#c04fb0" },
  "Craft Quarter": { glyph: "🧵", color: "#a0603a" },
  "Aerodrome": { glyph: "✈", color: "#4a7fa0" },
};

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

  constructor(w: World) {
    this.w = w;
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
  }

  /** City tiles in world coordinates: called with the overlay's world transform active. */
  drawTiles(ctx: CanvasRenderingContext2D, cam: Camera, dpr: number): void {
    const w = this.w;
    const hexPx = w.hex.hexWidth * cam.zoom * dpr;
    if (hexPx < 6) return;
    const S = w.size;
    for (const c of w.cities) {
      const x = w.cx[c.hex], y = w.cy[c.hex];
      const r = S * 0.62;
      // walls
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = ((30 + 60 * k) * Math.PI) / 180;
        ctx[k ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "#c9b48a";
      ctx.fill();
      ctx.lineWidth = S * 0.06;
      ctx.strokeStyle = "#6b5a3c";
      ctx.stroke();
      if (hexPx < 24) continue;
      // houses: deterministic little roofs, more for bigger cities
      const n = Math.min(14, 4 + Math.round(Math.log10(c.pop) * 2));
      for (let k = 0; k < n; k++) {
        const t = (k * 2.399963) % (Math.PI * 2);
        const rr = r * 0.25 + (r * 0.55 * ((k * 0.618) % 1));
        const hx = x + Math.cos(t) * rr * 0.85, hy = y + Math.sin(t) * rr * 0.85;
        const s = S * 0.085;
        ctx.fillStyle = k % 3 ? "#e8e0cc" : "#d9cfb6";
        ctx.fillRect(hx - s, hy - s * 0.8, s * 2, s * 1.4);
        ctx.fillStyle = k % 2 ? "#b4492f" : "#9a3b28";
        ctx.beginPath();
        ctx.moveTo(hx - s * 1.2, hy + s * 0.6);
        ctx.lineTo(hx, hy + s * 1.5);
        ctx.lineTo(hx + s * 1.2, hy + s * 0.6);
        ctx.fill();
      }
      // keep
      ctx.fillStyle = "#8d7b5a";
      ctx.fillRect(x - S * 0.09, y - S * 0.1, S * 0.18, S * 0.36);
      ctx.fillStyle = "#e9c45c";
      ctx.beginPath();
      ctx.moveTo(x - S * 0.12, y + S * 0.26);
      ctx.lineTo(x, y + S * 0.42);
      ctx.lineTo(x + S * 0.12, y + S * 0.26);
      ctx.fill();
    }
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
      const disc = (sx: number, sy: number, color: string, glyph: string, ring = "#f3e4b0") => {
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = ring;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = `${Math.round(r * 1.15)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(glyph, sx, sy + 1);
      };
      for (const m of this.mineHexes) {
        const [sx, sy] = cam.toScreen(w.cx[m.hex], w.cy[m.hex]);
        if (!onScreen(sx, sy)) continue;
        disc(sx + r * 0.9, sy - r * 0.9, "#5b4630", "⛏", "#c8b48a");
        if (m.resource && hexCss >= 50) this.label(ctx, sx + r * 0.9, sy - r * 2.4, m.resource.replace(/;/g, ", "), 10);
      }
      for (const p of this.plantHexes) {
        const [sx, sy] = cam.toScreen(w.cx[p.hex], w.cy[p.hex]);
        if (!onScreen(sx, sy)) continue;
        const glyph = p.source === "wind" ? "🌬" : p.source === "solar" ? "☀" : p.source === "hydro" ? "💧" : "⚡";
        disc(sx - r * 0.9, sy - r * 0.9, "#c9a01c", glyph);
        if (hexCss >= 36) this.label(ctx, sx - r * 0.9, sy + r * 0.6, `${p.mw >= 10 ? Math.round(p.mw) : p.mw.toFixed(1)} MW`, 10);
      }
      if (hexCss >= 26) {
        for (const d of this.districts) {
          const [sx, sy] = cam.toScreen(w.cx[d.hex], w.cy[d.hex]);
          if (!onScreen(sx, sy)) continue;
          const ic = DISTRICT_ICON[d.type] ?? { glyph: "?", color: "#666" };
          disc(sx, sy, ic.color, ic.glyph);
          if (hexCss >= 70) this.label(ctx, sx, sy + r + 9, d.type, 10);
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
      const sy = sy0 - Math.max(14, hexCss * (it.kind === "city" ? 0.8 : 0.55));
      const rect = it.kind === "city" ? this.cityBanner(ctx, sx, sy, it.c as World["cities"][0], hexCss, true)
        : this.townBanner(ctx, sx, sy, it.c, true);
      if (placed.some((p) => overlaps(p, rect))) continue;
      placed.push(rect);
      if (it.kind === "city") this.hits.push({ muni: it.c.muni, rect });
      if (it.kind === "city") this.cityBanner(ctx, sx, sy, it.c as World["cities"][0], hexCss, false);
      else this.townBanner(ctx, sx, sy, it.c, false);
    }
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

  private cityBanner(ctx: CanvasRenderingContext2D, x: number, y: number, c: World["cities"][0], hexCss: number, measureOnly: boolean): Rect {
    const big = hexCss >= 22;
    const fs = big ? 13 : 11;
    const name = c.name;
    const tw = textWidth(ctx, `bold ${fs}px "Trebuchet MS", sans-serif`, name);
    const showSr = hexCss >= 40;
    const srw = showSr ? textWidth(ctx, `${fs - 3}px "Trebuchet MS", sans-serif`, c.nameSrLatn) : 0;
    const pop = fmtPop(c.pop) + (c.askEstimate ? "*" : "");
    const pw = Math.max(fs * 1.9, pop.length * fs * 0.62 + 6);
    const h = showSr ? fs * 2.5 : fs * 1.75;
    const w = pw + Math.max(tw, srw) + 16;
    const rect = { x: x - w / 2, y: y - h / 2, w, h };
    if (measureOnly) return rect;
    const sel = c.muni === this.selectedMuni || c.muni === this.hoverMuni;
    // solid offset shadow (canvas shadowBlur is too slow to redraw every frame)
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.roundRect(rect.x + 1.5, rect.y + 2, w, h, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, w, h, 4);
    ctx.fillStyle = sel ? "#2c4a6e" : "#1d3048";
    ctx.fill();
    ctx.lineWidth = sel ? 2 : 1.5;
    ctx.strokeStyle = sel ? "#fff2b8" : "#e9c45c";
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, w, h, 4);
    ctx.stroke();
    // population plate
    ctx.fillStyle = c.askEstimate ? "#6e5a2a" : "#b8922f";
    ctx.beginPath();
    ctx.roundRect(rect.x + 2, rect.y + 2, pw, h - 4, 3);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${fs - 1}px "Trebuchet MS", sans-serif`;
    ctx.fillText(pop, rect.x + 2 + pw / 2, y + 0.5);
    ctx.textAlign = "left";
    ctx.font = `bold ${fs}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = "#fff8e0";
    const tx = rect.x + pw + 9;
    ctx.fillText(name, tx, showSr ? y - fs * 0.45 : y + 0.5);
    if (showSr) {
      ctx.font = `${fs - 3}px "Trebuchet MS", sans-serif`;
      ctx.fillStyle = "#b9c6d8";
      ctx.fillText(c.nameSrLatn, tx, y + fs * 0.6);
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
