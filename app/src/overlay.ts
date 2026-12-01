// 2D canvas overlay: rivers, borders and the hover highlight. Paths are built once in
// world coordinates (Path2D) and drawn each frame with a single transform, so panning
// costs a few stroke() calls instead of rebuilding geometry.
import type { Camera } from "./camera";
import type { World } from "./data";
import { CityLayer } from "./cities";
import type { WonderLayer } from "./wonders";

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
  private munis: Path2D;
  private country: Path2D;
  private hexPath: Path2D;
  readonly cities: CityLayer;
  muniLens = false;
  highlightMuni = -1;
  private muniPaths: Path2D[];
  wonders: WonderLayer | null = null;

  private canvas: HTMLCanvasElement;
  private world: World;

  constructor(canvas: HTMLCanvasElement, world: World) {
    this.canvas = canvas;
    this.world = world;
    this.ctx = canvas.getContext("2d")!;
    this.cities = new CityLayer(world);
    this.rivers = pathFrom(world.rivers.flatMap((r) => r.lines));
    this.cityRoads = pathFrom(world.cityRoads.links.map((l) => l.line));
    this.roads = Object.fromEntries(Object.entries(world.roads).map(([k, v]) => [k, pathFrom(v)]));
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

    ctx.strokeStyle = "rgba(70,150,220,0.95)";
    ctx.lineWidth = Math.min(Math.max(1.2 * dpr, 70 * z), 5 * dpr) * px;
    ctx.stroke(this.rivers);

    if (this.muniLens) {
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

    if (this.highlightMuni >= 0) {
      ctx.fillStyle = "rgba(255,236,170,0.16)";
      ctx.fill(this.muniPaths[this.highlightMuni], "evenodd");
      ctx.strokeStyle = "#fff0b0";
      ctx.lineWidth = 3 * dpr * px;
      ctx.stroke(this.muniPaths[this.highlightMuni]);
    }
    this.wonders?.drawArea(ctx, cam, dpr);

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
  }
}
