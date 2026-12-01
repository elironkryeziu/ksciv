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
    this.cities.drawTiles(ctx, cam, dpr);
    this.wonders?.drawArea(ctx, cam, dpr);

    if (hover >= 0) {
      ctx.save();
      ctx.translate(this.world.cx[hover], this.world.cy[hover]);
      ctx.strokeStyle = "#fff6c8";
      ctx.lineWidth = 2.5 * dpr * px;
      ctx.stroke(this.hexPath);
      ctx.restore();
    }
    this.cities.drawIcons(ctx, cam, dpr);
    this.wonders?.drawIcons(ctx, cam);
  }
}
