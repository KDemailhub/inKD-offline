/** Pictures and models used inside the 3D space. */
import * as THREE from 'three';
import { extensionOf, detectFormatFromHead } from '@/lib/media/modelSniff';
import { loadGltf } from '@/lib/media/loadGltf';
import type { Ball } from '@/lib/space/atmospheres';

const FONT = '"Plus Jakarta Sans", system-ui, sans-serif';

function paper(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  // Kept in ordinary memory: reading hundreds of these back from the graphics
  // chip, one by one, held a large space shut for seconds.
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
}
function toTexture(c: HTMLCanvasElement | ImageBitmap) {
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function wrap(g: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
      if (lines.length >= max) return lines;
    }
    if (line) lines.push(line);
    if (lines.length >= max) return lines;
  }
  return lines;
}

/** A card with the soft, continuous corners the rest of the app has. One unit wide. */
export function cardShape(ratio: number, r = CARD_CORNER) {
  const [x, y] = [0.5, ratio / 2];
  const c = Math.min(r, x, y);
  const pts: THREE.Vector2[] = [];
  const steps = 9;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    for (let i = 0; i <= steps; i += 1) {
      const a = ((sx * sy > 0 ? i : steps - i) / steps) * (Math.PI / 2);
      // |x|^4 + |y|^4 = 1, the same curve the browser draws for a squircle.
      pts.push(new THREE.Vector2(sx * (x - c + c * Math.sqrt(Math.cos(a))), sy * (y - c + c * Math.sqrt(Math.max(0, Math.sin(a))))));
    }
  }
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) / ratio + 0.5);
  return g;
}
/** Corner size as a share of the card's width. */
export const CARD_CORNER = 0.042;

/** A slide while it is too small to read: title and the first lines. */
export function slidePicture(title: string, body: string, look: { paper: string; ink: string; alpha?: number }) {
  const { c, g } = paper(640, 360);
  g.globalAlpha = look.alpha ?? 1;
  g.fillStyle = look.paper;
  g.fillRect(0, 0, 640, 360);
  g.globalAlpha = 1;
  g.fillStyle = look.ink;
  g.font = `700 52px ${FONT}`;
  const lines = wrap(g, title, 570, !body ? 4 : 2);
  let y = !body ? 180 - (lines.length - 1) * 30 + 16 : 78;
  if (!body) g.textAlign = 'center';
  lines.forEach((l) => { g.fillText(l, !body ? 320 : 34, y, 572); y += 60; });
  if (body) {
    g.globalAlpha = 0.78;
    g.font = `400 27px ${FONT}`;
    wrap(g, body, 570, Math.floor((336 - y) / 36)).forEach((l) => { g.fillText(l, 34, y + 4, 572); y += 36; });
  }
  return toTexture(c);
}

/** The app's own letters, ready before anything is written with them. */
export const lettersReady = () => Promise.all([400, 600, 700].map((w) => document.fonts?.load(`${w} 44px "Plus Jakarta Sans"`))).then(() => {}, () => {});

