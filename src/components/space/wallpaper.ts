/**
 * Hangs a wallpaper behind the space: a picture as a surface with folds, light
 * and distance. Like the skies it has a canvas of its own, but at the sharpness
 * of the screen, because a wallpaper is looked at. Nothing in front is drawn
 * again for its movement.
 */
import * as THREE from 'three';
import { clothOf, layOf, type Cloth, type Tone, type Wall } from '@/lib/space/walls';

const VERT = '#version 300 es\nin vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `#version 300 es
precision highp float;
in vec2 v; out vec4 paint;
uniform sampler2D pic0, pic1; uniform vec4 lay0, lay1; uniform vec3 mean0, mean1; uniform vec4 look0, look1;
uniform mat3 view; uniform vec2 lens; uniform vec3 off; uniform vec4 pan; uniform float time, amount, soft, melt, grain;

// The cloth: whole numbers along x, so it closes round the full circle.
float height(vec2 p, float kind) {
  float t = time;
  // Silk falls in long folds: round backs, narrow valleys, and a few finer ones between.
  if (kind < 1.5) {
    float bow = 1.5 * sin(2.0 * p.x - 2.7 * p.y + t * 0.07);
    float a = 6.0 * p.x + 5.0 * p.y + bow + t * 0.05;
    float b = 10.0 * p.x + 3.4 * p.y + 2.1 * sin(3.0 * p.x - 1.9 * p.y - t * 0.06) + bow * 0.7 - t * 0.05;
    float c = 23.0 * p.x + 13.0 * p.y + 2.6 * sin(4.0 * p.x - 2.0 * p.y + t * 0.05) + bow * 2.0;
    float fa = sin(a), fb = sin(b * 0.5);
    return 0.24 * fa - 0.34 * sqrt(fb * fb + 0.012) + 0.016 * sin(c) * smoothstep(-0.4, 0.9, fa);
  }
  return 0.40 * sin(5.0 * p.y + 0.8 * sin(2.0 * p.x + t * 0.08) + t * 0.13) + 0.17 * sin(11.0 * p.y - 2.0 * p.x + 0.7 * sin(3.0 * p.x - t * 0.09) + t * 0.10);
}
vec3 hung(sampler2D pic, vec4 lay, vec3 mean, vec4 look, vec3 d) {
  float kind = look.x, depth = look.y;
  vec2 p, uv; float rise = 0.0;
  float aspect = lens.x / lens.y;
  vec2 q = v * vec2(aspect, 1.0);
  if (lay.x > 0.5) {
    // Round the view. Heights follow a chart that never stretches a shape.
    float flat_ = max(length(d.xz), 1e-4);
    p = vec2(atan(d.x, -d.z), asinh(d.y / flat_));
    rise = smoothstep(1.5, 2.6, abs(p.y));
  } else {
    float c = cos(pan.z), s = sin(pan.z);
    q = mat2(c, -s, s, c) * q;
    // The middle lies further away than the rim, like the inside of a bowl.
    q *= 1.0 + 0.085 * depth * (1.0 - dot(q, q) / (aspect * aspect + 1.0) * 2.0);
    p = q * 0.62 + pan.xy * 0.5;
  }
  vec2 slope = vec2(0.0); float h = 0.0;
  if (kind > 0.5 && depth > 0.001) {
    const float e = 0.012;
    h = height(p, kind);
    slope = vec2(height(p + vec2(e, 0.0), kind) - h, height(p + vec2(0.0, e), kind) - h) / e;
  }
  vec2 bend = -slope * 0.0085 * depth;
  if (lay.x > 0.5) uv = vec2((p.x + bend.x) / 6.2831853 * lay.x + 0.5, 0.5 + (p.y + bend.y) / 6.2831853 * lay.x * lay.y);
  else {
    vec2 fit = lay.y > aspect ? vec2(1.0 / lay.y, 1.0) * 0.5 : vec2(1.0 / aspect, lay.y / aspect) * 0.5;
    fit *= pan.w;
    vec2 room = 0.5 - fit * vec2(aspect, 1.0);
    uv = 0.5 + (q + bend * 2.4) * fit + pan.xy * room;
  }
  // Light parts of a picture stand a little in front of dark ones.
  float near_ = dot(textureLod(pic, uv, lay.z).rgb, vec3(0.30, 0.59, 0.11)) - 0.5;
  uv += near_ * depth * (vec2(sin(time * 0.13), cos(time * 0.11)) * 0.0045 + off.xy * 0.012);
  vec3 col = texture(pic, uv, soft * depth).rgb;
  col = mix(col, mean, rise);
  // Light falls from the upper left and glides over the folds.
  vec3 n = normalize(vec3(-slope * 0.30 * depth, 1.0));
  float lit = dot(n, normalize(vec3(-0.45, 0.62, 0.92))) / 0.7686;
  // Shade is deeper colour, not grey, and never swallows the picture.
  float k = mix(1.0, clamp(lit, 0.42, 1.42), 0.9 * (1.0 - rise));
  col = k < 1.0 ? mix(col * col * (1.0 + 0.6 * (1.0 - col)), col, clamp(0.12 + 0.88 * k, 0.0, 1.0)) * mix(0.82, 1.0, k) : 1.0 - (1.0 - col) * (1.0 - (k - 1.0) * 0.62);
  float sheen = pow(max(0.0, dot(n, normalize(vec3(-0.24, 0.34, 1.0)))), 26.0) - 0.075;
  col += (mean * 0.5 + 0.5) * max(0.0, sheen) * 0.09 * depth * step(0.5, kind) * smoothstep(0.02, 0.4, length(slope));
  // The far middle keeps the light; the rim falls back into the picture's own colour, never into grey.
  float rim = smoothstep(0.55, 1.45, length(v * vec2(1.0, 0.92)));
  col = mix(col, col * (mean * 0.55 + 0.25), rim * 0.55 * depth);
  return col * (1.0 - look.z);
}
void main() {
  vec3 d = normalize(normalize(view * vec3(v * lens, -1.0)) + off * vec3(0.55));
  vec3 a = hung(pic0, lay0, mean0, look0, d);
  if (melt > 0.001) a = mix(a, hung(pic1, lay1, mean1, look1, d), melt);
  a += (fract(sin(dot(gl_FragCoord.xy + grain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
  paint = vec4(clamp(a, 0.0, 1.0) * amount, amount);
}`;

const KIND = { smooth: 0, silk: 1, waves: 2 } as const;
const W = 1920;

/** Paint a ready-made cloth. */
export function paintCloth(c: Cloth, w = 1600, h = 900): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const g = el.getContext('2d')!;
  const base = g.createLinearGradient(0, 0, w, h * 0.9);
  c.colours.forEach((col, i) => base.addColorStop(i / 2, col));
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  [[0.28, 0.24, 0.62, c.pools[0], 0.62], [0.82, 0.78, 0.58, c.pools[1], 0.55], [0.72, 0.1, 0.36, c.pools[0], 0.22]].forEach(([x, y, r, col, a]) => {
    const pool = g.createRadialGradient(+x * w, +y * h, 0, +x * w, +y * h, +r * w);
    const n = Number.parseInt((col as string).slice(1), 16);
    // Many small steps, eased, so the light has no edge.
    for (let i = 0; i <= 8; i++) { const k = i / 8; pool.addColorStop(k, `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${(+a * (1 - k * k * (3 - 2 * k))).toFixed(3)})`); }
    g.fillStyle = pool; g.fillRect(0, 0, w, h);
  });
  if (c.weave && w > 400) {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const across of [true, false]) for (let i = 0; i < (across ? w : h); i += 2) {
      g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${0.024 * c.weave * rnd()})` : `rgba(0,0,0,${0.026 * c.weave * rnd()})`;
      if (across) g.fillRect(i, 0, 1 + rnd(), h); else g.fillRect(0, i, w, 1 + rnd());
    }
  }
  return el;
}

