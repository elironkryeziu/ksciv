// 2D canvas overlay: rivers, borders and the hover highlight. Paths are built once in
// world coordinates (Path2D) and drawn each frame with a single transform, so panning
// costs a few stroke() calls instead of rebuilding geometry.
import type { Camera } from "./camera";
import type { World } from "./data";
import { CityLayer } from "./cities";
import type { WonderLayer } from "./wonders";
import "./mapfx.css";

function pathFrom(lines: number[][]): Path2D {
  const p = new Path2D();
  for (const l of lines) {
    p.moveTo(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]);
  }
  return p;
}

export class Overlay {
  private ctx: CanvasRenderingContext2D;
  private rivers: Path2D;
  private roads: Record<string, Path2D>;
  private cityRoads: Path2D;
  hoverLink = -1;
  hoverMotorway = -1;
  private motorways: Path2D[];
  /** label anchors along each motorway (world coords), every ~12 km */
  private shieldPts: { ref: string; x: number; y: number }[] = [];
  private munis: Path2D;
  private country: Path2D;
  private hexPath: Path2D;
  readonly cities: CityLayer;
  muniLens = false;
  highlightMuni = -1;
  selectedHex = -1;
  private muniPaths: Path2D[];
  /** Civ-style focus: everything outside this municipality is dimmed (-1 = off); fades in over ~150 ms */
  private focusMuni = -1;
  private focusT0 = 0;
  private focusPath: Path2D | null = null;
  /** true while the dim is still fading in: the caller should schedule another frame */
  animating = false;
  setFocus(muni: number): void {
    if (muni === this.focusMuni) return;
    this.focusMuni = muni;
    this.focusT0 = performance.now();
    if (muni < 0) { this.focusPath = null; return; }
    const p = new Path2D();
    p.rect(-2e6, -2e6, 4e6, 4e6);
    p.addPath(this.muniPaths[muni]);
    this.focusPath = p;
  }
  wonders: WonderLayer | null = null;
  /** Strategic View: simple city discs instead of sprites, inked municipality borders */
  strategic = false;
  setStrategic(on: boolean): void { this.strategic = on; this.cities.strategic = on; }
  /** soft dark halo outside the border, rendered once in world space at low resolution */
  private fogOff = false;
  private fog: { img: HTMLCanvasElement; x0: number; y1: number; s: number } | null = null;

  private canvas: HTMLCanvasElement;
  private world: World;

  constructor(canvas: HTMLCanvasElement, world: World) {
    this.canvas = canvas;
    this.world = world;
    this.ctx = canvas.getContext("2d")!;
    this.cities = new CityLayer(world);
    this.rivers = pathFrom(world.rivers.flatMap((r) => r.lines));
    this.cityRoads = pathFrom(world.cityRoads.links.map((l) => l.line));
    this.motorways = world.roads.motorways.map((m) => pathFrom(m.lines));
    for (const m of world.roads.motorways) {
      const longest = [...m.lines].sort((a, b) => b.length - a.length)[0];
      let acc = 6000;
      for (let i = 2; i < longest.length; i += 2) {
        acc += Math.hypot(longest[i] - longest[i - 2], longest[i + 1] - longest[i - 1]);
        if (acc >= 12000) { this.shieldPts.push({ ref: m.ref, x: longest[i], y: longest[i + 1] }); acc = 0; }
      }
    }
    this.roads = Object.fromEntries((["motorway", "trunk", "primary", "rail"] as const).map((k) => [k, pathFrom(world.roads[k])]));
    this.munis = pathFrom(world.borders.munis.flat());
    this.muniPaths = world.borders.munis.map((rings) => pathFrom(rings));
    this.country = pathFrom(world.borders.country);
    this.hexPath = new Path2D();
    for (let k = 0; k <= 6; k++) {
      const a = ((30 + 60 * k) * Math.PI) / 180;
      const x = Math.cos(a) * world.size, y = Math.sin(a) * world.size;
      if (k === 0) this.hexPath.moveTo(x, y);
      else this.hexPath.lineTo(x, y);
    }
  }

