// Procedural isometric city and village sprites, drawn once into offscreen canvases and cached.
//
// Ground coordinates (gx, gy) are in "cells"; the 2:1 isometric projection is
//   x = cx + (gx - gy) * cw,   y = cy + (gx + gy) * cw / 2 - h * cw
// so +gx runs right-down, +gy left-down and height goes up. Visible faces of a box are its top, the
// face at max gy (left, lit) and the face at max gx (right, shaded). Everything is drawn back to front.

type Rng = () => number;
function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: Rng, a: T[]) => a[Math.floor(r() * a.length)];

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const TOWER = ["#8fb3d3", "#a9c4dc", "#d8c9a6", "#b8b3aa", "#a8604a", "#c9bfae", "#7d9cbd"];
const MID = ["#d8d0c0", "#cbbfa8", "#b9a48a", "#a98b72", "#e2dccf", "#c2b8a6", "#9e7c66"];
const ROOF = ["#b5483a", "#9c3d30", "#c4643f", "#6e5a8a", "#5c5f66", "#8a4a3a", "#7a3f5c"];
const WALL = ["#f1ece0", "#e6dfcf", "#ece2cc", "#ddd6c8"];
const ACCENT = "#e3b856"; // our civ colour on tower rims

class Iso {
  ctx: CanvasRenderingContext2D;
  cx: number; cy: number; cw: number;
  constructor(ctx: CanvasRenderingContext2D, cx: number, cy: number, cw: number) {
    this.ctx = ctx; this.cx = cx; this.cy = cy; this.cw = cw;
  }
  p(gx: number, gy: number, h = 0): [number, number] {
    return [this.cx + (gx - gy) * this.cw, this.cy + ((gx + gy) * this.cw) / 2 - h * this.cw];
  }
  poly(pts: [number, number][], fill: string, stroke?: string, lw = 0.6): void {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
  }
  ground(gx0: number, gy0: number, w: number, d: number, fill: string, stroke?: string): void {
    this.poly([this.p(gx0, gy0), this.p(gx0 + w, gy0), this.p(gx0 + w, gy0 + d), this.p(gx0, gy0 + d)], fill, stroke);
  }
  box(gx0: number, gy0: number, w: number, d: number, h: number, col: string, opts: { windows?: boolean; rim?: string; roofCol?: string } = {}): void {
    const gx1 = gx0 + w, gy1 = gy0 + d, P = this.p.bind(this);
    // contact shadow
    this.poly([P(gx0, gy1), P(gx1, gy1), P(gx1 + h * 0.35, gy1), P(gx1 + h * 0.35, gy0 + 0.02), P(gx1, gy0)], "rgba(0,0,0,0.16)");
    const left = [P(gx0, gy1, 0), P(gx1, gy1, 0), P(gx1, gy1, h), P(gx0, gy1, h)] as [number, number][];
    const right = [P(gx1, gy0, 0), P(gx1, gy1, 0), P(gx1, gy1, h), P(gx1, gy0, h)] as [number, number][];
    this.poly(left, shade(col, 1.0), "rgba(0,0,0,0.25)", 0.5);
    this.poly(right, shade(col, 0.72), "rgba(0,0,0,0.25)", 0.5);
    if (opts.windows && h > 0.25) {
      const c = this.ctx;
      const step = 0.085;
      c.lineWidth = Math.max(0.6, this.cw * 0.022);
      for (let z = step * 1.2; z < h - step * 0.6; z += step) {
        c.strokeStyle = "rgba(255,255,255,0.32)";
        c.beginPath(); c.moveTo(...P(gx0 + 0.02, gy1, z)); c.lineTo(...P(gx1 - 0.02, gy1, z)); c.stroke();
        c.strokeStyle = "rgba(20,30,45,0.30)";
        c.beginPath(); c.moveTo(...P(gx1, gy0 + 0.02, z)); c.lineTo(...P(gx1, gy1 - 0.02, z)); c.stroke();
      }
    }
    this.poly([P(gx0, gy0, h), P(gx1, gy0, h), P(gx1, gy1, h), P(gx0, gy1, h)], opts.roofCol ?? shade(col, 1.12), opts.rim ?? "rgba(0,0,0,0.3)", opts.rim ? Math.max(1, this.cw * 0.03) : 0.5);
  }
  house(gx: number, gy: number, s: number, wall: string, roof: string, alongX: boolean): void {
    const h = s * 0.5, rh = s * 0.42, P = this.p.bind(this);
    const gx1 = gx + s, gy1 = gy + s;
    this.poly([P(gx, gy1), P(gx1, gy1), P(gx1 + 0.06, gy1), P(gx1 + 0.06, gy), P(gx1, gy)], "rgba(0,0,0,0.15)");
    this.poly([P(gx, gy1, 0), P(gx1, gy1, 0), P(gx1, gy1, h), P(gx, gy1, h)], wall, "rgba(0,0,0,0.25)", 0.5);
    this.poly([P(gx1, gy, 0), P(gx1, gy1, 0), P(gx1, gy1, h), P(gx1, gy, h)], shade(wall, 0.78), "rgba(0,0,0,0.25)", 0.5);
    if (alongX) { // ridge along gx
      const m = gy + s / 2;
      this.poly([P(gx, gy, h), P(gx1, gy, h), P(gx1, m, h + rh), P(gx, m, h + rh)], shade(roof, 0.8));
      this.poly([P(gx1, gy, h), P(gx1, gy1, h), P(gx1, m, h + rh)], shade(wall, 0.7), "rgba(0,0,0,0.25)", 0.5);
      this.poly([P(gx, gy1, h), P(gx1, gy1, h), P(gx1, m, h + rh), P(gx, m, h + rh)], roof, "rgba(0,0,0,0.3)", 0.5);
    } else { // ridge along gy
      const m = gx + s / 2;
      this.poly([P(gx, gy, h), P(gx, gy1, h), P(m, gy1, h + rh), P(m, gy, h + rh)], shade(roof, 1.08));
      this.poly([P(gx, gy1, h), P(gx1, gy1, h), P(m, gy1, h + rh)], wall, "rgba(0,0,0,0.25)", 0.5);
      this.poly([P(gx1, gy, h), P(gx1, gy1, h), P(m, gy1, h + rh), P(m, gy, h + rh)], shade(roof, 0.78), "rgba(0,0,0,0.3)", 0.5);
    }
  }
  tree(gx: number, gy: number, s: number, r: Rng): void {
    const c = this.ctx;
    const [x, y] = this.p(gx, gy);
    const rad = s * this.cw;
    c.fillStyle = "rgba(0,0,0,0.18)";
    c.beginPath(); c.ellipse(x + rad * 0.5, y, rad * 0.9, rad * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#5a4630";
    c.fillRect(x - rad * 0.12, y - rad * 0.9, rad * 0.24, rad * 0.9);
    c.fillStyle = pick(r, ["#3f7a3a", "#4a8a3c", "#356b33"]);
    c.beginPath(); c.arc(x, y - rad * 1.25, rad, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,220,0.22)";
    c.beginPath(); c.arc(x - rad * 0.3, y - rad * 1.5, rad * 0.45, 0, Math.PI * 2); c.fill();
  }
  fountain(gx: number, gy: number, s: number): void {
    const [x, y] = this.p(gx, gy);
    const c = this.ctx;
    c.fillStyle = "#d9d4c6";
    c.beginPath(); c.ellipse(x, y, s * this.cw, s * this.cw * 0.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#6fb3d8";
    c.beginPath(); c.ellipse(x, y, s * this.cw * 0.72, s * this.cw * 0.36, 0, 0, Math.PI * 2); c.fill();
  }
}

export interface CitySpec { seed: number; pop: number }

/** City tiers by municipal population: blocks per side, chance of towers, tallest tower (cells). */
function tier(pop: number) {
  if (pop >= 150000) return { n: 5, towerR: 0.6, midR: 0.95, hMax: 5.6, outskirts: 30 };
  if (pop >= 70000) return { n: 4, towerR: 0.45, midR: 0.85, hMax: 3.6, outskirts: 26 };
  if (pop >= 30000) return { n: 4, towerR: 0.2, midR: 0.7, hMax: 2.2, outskirts: 22 };
  if (pop >= 10000) return { n: 3, towerR: 0, midR: 0.6, hMax: 1.3, outskirts: 16 };
  return { n: 2, towerR: 0, midR: 0.45, hMax: 0.9, outskirts: 12 };
}

/** Isometric city that fits inside a hex `size` px wide. */
export function drawCity(size: number, spec: CitySpec): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(size);
  const ctx = cv.getContext("2d")!;
  const r = rng(spec.seed * 9973 + 17);
  const T = tier(spec.pop);
  const road = 0.24;
  const E = T.n * (1 + road) + road;       // extent in cells
  const cw = (size * 0.4) / E;             // diamond spans ~80% of the sprite width
  const iso = new Iso(ctx, size / 2, size * 0.6, cw);   // diamond centred a little below the middle
  const o = -E / 2;                        // grid origin so that the grid is centred
  // pavement + roads
  iso.ground(o, o, E, E, "#6b6d70", "rgba(0,0,0,0.35)");
  ctx.setLineDash([cw * 0.12, cw * 0.12]);
  ctx.strokeStyle = "rgba(240,232,200,0.55)";
  ctx.lineWidth = Math.max(0.5, cw * 0.03);
  for (let k = 0; k <= T.n; k++) {
    const t = o + k * (1 + road) + road / 2;
    ctx.beginPath(); ctx.moveTo(...iso.p(t, o)); ctx.lineTo(...iso.p(t, o + E)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(...iso.p(o, t)); ctx.lineTo(...iso.p(o + E, t)); ctx.stroke();
  }
  ctx.setLineDash([]);

  type D = { depth: number; draw: () => void };
  const items: D[] = [];
  const centre = (T.n - 1) / 2;
  for (let i = 0; i < T.n; i++) for (let j = 0; j < T.n; j++) {
    const bx = o + road + i * (1 + road), by = o + road + j * (1 + road);
    const d = Math.hypot(i - centre, j - centre) / (T.n / 2);
    const roll = r();
    let kind: string;
    if (roll < 0.1 && d > 0.25) kind = "park";
    else if (roll < 0.14 && d < 0.6) kind = "plaza";
    else if (d < T.towerR + r() * 0.12) kind = "tower";
    else if (d < T.midR + r() * 0.15) kind = "mid";
    else kind = "houses";
    const sub = (fn: () => void, depthOff = 0) => items.push({ depth: bx + by + 1 + depthOff, draw: fn });
    sub(() => iso.ground(bx, by, 1, 1, kind === "park" ? "#7fae5a" : kind === "plaza" ? "#d8d2c2" : "#bdb6a8", "rgba(0,0,0,0.25)"), -10);
    if (kind === "park") {
      sub(() => {
        ctx.strokeStyle = "#e6dcc0"; ctx.lineWidth = Math.max(0.6, cw * 0.05);
        ctx.beginPath(); ctx.moveTo(...iso.p(bx + 0.5, by + 0.05)); ctx.lineTo(...iso.p(bx + 0.5, by + 0.95)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(...iso.p(bx + 0.05, by + 0.5)); ctx.lineTo(...iso.p(bx + 0.95, by + 0.5)); ctx.stroke();
        iso.fountain(bx + 0.5, by + 0.5, 0.12);
      }, -9);
      for (const [tx, ty] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8], [0.25, 0.55]]) {
        sub(() => iso.tree(bx + tx, by + ty, 0.09, r), tx + ty - 1);
      }
    } else if (kind === "plaza") {
      sub(() => iso.fountain(bx + 0.5, by + 0.5, 0.18), -9);
      sub(() => iso.box(bx + 0.62, by + 0.08, 0.3, 0.3, 0.35, pick(r, MID)), -0.4);
    } else if (kind === "tower") {
      const n2 = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < n2; k++) {
        const w = n2 === 1 ? 0.55 + r() * 0.2 : 0.4;
        const gx = bx + (n2 === 1 ? (1 - w) / 2 : k ? 0.55 : 0.06), gy = by + (n2 === 1 ? (1 - w) / 2 : k ? 0.06 : 0.5);
        const h = (0.45 + r() * 0.55) * T.hMax * (1 - d * 0.5);
        sub(() => iso.box(gx, gy, w, w * (0.8 + r() * 0.2), h, pick(r, TOWER), { windows: true, rim: ACCENT }), gx + gy - bx - by - 1);
      }
      sub(() => iso.box(bx + 0.05, by + 0.05, 0.3, 0.3, 0.25, pick(r, MID)), -0.5);
    } else if (kind === "mid") {
      for (const [sx, sy] of [[0.05, 0.05], [0.53, 0.05], [0.05, 0.53], [0.53, 0.53]]) {
        if (r() < 0.12) { sub(() => iso.tree(bx + sx + 0.2, by + sy + 0.2, 0.08, r), sx + sy - 1); continue; }
        const h = 0.22 + r() * 0.55 * Math.max(0.7, T.hMax / 1.4);
        const col = pick(r, MID);
        sub(() => iso.box(bx + sx, by + sy, 0.42, 0.42, h, col, { windows: h > 0.35, roofCol: r() < 0.2 ? "#8fb86a" : undefined }), sx + sy - 1);
      }
    } else {
      const k = r() < 0.5 ? 2 : 3;
      const s = k === 2 ? 0.3 : 0.22;
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
        if (r() < 0.15) { sub(() => iso.tree(bx + (a + 0.5) / k, by + (b + 0.5) / k, 0.07, r), (a + b) / k - 1); continue; }
        const gx = bx + (a + 0.5) / k - s / 2, gy = by + (b + 0.5) / k - s / 2;
        const wall = pick(r, WALL), roof = pick(r, ROOF), along = r() < 0.5;
        sub(() => iso.house(gx, gy, s, wall, roof, along), (a + b) / k - 1);
      }
    }
  }
  // outskirts: houses and trees scattered around the grid, inside the hex
  for (let k = 0; k < T.outskirts; k++) {
    const ang = r() * Math.PI * 2, rad = E * (0.55 + r() * 0.32);
    const gx = Math.cos(ang) * rad, gy = Math.sin(ang) * rad;
    const [sx, sy] = iso.p(gx, gy);
    if (Math.hypot(sx - size / 2, (sy - size / 2) * 1.15) > size * 0.46) continue;
    if (r() < 0.35) items.push({ depth: gx + gy, draw: () => iso.tree(gx, gy, 0.08, r) });
    else {
      const wall = pick(r, WALL), roof = pick(r, ROOF), along = r() < 0.5;
      items.push({ depth: gx + gy, draw: () => iso.house(gx, gy, 0.26, wall, roof, along) });
    }
  }
  items.sort((a, b) => a.depth - b.depth).forEach((it) => it.draw());
  return cv;
}

