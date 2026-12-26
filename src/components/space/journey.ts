/**
 * Travelling between places that have nothing to do with each other.
 *
 * A wormhole opens as a sphere with the destination inside it, as in the film
 * that got the physics right: the sky bends round its rim, you pass the throat,
 * and the place you saw from outside is where you are. A black hole does the
 * same through darkness and a ring of fire.
 *
 * Two pictures and one pass over the screen; the space itself is not drawn
 * twice while travelling, so it costs less than an ordinary flight.
 */
import * as THREE from 'three';

export type JourneyKind = 'wormhole' | 'blackhole';
export const JOURNEY_MS = { wormhole: 1750, blackhole: 2100 } as const;
/** From here the view is covered, so the camera can be moved unseen. */
export const JOURNEY_SWAP = 0.5;
export const JOURNEY_END = 0.91;

const FRAG = `
varying vec2 vUv; uniform sampler2D here, there; uniform float k, aspect, dark, time; uniform vec3 tintA, tintB;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// Round the walls: the last strip meets the first without a seam.
float around(float t, float n, float y) { float x = (t / 6.2831853 + 0.5) * n; float i = floor(x), j = floor(y); vec2 f = vec2(x - i, y - j); f = f * f * (3.0 - 2.0 * f); float a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(hash(vec2(a, j)), hash(vec2(b, j)), f.x), mix(hash(vec2(a, j + 1.0)), hash(vec2(b, j + 1.0)), f.x), f.y); }
vec2 uvOf(vec2 p) { vec2 q = p / vec2(aspect, 1.0); q = abs(mod(q - 1.0, 4.0) - 2.0) - 1.0; return q * 0.5 + 0.5; }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(aspect, 1.0);
  float r = max(length(p), 1e-4); vec2 dir = p / r; float turn = atan(p.y, p.x);
  float full = length(vec2(aspect, 1.0)) * 1.08;
  // The mouth grows towards you, then you are in it.
  float open = smoothstep(0.0, 0.46, k); float R = full * (0.02 + 1.25 * open * open * open + 0.16 * smoothstep(0.0, 0.2, k));
  // The window onto the other side: the whole mouth, a far opening, then everything.
  float w = mix(0.965, 0.34, smoothstep(0.22, 0.5, k)); w = mix(w, 1.3, smoothstep(0.5, 0.94, k));
  float W = R * w;
  vec4 outC = vec4(0.0);

  if (r > R) {
    // The sky bends round the rim and is not touched further out.
    float bend = r - R * R / r * (dark > 0.5 ? 1.0 : 0.92);
    vec3 c = texture2D(here, uvOf(dir * bend)).rgb;
    float a = smoothstep(R * 2.7, R * 1.35, r) * smoothstep(0.0, 0.05, k);
    vec3 rim = mix(tintB, vec3(1.0), 0.35) * exp(-(r / R - 1.0) * 22.0) * 0.5;
    if (dark > 0.5) {
      float band = exp(-pow((r / R - 1.07) * 15.0, 2.0)) + 0.55 * exp(-pow((r / R - 1.32) * 6.5, 2.0));
      vec2 q = mat2(0.96, 0.28, -0.28, 0.96) * p / R;
      float disc = exp(-pow(q.y * 7.0, 2.0)) * smoothstep(2.9, 1.0, abs(q.x));
      rim = vec3(1.0, 0.62, 0.28) * (band * 0.6 + disc * 0.75) * (0.62 + 0.38 * around(turn + time * 0.3, 25.0, r / R * 6.0)) * (0.8 - 0.25 * q.x / 2.0);
    }
    outC = vec4(c + rim, max(a, clamp(dot(rim, vec3(0.6)), 0.0, 1.0)));
  } else {
    // Walls: light drawn out along the way.
    float depth = 1.0 / (r / full + 0.10);
    float run = around(turn, 60.0, depth * 0.55 - time * 2.4) * around(turn, 190.0, depth * 0.22 - time * 1.5);
    float fold = around(turn, 12.0, depth * 0.45 - time * 0.9);
    vec3 tint = mix(tintA, tintB, smoothstep(0.25, 0.7, k));
    vec3 wall = tint * (0.035 + 0.20 * fold * fold) + mix(tint, vec3(1.0), 0.5) * pow(run, 1.7) * 0.75 * smoothstep(0.0, 0.5, r / full);
    if (dark > 0.5) wall = vec3(1.0, 0.55, 0.22) * pow(run, 2.2) * 0.42 * smoothstep(0.1, 0.9, r / full);
    // The other side, seen through a ball at first and as it is at the end.
    float q = r / W;
    vec2 ball = dir * q * (0.62 + 0.5 * q * q) * 1.12;
    vec2 at = mix(ball, p, smoothstep(0.55, 1.0, W / full) * smoothstep(0.5, 0.8, k));
    vec3 far = texture2D(there, uvOf(at)).rgb;
    float seen = smoothstep(1.0, 0.93, q);
    float glow = exp(-abs(q - 1.0) * 9.0);
    if (dark > 0.5) { float lit = smoothstep(0.5, 0.62, k); far *= lit; glow *= lit; }
    vec3 c = mix(wall, far, seen) + mix(tintB, vec3(1.0), 0.4) * glow * 0.32 * (1.0 - smoothstep(0.75, 0.95, k));
    // A thin edge of light where the mouth meets the sky.
    c += (dark > 0.5 ? vec3(1.0, 0.66, 0.34) : mix(tintB, vec3(1.0), 0.45)) * exp(-(1.0 - r / R) * 34.0) * 0.55;
    // The near side of the disc passes in front of the dark.
    if (dark > 0.5) { vec2 s = mat2(0.96, 0.28, -0.28, 0.96) * p / R; c += vec3(1.0, 0.62, 0.28) * exp(-pow((s.y + 0.10 * (1.0 - s.x * s.x)) * 13.0, 2.0)) * (0.8 - 0.2 * s.x) * (1.0 - smoothstep(0.2, 0.38, k)); }
    outC = vec4(c, 1.0);
  }
  outC.a *= 1.0 - smoothstep(0.74, 0.90, k);
  outC.rgb = clamp(outC.rgb, 0.0, 1.0);
  outC.rgb = mix(outC.rgb * 12.92, 1.055 * pow(outC.rgb, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, outC.rgb));
  gl_FragColor = vec4(outC.rgb * outC.a, outC.a);
}`;

function journeyMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, uniforms,
    depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true,
  });
}
/** Kept for as long as the space is open, so that no journey waits for its effect to be made. */
export function journeySample() {
  const c = () => new THREE.Color();
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), journeyMaterial({ here: { value: null }, there: { value: null }, k: { value: 0 }, time: { value: 0 }, aspect: { value: 1 }, dark: { value: 0 }, tintA: { value: c() }, tintB: { value: c() } }));
}

export class Journey {
  private stage = new THREE.Scene();
  private eye = new THREE.Camera();
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  constructor(readonly kind: JourneyKind, private here: THREE.WebGLRenderTarget, private there: THREE.WebGLRenderTarget, tintA: THREE.Color, tintB: THREE.Color, aspect: number) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), journeyMaterial(
      { here: { value: here.texture }, there: { value: there.texture }, k: { value: 0 }, time: { value: 0 }, aspect: { value: aspect }, dark: { value: kind === 'blackhole' ? 1 : 0 }, tintA: { value: tintA }, tintB: { value: tintB } }));
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }
  render(renderer: THREE.WebGLRenderer, k: number, aspect: number) {
    const u = this.quad.material.uniforms;
    u.k.value = k; u.time.value = k * 2.2; u.aspect.value = aspect;
    const clearing = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.stage, this.eye);
    renderer.autoClear = clearing;
  }
  dispose() { this.here.dispose(); this.there.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); }
}

/** The surroundings of a view as one flat picture, to draw a scene on top of. */
const SURROUND: Record<string, [string, string, string]> = { space: ['#14213d', '#0a1020', '#04060c'], fabric: ['#3b4a63', '#1f2a3d', '#111827'], light: ['#ffffff', '#e6edf5', '#cbd8e6'] };
export function backgroundOf(backdrop: string, sky: HTMLCanvasElement | null, amount: number, wall: HTMLCanvasElement | null = null, wallAmount = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const g = c.getContext('2d')!;
  // A wallpaper is looked at, so it keeps its detail on the way.
  if (wall) { c.width = 1280; c.height = 720; g.scale(2, 2); }
  const [a, b, d] = SURROUND[backdrop] ?? SURROUND.space;
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  fill.addColorStop(0, a); fill.addColorStop(0.5, b); fill.addColorStop(1, d);
  g.save(); g.translate(320, 144); g.scale(452, 305); g.fillStyle = fill; g.fillRect(-2, -2, 4, 4); g.restore();
  if (wall && wallAmount > 0) { g.globalAlpha = wallAmount; g.drawImage(wall, 0, 0, 640, 360); g.globalAlpha = 1; }
  if (sky && amount > 0) { g.globalAlpha = amount; g.drawImage(sky, 0, 0, 640, 360); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