  /** Build the fog ring: country blurred and dilated, with the country itself cut out. Once, ~1.3 MPx. */
  private buildFog(): void {
    const w = this.world;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const ring of w.borders.country) for (let i = 0; i < ring.length; i += 2) {
      minx = Math.min(minx, ring[i]); maxx = Math.max(maxx, ring[i]);
      miny = Math.min(miny, ring[i + 1]); maxy = Math.max(maxy, ring[i + 1]);
    }
    const margin = 45000;                         // metres of halo
    const x0 = minx - margin, y1 = maxy + margin;
    const W = maxx - minx + 2 * margin, H = maxy - miny + 2 * margin;
    const s = 1024 / Math.max(W, H);              // pixels per metre
    const img = document.createElement("canvas");
    img.width = Math.ceil(W * s); img.height = Math.ceil(H * s);
    const c = img.getContext("2d")!;
    // world (x, y up) -> pixel ((x - x0) * s, (y1 - y) * s)
    c.setTransform(s, 0, 0, -s, -x0 * s, y1 * s);
    c.fillStyle = "#000";
    c.fill(this.country);
    // dilate by drawing a thick stroke, then blur the lot
    c.setTransform(s, 0, 0, -s, -x0 * s, y1 * s);
    c.strokeStyle = "#000"; c.lineJoin = "round"; c.lineWidth = 26000;
    c.stroke(this.country);
    const tmp = document.createElement("canvas");
    tmp.width = img.width; tmp.height = img.height;
    const t = tmp.getContext("2d")!;
    if (!("filter" in t)) { this.fogOff = true; return; }   // e.g. Safari: no hard-edged fallback
    t.filter = "blur(30px)";
    t.drawImage(img, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.filter = "none";
    c.globalCompositeOperation = "copy";
    c.drawImage(tmp, 0, 0);
    // tint: dark parchment-brown; cut the country out
    c.globalCompositeOperation = "source-in";
    c.fillStyle = "rgba(6,9,12,0.62)";
    c.fillRect(0, 0, img.width, img.height);
    c.globalCompositeOperation = "destination-out";
    c.setTransform(s, 0, 0, -s, -x0 * s, y1 * s);
    c.fillStyle = "#000";
    c.fill(this.country);
    this.fog = { img, x0, y1, s };
  }