/** A few houses and trees for a built-up hex outside the cities. density 1..3 */
export function drawVillage(size: number, seed: number, density: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(size);
  const ctx = cv.getContext("2d")!;
  const r = rng(seed * 7919 + density);
  const cw = size * 0.11;
  const iso = new Iso(ctx, size / 2, size * 0.52, cw);
  const n = [0, 5, 9, 15][density];
  const items: { depth: number; draw: () => void }[] = [];
  for (let k = 0; k < n + 4; k++) {
    const ang = r() * Math.PI * 2, rad = Math.sqrt(r()) * 2.6;
    const gx = Math.cos(ang) * rad, gy = Math.sin(ang) * rad;
    const [sx, sy] = iso.p(gx, gy);
    if (Math.hypot(sx - size / 2, (sy - size / 2) * 1.15) > size * 0.44) continue;
    if (k >= n) items.push({ depth: gx + gy, draw: () => iso.tree(gx, gy, 0.22, r) });
    else if (density === 3 && k < 2) {
      const col = pick(r, MID);
      items.push({ depth: gx + gy, draw: () => iso.box(gx, gy, 0.7, 0.7, 0.45 + r() * 0.3, col, { windows: true }) });
    } else {
      const wall = pick(r, WALL), roof = pick(r, ROOF), along = r() < 0.5;
      items.push({ depth: gx + gy, draw: () => iso.house(gx, gy, 0.55, wall, roof, along) });
    }
  }
  items.sort((a, b) => a.depth - b.depth).forEach((it) => it.draw());
  return cv;
}

/** Sprite cache keyed by id and power-of-two size bucket. */
/** Sprites keyed by id and power-of-two size, least recently used evicted past a pixel budget
 * (a 1024 px sprite is 4 MB, and every city has one per zoom bucket, which adds up on phones). */
export class SpriteCache {
  private m = new Map<string, HTMLCanvasElement>();
  private pixels = 0;
  private budgetPx = 24 * 1024 * 1024; // ~96 MB of RGBA
  get(id: string, px: number, make: (size: number) => HTMLCanvasElement): HTMLCanvasElement {
    const bucket = Math.min(1024, 2 ** Math.ceil(Math.log2(Math.max(32, px))));
    const key = `${id}@${bucket}`;
    let c = this.m.get(key);
    if (c) {
      this.m.delete(key); // re-insert: Map order is the LRU order
    } else {
      c = make(bucket);
      this.pixels += c.width * c.height;
      for (const [k, old] of this.m) {
        if (this.pixels <= this.budgetPx) break;
        this.pixels -= old.width * old.height;
        old.width = old.height = 0; // release the backing store now rather than at GC
        this.m.delete(k);
      }
    }
    this.m.set(key, c);
    return c;
  }
}
