// WebGL2 terrain renderer: every hex is one instance of a 6-triangle hexagon, drawn in a
// single instanced draw call. Terrain art (hills, peaks, trees, marsh, water) is procedural
// in the fragment shader, so there are no texture fetches and nothing to rebuild on pan/zoom.
import type { Camera } from "./camera";
import type { World } from "./data";

const VS = `#version 300 es
layout(location=0) in vec2 aLocal;      // unit hexagon corner (circumradius 1)
layout(location=1) in vec2 aCenter;     // world metres
layout(location=2) in vec4 aTerrain;    // base, relief, forest, built fraction
layout(location=3) in vec2 aExtra;      // elevation (m), random seed
layout(location=4) in vec4 aLens;       // lens colour rgb + flag (0 none, 1 value, 2 missing, 3 low coverage)
layout(location=5) in vec2 aCover;      // tree-cover and cropland fractions (ESA WorldCover)
layout(location=6) in float aMuni;      // municipality index (strategic view tint)
uniform vec2 uCam; uniform float uZoom; uniform vec2 uView; uniform float uSize;
out vec2 vLocal; flat out vec4 vTerrain; flat out vec2 vExtra; out vec2 vWorld; flat out vec4 vLens; flat out vec2 vCover; flat out float vMuni;
void main() {
  vec2 w = aCenter + aLocal * uSize;
  vec2 s = (w - uCam) * uZoom;              // CSS px from centre, y up
  gl_Position = vec4(s / (uView * 0.5), 0.0, 1.0);
  vLocal = aLocal; vTerrain = aTerrain; vExtra = aExtra; vWorld = w; vLens = aLens; vCover = aCover; vMuni = aMuni;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vLocal; flat in vec4 vTerrain; flat in vec2 vExtra; in vec2 vWorld; flat in vec4 vLens; flat in vec2 vCover; flat in float vMuni;
uniform float uStrat;    // 1 in Strategic View (flat parchment map, pastel municipalities, crisp edges)
uniform float uLensOn;   // 1 when a lens is active
uniform float uDetail;   // 0 at country zoom (flat colours) -> 1 at city zoom (full art)
uniform float uHexPx;    // hex width in device pixels
out vec4 outColor;

// arithmetic hash (no sin): much cheaper per fragment than the classic sin-dot hash
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
float hexD(vec2 p) { p = abs(p); return max(p.x, 0.5 * p.x + 0.8660254 * p.y); }

vec3 baseColor(float b) {
  if (b < 0.5) return vec3(0.47, 0.62, 0.27);      // grassland
  if (b < 1.5) return vec3(0.74, 0.69, 0.38);      // plains (cropland)
  if (b < 2.5) return vec3(0.36, 0.49, 0.36);      // marsh
  if (b < 3.5) return vec3(0.60, 0.57, 0.52);      // rocky
  return vec3(0.18, 0.44, 0.70);                   // lake
}

// ---- fields: a world-aligned patchwork; each 420 m cell is split twice into 4 parcels ----
vec3 fields(vec2 wp, vec3 ground, float cover, float mpp) {
  float cm = 420.0;
  vec2 g = wp / cm, ci = floor(g), f = fract(g);
  bool vert = hash(ci + 2.9) < 0.5;
  float a = vert ? f.x : f.y, b = vert ? f.y : f.x;
  float s1 = 0.28 + 0.44 * hash(ci + 1.7);
  float side = step(s1, a);
  float s2 = 0.28 + 0.44 * hash(ci * 1.3 + side * 5.0 + 4.1);
  float side2 = step(s2, b);
  vec2 id = ci * 4.0 + vec2(side, side2 * 2.0);
  if (hash(id + 9.0) > cover) return ground;                 // this parcel is not cropland
  float hc = hash(id + 13.0);
  vec3 c = hc < 0.28 ? vec3(0.86, 0.75, 0.37) : hc < 0.48 ? vec3(0.78, 0.71, 0.33)
         : hc < 0.66 ? vec3(0.63, 0.69, 0.31) : hc < 0.84 ? vec3(0.50, 0.63, 0.27) : vec3(0.70, 0.57, 0.36);
  // furrows along the parcel
  float fur = sin((vert ? wp.y : wp.x) * (0.55 + 0.3 * hash(id + 3.0)));
  c *= 0.965 + 0.035 * fur;
  // hedges: thin dark lines at parcel edges, ~1 px wide whatever the zoom
  float e = min(min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)), min(abs(a - s1), side > 0.5 ? 1.0 : abs(b - s2)));
  e = min(e, side < 0.5 ? abs(b - s2) : 1.0);
  float line = 1.0 - smoothstep(0.6, 1.4, e * cm / mpp);
  return mix(c, vec3(0.40, 0.38, 0.22), line * 0.55);
}

// ---- trees: clumps of up to 3 trees per world cell, frontmost wins; also returns ground shadow ----
// result.rgb = colour, result.a = 1 if a tree covers this pixel; shadow (0..1) via out param
vec4 trees(vec2 wp, float density, float conifer, float cellM, out float shadow) {
  // a tree reaches at most ~0.94 cell from its cell centre, so only the 4 cells whose centres
  // surround this point can cover it (2x2 instead of 3x3: same picture, 2.25x less work)
  vec2 ci = floor(wp / cellM - 0.5);
  vec4 best = vec4(0.0);
  float bestY = 1e9;
  shadow = 0.0;
  for (int dy = 0; dy <= 1; dy++) for (int dx = 0; dx <= 1; dx++) {
    vec2 c = ci + vec2(float(dx), float(dy));
    if (hash(c * 1.37 + 11.0) > density) continue;
    vec2 ctr = (c + 0.5 + (vec2(hash(c + 3.1), hash(c + 7.7)) - 0.5) * 0.55) * cellM;
    bool pine = hash(c + 21.0) < conifer;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      if (k != 1 && hash(c + fk * 5.3) < 0.3) continue;
      vec2 tc = ctr + vec2((fk - 1.0) * 0.27, k == 1 ? 0.17 : 0.0) * cellM;   // middle tree sits behind
      float r = cellM * (0.18 + 0.05 * hash(c + fk));
      vec2 d = wp - tc;
      // soft shadow to the lower right
      vec2 sd = (d - vec2(0.55, -0.05) * r) / vec2(1.15 * r, 0.42 * r);
      shadow = max(shadow, (1.0 - smoothstep(0.6, 1.0, length(sd))) * 0.35);
      vec3 col; bool hit = false;
      if (pine) {
        vec2 q = d / r;                                 // trunk at q=(0,0), tip at q.y=2.1
        float t = (q.y + 0.1) / 2.2;
        if (t >= 0.0 && t <= 1.0 && abs(q.x) < 0.78 * (1.0 - t)) {
          hit = true;
          float edge = 0.78 * (1.0 - t) - abs(q.x);
          col = q.x < 0.0 ? vec3(0.20, 0.42, 0.24) : vec3(0.12, 0.30, 0.17);
          col *= 0.85 + 0.15 * step(0.5, fract(t * 3.0));     // tiered branches
          col = mix(vec3(0.07, 0.16, 0.09), col, smoothstep(0.0, 0.09, edge));
        }
      } else {
        vec2 cc = d - vec2(0.0, 0.85 * r);              // canopy centre above the trunk
        float l = length(cc) / r;
        if (l < 1.0) {
          hit = true;
          float hl = clamp(0.55 - dot(cc / r, vec2(0.62, -0.78)) * 0.9, 0.0, 1.0);
          vec3 leaf = mix(vec3(0.20, 0.42, 0.16), vec3(0.24, 0.50, 0.18), hash(c + fk * 2.1));
          col = mix(leaf * 0.78, leaf * 1.28, hl);
          col = mix(vec3(0.10, 0.22, 0.08), col, smoothstep(1.0, 0.84, l));   // dark outline
        } else if (abs(d.x) < 0.11 * r && d.y > -0.05 * r && d.y < 0.35 * r) {
          hit = true; col = vec3(0.36, 0.26, 0.15);                              // trunk
        }
      }
      if (hit && tc.y < bestY) { bestY = tc.y; best = vec4(col, 1.0); }
    }
  }
  return best;
}

// ---- hills: scattered rounded mounds (upper half-ellipses) lit from the upper left ----
vec4 mounds(vec2 wp, float density, vec3 ground, out float shadow) {
  float cellM = 480.0;
  vec2 ci = floor(wp / cellM - 0.5);
  vec4 best = vec4(0.0); float bestY = 1e9; shadow = 0.0;
  for (int dy = 0; dy <= 1; dy++) for (int dx = 0; dx <= 1; dx++) {
    vec2 c = ci + vec2(float(dx), float(dy));
    if (hash(c * 1.9 + 5.0) > density) continue;
    vec2 b = (c + 0.5 + (vec2(hash(c + 1.3), hash(c + 8.1)) - 0.5) * 0.55) * cellM;   // base centre
    float w = cellM * (0.34 + 0.14 * hash(c + 2.2)), h = w * (0.5 + 0.2 * hash(c + 6.6));
    vec2 q = (wp - b) / vec2(w, h);
    // shadow on the ground, lower right
    vec2 sq = (wp - b - vec2(0.25 * w, -0.05 * h)) / vec2(1.05 * w, 0.32 * h);
    shadow = max(shadow, (1.0 - smoothstep(0.55, 1.0, length(sq))) * 0.28);
    float l = length(q);
    if (q.y >= 0.0 && l < 1.0 && b.y < bestY) {
      float lit = clamp(0.55 - q.x * 0.55 + q.y * 0.35, 0.0, 1.0);
      vec3 c0 = mix(ground * 0.7, ground * 1.32 + 0.05, lit);
      c0 = mix(c0 * 0.45, c0, smoothstep(1.0, 0.9, l));                 // outline
      c0 = mix(c0 * 0.8, c0, smoothstep(0.0, 0.05, q.y));               // dark base line
      bestY = b.y; best = vec4(c0, 1.0);
    }
  }
  return best;
}

// ---- mountains: clusters of overlapping peaks with lit/shaded faces, outline and snow ----
vec4 peaks(vec2 wp, float density, float snowFrom) {
  float cellM = 520.0;
  vec2 ci = floor(wp / cellM - 0.5);
  vec4 best = vec4(0.0); float bestY = 1e9;
  // a peak rises up to ~1.6 cells above its base, so look up to 2 cells down
  for (int dy = -2; dy <= 1; dy++) for (int dx = 0; dx <= 1; dx++) {
    vec2 c = ci + vec2(float(dx), float(dy));
    if (hash(c * 2.3 + 1.0) > density) continue;
    vec2 b = (c + 0.5 + (vec2(hash(c + 4.4), hash(c + 9.9)) - 0.5) * 0.45) * cellM;  // base centre
    float hw = cellM * (0.46 + 0.2 * hash(c + 3.3));      // half base width
    float ht = cellM * (0.78 + 0.4 * hash(c + 7.2));      // height
    float apexX = b.x + (hash(c + 5.5) - 0.5) * hw * 0.4;
    float t = (wp.y - b.y) / ht;                           // 0 at base, 1 at apex
    if (t < 0.0 || t > 1.0 || b.y >= bestY) continue;
    float cx = mix(b.x, apexX, t);
    float halfW = hw * (1.0 - t);
    float dx2 = wp.x - cx;
    if (abs(dx2) > halfW) continue;
    bool left = dx2 < 0.0;
    vec3 rock = left ? vec3(0.66, 0.60, 0.52) : vec3(0.42, 0.38, 0.33);
    rock *= 0.92 + 0.08 * hash(c + 12.0);
    // snow cap with a jagged lower edge
    float jag = 0.06 * sin(wp.x / ht * 40.0 + hash(c) * 6.0);
    if (t > snowFrom + jag) rock = left ? vec3(0.97, 0.98, 1.0) : vec3(0.76, 0.81, 0.89);
    // outline on the sides and a ridge line down the middle
    float edge = (halfW - abs(dx2)) / ht;
    rock = mix(vec3(0.20, 0.17, 0.14), rock, smoothstep(0.0, 0.035, edge));
    rock = mix(rock * 0.85, rock, smoothstep(0.0, 0.02, abs(dx2) / ht));
    bestY = b.y; best = vec4(rock, 1.0);
  }
  return best;
}

void main() {
  float base = vTerrain.x, relief = vTerrain.y, forest = vTerrain.z, built = vTerrain.w;
  float elev = vExtra.x, seed = vExtra.y;
  float treeF = vCover.x, cropF = vCover.y;
  vec2 p = vLocal;
  vec3 col = baseColor(base);
  col = mix(col, vec3(0.66, 0.63, 0.56), clamp(built * 0.9, 0.0, 0.45));
  float n = vnoise(vWorld / 180.0) * 0.6 + vnoise(vWorld / 60.0) * 0.4;
  col *= 0.9 + 0.2 * n;

  // ---- country zoom: flat tints ----
  vec3 flat_ = col;
  if (forest > 0.5) flat_ = mix(flat_, vec3(0.17, 0.36, 0.17), 0.55);
  if (relief > 1.5) flat_ = mix(flat_, vec3(0.53, 0.48, 0.42) + (elev > 1900.0 ? 0.28 : 0.0), 0.7);
  else if (relief > 0.5) flat_ *= 0.9;

  // ---- detailed art ----
  vec3 det = col;
  if (uDetail > 0.01) {
    float mpp = 1500.0 / max(uHexPx, 1.0);       // metres per device pixel
    if (forest > 0.5) det = vec3(0.29, 0.45, 0.19) * (0.92 + 0.16 * n);      // forest floor
    if (base > 3.5) {
      float wv = sin((p.y * 9.0 + sin(p.x * 6.0 + seed * 6.0) * 0.8));
      det += smoothstep(0.85, 1.0, wv) * 0.12;
    } else if (base > 1.5 && base < 2.5) {
      vec2 g = fract(p * vec2(4.0, 6.0) + seed) - 0.5;
      det = mix(det, vec3(0.22, 0.36, 0.25), step(abs(g.y), 0.04) * step(abs(g.x), 0.25));
    } else if (relief < 1.5 && forest < 0.5) {
      float cover = base > 0.5 && base < 1.5 ? 0.92 : clamp(cropF * 1.25, 0.0, 0.9);
      if (cover > 0.05) det = fields(vWorld, det, cover, mpp);
      // grass strokes on whatever is not a field
      vec2 gq = vWorld / 70.0, gc = floor(gq), gf = fract(gq) - 0.5;
      float stroke = step(abs(gf.y + gf.x * 0.6 - (hash(gc) - 0.5) * 0.3), 0.045) * step(abs(gf.x), 0.3) * step(0.55, hash(gc + 4.0));
      if (base < 0.5) det *= 1.0 - stroke * 0.12;
    }
    // relief features first (mountain peaks or hill mounds); trees are only computed where no
    // peak/mound covers the pixel, which saves most of the work in hilly and mountainous hexes
    vec4 top = vec4(0.0);
    float msh = 0.0;
    if (relief > 1.5 && base < 3.5) {
      det = mix(det, vec3(0.52, 0.50, 0.42), 0.5);        // rocky ground between the peaks
      float snowFrom = elev > 2000.0 ? 0.42 : elev > 1700.0 ? 0.55 : elev > 1400.0 ? 0.7 : 1.5;
      top = peaks(vWorld, 0.72, snowFrom);
    } else if (relief > 0.5 && base < 3.5) {
      vec3 tone = forest > 0.5 ? vec3(0.34, 0.50, 0.22)
                : mix(vec3(0.55, 0.64, 0.31), vec3(0.74, 0.67, 0.38), clamp(cropF * 1.4 + (base > 0.5 && base < 1.5 ? 0.6 : 0.0), 0.0, 1.0));
      tone *= 0.94 + 0.12 * n;
      top = mounds(vWorld, forest > 0.5 ? 0.5 : 0.62, tone, msh);
    }
    if (top.a > 0.5) {
      det = top.rgb;
    } else if (base < 3.5) {
      det *= 1.0 - msh;
      // trees: dense in forest hexes, scattered elsewhere in proportion to tree cover; conifers up high
      float conifer = smoothstep(900.0, 1500.0, elev);
      float density = forest > 0.5 ? 0.5 + 0.45 * treeF : (treeF > 0.08 ? treeF * 0.55 : 0.0);
      if (relief > 0.5 && relief < 1.5) density *= 0.65;     // hills: leave room for the mounds
      if (density > 0.0) {
        float shadow;
        vec4 tr_ = trees(vWorld, density, conifer, forest > 0.5 ? 360.0 : 420.0, shadow);
        det *= 1.0 - shadow;
        if (tr_.a > 0.5) det = tr_.rgb;
      }
    }
  }
  float dtl = uStrat > 0.5 ? 0.0 : uDetail;
  col = mix(flat_, det, dtl);
  if (uStrat > 0.5) {
    // Civ VI strategic map: parchment ground, a faint pastel per municipality, terrain only as a hint
    float g0 = dot(flat_, vec3(0.299, 0.587, 0.114));
    vec3 parch = vec3(0.90, 0.84, 0.69) * (0.80 + 0.35 * g0);
    vec3 pas = hsv2rgb(vec3(fract(hash(vec2(vMuni, 3.7)) * 0.9 + vMuni * 0.381966), 0.34, 0.93));
    col = mix(parch, flat_, 0.22);
    col = mix(col, pas * (0.9 + 0.25 * g0), 0.5);
    if (base > 3.5) col = vec3(0.55, 0.72, 0.84);
    if (relief > 1.5) col *= 0.86;
  }

  if (uLensOn > 0.5) {
    float grey = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 muted = mix(vec3(grey), col, 0.25) * 0.8;
    float flag = vLens.a;
    float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0));
    if (flag < 0.5) col = muted * 0.75;
    else if (flag < 1.5) col = mix(muted, vLens.rgb, 0.85);
    else if (flag < 2.5) col = mix(vec3(0.16), vec3(0.42), stripe);
    else col = mix(mix(muted, vLens.rgb, 0.85), vec3(0.15), stripe * 0.35);
  }

  // hex edge: faint, like a board game grid
  float d = hexD(p);
  float px = 2.0 / max(uHexPx, 1.0);
  float edge = smoothstep(0.866 - px * 1.2, 0.866, d);
  if (uStrat > 0.5) {
    float se = smoothstep(0.866 - px * 1.7, 0.866 - px * 0.3, d);
    col = mix(col, vec3(0.30, 0.22, 0.12), se * 0.5 * smoothstep(6.0, 20.0, uHexPx));
  } else {
    col *= 1.0 - edge * 0.22 * smoothstep(6.0, 18.0, uHexPx);
  }
  outColor = vec4(col, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
  return s;
}

export class HexRenderer {
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private count: number;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private lensBuf!: WebGLBuffer;
  private lensOn = false;
  /** last lens upload, kept so it can be re-sent after a lost GPU context is restored */
  private lensColors: Float32Array | null = null;
  private lost = false;
  private strategic = false;

  private canvas: HTMLCanvasElement;
  private world: World;

  constructor(canvas: HTMLCanvasElement, world: World, onRestored: () => void = () => {}) {
    this.canvas = canvas;
    this.world = world;
    this.count = world.hex.count;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl;
    this.init();
    // Mobile browsers drop GPU contexts when a tab is backgrounded or memory runs low. Without
    // preventDefault() the context never comes back and the map stays black.
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      this.u = {};
      this.init();
      if (this.lensColors) this.setLens(this.lensColors);
      onRestored();
    });
  }

  /** Compile the program and upload every buffer (again after a context restore). */
  private init(): void {
    const gl = this.gl, world = this.world;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link error");
    this.prog = prog;
    for (const n of ["uCam", "uZoom", "uView", "uSize", "uDetail", "uHexPx", "uLensOn", "uStrat"]) this.u[n] = gl.getUniformLocation(prog, n);

    const h = world.hex;
    // unit hexagon as a triangle fan expanded to 6 triangles (18 vertices)
    const corners: number[] = [];
    for (let k = 0; k < 6; k++) {
      const a0 = ((30 + 60 * k) * Math.PI) / 180, a1 = ((30 + 60 * (k + 1)) * Math.PI) / 180;
      corners.push(0, 0, Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1));
    }
    const centers = new Float32Array(h.count * 2);
    const terrain = new Float32Array(h.count * 4);
    const extra = new Float32Array(h.count * 2);
    for (let i = 0; i < h.count; i++) {
      centers[2 * i] = world.cx[i];
      centers[2 * i + 1] = world.cy[i];
      terrain[4 * i] = h.base[i]; terrain[4 * i + 1] = h.relief[i]; terrain[4 * i + 2] = h.forest[i]; terrain[4 * i + 3] = h.lcBuilt[i];
      extra[2 * i] = h.elev[i];
      extra[2 * i + 1] = ((h.row[i] * 7919 + h.col[i] * 104729) % 1000) / 1000;
    }
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const buf = (data: Float32Array, loc: number, size: number, divisor: number) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(loc, divisor);
    };
    buf(new Float32Array(corners), 0, 2, 0);
    buf(centers, 1, 2, 1);
    buf(terrain, 2, 4, 1);
    buf(extra, 3, 2, 1);
    const cover = new Float32Array(h.count * 2);
    for (let i = 0; i < h.count; i++) { cover[2 * i] = h.lcTree[i]; cover[2 * i + 1] = h.lcCrop[i]; }
    buf(cover, 5, 2, 1);
    const muniA = new Float32Array(h.count);
    for (let i = 0; i < h.count; i++) muniA[i] = h.muni[i];
    buf(muniA, 6, 1, 1);
    this.lensBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lensBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(h.count * 4), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
  }

  /** Upload lens colours (rgba per hex) or turn the lens off with null. */
  setLens(colors: Float32Array | null): void {
    this.lensOn = colors !== null;
    this.lensColors = colors;
    if (!colors || this.lost) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lensBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, colors);
  }

  /** Strategic View: flat parchment map with pastel municipalities, regardless of zoom. */
  setStrategic(on: boolean): void { this.strategic = on; }

  draw(cam: Camera, dpr: number): void {
    const gl = this.gl;
    if (this.lost) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);   // transparent: the page background (vignette) shows outside the country
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    const hexPx = this.world.hex.hexWidth * cam.zoom * dpr;
    gl.uniform2f(this.u.uCam, cam.x, cam.y);
    gl.uniform1f(this.u.uZoom, cam.zoom);
    gl.uniform2f(this.u.uView, cam.width, cam.height);
    gl.uniform1f(this.u.uSize, this.world.size);
    gl.uniform1f(this.u.uDetail, Math.min(1, Math.max(0, (hexPx - 22) / 28)));
    gl.uniform1f(this.u.uHexPx, hexPx);
    gl.uniform1f(this.u.uStrat, this.strategic ? 1 : 0);
    gl.uniform1f(this.u.uLensOn, this.lensOn ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, this.count);
    gl.bindVertexArray(null);
  }
}
