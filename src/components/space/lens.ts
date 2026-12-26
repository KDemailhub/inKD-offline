/**
 * The camera's focus. What you are looking at stays crisp while everything
 * else is drawn a second time through a round aperture, so distant stars open
 * into discs of light the way they do in a film.
 *
 * It works on the picture itself, so drawings and photographs of the space
 * include it.
 */
import * as THREE from 'three';

/** Things in focus live on this layer while the lens is open. */
export const FOCUS_LAYER = 1;

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const APERTURE = `
varying vec2 vUv; uniform sampler2D map; uniform vec2 reach; uniform float soften;
void main() {
  vec4 sum = texture2D(map, vUv, soften); float total = 1.0;
  float r = 0.0; vec2 dir = vec2(1.0, 0.0);
  mat2 turn = mat2(-0.7374, 0.6755, -0.6755, -0.7374);
  for (int i = 1; i <= 60; i++) {
    r = sqrt(float(i) / 60.0); dir = turn * dir;
    vec4 c = texture2D(map, vUv + dir * r * reach, soften);
    // Bright points win, which is what turns a star into a disc.
    float w = 1.0 + 7.0 * smoothstep(0.35, 1.0, max(c.r, max(c.g, c.b)));
    sum += c * w; total += w;
  }
  gl_FragColor = sum / total;
}`;

const FINISH = `
varying vec2 vUv; uniform sampler2D map; uniform float amount; uniform float shade;
void main() {
  vec4 c = texture2D(map, vUv);
  vec3 rgb = c.a > 0.0001 ? c.rgb / c.a : vec3(0.0);
  rgb = mix(rgb * 12.92, 1.055 * pow(max(rgb, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rgb));
  float edge = smoothstep(0.25, 0.85, distance(vUv, vec2(0.5)));
  // The sky is behind this canvas, so darkness is laid over it as well.
  float dark = amount * shade * (0.55 + 0.45 * edge);
  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * c.a * (1.0 - dark), c.a + (1.0 - c.a) * dark);
}`;

export class Lens {
  private world: THREE.WebGLRenderTarget | null = null;
  private soft: THREE.WebGLRenderTarget | null = null;
  private size = new THREE.Vector2();
  private stage = new THREE.Scene();
  private eye = new THREE.Camera();
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private aperture = new THREE.ShaderMaterial({ vertexShader, fragmentShader: APERTURE, uniforms: { map: { value: null }, reach: { value: new THREE.Vector2() }, soften: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  private finish = new THREE.ShaderMaterial({ vertexShader, fragmentShader: FINISH, uniforms: { map: { value: null }, amount: { value: 0 }, shade: { value: 0.4 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, transparent: true });

  constructor() {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.aperture);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  /** Its two passes, to be made ready before the first use. */
  samples() {
    const of = (m: THREE.ShaderMaterial) => new THREE.Mesh(this.quad.geometry, m);
    return [{ mesh: of(this.aperture), toScreen: false }, { mesh: of(this.finish), toScreen: true }];
  }

  /** `amount` 0 = everything sharp, 1 = fully open. `shade` darkens the surroundings. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, amount: number, shade: number) {
    const size = renderer.getDrawingBufferSize(this.size);
    // Once it is out of focus, half the detail is more than anyone can see.
    const coarse = amount > (this.coarse ? 0.2 : 0.28);
    this.coarse = coarse;
    this.fit(coarse ? Math.ceil(size.x / 2) : size.x, coarse ? Math.ceil(size.y / 2) : size.y, coarse ? 1.5 : 2);
    const world = this.world!;
    const soft = this.soft!;
    const mask = camera.layers.mask;
    const clearing = renderer.autoClear;

    camera.layers.set(0);
    renderer.setRenderTarget(world);
    renderer.clear();
    renderer.render(scene, camera);

    const radius = 0.026 * amount;
    this.aperture.uniforms.map.value = world.texture;
    this.aperture.uniforms.reach.value.set((radius * size.y) / size.x, radius);
    // Samples are taken from a coarser copy as the aperture opens, so a star one
    // pixel wide becomes a smooth disc instead of a ring of dots.
    this.aperture.uniforms.soften.value = Math.max(0, 2.2 * amount - (coarse ? 1 : 0));
    this.quad.material = this.aperture;
    renderer.setRenderTarget(soft);
    renderer.render(this.stage, this.eye);

    this.finish.uniforms.map.value = soft.texture;
    this.finish.uniforms.amount.value = amount;
    this.finish.uniforms.shade.value = shade;
    this.quad.material = this.finish;
    renderer.setRenderTarget(null);
    renderer.render(this.stage, this.eye);

    renderer.autoClear = false;
    renderer.clearDepth();
    camera.layers.set(FOCUS_LAYER);
    renderer.render(scene, camera);
    renderer.autoClear = clearing;
    camera.layers.mask = mask;
  }

  private coarse = false;
  private fit(w: number, h: number, by: number) {
    if (this.world?.width === w && this.world.height === h) return;
    this.release();
    this.world = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.soft = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w / by)), Math.max(1, Math.round(h / by)), { type: THREE.HalfFloatType, depthBuffer: false });
  }

  /** Give the pictures' memory back; they are made again when needed. */
  release() { this.world?.dispose(); this.soft?.dispose(); this.world = this.soft = null; }

  dispose() { this.release(); this.quad.geometry.dispose(); this.aperture.dispose(); this.finish.dispose(); }
}
