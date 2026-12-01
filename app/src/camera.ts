// 2D camera: world metres (y north) <-> CSS pixels (y down).

export class Camera {
  x = 0; // world point at the screen centre
  y = 0;
  zoom = 0.005; // CSS pixels per metre
  width = 1;
  height = 1;
  minZoom = 0.002;
  maxZoom = 0.25;

  toScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom + this.width / 2, this.height / 2 - (wy - this.y) * this.zoom];
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.width / 2) / this.zoom + this.x, (this.height / 2 - sy) / this.zoom + this.y];
  }

  /** Fit a world box on screen, leaving `top`, `left` and `bottom` CSS px free for the bars and the lens panel. */
  fit(minx: number, miny: number, maxx: number, maxy: number, pad = 30, top = 44, left = 230, bottom = 0): void {
    this.zoom = Math.min((this.width - left - 2 * pad) / (maxx - minx), (this.height - top - bottom - 2 * pad) / (maxy - miny));
    this.x = (minx + maxx) / 2 - left / 2 / this.zoom;
    this.y = (miny + maxy) / 2 + (top - bottom) / 2 / this.zoom;
    this.minZoom = this.zoom * 0.6;
  }

  panPixels(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y += dy / this.zoom;
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const [wx, wy] = this.toWorld(sx, sy);
    this.zoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.zoom * factor));
    const [nx, ny] = this.toWorld(sx, sy);
    this.x += wx - nx;
    this.y += wy - ny;
  }
}