/** Names of courses and planets, and the text of notes. */
export function textPicture(text: string, o: { bold?: boolean; dark?: boolean; note?: boolean }) {
  const size = 44;
  const probe = paper(4, 4).g;
  probe.font = `${o.bold ? 700 : 600} ${size}px ${FONT}`;
  if (!o.note) probe.letterSpacing = '-0.6px';
  const lines = wrap(probe, text, o.note ? 620 : o.bold ? 760 : 560, o.note ? 12 : 2);
  const w = Math.max(80, ...lines.map((l) => probe.measureText(l).width)) + 56;
  const h = lines.length * (size * (o.note ? 1.3 : 1.18)) + (o.note ? 36 : 30);
  const { c, g } = paper(Math.ceil(w), Math.ceil(h));
  if (o.note) {
    g.fillStyle = 'rgba(255,247,237,0.97)';
    g.beginPath(); g.roundRect(0, 0, c.width, c.height, 26); g.fill();
    g.strokeStyle = '#fb923c'; g.lineWidth = 5; g.beginPath(); g.roundRect(3, 3, c.width - 6, c.height - 6, 24); g.stroke();
  }
  g.font = probe.font;
  if (!o.note) g.letterSpacing = '-0.6px';
  g.textBaseline = 'middle';
  g.textAlign = o.note ? 'left' : 'center';
  const step = size * (o.note ? 1.3 : 1.18);
  const write = () => lines.forEach((l, i) => g.fillText(l, o.note ? 28 : c.width / 2, (o.note ? 18 : 15) + step * (i + 0.5) + 2));
  if (!o.note) {
    // No box around it: a soft shade keeps the letters readable on anything.
    g.shadowColor = o.dark ? 'rgba(255,255,255,0.95)' : 'rgba(3,7,18,0.95)';
    g.fillStyle = g.shadowColor;
    g.shadowBlur = 13;
    write(); write();
    g.shadowBlur = 0;
  }
  g.fillStyle = o.note || o.dark ? '#0f172a' : '#f8fafc';
  write();
  return { texture: toTexture(c), w: c.width, h: c.height, font: size };
}

