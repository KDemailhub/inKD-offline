/**
 * Getting the graphics chip ready while nothing moves.
 *
 * Every kind of surface needs a small program on the chip, and one more for each
 * way it is drawn: solid or fading, straight to the screen or through the lens.
 * Made at the moment they are first seen, they stop the picture in the middle of
 * a flight. Here they are made beforehand, one at a time, in the pauses.
 */
import * as THREE from 'three';

type Drawn = THREE.Object3D & { material: THREE.Material; geometry?: THREE.BufferGeometry };
/** An effect that is drawn over the whole picture: to the screen, or into a picture of its own. */
export interface Effect { mesh: THREE.Object3D; toScreen: boolean }

/** Two things with the same kind are drawn by the same programs. */
export function kindOf(x: Drawn, mat: THREE.Material): string {
  const maps: string[] = [];
  for (const [k, v] of Object.entries(mat)) if ((v as THREE.Texture | null)?.isTexture) maps.push(`${k}${(v as THREE.Texture).channel}${(v as THREE.Texture).colorSpace}`);
  const m = mat as THREE.PointsMaterial & THREE.ShaderMaterial & THREE.MeshStandardMaterial;
  return [x.type, mat.type, maps.sort().join(), mat.side, mat.blending, mat.vertexColors, mat.alphaTest > 0, m.sizeAttenuation, m.flatShading, Object.keys(x.geometry?.attributes ?? {}).sort().join(),
    mat.customProgramCacheKey(), m.isShaderMaterial ? `${m.vertexShader.length}/${m.fragmentShader.length}` : ''].join('|');
}

const pause: (f: () => void) => number = typeof requestIdleCallback === 'function' ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => window.setTimeout(f, 30);

export class Warm {
  private known = new Set<string>();
  private jobs: (() => void)[] = [];
  private busy = false;
  private dead = false;
  private again = 0;
  private small = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
  private stage = new THREE.Scene();

  /** `free` tells whether the picture stands still, so that a little work goes unnoticed. */
  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera, private free: () => boolean, private effects: () => Effect[], private skip: () => THREE.Object3D[], private likely: THREE.Object3D[] = []) {}

  /** Something was added: see before long whether it is of a new kind. */
  soon() {
    if (this.dead) return;
    clearTimeout(this.again);
    this.again = window.setTimeout(() => this.look(), 120);
  }

  /** The chip forgot everything. */
  forget() { this.known.clear(); this.jobs = []; this.soon(); }

  dispose() { this.dead = true; clearTimeout(this.again); this.jobs = []; this.small.dispose(); }

  private look() {
    if (this.dead) return;
    if (!this.stage.children.length) this.scene.children.forEach((x) => { if ((x as THREE.Light).isLight) this.stage.add(x.clone()); });
    const skip = new Set(this.skip());
    const visit = (x: THREE.Object3D) => {
      if (skip.has(x)) return;
      const mats = [(x as Drawn).material, x.userData.hole, x.userData.picture] as (THREE.Material | undefined)[];
      for (const mat of mats) if (mat && !Array.isArray(mat) && mat.isMaterial) this.meet(x as Drawn, mat);
      x.children.forEach(visit);
    };
    visit(this.scene);
    this.likely.forEach(visit);
    for (const e of this.effects()) {
      const kind = `effect ${kindOf(e.mesh as Drawn, (e.mesh as Drawn).material)}`;
      if (this.known.has(kind)) continue;
      this.known.add(kind);
      // Drawn by itself, without the lamps of the space, which makes it a program of its own.
      this.jobs.push(() => this.into(e.toScreen ? null : this.small, () => { this.renderer.compile(e.mesh, this.camera); }));
    }
    if (!this.known.has('background')) { this.known.add('background'); this.jobs.push(() => this.behind()); }
    this.go();
  }

  private meet(x: Drawn, mat: THREE.Material) {
    const kind = kindOf(x, mat);
    if (this.known.has(kind)) return;
    this.known.add(kind);
    const twin = x.clone(false) as Drawn;
    twin.material = mat;
    twin.frustumCulled = false;
    // What it is now comes last: that is how it will be drawn next.
    const both = (then: (clear: boolean) => void) => { const own = mat.transparent; try { mat.transparent = !own; then(!own); } finally { mat.transparent = own; } then(own); };
    this.jobs.push(() => both(() => this.make(twin, this.small)), () => both(() => this.make(twin, null)));
    this.jobs.push(() => { if (this.ready()) this.draw(twin, both); else this.jobs.push(() => this.draw(twin, both)); });
  }

  private asked = new WeakSet<object>();
  /**
   * The first use of a program asks the chip about it, and the answer only comes
   * once everything drawn so far is finished. So that is asked here, one by one.
   */
  private ask(): boolean {
    for (const p of (this.renderer.info.programs ?? []) as unknown as { isReady?: () => boolean; getUniforms: () => unknown; getAttributes: () => unknown }[]) {
      if (this.asked.has(p) || p.isReady?.() === false) continue;
      this.asked.add(p);
      p.getUniforms(); p.getAttributes();
      return true;
    }
    return false;
  }

  private ready() { return (this.renderer.info.programs ?? []).every((p) => (p as unknown as { isReady?: () => boolean }).isReady?.() ?? true); }

  private into(target: THREE.WebGLRenderTarget | null, then: () => void) {
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(target);
    try { then(); } finally { this.renderer.setRenderTarget(was); }
  }
  private make(x: THREE.Object3D, target: THREE.WebGLRenderTarget | null) { this.into(target, () => { this.renderer.compile(x, this.camera, this.scene); }); }
  /** The first real use costs a moment too, so that also happens here, on a picture nobody sees. */
  private draw(x: Drawn, both: (then: () => void) => void) {
    this.stage.add(x);
    try { this.into(this.small, () => both(() => this.renderer.render(this.stage, this.camera))); } finally { this.stage.remove(x); }
  }

  /** A picture behind everything, as in the stills a journey is made of. */
  private behind() {
    const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    this.stage.background = t;
    try { this.into(this.small, () => this.renderer.render(this.stage, this.camera)); } finally { this.stage.background = null; t.dispose(); }
  }

  /** Something large is about to appear: ready it first, so that it does not stop the picture. */
  async first(x: THREE.Object3D) {
    if (this.dead) return;
    this.make(x, this.small);
    this.make(x, null);
    const until = performance.now() + 3000;
    while (!this.dead && !this.ready() && performance.now() < until) await new Promise((r) => { setTimeout(r, 30); });
    while (!this.dead && this.ask()) await new Promise((r) => { setTimeout(r, 30); });
  }

  private go() {
    if (this.busy || !this.jobs.length) return;
    this.busy = true;
    const step = () => {
      if (this.dead) return;
      if (!this.free()) { window.setTimeout(() => pause(step), 150); return; }
      try {
        if (!this.ask()) this.jobs.shift()?.();
        if (this.jobs.length || !this.ready() || this.ask()) pause(step); else this.busy = false;
      } catch (err) { console.warn('[space] could not prepare', err); this.busy = false; }
    };
    pause(step);
  }
}
