import { dec, LANG } from "./i18n";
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

export interface HexStats {
  pop: number[];
  popResidualShare: number[];
  gold: number[]; // thousand EUR, estimate
  goldTop: number[];
  buildings: number[];
  ntl: number[];
  mwNet: number[];
  mineHa: number[];
  resource: number[];
  enums: { sections: string[]; resource: string[] };
}

export interface District {
  type: string;
  hex?: number;
  evidence: Record<string, unknown>[];
}

export interface Muni {
  id: number;
  nameSq: string;
  nameSr: string;
  nameSrLatn: string;
  pop: number;
  popEnumerated: number;
  askEstimate: boolean;
  pop2011: number | null;
  /** 2011 -> 2024 change in census counts; null where 2011 was not enumerated */
  growth: number | null;
  households: number;
  age: Record<string, number>;
  edu: { pop15: number; tertiary: number; none: number };
  employment: Record<string, number>;
  employmentTotal: number;
  ethnicity: Record<string, number | null>;
  gold: number;
  goldBySector: Record<string, number>;
  goldPerCapita: number;
  goldConfidence: "model" | "low";
  areaKm2: number;
  hexes: number;
  buildings: number;
  settlements: number;
  settlementsLocated: number;
  districts: District[];
  powerMwNet: number;
}

export interface City {
  muni: number;
  name: string;
  nameSr: string;
  nameSrLatn: string;
  seat: string;
  seatRule: string;
  seatPop: number;
  pop: number;
  hex: number;
  askEstimate: boolean;
}
export interface Town { muni: number; name: string; nameSr: string | null; nameSrLatn: string | null; pop: number; hex: number }
export interface Plant {
  unit: string; source: string; installedMw: number; netMw: number; year: number;
  inEroTotal: boolean; hex: number | null; precision: string; note: string | null;
}
export interface Motorway { ref: string; name: string; km: number; lines: number[][] }
export interface CityLink { a: number; b: number; km: number; minutes: number; fastShare: number; straightKm: number; line: number[] }
export interface CityRoads { links: CityLink[]; note: string; noteSq: string; speedsKmh: Record<string, number> }

export interface Borders { country: number[][]; munis: number[][][]; muniNames: string[] }

export interface World {
  hex: HexData;
  stats: HexStats;
  munis: Muni[];
  sections: { names: Record<string, string>; namesSq?: Record<string, string>; districts: Record<string, string> };
  cities: City[];
  towns: Town[];
  plants: Plant[];
  roads: Record<"motorway" | "trunk" | "primary" | "rail", number[][]> & { motorways: Motorway[] };
  cityRoads: CityRoads;
  rivers: River[];
  borders: Borders;
  /** hex centre x/y in metres relative to the grid origin (y points north) */
  cx: Float32Array;
  cy: Float32Array;
  size: number; // centre-to-corner distance in metres
  index: Map<number, number>; // row*100000+col -> hex index
}

export async function getJSON<T>(name: string): Promise<T> {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
  if (!r.ok) throw new Error(`failed to load ${name}: ${r.status}`);
  return r.json() as Promise<T>;
}

export async function loadWorld(): Promise<World> {
  const [hex, rivers, borders, stats, muniFile, cityFile, plants, roads, cityRoads] = await Promise.all([
    getJSON<HexData>("hexes.json"),
    getJSON<River[]>("rivers.json"),
    getJSON<Borders>("borders.json"),
    getJSON<HexStats>("hexstats.json"),
    getJSON<{ munis: Muni[]; sections: World["sections"] }>("munis.json"),
    getJSON<{ cities: City[]; towns: Town[] }>("cities.json"),
    getJSON<Plant[]>("plants.json"),
    getJSON<World["roads"]>("roads.json"),
    getJSON<CityRoads>("cityroads.json"),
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
  return {
    hex, rivers, borders, stats, munis: muniFile.munis, sections: muniFile.sections,
    cities: cityFile.cities, towns: cityFile.towns, plants, roads, cityRoads, cx, cy, size, index,
  };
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

/** The six neighbours of a hex (odd-r offset rows), as hex indices; missing ones are skipped. */
export function neighbours(w: World, i: number): number[] {
  const r = w.hex.row[i], c = w.hex.col[i];
  const odd = r & 1;
  const d = odd
    ? [[0, 1], [0, -1], [-1, 0], [-1, 1], [1, 0], [1, 1]]
    : [[0, 1], [0, -1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
  const out: number[] = [];
  for (const [dr, dc] of d) {
    const j = w.index.get((r + dr) * 100000 + c + dc);
    if (j !== undefined) out.push(j);
  }
  return out;
}

export function fmtPop(n: number): string {
  if (n >= 100000) return `${Math.round(n / 1000)}k`;
  if (n >= 10000) return dec(`${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`);
  if (n >= 1000) return dec(`${(n / 1000).toFixed(1)}k`);
  return `${Math.round(n)}`;
}

/** thousand EUR -> "€2.01bn" / "€35.2m" */
export function fmtEur(k: number): string {
  const sq = LANG === "sq";
  if (k >= 1e6) return `€${dec((k / 1e6).toFixed(2))}${sq ? " mld" : "bn"}`;
  if (k >= 1e3) return `€${dec((k / 1e3).toFixed(1))}${sq ? " mln" : "m"}`;
  return `€${Math.round(k)}${sq ? " mijë" : "k"}`;
}

/** NACE section display name in the active language. */
export function sectionName(w: World, code: string): string {
  return (LANG === "sq" ? w.sections.namesSq?.[code] : undefined) ?? w.sections.names[code];
}