const ICONS: Record<string, [string, string]> = {
  image: ['#0e7490', 'Picture'], video: ['#7c3aed', '▶'], lesson: ['#0f766e', '3D'], model: ['#0f766e', '3D'], audio: ['#be185d', '♪'], document: ['#b45309', 'PDF'], word: ['#1d4ed8', 'Word'], missing: ['#64748b', '?'],
};
/** Stand-in for a library item, or (without a name) just its round badge. */
export function iconPicture(name: string, type: string) {
  const [color, mark] = ICONS[type] ?? ICONS.missing;
  if (!name) {
    const { c, g } = paper(128, 128);
    g.fillStyle = 'rgba(8,15,30,0.78)';
    g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `700 ${mark.length > 2 ? 36 : 50}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(mark, 66, 68);
    return toTexture(c);
  }
  const { c, g } = paper(640, 360);
  g.fillStyle = '#f1f5f9'; g.fillRect(0, 0, 640, 360);
  g.fillStyle = color; g.fillRect(0, 0, 640, 14);
  g.font = `700 76px ${FONT}`; g.textAlign = 'center'; g.fillText(mark, 320, 160);
  g.fillStyle = '#0f172a'; g.font = `600 34px ${FONT}`;
  wrap(g, name, 580, 2).forEach((l, i) => g.fillText(l, 320, 238 + i * 44, 600));
  return toTexture(c);
}

/** A plain planet: soft bands, always the same for the same planet. */
export function planetTexture(id: string, color: string | null) {
  let seed = 1;
  for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const base = new THREE.Color(color || ['#0e7490', '#b45309', '#4d7c0f', '#7c3aed', '#be123c', '#1d4ed8'][Math.floor(rnd() * 6)]);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const { c, g } = paper(512, 256);
  for (let y = 0; y < 256; y += 1) {
    const v = Math.sin(y * 0.045 + 3) * 0.05 + Math.sin(y * 0.13) * 0.035;
    g.fillStyle = `hsl(${hsl.h * 360} ${hsl.s * 100}% ${Math.min(80, Math.max(12, (hsl.l + v) * 100))}%)`;
    g.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 46; i += 1) {
    const [x, y, r] = [rnd() * 512, 30 + rnd() * 196, 6 + rnd() * 30];
    g.fillStyle = `hsl(${hsl.h * 360} ${hsl.s * 80}% ${Math.max(10, hsl.l * 100 + (rnd() > 0.5 ? 9 : -9))}% / 0.28)`;
    for (const ox of [-512, 0, 512]) { g.beginPath(); g.ellipse(x + ox, y, r * 1.9, r * 0.6, 0, 0, Math.PI * 2); g.fill(); }
  }
  return toTexture(c);
}

/** What a globe looks like that has a picture inside: the same from every side. */
export function globePicture(img: HTMLCanvasElement | ImageBitmap | HTMLImageElement) {
  const { c, g } = paper(512, 512);
  const [w, h] = [img.width, img.height];
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 512);
  const k = Math.max(512 / w, 512 / h) * 0.94;
  g.drawImage(img, 256 - (w * k) / 2, 256 - (h * k) / 2, w * k, h * k);
  const shade = g.createRadialGradient(200, 180, 90, 256, 256, 262);
  shade.addColorStop(0, 'rgba(255,255,255,0.10)'); shade.addColorStop(0.55, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(2,6,23,0.78)');
  g.fillStyle = shade; g.fillRect(0, 0, 512, 512);
  return toTexture(c);
}

/**
 * See-through, 0–1. The rim stays while the middle clears, as with a soap
 * bubble, so the shape is still understood when you look inside it.
 */
export function glaze(root: THREE.Object3D, see: number) {
  root.traverse((x) => {
    const mat = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!mat || Array.isArray(mat) || x.userData.extra || x.userData.back || x.userData.edge) return;
    const first = (mat.userData.solid ??= { clear: mat.transparent, depth: mat.depthWrite, opacity: mat.opacity }) as { clear: boolean; depth: boolean; opacity: number };
    const glass = see > 0.01;
    if (mat.userData.see) mat.userData.see.value = see;
    else if (glass) {
      const amount = (mat.userData.see = { value: see });
      const lit = !!(mat as unknown as { isMeshStandardMaterial?: boolean; isMeshMatcapMaterial?: boolean }).isMeshStandardMaterial || !!(mat as unknown as { isMeshMatcapMaterial?: boolean }).isMeshMatcapMaterial;
      mat.onBeforeCompile = (s) => {
        s.uniforms.see = amount;
        s.fragmentShader = 'uniform float see;\n' + s.fragmentShader.replace('#include <opaque_fragment>', lit
          ? 'float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));\ndiffuseColor.a *= mix(1.0, 0.05 + 0.75 * rim * rim, see);\n#include <opaque_fragment>'
          : 'diffuseColor.a *= 1.0 - see * 0.85;\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = () => (lit ? 'glass-lit' : 'glass');
      mat.needsUpdate = true;
    }
    const clear = first.clear || glass;
    if (mat.transparent !== clear) { mat.transparent = clear; mat.needsUpdate = true; }
    mat.depthWrite = glass ? false : first.depth;
    mat.userData.own = { opacity: first.opacity, clear };
  });
}

/* ---- planets ---- */

const faces = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();
/** Shared by every planet that looks alike, and kept: there are only twenty. */
function face(name: string, colour: boolean, ready: () => void) {
  let t = faces.get(name);
  if (!t) {
    t = loader.load(`${import.meta.env.BASE_URL}skies/${name}.webp`, () => { t!.userData.ready = true; (t!.userData.waiting as (() => void)[]).forEach((f) => f()); t!.userData.waiting = []; }, undefined, (e) => console.error('[space] a planet has no face', name, e));
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
    t.userData.waiting = [];
    faces.set(name, t);
  }
  if (!t.userData.ready) (t.userData.waiting as (() => void)[]).push(ready);
  return t;
}
const seedOf = (id: string) => { let s = 7; for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) % 100003; return s / 100003; };

const LOG_V = '#include <common>\n#include <logdepthbuf_pars_vertex>';
const LOG_F = '#include <common>\n#include <logdepthbuf_pars_fragment>';
/** The sun stands over the viewer's left shoulder, so every planet has its day side towards you and an evening at its edge. */
const SUN = 'const vec3 SUN = vec3(-0.560, 0.420, 0.714);';

/**
 * A planet as a photograph shows it: relief that catches the light, a soft line
 * between day and night, water that glints, clouds that move, and air that
 * glows at the edge. `time` is shared, so all of them turn with one clock.
 */
export function makeGlobe(id: string, look: { id: string; ball: Ball }, colour: string | null, time: { value: number }, ready: () => void) {
  const { ball } = look;
  const star = ball.style === 'star';
  const tint = new THREE.Color(1, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      face: { value: face(`${look.id}-ball`, true, ready) }, relief: { value: face(`${look.id}-relief`, false, ready) }, tint: { value: tint }, own: { value: new THREE.Color(colour ?? '#ffffff') }, wash: { value: colour ? 0.08 : 0 },
      glow: { value: new THREE.Color(ball.glow) }, time, seed: { value: seedOf(id) }, alpha: { value: 1 }, see: { value: 0 }, earth: { value: ball.style === 'earth' ? 1 : 0 }, rough: { value: ball.style === 'rock' ? 1 : ball.style === 'earth' ? 0.55 : 0 }, star: { value: star ? 1 : 0 }, bands: { value: ball.style === 'bands' ? 1 : 0 },
    },
    vertexShader: `${LOG_V}\nvarying vec2 vAt; varying vec3 vN; varying vec3 vE; varying vec3 vT;\nvoid main() { vAt = uv; vN = normalize(normalMatrix * normal); vT = normalize(normalMatrix * normalize(vec3(normal.z, 0.0, -normal.x) + vec3(1e-5, 0.0, 0.0))); vec4 m = modelViewMatrix * vec4(position, 1.0); vE = -m.xyz; gl_Position = projectionMatrix * m;\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `${LOG_F}\nvarying vec2 vAt; varying vec3 vN; varying vec3 vE; varying vec3 vT; uniform sampler2D face, relief; uniform vec3 tint, own, glow; uniform float time, seed, alpha, see, earth, rough, star, bands, wash;\n${SUN}
      float high(vec2 p) { return texture2D(relief, vec2(p.x, 0.5 + 0.499 * clamp(p.y, 0.002, 0.998))).r; }
      float veil(vec2 p) { return texture2D(relief, vec2(p.x, 0.499 * clamp(p.y, 0.002, 0.998))).r; }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vN), e = normalize(vE), t = normalize(vT), b = cross(n, t);
        vec2 at = vec2(vAt.x + seed - time * 0.0042, vAt.y); vec3 c = texture2D(face, at).rgb;
        c = mix(c, own * (0.35 + 1.3 * dot(c, vec3(0.33))), wash);
        float edge = 1.0 - max(dot(n, e), 0.0); vec3 lit;
        if (star > 0.5) { lit = c * (1.15 + 0.5 * (1.0 - edge)) + glow * pow(edge, 2.0) * 0.8; }
        else {
          vec3 m = n;
          if (rough > 0.0) { float s = 0.0016, q = max(0.12, sin(vAt.y * 3.14159)); float gx = high(at + vec2(s / q, 0.0)) - high(at - vec2(s / q, 0.0)), gy = high(at + vec2(0.0, s * 2.0)) - high(at - vec2(0.0, s * 2.0)); m = normalize(n - (t * gx + b * gy) * 3.4 * rough); }
          float sun = dot(n, SUN), day = smoothstep(-0.10, 0.22, sun), light = max(dot(m, SUN), 0.0) * day;
          float cloud = 0.0;
          if (earth > 0.5) { vec2 k = vec2(vAt.x + seed * 1.7 - time * 0.0058, vAt.y); cloud = veil(k); float under = veil(k + vec2(0.004, -0.006)); light *= 1.0 - 0.45 * under * (1.0 - cloud); float sea = 1.0 - step(0.004, high(at)); vec3 h = normalize(SUN + e); lit = c * (light * 1.38 + 0.022); lit += vec3(1.0, 0.93, 0.82) * pow(max(dot(n, h), 0.0), 70.0) * sea * (1.0 - cloud) * 0.42 * day; float puff = max(dot(normalize(n - (t * (veil(k + vec2(0.003, 0.0)) - cloud) + b * (veil(k + vec2(0.0, 0.006)) - cloud)) * -0.9), SUN), 0.0) * day; lit = mix(lit, vec3(0.97, 0.98, 1.0) * (puff * 1.18 + 0.02), cloud * 0.94); }
          else lit = c * (light * 1.36 + 0.02);
          // Low sun is warm; the air scatters light at the rim, on the day side only.
          lit *= mix(vec3(1.0), vec3(1.22, 0.86, 0.66), (1.0 - smoothstep(0.02, 0.34, sun)) * 0.6);
          float air = earth > 0.5 ? 1.0 : 0.5 + bands * 0.2; lit += glow * pow(edge, 2.8) * smoothstep(-0.22, 0.55, sun) * 0.95 * air; lit = mix(lit, glow * day * 0.55, 0.12 * air * edge); lit *= 1.0 - bands * 0.35 * pow(edge, 2.0);
        }
        float a = alpha * mix(1.0, 0.05 + 0.75 * edge * edge, see);
        gl_FragColor = vec4(lit * tint, a);
        #include <colorspace_fragment>
      }`,
  });
  Object.assign(mat, { color: tint });
  mat.userData.see = mat.uniforms.see;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 72, 48), mat);
  mesh.userData = { id, stand: true };
  mesh.onBeforeRender = () => { mat.uniforms.alpha.value = mat.opacity; mat.uniformsNeedUpdate = true; };
  return mesh;
}