  draw(cam: Camera, dpr: number, hover: number): void {
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // world metres -> device pixels (flip y)
    const z = cam.zoom * dpr;
    ctx.setTransform(z, 0, 0, -z, (cam.width / 2 - cam.x * cam.zoom) * dpr, (cam.height / 2 + cam.y * cam.zoom) * dpr);
    const px = 1 / z; // one device pixel in metres
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // fog ring just outside the border (one drawImage with the camera transform)
    if (!this.fog && !this.fogOff) this.buildFog();
    if (this.fog) {
      const f = this.fog!;
      ctx.save();
      ctx.translate(f.x0, f.y1);
      ctx.scale(1 / f.s, -1 / f.s);
      ctx.drawImage(f.img, 0, 0);
      ctx.restore();
    }

    // roads as pale ribbons (widths in metres, clamped to a pixel range), rail as a thin dark line
    const z0 = cam.zoom * dpr;
    const ribbon = (k: string, metres: number, minPx: number, maxPx: number, col: string, edge: string) => {
      const wpx = Math.min(Math.max(minPx * dpr, metres * z0), maxPx * dpr);
      ctx.strokeStyle = edge; ctx.lineWidth = (wpx + 1.5 * dpr) * px; ctx.stroke(this.roads[k]);
      ctx.strokeStyle = col; ctx.lineWidth = wpx * px; ctx.stroke(this.roads[k]);
    };
    const hexCss = this.world.hex.hexWidth * cam.zoom;
    if (hexCss >= 10) ribbon("primary", 22, 0.8, 4, "rgba(226,214,178,0.75)", "rgba(80,70,50,0.35)");
    ribbon("trunk", 32, 1.1, 6, "rgba(232,218,176,0.9)", "rgba(80,70,50,0.45)");
    ribbon("motorway", 45, 1.5, 8, "#efe0b4", "rgba(70,60,40,0.55)");
    if (hexCss >= 10) {
      ctx.strokeStyle = "rgba(60,55,50,0.8)"; ctx.lineWidth = Math.max(1 * dpr, 10 * z0) * px; ctx.stroke(this.roads.rail);
    }

    // city-to-city roads (routed on OSM): Civ-style paved ribbons, visible at every zoom
    {
      const wpx = Math.min(Math.max(2.2 * dpr, 55 * z0), 9 * dpr);
      ctx.strokeStyle = "rgba(60,42,20,0.75)"; ctx.lineWidth = (wpx + 2 * dpr) * px; ctx.stroke(this.cityRoads);
      ctx.strokeStyle = "#d8bd84"; ctx.lineWidth = wpx * px; ctx.stroke(this.cityRoads);
      ctx.strokeStyle = "rgba(255,244,214,0.55)"; ctx.lineWidth = wpx * 0.28 * px; ctx.stroke(this.cityRoads);
      if (this.hoverLink >= 0) {
        const l = this.world.cityRoads.links[this.hoverLink];
        const p = pathFrom([l.line]);
        ctx.strokeStyle = "#fff3c4"; ctx.lineWidth = (wpx + 3 * dpr) * px; ctx.stroke(p);
      }
    }

    // motorways (R6, R7) on top: dark asphalt with light verges and a yellow centre line
    {
      const wpx = Math.min(Math.max(4.6 * dpr, 80 * z0), 14 * dpr);
      this.motorways.forEach((p, k) => {
        const hov = k === this.hoverMotorway;
        ctx.strokeStyle = hov ? "#fff3c4" : "#1e2024"; ctx.lineWidth = (wpx + (hov ? 4 : 2.5) * dpr) * px; ctx.stroke(p);
        ctx.strokeStyle = "#e9e4d6"; ctx.lineWidth = wpx * px; ctx.stroke(p);
        ctx.strokeStyle = "#545a63"; ctx.lineWidth = wpx * 0.78 * px; ctx.stroke(p);
        ctx.strokeStyle = "#f2c94c"; ctx.lineWidth = Math.max(0.8 * dpr, wpx * 0.12) * px; ctx.stroke(p);
      });
    }

    ctx.strokeStyle = "rgba(70,150,220,0.95)";
    ctx.lineWidth = Math.min(Math.max(1.2 * dpr, 70 * z), 5 * dpr) * px;
    ctx.stroke(this.rivers);

    if (this.strategic && !this.muniLens) {
      ctx.strokeStyle = "rgba(74,50,24,0.7)";
      ctx.lineWidth = 1.8 * dpr * px;
      ctx.stroke(this.munis);
    } else if (this.muniLens) {
      ctx.strokeStyle = "rgba(20,20,20,0.75)";
      ctx.lineWidth = 1.6 * dpr * px;
      ctx.stroke(this.munis);
    } else {
      // solid, not dashed: dash generation runs along the whole (zoomed) path every frame and was the
      // main cost of panning at city zoom
      ctx.strokeStyle = "rgba(255,248,220,0.38)";
      ctx.lineWidth = 1.1 * dpr * px;
      ctx.stroke(this.munis);
    }

    ctx.strokeStyle = "rgba(20,15,5,0.65)";
    ctx.lineWidth = 5 * dpr * px;
    ctx.stroke(this.country);
    ctx.strokeStyle = "#e9c45c";
    ctx.lineWidth = 2.2 * dpr * px;
    ctx.stroke(this.country);

    this.animating = false;
    if (this.focusPath) {
      const k = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (performance.now() - this.focusT0) / 150);
      if (k < 1) this.animating = true;
      ctx.fillStyle = `rgba(6,9,14,${(0.3 * k).toFixed(3)})`;
      ctx.fill(this.focusPath, "evenodd");
    }
    if (this.highlightMuni >= 0) {
      ctx.fillStyle = "rgba(255,236,170,0.16)";
      ctx.fill(this.muniPaths[this.highlightMuni], "evenodd");
      ctx.strokeStyle = "#fff0b0";
      ctx.lineWidth = 3 * dpr * px;
      ctx.stroke(this.muniPaths[this.highlightMuni]);
    }
    this.wonders?.drawArea(ctx, cam, dpr);

    if (this.selectedHex >= 0) {
      ctx.save();
      ctx.translate(this.world.cx[this.selectedHex], this.world.cy[this.selectedHex]);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3.5 * dpr * px;
      ctx.stroke(this.hexPath);
      ctx.restore();
    }
    if (hover >= 0) {
      ctx.save();
      ctx.translate(this.world.cx[hover], this.world.cy[hover]);
      ctx.strokeStyle = "#fff6c8";
      ctx.lineWidth = 2.5 * dpr * px;
      ctx.stroke(this.hexPath);
      ctx.restore();
    }
    this.cities.drawSprites(ctx, cam, dpr);
    this.cities.drawIcons(ctx, cam, dpr);
    this.wonders?.drawIcons(ctx, cam);
    this.drawShields(ctx, cam, dpr);
  }

  /** Green route shields (R6, R7) along the motorways, screen space, spaced apart. */
  private drawShields(ctx: CanvasRenderingContext2D, cam: Camera, dpr: number): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const placed: [number, number][] = [];
    const minGap = 120;
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const s of this.shieldPts) {
      const [x, y] = cam.toScreen(s.x, s.y);
      if (x < 0 || y < 50 || x > cam.width || y > cam.height) continue;
      if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < minGap)) continue;
      placed.push([x, y]);
      const w = ctx.measureText(s.ref).width + 12;
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - 9, w, 18, 4);
      ctx.fillStyle = "#1f7a3d"; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = "#f2f2f2"; ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.fillText(s.ref, x, y + 0.5);
    }
  }
}