interface Hung { key: string; tex: WebGLTexture | null; lay: [number, number, number, number]; mean: [number, number, number]; tone: Tone; ready: boolean }
const SRGB = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

export class Wallpaper {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext | null;
  private at = new Map<string, WebGLUniformLocation | null>();
  private pictures = new Map<string, Hung>();
  private now: { hung: Hung; wall: Wall } | null = null;
  private next: { hung: Hung; wall: Wall } | null = null;
  private melt = 0;
  private amount = 0;
  private view = new Float32Array(9);
  private lens: [number, number] = [0.7, 0.414];
  private off = new THREE.Vector3();
  private pan: [number, number, number, number] = [0, 0, 0, 0.84];
  private soft = 0;
  private clock = 0;
  private last = 0;
  private painted = 0;
  private timer = 0;
  still = false;
  /** A picture arrived or was changed: draw the view again. */
  onReady: () => void = () => {};

  constructor() {
    this.canvas.dataset.webglCapture = '1';
    this.canvas.dataset.spaceWall = '0';
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' });
    this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    this.build();
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.canvas.addEventListener('webglcontextrestored', () => { this.build(); this.pictures.clear(); this.now = this.next = null; this.onReady(); });
  }

  private build() {
    const gl = this.gl;
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('[space] the wallpaper could not be drawn', gl.getShaderInfoLog(s));
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    this.at.clear();
    for (const k of ['pic0', 'pic1', 'lay0', 'lay1', 'mean0', 'mean1', 'look0', 'look1', 'view', 'lens', 'off', 'pan', 'time', 'amount', 'soft', 'melt', 'grain']) this.at.set(k, gl.getUniformLocation(program, k));
    gl.uniform1i(this.at.get('pic0')!, 0);
    gl.uniform1i(this.at.get('pic1')!, 1);
  }