/** The thin layer of air round a planet: bright towards the sun, gone on the night side. */
export function makeAir(color: string, glowing = false) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tint: { value: new THREE.Color(color) }, alpha: { value: 1 }, even: { value: glowing ? 1 : 0 } },
    vertexShader: `${LOG_V}\nvarying vec3 n; varying vec3 e;\nvoid main() { n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.0); e = normalize(-m.xyz); gl_Position = projectionMatrix * m;\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `${LOG_F}\nvarying vec3 n; varying vec3 e; uniform vec3 tint; uniform float alpha, even;\n${SUN}\nvoid main() {\n#include <logdepthbuf_fragment>\nfloat k = clamp(abs(dot(normalize(n), normalize(e))) / 0.46, 0.0, 1.0); float sun = mix(smoothstep(-0.35, 0.8, dot(normalize(n), SUN)), 0.9, even);\ngl_FragColor = vec4(tint, k * k * k * 0.9 * sun * alpha);\n#include <colorspace_fragment>\n}`,
  });
  Object.assign(mat, { color: new THREE.Color(1, 1, 1) });
  mat.userData.clear = true;
  const air = new THREE.Mesh(new THREE.SphereGeometry(0.565, 64, 40), mat);
  air.onBeforeRender = () => { mat.uniforms.alpha.value = mat.opacity; mat.uniformsNeedUpdate = true; };
  air.userData.extra = true;
  return air;
}

