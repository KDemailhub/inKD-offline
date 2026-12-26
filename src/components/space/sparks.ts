/**
 * Pages seen from far away: points of light, all drawn in one go.
 *
 * A course with hundreds of pages would otherwise be hundreds of tiny white
 * rectangles. As points they cost next to nothing and read as what they are at
 * that distance: the stars of a galaxy.
 */
import * as THREE from 'three';

const vertexShader = `
attribute vec3 tint; attribute vec2 spark; varying vec3 vTint; varying float vA;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vTint = tint; vA = spark.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = spark.x;
  #include <logdepthbuf_vertex>
}`;
const fragmentShader = `
varying vec3 vTint; varying float vA; uniform float ink;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = smoothstep(0.34, 0.16, d);
  float halo = pow(1.0 - d, 2.4) * 0.55;
  vec3 c = mix(vTint, vec3(1.0), core * (1.0 - ink) * 0.8);
  gl_FragColor = vec4(c, clamp(core + halo, 0.0, 1.0) * vA);
  #include <colorspace_fragment>
}`;

export class Sparks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private n = 0;
  private room = 0;
  private at!: Float32Array;
  private tint!: Float32Array;
  private spark!: Float32Array;

  constructor() {
    const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ink: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(new THREE.BufferGeometry(), mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.grow(256);
  }

  private grow(to: number) {
    const [a, t, s] = [this.at, this.tint, this.spark];
    this.room = to;
    this.at = new Float32Array(to * 3); this.tint = new Float32Array(to * 3); this.spark = new Float32Array(to * 2);
    if (a) { this.at.set(a); this.tint.set(t); this.spark.set(s); }
    const g = this.points.geometry;
    g.dispose();
    for (const [name, list, size] of [['position', this.at, 3], ['tint', this.tint, 3], ['spark', this.spark, 2]] as const) {
      g.setAttribute(name, new THREE.BufferAttribute(list, size).setUsage(THREE.DynamicDrawUsage));
    }
  }

  begin() { this.n = 0; }
  add(p: THREE.Vector3, c: THREE.Color, size: number, alpha: number) {
    if (this.n === this.room) this.grow(this.room * 2);
    const i = this.n;
    this.n += 1;
    p.toArray(this.at, i * 3); c.toArray(this.tint, i * 3);
    this.spark[i * 2] = size; this.spark[i * 2 + 1] = alpha;
  }
  end(light: boolean) {
    const { geometry: g, material: m } = this.points;
    g.setDrawRange(0, this.n);
    for (const k of ['position', 'tint', 'spark']) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
    this.points.visible = this.n > 0;
    m.uniforms.ink.value = light ? 1 : 0;
    m.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
  }
}

/** The colour a course's stars share, always the same for the same course. */
export function courseTint(id: string) {
  let seed = 1;
  for (const ch of id) seed = (seed * 33 + ch.charCodeAt(0)) % 2147483647;
  seed = (seed * 16807) % 2147483647;
  return new THREE.Color().setHSL(seed / 2147483647, 0.7, 0.72);
}
