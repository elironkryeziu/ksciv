// 2D camera: world metres (y north) <-> CSS pixels (y down), plus the CameraController that animates it.

export interface View { x: number; y: number; zoom: number }

export class Camera {
  x = 0; // world point at the screen centre
  y = 0;
  zoom = 0.005; // CSS pixels per metre
  width = 1;
  height = 1;
  minZoom = 0.002;
  maxZoom = 0.25;
  /** Zoom of the last fit() (whole country on screen); minZoom is derived from it. */
  fitZoom = 0.005;

  toScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom + this.width / 2, this.height / 2 - (wy - this.y) * this.zoom];
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.width / 2) / this.zoom + this.x, (this.height / 2 - sy) / this.zoom + this.y];
  }

  /** The view that fits a world box, leaving `top`, `left` and `bottom` CSS px free for the bars and the lens panel. Pure. */
  fitView(minx: number, miny: number, maxx: number, maxy: number, pad = 30, top = 44, left = 230, bottom = 0): View {
    const zoom = Math.min((this.width - left - 2 * pad) / (maxx - minx), (this.height - top - bottom - 2 * pad) / (maxy - miny));
    return { zoom, x: (minx + maxx) / 2 - left / 2 / zoom, y: (miny + maxy) / 2 + (top - bottom) / 2 / zoom };
  }

  fit(minx: number, miny: number, maxx: number, maxy: number, pad = 30, top = 44, left = 230, bottom = 0): void {
    const v = this.fitView(minx, miny, maxx, maxy, pad, top, left, bottom);
    this.x = v.x; this.y = v.y; this.zoom = v.zoom;
    this.fitZoom = v.zoom;
    this.minZoom = v.zoom * 0.6;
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

// ---- named zoom levels ----

export interface ZoomLevel {
  id: string;
  en: string;
  sq: string;
  /** CSS px per hex (independent of screen size). 0 = "fit the whole country" (camera.fitZoom). */
  hexCss: number;
}

/** Ordered zoomed-out -> zoomed-in. Wheel notches and the zoom ladder step through these. Roughly matches the LOD
 *  breakpoints elsewhere (14 / 30 / 45 / 70 px per hex). Close is clamped to camera.maxZoom. */
export const ZOOM_LEVELS: readonly ZoomLevel[] = [
  { id: "strategic", en: "Strategic", sq: "Strategjik", hexCss: 0 },
  { id: "region", en: "Region", sq: "Rajon", hexCss: 16 },
  { id: "municipality", en: "Municipality", sq: "Komunë", hexCss: 34 },
  { id: "city", en: "City", sq: "Qytet", hexCss: 60 },
  { id: "close", en: "Close", sq: "Afër", hexCss: 110 },
];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const Z_TAU = 0.05;       // s; zoom easing time constant (~150 ms to settle)
const PAN_TAU = 0.07;     // s; panTo easing
const SPRING_TAU = 0.09;  // s; ease back inside the soft bounds
const INERTIA_TAU = 0.14; // s; velocity decay after a drag release
const RUBBER = 0.35;      // drag resistance beyond the soft bounds
const SAMPLE_MS = 80;     // pointer history used for the release velocity

export interface CameraControllerOptions {
  /** world.hex.hexWidth in metres, for hexCss <-> zoom conversion */
  hexWidth: number;
  /** country bounding box in world metres (hex centres) */
  bounds: { minx: number; miny: number; maxx: number; maxy: number };
  /** the "home" view (whole country, honouring bar/panel insets) */
  homeView: () => View;
  /** called every frame the controller moves the camera; must lower GL resolution and schedule a redraw */
  moving: () => void;
}

/**
 * Animates a Camera: smooth zoom toward a target (anchored at the cursor), flights, drag inertia and soft bounds.
 * Runs its own rAF loop only while something is in motion; when settled nothing is scheduled.
 * Pinch and drag stay direct (pinch / dragBy). Create one per Camera (main.ts exposes it as `camCtl`).
 */
export class CameraController {
  readonly levels = ZOOM_LEVELS;
  /** Fired every animated frame (programmatic motion). Used to hide stale tooltips. */
  onMotion: (() => void) | null = null;
  /** Fired once when all motion has stopped. Used to redo the hover hit-test. */
  onSettle: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private raf = 0;
  private last = 0;
  private dragging = false;
  private pinched = false;
  private samples: { t: number; dx: number; dy: number }[] = [];
  private vx = 0; private vy = 0; // inertia, px/s
  // smooth zoom: ease zoom toward tz keeping world point (awx, awy) under screen point (asx, asy)
  private zoomOn = false;
  private tz = 0;
  private asx = 0; private asy = 0; private awx = 0; private awy = 0;
  private panOn = false;
  private px = 0; private py = 0;
  private fly: { t0: number; dur: number; from: View; to: View; depth: number } | null = null;
  private emitted = { x: NaN, y: NaN, zoom: NaN, w: NaN, h: NaN };

  readonly cam: Camera;
  private opts: CameraControllerOptions;
  constructor(cam: Camera, opts: CameraControllerOptions) { this.cam = cam; this.opts = opts; }

  // ---- levels ----
  hexCssToZoom(hexCss: number): number { return hexCss / this.opts.hexWidth; }
  zoomToHexCss(zoom: number): number { return zoom * this.opts.hexWidth; }

  /** Zoom of every level for the current screen: strictly ascending, within [minZoom, maxZoom] (Close may equal maxZoom). */
  levelZooms(): number[] {
    const c = this.cam;
    const out: number[] = [];
    this.levels.forEach((l, i) => {
      let z = l.hexCss === 0 ? c.fitZoom : this.hexCssToZoom(l.hexCss);
      if (i > 0) z = Math.max(z, out[i - 1] * 1.15); // big screens: fit zoom can exceed Region
      out.push(clamp(z, c.minZoom, c.maxZoom));
    });
    return out;
  }
  levelZoom(i: number): number { return this.levelZooms()[clamp(i, 0, this.levels.length - 1)]; }

  /** Index of the level nearest (in log zoom) to the current zoom, or to the zoom being eased toward if `useTarget`. */
  levelIndex(useTarget = false): number {
    const z = Math.log(useTarget ? this.targetZoom() : this.cam.zoom);
    let best = 0, bd = Infinity;
    this.levelZooms().forEach((lz, i) => { const d = Math.abs(Math.log(lz) - z); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  /** Zoom the camera is easing toward (the current zoom when idle). */
  targetZoom(): number { return this.fly ? this.fly.to.zoom : this.zoomOn ? this.tz : this.cam.zoom; }

  /** True while a controller animation is scheduled or a drag is in progress. */
  get busy(): boolean { return this.raf !== 0 || this.dragging; }

  // ---- commands ----
  /** Ease the zoom to level `i`, anchored at the screen point (default: screen centre). */
  zoomToLevel(i: number, sx = this.cam.width / 2, sy = this.cam.height / 2): void {
    this.setZoom(this.levelZoom(i), sx, sy);
  }

  /** Multiply the target zoom (accumulates while easing). */
  zoomBy(factor: number, sx = this.cam.width / 2, sy = this.cam.height / 2): void {
    this.setZoom(this.targetZoom() * factor, sx, sy);
  }

  /** Step one named level out (-1) or in (+1), counting from the target zoom, not the mid-animation zoom. */
  stepLevel(dir: 1 | -1, sx = this.cam.width / 2, sy = this.cam.height / 2): void {
    const tz = this.targetZoom();
    const zs = this.levelZooms();
    let z = tz;
    if (dir > 0) z = zs.find((v) => v > tz * 1.03) ?? tz;
    else for (const v of zs) if (v < tz / 1.03) z = v;
    this.setZoom(z, sx, sy);
  }

  /** Animated return to the whole-country view. */
  home(): void { const v = this.opts.homeView(); this.flyTo(v.x, v.y, v.zoom); }

  /** Animated pan keeping the zoom. */
  panTo(wx: number, wy: number): void {
    this.cancel();
    this.px = wx; this.py = wy; this.panOn = true;
    this.wake();
  }

  /** Animated flight to a world point / zoom. Duration scales with distance; long hops dip out mid-flight. */
  flyTo(wx: number, wy: number, zoom: number, duration?: number): void {
    const c = this.cam;
    this.cancel();
    const from = { x: c.x, y: c.y, zoom: c.zoom };
    const to = { x: wx, y: wy, zoom: clamp(zoom, c.minZoom, c.maxZoom) };
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const lo = Math.min(from.zoom, to.zoom);
    const px = dist * Math.max(from.zoom, to.zoom); // screen distance at the closer zoom
    const dur = duration ?? clamp(450 + 120 * Math.log2(1 + px / 200) + 100 * Math.abs(Math.log(to.zoom / from.zoom)), 450, 1100);
    // zoom out until the hop fits in ~80% of the screen width, so the journey is visible
    const zfit = Math.max(c.minZoom, 0.8 * c.width / Math.max(dist, 1));
    const depth = zfit < lo ? Math.log(lo / zfit) : 0;
    this.fly = { t0: performance.now(), dur, from, to, depth };
    this.wake();
  }

  /** Pan immediately by a screen-pixel delta (keyboard / edge scroll): the view moves toward (dx, dy), with the
   *  same rubber-band resistance as a drag. Call `release()` when the input stops so it eases back inside the bounds. */
  nudge(dx: number, dy: number): void {
    if (this.dragging) return;
    this.cancel();
    const c = this.cam;
    const l = this.limits();
    c.x = this.band(c.x, c.x + dx / c.zoom, l.minX, l.maxX);
    c.y = this.band(c.y, c.y - dy / c.zoom, l.minY, l.maxY);
    this.onMotion?.();
    this.opts.moving();
  }

  /** End of a nudge series: settle (spring back inside the soft bounds, then fire onSettle). */
  release(): void { if (!this.dragging) this.wake(); }

  /** Stop every animation (pointerdown, programmatic takeover). */
  cancel(): void {
    this.fly = null; this.zoomOn = false; this.panOn = false; this.vx = this.vy = 0;
  }

  // ---- direct input ----
  beginDrag(): void {
    this.cancel();
    this.dragging = true;
    this.samples = [];
  }

  /** Pan by a pointer delta in CSS px, with rubber-band resistance past the soft bounds. */
  dragBy(dx: number, dy: number): void {
    const c = this.cam;
    const l = this.limits();
    c.x = this.band(c.x, c.x - dx / c.zoom, l.minX, l.maxX);
    c.y = this.band(c.y, c.y + dy / c.zoom, l.minY, l.maxY);
    const t = performance.now();
    this.samples.push({ t, dx, dy });
    while (this.samples.length > 1 && t - this.samples[0].t > SAMPLE_MS) this.samples.shift();
  }

  /** Two-finger gesture: pan by the midpoint delta and zoom 1:1 around the midpoint (no smoothing). */
  pinch(dx: number, dy: number, sx: number, sy: number, factor: number): void {
    this.pinched = true;
    this.cam.panPixels(dx, dy);
    this.cam.zoomAt(sx, sy, factor);
  }

  /** All pointers released: start inertia (single-pointer drags only) and ease back inside the bounds. */
  endDrag(): void {
    this.dragging = false;
    const now = performance.now();
    const s = this.samples;
    this.samples = [];
    if (!this.pinched && !reducedMotion() && s.length && now - s[s.length - 1].t <= SAMPLE_MS) {
      const span = Math.max(0.032, (s[s.length - 1].t - s[0].t) / 1000 + 0.016);
      let vx = s.reduce((a, p) => a + p.dx, 0) / span, vy = s.reduce((a, p) => a + p.dy, 0) / span;
      const sp = Math.hypot(vx, vy);
      if (sp > 4000) { vx *= 4000 / sp; vy *= 4000 / sp; }
      if (sp > 60) { this.vx = vx; this.vy = vy; }
    }
    this.pinched = false;
    this.wake();
  }

  /** Mouse wheel / trackpad. Discrete notches step named levels; pixel deltas and ctrl+wheel (pinch) zoom smoothly. */
  wheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.dragging) return;
    const notch = !e.ctrlKey && (e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY) && e.deltaX === 0));
    if (notch) { this.stepLevel(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY); return; }
    const dy = e.deltaY * (e.ctrlKey ? 0.01 : 0.0015);
    this.setZoom(this.targetZoom() * Math.exp(-clamp(dy, -0.45, 0.45)), e.clientX, e.clientY);
  }

  // ---- change notifications ----
  /** Subscribe to camera changes (x, y, zoom, size); fired at most once per rendered frame. Returns an unsubscribe fn. */
  onChange(cb: () => void): () => void { this.listeners.add(cb); return () => this.listeners.delete(cb); }

  /** Call once per rendered frame (main.ts frame()). */
  emit(): void {
    const c = this.cam, e = this.emitted;
    if (e.x === c.x && e.y === c.y && e.zoom === c.zoom && e.w === c.width && e.h === c.height) return;
    e.x = c.x; e.y = c.y; e.zoom = c.zoom; e.w = c.width; e.h = c.height;
    for (const cb of this.listeners) cb();
  }

  // ---- internals ----
  private setZoom(z: number, sx: number, sy: number): void {
    const c = this.cam;
    this.fly = null; this.panOn = false;
    this.tz = clamp(z, c.minZoom, c.maxZoom);
    this.asx = sx; this.asy = sy;
    [this.awx, this.awy] = c.toWorld(sx, sy);
    this.zoomOn = true;
    this.wake();
  }

  /** Allowed range of the camera centre: the viewport keeps >= 25% overlap with the country box. */
  private limits(zoom = this.cam.zoom) {
    const b = this.opts.bounds;
    const mx = 0.25 * this.cam.width / zoom, my = 0.25 * this.cam.height / zoom;
    return { minX: b.minx - mx, maxX: b.maxx + mx, minY: b.miny - my, maxY: b.maxy + my };
  }

  private band(old: number, nw: number, lo: number, hi: number): number {
    const d = nw - old;
    const out = (v: number) => (v < lo ? lo - v : v > hi ? v - hi : 0);
    if (out(nw) <= out(old)) return nw; // moving back in: free
    if (out(old) > 0) return old + d * RUBBER;
    const edge = d > 0 ? hi : lo;
    return Math.abs(d) > Math.abs(edge - old) ? edge + (d - (edge - old)) * RUBBER : nw;
  }

  private wake(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (t: number): void => {
    this.raf = 0;
    const c = this.cam;
    const dt = clamp((t - this.last) / 1000, 0.001, 0.1);
    this.last = t;
    const rm = reducedMotion();
    const bx = c.x, by = c.y, bz = c.zoom;
    let active = false;

    if (this.fly) {
      const f = this.fly;
      const k = rm ? 1 : Math.min(1, (t - f.t0) / f.dur);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const lz = Math.log(f.from.zoom) + (Math.log(f.to.zoom) - Math.log(f.from.zoom)) * e - f.depth * Math.sin(Math.PI * k);
      c.zoom = clamp(Math.exp(lz), c.minZoom, c.maxZoom);
      c.x = f.from.x + (f.to.x - f.from.x) * e;
      c.y = f.from.y + (f.to.y - f.from.y) * e;
      if (k < 1) active = true; else { this.fly = null; c.zoom = f.to.zoom; c.x = f.to.x; c.y = f.to.y; }
    } else if (!this.dragging) {
      if (this.zoomOn) {
        const a = rm ? 1 : 1 - Math.exp(-dt / Z_TAU);
        const lz = Math.log(c.zoom), lt = Math.log(this.tz);
        const done = Math.abs(lt - lz) * (1 - a) < 0.0008;
        c.zoom = done ? this.tz : Math.exp(lz + (lt - lz) * a);
        const [nx, ny] = c.toWorld(this.asx, this.asy);
        c.x += this.awx - nx; c.y += this.awy - ny;
        if (done) this.zoomOn = false; else active = true;
      }
      if (this.panOn) {
        const a = rm ? 1 : 1 - Math.exp(-dt / PAN_TAU);
        c.x += (this.px - c.x) * a; c.y += (this.py - c.y) * a;
        if (Math.hypot(this.px - c.x, this.py - c.y) * c.zoom < 0.3) { c.x = this.px; c.y = this.py; this.panOn = false; } else active = true;
      }
      if (this.vx || this.vy) {
        c.panPixels(this.vx * dt, this.vy * dt);
        const f = Math.exp(-dt / INERTIA_TAU);
        this.vx *= f; this.vy *= f;
        if (Math.hypot(this.vx, this.vy) < 15) this.vx = this.vy = 0; else active = true;
      }
      // soft bounds: ease back inside, and bleed inertia that is pushing outward
      const l = this.limits();
      const tx = clamp(c.x, l.minX, l.maxX), ty = clamp(c.y, l.minY, l.maxY);
      if (tx !== c.x || ty !== c.y) {
        const a = rm ? 1 : 1 - Math.exp(-dt / SPRING_TAU);
        if (tx !== c.x) this.vx *= Math.exp(-dt / 0.05);
        if (ty !== c.y) this.vy *= Math.exp(-dt / 0.05);
        c.x += (tx - c.x) * a; c.y += (ty - c.y) * a;
        if (Math.hypot(tx - c.x, ty - c.y) * c.zoom < 0.3) { c.x = tx; c.y = ty; } else active = true;
      }
      if (this.zoomOn) [this.awx, this.awy] = c.toWorld(this.asx, this.asy); // spring moved us: re-anchor
    }

    if (bx !== c.x || by !== c.y || bz !== c.zoom) { this.onMotion?.(); this.opts.moving(); }
    if (active) this.raf = requestAnimationFrame(this.tick);
    else this.onSettle?.();
  };
}