/** Rings like Saturn's: thousands of thin ones, with gaps, and the planet's shadow across them. */
export function makeRing(ball: Ball) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { one: { value: new THREE.Color(ball.third) }, two: { value: new THREE.Color(ball.base) }, alpha: { value: 1 } },
    vertexShader: `${LOG_V}\nvarying vec2 q; varying vec3 off;\nvoid main() { q = position.xy; off = (modelViewMatrix * vec4(position, 0.0)).xyz / length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `${LOG_F}\nvarying vec2 q; varying vec3 off; uniform vec3 one, two; uniform float alpha;\n${SUN}
      float h(float x) { return fract(sin(x * 127.1) * 43758.5453); } float line(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
      void main() {
        #include <logdepthbuf_fragment>
        float r = length(q), k = (r - 0.62) / 0.52; if (k < 0.0 || k > 1.0) discard;
        float fine = mix(line(k * 260.0), 0.5, smoothstep(0.0, 0.02, fwidth(k) * 2.0)); float a = 0.34 + 0.38 * line(k * 9.0) + 0.26 * line(k * 38.0) + 0.16 * fine; a *= smoothstep(0.0, 0.10, k) * smoothstep(1.0, 0.95, k); a *= mix(0.25, 1.0, smoothstep(0.16, 0.30, k)); a *= 1.0 - 0.94 * smoothstep(0.030, 0.018, abs(k - 0.66)); a *= 1.0 - 0.8 * smoothstep(0.010, 0.004, abs(k - 0.90));
        float along = dot(off, SUN), away = length(off - SUN * along); float shade = along < 0.0 ? smoothstep(0.47, 0.52, away) : 1.0;
        vec3 c = mix(two, one, 0.35 + 0.65 * line(k * 21.0 + 3.0)); gl_FragColor = vec4(c * (0.06 + 0.94 * shade), clamp(a, 0.0, 0.95) * alpha);
        #include <colorspace_fragment>
      }`,
  });
  Object.assign(mat, { color: new THREE.Color(1, 1, 1) });
  mat.userData.clear = true;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 1.14, 160, 1), mat);
  ring.onBeforeRender = () => { mat.uniforms.alpha.value = mat.opacity; mat.uniformsNeedUpdate = true; };
  ring.rotation.set(Math.PI / 2.35, 0.2, 0);
  ring.renderOrder = 2;
  ring.userData.extra = true;
  return ring;
}

/** A black hole does not have a surface: a picture of its light, always turned to you. */
export function makeHole(id: string, ready: () => void) {
  const mat = new THREE.SpriteMaterial({ map: face('hole-disc', true, ready), transparent: true, depthWrite: false });
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float near = length(vMapUv - 0.5) * 2.0; diffuseColor.a *= max(clamp(max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)) * 5.0, 0.0, 1.0), smoothstep(0.31, 0.28, near)) * smoothstep(0.98, 0.55, near);\n#include <opaque_fragment>'); };
  mat.userData.clear = true;
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(2.5);
  s.userData = { id, stand: true, extra: true };
  return s;
}

let slots = 4;
const queue: (() => void)[] = [];
async function turn<T>(fn: () => Promise<T>): Promise<T> {
  if (slots > 0) slots -= 1; else await new Promise<void>((r) => queue.push(r));
  try { return await fn(); } finally { const next = queue.shift(); if (next) next(); else slots += 1; }
}

/** A library picture, never larger on the graphics chip than it needs to be. */
export function loadPicture(url: string): Promise<{ texture: THREE.Texture; w: number; h: number }> {
  return turn(async () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const { c, g } = paper(Math.max(1, Math.round((img.naturalWidth || 640) * k)), Math.max(1, Math.round((img.naturalHeight || 360) * k)));
    g.drawImage(img, 0, 0, c.width, c.height);
    return { texture: toTexture(c), w: c.width, h: c.height };
  });
}

/** Load a GLB, GLTF, STL or PLY, centred and one unit across. */
export async function loadModel(url: string, name: string, renderer: THREE.WebGLRenderer): Promise<THREE.Object3D> {
  let ext: string = extensionOf(name);
  if (!['glb', 'gltf', 'stl', 'ply'].includes(ext)) {
    const head = new Uint8Array(await (await fetch(url, { headers: { Range: 'bytes=0-127' } })).arrayBuffer());
    ext = detectFormatFromHead(head.slice(0, 128)) ?? '';
  }
  let object: THREE.Object3D;
  if (ext === 'glb' || ext === 'gltf') {
    object = (await loadGltf(url, renderer)).scene;
  } else if (ext === 'stl' || ext === 'ply') {
    const loader = ext === 'stl'
      ? new (await import('three/examples/jsm/loaders/STLLoader.js')).STLLoader()
      : new (await import('three/examples/jsm/loaders/PLYLoader.js')).PLYLoader();
    const geo = await loader.loadAsync(url);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    object = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: geo.getAttribute('color') ? 0xffffff : 0xe3dccb, roughness: 0.62, metalness: 0.03, vertexColors: !!geo.getAttribute('color'), side: THREE.DoubleSide }));
  } else throw new Error('unrecognised model format');
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) throw new Error('the model is empty');
  const size = box.getSize(new THREE.Vector3());
  const k = 1 / (Math.max(size.x, size.y, size.z) || 1);
  object.position.sub(box.getCenter(new THREE.Vector3()));
  const holder = new THREE.Group();
  holder.add(object);
  holder.scale.setScalar(k);
  const out = new THREE.Group();
  out.add(holder);
  return out;
}
