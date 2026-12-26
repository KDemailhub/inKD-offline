/**
 * The surroundings of a planet, seen from inside it.
 *
 * The landscape and its clouds were painted beforehand (scripts/skies) with real
 * light, distance and relief, which would take a laptop seconds for one picture.
 * Here they are only looked at: the camera turns inside a finished panorama, and
 * what moves by itself is laid over it: clouds that drift, rain, snow, dust, the
 * glitter of the sea, and the cloud you pass through on the way in.
 */
import type * as THREE from 'three';
import type { Atmosphere, Sky } from '@/lib/space/atmospheres';
import { SKY_TONES } from '@/lib/space/skyTones';

const VERT = '#version 300 es\nin vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 outc;
uniform sampler2D back, mask, cloud; uniform mat3 view; uniform vec2 lens; uniform float time, amount, ready, soft, entering, dim, clouded, wind, water, rain, snow, motes, stars, alive;
uniform vec3 high, horizon, low, mote;
const float PI = 3.14159265;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s / 0.9375; }
vec3 look(sampler2D t, vec2 at) {
  if (soft < 0.02) return textureLod(t, at, 0.0).rgb;
  // Out of focus: a small ring of samples, so the blur is round and not square.
  float l = soft * 2.0; vec2 r = soft * vec2(0.0016, 0.0032); vec3 c = textureLod(t, at, l).rgb * 2.0;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.3; c += textureLod(t, at + vec2(cos(a), sin(a)) * r, l).rgb; } return c / 8.0;
}
void main() {
  vec3 d = normalize(view * vec3(v * lens, -1.0)); float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
  vec2 at = vec2(az / (2.0 * PI) + 0.5, el / PI + 0.5);
  vec3 plain = d.y > 0.0 ? mix(horizon, high, pow(d.y, 0.6)) : mix(horizon, low, clamp(-d.y * 5.0, 0.0, 1.0)); vec3 col = plain;
  if (ready > 0.001) {
    vec2 q = at;
    if (water > 0.5 && el < 0.0) { float near = clamp(-el * 3.0, 0.0, 1.0); vec2 s = d.xz / (0.04 - d.y); q += vec2(noise(s * 1.7 + time * 0.55) - 0.5, (noise(s * vec2(1.1, 2.6) - time * 0.42) - 0.5) * 1.4) * 0.0034 * (0.25 + near); }
    vec3 c = look(back, q);
    // Only points of light twinkle, not a bright sky.
    if (stars > 0.3 && el > 0.0) { float b = max(c.r, max(c.g, c.b)); vec3 near = textureLod(back, q, 3.5).rgb; c *= 1.0 + stars * smoothstep(0.12, 0.45, b - max(near.r, max(near.g, near.b))) * 0.7 * (noise(at * vec2(1700.0, 850.0) + time * 1.3) - 0.5); }
    if (clouded > 0.5 && el > 0.0) {
      // The cloud is carried along, fades out and starts again, twice in turn: it drifts for ever without going anywhere.
      float up = el / (PI * 0.5), k = time * 0.021 * wind, a = fract(k), b = fract(k + 0.5); vec2 go = vec2(0.020, 0.004) * smoothstep(0.0, 0.25, up); vec2 A = vec2(at.x, up) + (a - 0.5) * go, B = vec2(at.x, up) + (b - 0.5) * go; float w = abs(2.0 * a - 1.0);
      float thick = mix(textureLod(mask, vec2(A.x, 0.5 + 0.499 * clamp(A.y, 0.002, 0.999)), soft * 1.4).r, textureLod(mask, vec2(B.x, 0.5 + 0.499 * clamp(B.y, 0.002, 0.999)), soft * 1.4).r, w);
      vec3 lit = mix(textureLod(cloud, vec2(A.x, clamp(A.y, 0.002, 0.999)), soft * 1.4).rgb, textureLod(cloud, vec2(B.x, clamp(B.y, 0.002, 0.999)), soft * 1.4).rgb, w);
      float open = textureLod(mask, vec2(at.x, 0.499 * clamp(up, 0.002, 0.999)), soft).r; if (alive > 0.0) { thick *= 0.78 + 0.44 * noise(vec2(az * 9.0, time * 0.22)); }
      c = mix(c, lit, thick * open);
    }
    col = mix(plain, c, ready);
  }
  if (rain > 0.001) {
    for (int i = 0; i < 4; i++) { float k = float(i); vec2 q = vec2(az * (46.0 - k * 9.0) + el * 3.0, el * (1.9 - k * 0.32) + time * (2.5 + k * 0.4)); vec2 cell = floor(q), f = fract(q); float r = hash(cell + k * 17.0); float x = abs(f.x - 0.2 - r * 0.6); float width = 0.035 + k * 0.018; float drop = smoothstep(width, 0.0, x) * smoothstep(0.0, 0.5, f.y) * smoothstep(1.0, 0.7, f.y) * step(0.52, hash(cell * 1.7 + k)); col += (horizon * 0.6 + 0.25) * drop * rain * (0.075 + 0.02 * k); }
    float mist = fbm(vec2(az * 5.0 - time * 0.05, el * 9.0 + time * 0.015)); col = mix(col, horizon, rain * 0.30 * exp(-abs(el) * 6.0) * smoothstep(0.3, 0.75, mist));
  }
  float falls = max(snow, motes);
  if (falls > 0.001) for (int i = 0; i < 5; i++) {
    // Near ones are large, faint and blurred, as through a lens; far ones are fine and sharp.
    float k = float(i), size = 44.0 / (1.0 + k * 1.15); vec2 q = vec2(az, el) * size; q += snow >= motes ? vec2(sin(time * 0.23 + k * 2.1 + q.y * 0.35) * 0.35 + time * 0.10, time * (0.42 + 0.05 * k)) : vec2(-time * (0.05 + 0.012 * k), sin(time * 0.13 + k * 2.0) * 0.25 + time * 0.02);
    vec2 cell = floor(q), f = fract(q) - 0.5; vec2 off = (vec2(hash(cell + k), hash(cell + 5.0 + k)) - 0.5) * 0.7; float r = (0.035 + 0.05 * hash(cell + 9.0)) * (1.0 + k * 0.45); float blur = 0.25 + k * 0.17; float flake = smoothstep(r, r * (1.0 - blur), length(f - off)) * step(snow >= motes ? 0.35 : 0.72, hash(cell + 3.0)); if (snow < motes) flake *= 0.35 + 0.65 * noise(cell + time * 0.5);
    col = mix(col, mote, flake * falls * (0.62 / (1.0 + k * 0.75)));
  }
  if (entering > 0.002) {
    // Down through the cloud: it streams past from the middle of the view outwards.
    vec2 s = v * vec2(lens.x / lens.y, 1.0); float r = length(s) + 0.05; vec2 dir = s / r; float run = log(r) * 1.5 - time * 0.9; float vapour = fbm(dir * 1.8 + run * 0.8) * 0.6 + fbm(dir * 3.6 + run * 1.9 + 11.0) * 0.4; vec3 mist = mix(horizon, vec3(max(horizon.r, max(horizon.g, horizon.b))), 0.35);
    col = mix(col, mist * (0.72 + 0.5 * vapour), clamp(entering * (0.35 + 1.1 * smoothstep(0.25, 0.75, vapour)), 0.0, 1.0));
  }
  float edge = dot(v, v); col *= 1.0 - dim * (0.22 + 0.10 * edge); col *= 1.0 - 0.06 * edge;
  col += (hash(v * 311.7 + fract(time)) - 0.5) / 200.0;
  outc = vec4(clamp(col, 0.0, 1.0) * amount, amount);
}`;
const UNIFORMS = ['back', 'mask', 'cloud', 'view', 'lens', 'time', 'amount', 'ready', 'soft', 'entering', 'dim', 'clouded', 'wind', 'water', 'rain', 'snow', 'motes', 'stars', 'alive', 'high', 'horizon', 'low', 'mote'] as const;

/** Fine enough for a background; what stands in front is always sharper. */
const HEIGHT = 720;
const STRIP = 256;
/** Panoramas kept on the graphics chip: where you are, where you came from and where you go. */
const KEPT = 3;
const CLOUDY = new Set(['sunny', 'cloudy', 'rain', 'snow', 'sunset', 'grass', 'autumn', 'ocean', 'aurora', 'ice', 'venus']);
const url = (name: string) => `${import.meta.env.BASE_URL}skies/${name}.webp`;

interface Painted { back: WebGLTexture; mask: WebGLTexture; cloud: WebGLTexture | null; since: number; used: number }
interface Glance { look: Atmosphere; amount: number; soft: number; entering: number; dim: number }

export class Ambience {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext | null;
  private at = new Map<string, WebGLUniformLocation | null>();
  private now: Glance | null = null;
  /** The place left behind, while one sky melts into the next. */
  private old: { look: Atmosphere; left: number } | null = null;
  private view = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  private lens: [number, number] = [0.7, 0.414];
  private clock = 0;
  private last = 0;
  private timer = 0;
  private painted = 0;
  private skies = new Map<string, Painted | 'coming' | 'missing'>();
  private dead = false;
  /** A panorama arrived. */
  onReady: (() => void) | null = null;
  /** Clouds stand still for people who asked for less movement. */
  still = false;

  constructor() {
    this.canvas.dataset.webglCapture = '1';
    this.canvas.dataset.spaceAir = '0';
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' });
    this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    this.build();
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.canvas.addEventListener('webglcontextrestored', () => { this.skies.clear(); this.build(); this.paint(); });
  }

  private build() {
    const gl = this.gl;
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('[space] the sky could not be drawn', gl.getShaderInfoLog(s));
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    this.at.clear();
    for (const k of UNIFORMS) this.at.set(k, gl.getUniformLocation(program, k));
    gl.uniform1i(this.at.get('back')!, 0); gl.uniform1i(this.at.get('mask')!, 1); gl.uniform1i(this.at.get('cloud')!, 2);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Have a panorama at hand before it is needed. */
  prepare(id: string) {
    const known = this.skies.get(id);
    if (known) { if (typeof known === 'object') known.used = performance.now(); return; }
    const gl = this.gl;
    if (!gl || typeof createImageBitmap === 'undefined') return;
    this.skies.set(id, 'coming');
    const get = async (name: string) => {
      const r = await fetch(url(name));
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      // Read and unpacked beside the page, never in the way of it.
      return createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    };
    const breathe = () => new Promise<void>((f) => { setTimeout(f, 30); });
    void (async () => {
      const [back, mask, cloud] = await Promise.all([get(id), get(`${id}-mask`), CLOUDY.has(id) ? get(`${id}-cloud`) : null]);
      const one = await this.upload(back); await breathe();
      const two = await this.upload(mask); await breathe();
      const three = cloud ? await this.upload(cloud) : null;
      if (this.dead || !one || !two) return;
      this.skies.set(id, { back: one, mask: two, cloud: three, since: performance.now(), used: performance.now() });
      this.forget();
      if (this.now) this.paint();
      this.onReady?.();
    })().catch((err) => { console.error('[space] a sky is missing', err); this.skies.set(id, 'missing'); });
  }

  /** In strips, a few for every picture on the screen: a whole panorama at once would stop a flight. */
  private async upload(img: ImageBitmap): Promise<WebGLTexture | null> {
    const gl = this.gl;
    if (!gl || this.dead || gl.isContextLost()) { img.close(); return null; }
    const t = gl.createTexture();
    const { width, height } = img;
    const take = () => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); };
    take();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height);
    for (let y = 0; y < height; y += STRIP) {
      if (y) await new Promise<void>((f) => { setTimeout(f, 12); });
      if (this.dead || gl.isContextLost()) { img.close(); return null; }
      take();
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, Math.min(STRIP, height - y), gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    img.close();
    return t;
  }

  private forget() {
    const here = [...this.skies].filter((x): x is [string, Painted] => typeof x[1] === 'object').sort((a, b) => b[1].used - a[1].used);
    for (const [id, s] of here.slice(KEPT)) {
      if (id === this.now?.look.id || id === this.old?.look.id) continue;
      for (const t of [s.back, s.mask, s.cloud]) if (t) this.gl!.deleteTexture(t);
      this.skies.delete(id);
    }
  }

  /**
   * What to paint, how strongly, and which way the camera looks inside the planet.
   * `soft`: out of focus; `entering`: how thick the cloud on the way in is; `dim`: a page in front needs quiet.
   */
  set(look: Atmosphere | null, amount: number, quat: { x: number; y: number; z: number; w: number }, tan: number, aspect: number, more: { soft?: number; entering?: number; dim?: number } = {}) {
    const on = !!look && amount > 0.004;
    this.canvas.style.display = on ? 'block' : 'none';
    this.canvas.dataset.spaceAir = on ? amount.toFixed(2) : '0';
    if (!on) { this.now = null; this.old = null; this.stop(); return; }
    this.prepare(look.id);
    if (this.now && this.now.look.id !== look.id && this.now.amount > 0.03) this.old = { look: this.now.look, left: 1 };
    this.now = { look, amount, soft: more.soft ?? 0, entering: more.entering ?? 0, dim: more.dim ?? 0 };
    this.turn(quat, tan, aspect);
    this.paint();
    if (!this.timer) this.timer = window.setInterval(this.tick, 40);
  }

  private turn({ x, y, z, w }: { x: number; y: number; z: number; w: number }, tan: number, aspect: number) {
    this.view.set([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]);
    this.lens = [tan * aspect, tan];
    const height = Math.min(HEIGHT, Math.max(90, Math.round((this.canvas.clientHeight || HEIGHT) * Math.min(1, window.devicePixelRatio || 1))));
    const width = Math.round(Math.min(1700, Math.max(80, height * aspect)));
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
  }

  private tick = () => {
    if (document.hidden || performance.now() - this.painted < 28) return;
    if (this.still && !this.old) return;
    this.paint();
  };
  private stop() { clearInterval(this.timer); this.timer = 0; }

  private paint() {
    const gl = this.gl;
    if (!gl || !this.now || gl.isContextLost()) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t; this.painted = t;
    if (!this.still) this.clock += dt;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.old) {
      this.old.left -= this.still ? 1 : dt * 1.6;
      if (this.old.left <= 0) this.old = null;
      else { this.layer(this.old.look, this.now.amount, this.now); this.layer(this.now.look, this.now.amount * (1 - this.old.left), this.now); return; }
    }
    this.layer(this.now.look, this.now.amount, this.now);
  }

  private layer(look: Atmosphere, amount: number, g: Omit<Glance, 'look' | 'amount'>) {
    const gl = this.gl!;
    const s: Sky = look.sky;
    const u = (k: (typeof UNIFORMS)[number]) => this.at.get(k)!;
    const pic = this.skies.get(look.id);
    const here = typeof pic === 'object' ? pic : null;
    if (here) {
      here.used = performance.now();
      ([here.back, here.mask, here.cloud ?? here.mask] as const).forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
    }
    const tone = SKY_TONES[look.id];
    gl.uniformMatrix3fv(u('view'), false, this.view);
    gl.uniform2f(u('lens'), ...this.lens);
    gl.uniform1f(u('time'), 40 + this.clock);
    gl.uniform1f(u('amount'), amount);
    gl.uniform1f(u('ready'), here ? (this.still ? 1 : Math.min(1, (performance.now() - here.since) / 350)) : 0);
    gl.uniform1f(u('soft'), g.soft); gl.uniform1f(u('entering'), g.entering); gl.uniform1f(u('dim'), g.dim);
    gl.uniform1f(u('clouded'), here?.cloud ? 1 : 0); gl.uniform1f(u('alive'), s.aurora);
    for (const k of ['wind', 'water', 'rain', 'snow', 'motes', 'stars'] as const) gl.uniform1f(u(k), s[k]);
    gl.uniform3f(u('high'), ...(tone?.high ?? s.sky)); gl.uniform3f(u('horizon'), ...(tone?.horizon ?? s.horizon)); gl.uniform3f(u('low'), ...(tone?.low ?? s.ground));
    gl.uniform3f(u('mote'), ...s.mote);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A still of one sky, for the journey towards it. */
  picture(look: Atmosphere, quat: THREE.Quaternion, tan: number, aspect: number): HTMLCanvasElement {
    const keep = { now: this.now, old: this.old, view: this.view.slice(), lens: this.lens, w: this.canvas.width, h: this.canvas.height };
    this.prepare(look.id);
    this.now = { look, amount: 1, soft: 0, entering: 0, dim: 0 }; this.old = null;
    this.turn(quat, tan, aspect);
    this.paint();
    const out = document.createElement('canvas');
    out.width = this.canvas.width; out.height = this.canvas.height;
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    this.now = keep.now; this.old = keep.old; this.view = keep.view; this.lens = keep.lens;
    if (this.now) this.paint();
    return out;
  }

  dispose() { this.dead = true; this.stop(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); }
}

/** A small photograph of an atmosphere, for choosing one. */
export const stillOf = (id: string) => url(`${id}-still`);
