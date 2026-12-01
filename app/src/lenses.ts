// Lenses: per-hex colours computed on the CPU (5.6k hexes, ~1 ms) and uploaded once per lens change.
// Flags packed in the 4th channel: 0 = nothing here (dimmed), 1 = value, 2 = missing (hatched),
// 3 = value with low coverage (light hatch).
import type { World } from "./data";
import { LANG, nf, t } from "./i18n";

export interface Lens {
  id: string;
  label: string;
  group: string;
  level: "hex" | "muni";
  values: (number | null)[] | null;
  groups?: Record<string, (number | null)[]>;
  unit: string;
  scale: "linear" | "log" | "sqrt" | "categorical";
  palette: string;
  categories?: string[];
  hatched?: number[];
  lowCoverage?: number[];
  source: string;
  note: string;
  nullMeans?: "none" | "missing";
  /** values are shares (0..1), formatted as % */
  share?: boolean;
  sq?: { label: string; group: string; unit: string; note: string; categories?: string[] };
  missing: number;
  min: number | null;
  max: number | null;
}

export const PALETTES: Record<string, string[]> = {
  heat: ["#fff5d6", "#fdc46b", "#f0703a", "#c22e3a", "#5e0f3f"],
  gold: ["#fff8dc", "#f5d76e", "#e0a526", "#a8650c", "#5c3205"],
  night: ["#0b0d1a", "#2a2e6e", "#6a5acd", "#ffd36b", "#fffbe6"],
  blue: ["#eef6fb", "#a9d1ea", "#4f9bd1", "#1f5e9e", "#0b2e5c"],
  purple: ["#f4effa", "#cbb6e3", "#9a76c7", "#6a3f9e", "#3a1a63"],
  green: ["#f0f8e8", "#b6e0a0", "#64b36a", "#2a7a45", "#0f4428"],
  brown: ["#faf0e0", "#e0bb85", "#b9824a", "#7f4f25", "#45280e"],
  thermal: ["#2c4f9e", "#5fa0d6", "#e8e6c8", "#f0a050", "#c0392b"],
  categorical: ["#3fa34d", "#e8b04a", "#8a6fb8", "#6b6b6b"],
};

const hexToRgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);

function ramp(palette: string, t: number): number[] {
  const stops = PALETTES[palette].map(hexToRgb);
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  return stops[i].map((c, k) => c + (stops[i + 1][k] - c) * f);
}

export class LensScale {
  lo: number;
  hi: number;
  private f: (v: number) => number;
  lens: Lens;
  constructor(lens: Lens, values: (number | null)[]) {
    this.lens = lens;
    const v = values.filter((x): x is number => x !== null && Number.isFinite(x));
    const pos = v.filter((x) => x > 0);
    this.lo = lens.scale === "log" ? Math.min(...pos) : Math.min(...v);
    this.hi = Math.max(...v);
    if (lens.scale === "log") {
      // clip the bottom 1% so a few near-empty hexes don't stretch the ramp
      const s = [...pos].sort((a, b) => a - b);
      this.lo = s[Math.floor(s.length * 0.01)] ?? this.lo;
      const a = Math.log10(this.lo), b = Math.log10(this.hi);
      this.f = (x) => (Math.log10(Math.max(x, this.lo)) - a) / (b - a || 1);
    } else if (lens.scale === "sqrt") {
      const a = Math.sqrt(Math.max(0, this.lo)), b = Math.sqrt(this.hi);
      this.f = (x) => (Math.sqrt(Math.max(0, x)) - a) / (b - a || 1);
    } else {
      this.f = (x) => (x - this.lo) / (this.hi - this.lo || 1);
    }
  }
  t(v: number): number { return this.f(v); }
  /** value at ramp position t (for legend ticks) */
  inv(t: number): number {
    const { lo, hi } = this;
    if (this.lens.scale === "log") return 10 ** (Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo)));
    if (this.lens.scale === "sqrt") return (Math.sqrt(Math.max(0, lo)) + t * (Math.sqrt(hi) - Math.sqrt(Math.max(0, lo)))) ** 2;
    return lo + t * (hi - lo);
  }
}

/** Per-hex RGBA (flag in A) for a lens; `group` selects the ethnicity group. */
export function lensColors(w: World, lens: Lens, group?: string): { colors: Float32Array; scale: LensScale | null; values: (number | null)[] } {
  const n = w.hex.count;
  const colors = new Float32Array(n * 4);
  const raw = lens.groups ? lens.groups[group ?? Object.keys(lens.groups)[0]] : lens.values!;
  const values: (number | null)[] = lens.level === "muni" ? Array.from({ length: n }, (_, i) => raw[w.hex.muni[i]]) : raw;
  const low = new Set(lens.lowCoverage ?? []);
  if (lens.scale === "categorical") {
    const hatched = new Set(lens.hatched ?? []);
    for (let i = 0; i < n; i++) {
      const v = values[i] as number;
      const c = hexToRgb(PALETTES.categorical[v] ?? "#666666");
      colors.set([...c, hatched.has(v) ? 3 : 1], 4 * i);
    }
    return { colors, scale: null, values };
  }
  const scale = new LensScale(lens, raw);
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      colors.set([0, 0, 0, lens.nullMeans === "none" ? 0 : 2], 4 * i);
      continue;
    }
    const c = ramp(lens.palette, scale.t(v));
    const lowCov = lens.level === "muni" && low.has(w.hex.muni[i]);
    colors.set([...c, lowCov ? 3 : 1], 4 * i);
  }
  return { colors, scale, values };
}

export function fmtValue(v: number | null, lens: Lens): string {
  if (v === null || !Number.isFinite(v)) return lens.nullMeans === "none" ? t("none") : t("missing");
  if (lens.share ?? lens.unit.startsWith("share")) return `${nf(v * 100, v < 0.1 ? 1 : 0)}%`;
  if (Math.abs(v) >= 1000) return nf(v);
  if (Math.abs(v) >= 10) return nf(v);
  if (Math.abs(v) >= 1) return nf(v, 1);
  return nf(v, 2);
}

export function gradientCss(palette: string): string {
  return `linear-gradient(90deg, ${PALETTES[palette].join(", ")})`;
}

/** Mark share lenses and switch their texts to Albanian when that language is active. */
export function localizeLenses(lenses: Lens[]): Lens[] {
  for (const l of lenses) {
    l.share = l.unit.startsWith("share");
    if (LANG === "sq" && l.sq) {
      l.label = l.sq.label; l.group = l.sq.group; l.unit = l.sq.unit; l.note = l.sq.note;
      if (l.sq.categories) l.categories = l.sq.categories;
    }
  }
  return lenses;
}
