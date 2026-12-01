// Loads the static files written by the Python pipeline (public/data/*.json).

export interface HexData {
  crs: string;
  hexWidth: number;
  origin: [number, number];
  count: number;
  row: number[];
  col: number[];
  muni: number[];
  base: number[];
  relief: number[];
  forest: number[];
  river: number[];
  elev: number[];
  slope: number[];
  inside: number[];
  lcBuilt: number[];
  lcTree: number[];
  lcCrop: number[];
  enums: { base: string[]; relief: string[] };
}

export interface River { name: string; nameSr: string; lines: number[][] }
export interface Borders { country: number[][]; munis: number[][][]; muniNames: string[] }

export interface World {
  hex: HexData;
  rivers: River[];
  borders: Borders;
  /** hex centre x/y in metres relative to the grid origin (y points north) */
  cx: Float32Array;
  cy: Float32Array;
  size: number; // centre-to-corner distance in metres
  index: Map<number, number>; // row*100000+col -> hex index
}

async function getJSON<T>(name: string): Promise<T> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
  if (!r.ok) throw new Error(`failed to load ${name}: ${r.status}`);
  return r.json() as Promise<T>;
}

export async function loadWorld(): Promise<World> {
  const [hex, rivers, borders] = await Promise.all([
    getJSON<HexData>("hexes.json"),
    getJSON<River[]>("rivers.json"),
    getJSON<Borders>("borders.json"),
  ]);
  const W = hex.hexWidth;
  const size = W / Math.sqrt(3);
  const cx = new Float32Array(hex.count);
  const cy = new Float32Array(hex.count);
  const index = new Map<number, number>();
  for (let i = 0; i < hex.count; i++) {
    const r = hex.row[i], c = hex.col[i];
    cx[i] = c * W + (r & 1) * W * 0.5;
    cy[i] = r * 1.5 * size;
    index.set(r * 100000 + c, i);
  }
  return { hex, rivers, borders, cx, cy, size, index };
}

/** World point (metres, origin-relative) -> hex index or -1. Pointy-top, odd-r offset rows. */
export function hexAt(w: World, x: number, y: number): number {
  const S = w.size;
  const qf = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / S;
  const rf = ((2 / 3) * y) / S;
  // cube rounding
  const xf = qf, zf = rf, yf = -xf - zf;
  let rx = Math.round(xf), ry = Math.round(yf), rz = Math.round(zf);
  const dx = Math.abs(rx - xf), dy = Math.abs(ry - yf), dz = Math.abs(rz - zf);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  const row = rz;
  const col = rx + (row - (row & 1)) / 2;
  return w.index.get(row * 100000 + col) ?? -1;
}