  /** Put a picture on the graphics card, with its smaller copies, and look at its colours. */
  private load(key: string, src: string, url: string | null | undefined): Hung | null {
    const known = this.pictures.get(key);
    if (known) return known;
    const gl = this.gl;
    const cloth = clothOf(src);
    if (!gl || (!cloth && !url)) return null;
    const hung: Hung = { key, tex: null, lay: [0, 1, 5, 0], mean: [0, 0, 0], tone: { mean: [0, 0, 0], low: 0, high: 0 }, ready: false };
    this.pictures.set(key, hung);
    // Trying out many pictures must not fill the graphics card.
    for (const [k, p] of this.pictures) {
      if (this.pictures.size <= 6) break;
      if (p.ready && p !== this.now?.hung && p !== this.next?.hung) { gl.deleteTexture(p.tex); this.pictures.delete(k); }
    }
    const take = (img: CanvasImageSource, w: number, h: number) => {
      if (gl.isContextLost()) return;
      const small = document.createElement('canvas');
      small.width = 48; small.height = 27;
      const g = small.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, 48, 27);
      const px = g.getImageData(0, 0, 48, 27).data;
      const sum = [0, 0, 0];
      const light: number[] = [];
      for (let i = 0; i < px.length; i += 4) { for (let c = 0; c < 3; c++) sum[c] += px[i + c]; light.push(0.2126 * SRGB(px[i]) + 0.7152 * SRGB(px[i + 1]) + 0.0722 * SRGB(px[i + 2])); }
      light.sort((a, b) => a - b);
      const mean = sum.map((s) => s / light.length) as [number, number, number];
      hung.mean = mean.map((m) => m / 255) as [number, number, number];
      hung.tone = { mean, low: light[Math.floor(light.length * 0.12)], high: light[Math.floor(light.length * 0.88)] };
      const k = Math.min(1, 2880 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
      const d = c.getContext('2d')!;
      d.imageSmoothingQuality = 'high';
      d.drawImage(img, 0, 0, c.width, c.height);
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fine = gl.getExtension('EXT_texture_filter_anisotropic');
      if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      hung.tex = tex;
      hung.lay = [layOf(w, h, !!cloth).around, c.width / c.height, Math.max(0, Math.log2(c.width) - 5), 0];
      hung.ready = true;
      this.onReady();
    };
    if (cloth) { const c = paintCloth(cloth); take(c, c.width, c.height); return hung; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => { void (img.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => take(img, img.naturalWidth, img.naturalHeight)); };
    // A fresh link gets another try.
    img.onerror = () => { this.pictures.delete(key); };
    img.src = url!;
    return hung;
  }

  /**
   * What hangs there now, how strongly, and where the camera is: `off` from the
   * middle of the course as a share of its size, `near` 0 at the overview, 1 at a page.
   */
  set(wall: Wall | null, url: string | null | undefined, amount: number, camera: THREE.PerspectiveCamera, off: THREE.Vector3, near: number, soft: number) {
    const hung = wall && amount > 0.004 ? this.load(wall.src, wall.src, url) : null;
    if (hung?.ready && wall) {
      if (!this.now || this.amount < 0.03) { this.now = { hung, wall }; this.next = null; this.melt = 0; }
      else if (this.now.hung === hung) { this.now = { hung, wall }; if (this.next) { this.next = null; this.melt = 0; } }
      else if (this.next?.hung === hung) this.next = { hung, wall };
      else { this.next = { hung, wall }; this.melt = 0; }
    }
    const on = amount > 0.004 && !!wall && !!this.now;
    this.canvas.style.display = on ? 'block' : 'none';
    this.canvas.dataset.spaceWall = on ? amount.toFixed(2) : '0';
    this.amount = on ? amount : 0;
    if (!on) { if (!wall || amount <= 0.004) this.now = this.next = null; this.stop(); return; }
    this.look(camera, off, near);
    this.soft = soft;
    // As sharp as the screen, up to the size where nobody can tell.
    const box = this.canvas.parentElement;
    const [cw, ch] = [box?.clientWidth || 1280, box?.clientHeight || 720];
    const k = Math.min(window.devicePixelRatio || 1, Math.max(1, W / cw), 1.5, Math.max(0.6, W / cw));
    const [w, h] = [Math.round(cw * k), Math.round(ch * k)];
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.paint();
    if (!this.timer) this.timer = window.setInterval(this.tick, 40);
  }

  private look(camera: THREE.PerspectiveCamera, off: THREE.Vector3, near: number) {
    const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion));
    this.view.set(m.elements);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    this.lens = [tan * camera.aspect, tan];
    this.off.copy(off).clampLength(0, 1.2).multiplyScalar(0.42);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.pan = [-Math.sin(e.y) * 0.92, Math.sin(e.x) * 0.92, Math.sin(e.z) * 0.16, 0.9 - near * 0.1];
  }

  /** The tone behind the letters, or null while nothing hangs there. */
  get tone(): Tone | null {
    const t = this.next ?? this.now;
    if (!t || this.amount < 0.5) return null;
    const k = 1 - t.wall.dim;
    const dark = (v: number) => v * k ** 2.2;
    return { mean: t.hung.tone.mean.map((v) => v * k) as Tone['mean'], low: dark(t.hung.tone.low), high: dark(t.hung.tone.high) };
  }

  private tick = () => {
    if (document.hidden || performance.now() - this.painted < 28) return;
    if (!this.next && (this.still || !this.now?.wall.depth)) return;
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
    if (this.next) {
      this.melt = this.still ? 1 : Math.min(1, this.melt + dt / 0.9);
      if (this.melt >= 1) { this.now = this.next; this.next = null; this.melt = 0; }
    }
    this.draw(this.canvas.width, this.canvas.height);
  }

  private draw(w: number, h: number) {
    const gl = this.gl!;
    gl.viewport(0, 0, w, h);
    const put = (n: 0 | 1, x: { hung: Hung; wall: Wall }) => {
      gl.activeTexture(n ? gl.TEXTURE1 : gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, x.hung.tex);
      gl.uniform4f(this.at.get(`lay${n}`)!, ...x.hung.lay);
      gl.uniform3f(this.at.get(`mean${n}`)!, ...x.hung.mean);
      gl.uniform4f(this.at.get(`look${n}`)!, KIND[x.wall.shape], x.wall.depth, x.wall.dim, 0);
    };
    put(0, this.now!);
    put(1, this.next ?? this.now!);
    const k = this.melt;
    gl.uniform1f(this.at.get('melt')!, this.next ? k * k * (3 - 2 * k) : 0);
    gl.uniformMatrix3fv(this.at.get('view')!, false, this.view);
    gl.uniform2f(this.at.get('lens')!, ...this.lens);
    gl.uniform3f(this.at.get('off')!, this.off.x, this.off.y, this.off.z);
    gl.uniform4f(this.at.get('pan')!, ...this.pan);
    gl.uniform1f(this.at.get('time')!, 30 + this.clock);
    gl.uniform1f(this.at.get('amount')!, this.amount);
    gl.uniform1f(this.at.get('soft')!, this.soft);
    gl.uniform1f(this.at.get('grain')!, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A still for the journey towards it. */
  picture(wall: Wall, url: string | null | undefined, camera: THREE.PerspectiveCamera, off: THREE.Vector3, near: number): HTMLCanvasElement | null {
    const hung = this.load(wall.src, wall.src, url);
    if (!hung?.ready || !this.gl) return null;
    const keep = { now: this.now, next: this.next, melt: this.melt, amount: this.amount, view: this.view.slice(), lens: this.lens, off: this.off.clone(), pan: this.pan, soft: this.soft, w: this.canvas.width, h: this.canvas.height };
    this.now = { hung, wall }; this.next = null; this.melt = 0; this.amount = 1; this.soft = 0;
    this.look(camera, off, near);
    const [w, h] = [1280, Math.round(1280 / camera.aspect)];
    this.canvas.width = w; this.canvas.height = h;
    this.draw(w, h);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d')!.drawImage(this.canvas, 0, 0);
    Object.assign(this, { now: keep.now, next: keep.next, melt: keep.melt, amount: keep.amount, lens: keep.lens, pan: keep.pan, soft: keep.soft });
    this.view.set(keep.view); this.off.copy(keep.off);
    this.canvas.width = keep.w; this.canvas.height = keep.h;
    if (this.now) this.draw(keep.w, keep.h);
    return out;
  }

  dispose() { this.stop(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); }
}
