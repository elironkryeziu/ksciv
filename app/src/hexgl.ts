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
uniform vec2 uCam; uniform float uZoom; uniform vec2 uView; uniform float uSize;
out vec2 vLocal; flat out vec4 vTerrain; flat out vec2 vExtra; out vec2 vWorld; flat out vec4 vLens;
void main() {
  vec2 w = aCenter + aLocal * uSize;
  vec2 s = (w - uCam) * uZoom;              // CSS px from centre, y up
  gl_Position = vec4(s / (uView * 0.5), 0.0, 1.0);
  vLocal = aLocal; vTerrain = aTerrain; vExtra = aExtra; vWorld = w; vLens = aLens;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vLocal; flat in vec4 vTerrain; flat in vec2 vExtra; in vec2 vWorld; flat in vec4 vLens;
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
// distance-like measure to the hex edge: 0.866 on the edge for a pointy-top unit hex
float hexD(vec2 p) { p = abs(p); return max(p.x, 0.5 * p.x + 0.8660254 * p.y); }

vec3 baseColor(float b) {
  if (b < 0.5) return vec3(0.42, 0.57, 0.23);      // grassland
  if (b < 1.5) return vec3(0.74, 0.67, 0.37);      // plains (cropland)
  if (b < 2.5) return vec3(0.36, 0.49, 0.36);      // marsh
  if (b < 3.5) return vec3(0.60, 0.57, 0.52);      // rocky
  return vec3(0.18, 0.44, 0.70);                   // lake
}

void main() {
  float base = vTerrain.x, relief = vTerrain.y, forest = vTerrain.z, built = vTerrain.w;
  float elev = vExtra.x, seed = vExtra.y;
  vec2 p = vLocal;
  vec3 col = baseColor(base);
  // ground texture
  float n = vnoise(vWorld / 180.0) * 0.6 + vnoise(vWorld / 60.0) * 0.4;
  col *= 0.9 + 0.2 * n;

  if (base > 3.5) { // lake: waves
    float wv = sin((p.y * 9.0 + sin(p.x * 6.0 + seed * 6.0) * 0.8)) ;
    col += uDetail * smoothstep(0.85, 1.0, wv) * 0.12;
  }
  if (base > 1.5 && base < 2.5) { // marsh: reed dashes
    vec2 g = fract(p * vec2(4.0, 6.0) + seed) - 0.5;
    col = mix(col, vec3(0.22, 0.36, 0.25), uDetail * step(abs(g.y), 0.04) * step(abs(g.x), 0.25));
  }

  // low zoom: tint only (forest first, so mountain rock and snow stay visible on top)
  if (forest > 0.5) col = mix(col, vec3(0.17, 0.36, 0.17), 0.55 * (1.0 - uDetail));
  if (relief > 1.5) col = mix(col, vec3(0.53, 0.48, 0.42) + (elev > 1900.0 ? 0.28 : 0.0), 0.7 * (1.0 - uDetail));
  else if (relief > 0.5) col *= 1.0 - 0.10 * (1.0 - uDetail);

  if (base > 0.5 && base < 1.5) { // plains: field parcels in slightly different tones, with furrows
    vec2 q = vWorld / vec2(480.0, 340.0);
    vec2 cell = floor(q + vec2(0.0, floor(q.x) * 0.37));
    float h = hash(cell);
    vec3 field = col * (0.92 + 0.14 * h);
    if (h > 0.78) field = mix(field, vec3(0.55, 0.62, 0.30), 0.6);   // some green fields
    float fur = sin(dot(vWorld, h > 0.5 ? vec2(0.11, 0.0) : vec2(0.0, 0.11)));
    field *= 0.975 + 0.025 * fur;
    vec2 f = fract(q + vec2(0.0, floor(q.x) * 0.37));
    float hedge = 1.0 - step(0.03, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    field = mix(field, vec3(0.45, 0.42, 0.25), hedge * 0.3);
    col = mix(col, field, uDetail);
  }

  if (uDetail > 0.01) {
    vec2 light = normalize(vec2(-0.6, 0.8));
    if (relief > 0.5 && relief < 1.5) { // hills: three soft mounds lit from the north-west
      float sh = 0.0;
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        vec2 m = vec2(-0.42 + 0.42 * fi + (hash(vec2(seed, fi)) - 0.5) * 0.2, -0.15 + 0.25 * mod(fi, 2.0));
        vec2 d = (p - m) / vec2(0.36, 0.22);
        float h = exp(-dot(d, d));
        sh += dot(-2.0 * d * h / vec2(0.36, 0.22), light) * 0.07;
      }
      col *= 1.0 + uDetail * clamp(sh, -0.35, 0.35);
    }
    if (relief > 1.5) { // mountains: two or three peaks with light/dark faces and snow
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float mx = -0.38 + 0.38 * fi + (hash(vec2(seed, fi + 7.0)) - 0.5) * 0.15;
        float my = -0.45 + 0.12 * mod(fi + 1.0, 2.0);
        float ht = 0.65 + 0.35 * hash(vec2(seed, fi + 3.0)) - 0.2 * abs(fi - 1.0);
        float bw = 0.36;
        float t = (p.y - my) / ht;
        float half_ = bw * (1.0 - t);
        if (t >= 0.0 && t <= 1.0 && abs(p.x - mx) <= half_) {
          vec3 rock = p.x < mx ? vec3(0.62, 0.57, 0.50) : vec3(0.40, 0.36, 0.32);
          float snowLine = elev > 2000.0 ? 0.45 : (elev > 1600.0 ? 0.65 : 1.1);
          if (t > snowLine) rock = p.x < mx ? vec3(0.96, 0.97, 1.0) : vec3(0.78, 0.82, 0.90);
          col = mix(col, rock, uDetail);
        }
      }
    }
    if (forest > 0.5) { // trees: jittered round canopies with a highlight
      vec2 q = p * 3.2 + seed * 3.0;
      vec2 cell = floor(q), f = fract(q) - 0.5;
      vec2 j = vec2(hash(cell + seed), hash(cell.yx + seed)) - 0.5;
      vec2 d = f - j * 0.4;
      float r = length(d);
      float inside = 1.0 - smoothstep(0.24, 0.28, r);
      vec3 leaf = mix(vec3(0.12, 0.30, 0.12), vec3(0.24, 0.46, 0.20), clamp(0.5 - dot(d, vec2(0.7, -0.7)) * 2.0, 0.0, 1.0));
      if (relief < 1.5 || p.y < -0.45) col = mix(col, leaf, uDetail * inside * 0.95);
    }
    if (built > 0.08) { // built-up land: small rooftops, denser where more is built
      vec2 q = p * 6.0 + seed * 11.0;
      vec2 cell = floor(q), f = fract(q);
      float on = step(hash(cell * 1.3 + seed), built * 1.4);
      float roof = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.75);
      col = mix(col, mix(vec3(0.78, 0.42, 0.30), vec3(0.85, 0.82, 0.76), hash(cell)), uDetail * on * roof * 0.9);
    }
  }

  if (uLensOn > 0.5) {
    float grey = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 muted = mix(vec3(grey), col, 0.25) * 0.8;
    float flag = vLens.a;
    float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0));
    if (flag < 0.5) col = muted * 0.75;                                   // nothing here
    else if (flag < 1.5) col = mix(muted, vLens.rgb, 0.85);               // value
    else if (flag < 2.5) col = mix(vec3(0.16), vec3(0.42), stripe);       // missing: hatched
    else col = mix(mix(muted, vLens.rgb, 0.85), vec3(0.15), stripe * 0.35); // low coverage: light hatch
  }

  // edge: thin dark outline once hexes are large enough to see it
  float d = hexD(p);
  float px = 2.0 / max(uHexPx, 1.0);
  float edge = smoothstep(0.866 - px * 1.2, 0.866, d);
  col *= 1.0 - edge * 0.35 * smoothstep(6.0, 18.0, uHexPx);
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
  private prog: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private count: number;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private lensBuf!: WebGLBuffer;
  private lensOn = false;

  private canvas: HTMLCanvasElement;
  private world: World;

  constructor(canvas: HTMLCanvasElement, world: World) {
    this.canvas = canvas;
    this.world = world;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link error");
    this.prog = prog;
    for (const n of ["uCam", "uZoom", "uView", "uSize", "uDetail", "uHexPx", "uLensOn"]) this.u[n] = gl.getUniformLocation(prog, n);

    const h = world.hex;
    this.count = h.count;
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
      terrain.set([h.base[i], h.relief[i], h.forest[i], h.lcBuilt[i]], 4 * i);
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
    if (!colors) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lensBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, colors);
  }

  draw(cam: Camera, dpr: number): void {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.09, 0.13, 0.17, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    const hexPx = this.world.hex.hexWidth * cam.zoom * dpr;
    gl.uniform2f(this.u.uCam, cam.x, cam.y);
    gl.uniform1f(this.u.uZoom, cam.zoom);
    gl.uniform2f(this.u.uView, cam.width, cam.height);
    gl.uniform1f(this.u.uSize, this.world.size);
    gl.uniform1f(this.u.uDetail, Math.min(1, Math.max(0, (hexPx - 22) / 28)));
    gl.uniform1f(this.u.uHexPx, hexPx);
    gl.uniform1f(this.u.uLensOn, this.lensOn ? 1 : 0);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, this.count);
    gl.bindVertexArray(null);
  }
}
