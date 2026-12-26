/**
 * The 3D space engine: one WebGL scene, a free camera and the slides' own HTML.
 *
 * Two layers share one camera. The upper layer is WebGL (planets, stars,
 * pictures, handles). The lower one is ordinary HTML placed in 3D by the
 * browser, so a slide's text stays real, sharp text at any zoom. Where a slide's
 * HTML shows, WebGL cuts a hole at the slide's exact place and depth, so a planet
 * in front of a slide still covers it.
 *
 * Only slides that are large enough to read get HTML; the rest are drawn as
 * simple pictures of themselves. Nothing is redrawn while nothing changes.
 */
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { CSS3DObject, CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import {
  SLIDE_RATIO, SLIDE_SIZE, coreId, fitDistance, galaxyId, zoomFlight,
  type Arrival, type Backdrop, type Quat, type SpaceObject, type Vec3,
} from '@/lib/space/model';
import { CARD_CORNER, cardShape, glaze, globePicture, iconPicture, lettersReady, loadModel, loadPicture, makeAir, makeGlobe, makeHole, makeRing, planetTexture, slidePicture, textPicture } from './visuals';
import { Sparks, courseTint } from './sparks';
import { Titles, type Box, type Title, type Wish } from './titles';
import { FOCUS_LAYER, Lens } from './lens';
import { Ambience } from './ambience';
import { Journey, JOURNEY_END, JOURNEY_MS, JOURNEY_SWAP, backgroundOf, journeySample, type JourneyKind } from './journey';
import { Warm } from './warm';
import { lookOf, nearness, type Atmosphere } from '@/lib/space/atmospheres';
import { SKY_TONES } from '@/lib/space/skyTones';
import { isMuseum, sparkPlace } from '@/lib/space/hall';
import type { Tone, Wall } from '@/lib/space/walls';
import { luma, type RGB } from '@/lib/space/glass';
import { CARD_H, CARD_W } from '@/lib/space/card';
import { Wallpaper } from './wallpaper';
import { isWordName } from '@/lib/media/acceptedFiles';

export const FOV = 45;
export { CARD_H, CARD_W };
/** A slide gets real HTML from this many pixels wide. */
const LIVE_PX = 260;
const MAX_LIVE = 12;
/** Parts of a slide that keep their own clicks while presenting. */
const CLICKABLE = 'button, a, input, select, textarea, video, audio, iframe, img, .inkd-zoomable';
const MAX_MODELS = 8;

export type ToolMode = 'move' | 'turn' | 'size';
/** `around` frames a planet together with its slides instead of filling the screen with it. */
export type Target = { kind: 'universe' } | { kind: 'object'; id: string; around?: boolean };
export interface Pose { target: THREE.Vector3; quat: THREE.Quaternion; dist: number }

/** What the engine needs to know about a library item. */
export interface MediaInfo {
  id: string;
  type: string;
  name: string;
  fileName: string;
  url: string;
  poster: string | null;
}
export interface SceneInput {
  objects: SpaceObject[];
  media: Map<string, MediaInfo>;
  /** Plain text of each topic, for the picture used while a slide is small. */
  topicText: Map<string, string>;
  /** Paper and ink of each slide, for that same picture. */
  topicInk: (topicId: string) => { paper: string; ink: string; alpha?: number };
}

export interface Hit { id: string; point: THREE.Vector3 }
export interface EngineEvents {
  /** Pressed without dragging. `null` = empty space. */
  onPress?: (id: string | null, e: PointerEvent) => void;
  onOpen?: (id: string) => void;
  /** The person moved the camera themselves. */
  onFree?: () => void;
  onArrive?: (target: Target) => void;
  /** Slides that currently show their HTML. */
  onLive?: (ids: string[]) => void;
  onEdit?: (patches: Map<string, Pick<SpaceObject, 'pos' | 'quat' | 'size'>>, label: string) => void;
  /** Caption for the reticle around what the pointer is on. */
  describe?: (id: string) => { title: string; detail: string } | null;
  onCamera?: (info: { nearestGalaxy: string | null; angles: Quat; dist: number }) => void;
  /** What is behind everything looks different now. */
  onTone?: (tone: Tone) => void;
}

/** A few steps along the wall of a museum, measured from its middle. */
interface Walk { hall: Node; a: [number, number]; y: [number, number]; r: [number, number]; d: [number, number]; back: number }

interface Node {
  o: SpaceObject;
  /** Position and angle; children are attached here. */
  group: THREE.Group;
  /** What is drawn. Scaled separately so children keep their own size. */
  body: THREE.Group;
  key: string;
  title: Title | null;
  /** 0 = a point of light, 1 = the page itself. */
  open: number;
  shownAs: string;
  tint: THREE.Color | null;
  front: THREE.Mesh | null;
  card: CSS3DObject | null;
  live: boolean;
  /** Height divided by width of a picture. */
  ratio: number;
  detail: 'none' | 'loading' | 'ready' | 'failed';
  /** Which sides of a slide still have to be drawn. */
  toDraw?: { front: boolean; back: boolean };
  /** The address that did not open, so a fresh link gets another try. */
  failedSrc?: string | null;
  px: number;
  leash: THREE.Line | null;
  /** Blur on the live HTML of a slide that is not in focus. */
  haze?: number;
  /** How visible the real page is, on the way into a planet. */
  veiled?: string;
  /** A page in a museum: which planet it is in, where its spark is while you are outside, and where it is seen now. */
  hall?: { id: string; spark: THREE.Vector3; now: THREE.Vector3 };
}

const V = () => new THREE.Vector3();
/** How quickly the lens opens and closes, per second. */
const LENS_SPEED = 6;
const ramp = (v: number, a: number, b: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Pages, pictures and films open from a star; models and planets are round already. */
const opens = (n: Node) => n.o.kind === 'slide' || (n.o.kind === 'star' && !!n.front);
const clampDist = (d: number) => Math.min(60000, Math.max(0.02, d));

/** Material that erases what WebGL drew, so the HTML underneath shows. */
const punch = () => new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending });

export class SpaceEngine {
  readonly canvas: HTMLCanvasElement;
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1e6);
  events: EngineEvents = {};
  canEdit = false;
  /** Drawing is on: nothing may move. */
  frozen = false;
  reducedMotion = false;
  selectedId: string | null = null;

  private renderer: THREE.WebGLRenderer;
  private css: CSS3DRenderer;
  private scene = new THREE.Scene();
  private cssScene = new THREE.Scene();
  private nodes = new Map<string, Node>();
  private input: SceneInput = { objects: [], media: new Map(), topicText: new Map(), topicInk: () => ({ paper: '#ffffff', ink: '#0f172a' }) };
  private pose: Pose = { target: V(), quat: new THREE.Quaternion(), dist: 200 };
  private flight: { from: Pose; to: Pose; path: ReturnType<typeof zoomFlight>; start: number; ms: number; target: Target | null; glide?: number; inside?: { from: string | null; to: string | null }; walk?: Walk } | null = null;
  /** Under way through a wormhole or a black hole. */
  private trip: { journey: Journey; start: number; ms: number; to: Pose; target: Target; there: boolean; from: string | null } | null = null;
  /** Presenting: unrelated places are reached in their own way. Editing always flies straight. */
  journeys = false;
  private raf = 0;
  private dead = false;
  private w = 1;
  private h = 1;
  private gizmo: TransformControls;
  private gizmoRoot: THREE.Object3D;
  private gizmoFrom: { pos: Vec3; quat: Quat; size: number } | null = null;
  private outline: THREE.LineSegments;
  private hoverId: string | null = null;
  private stars: THREE.Points;
  private fabric: THREE.LineSegments;
  private sheet: THREE.LineSegments | null = null;
  private sheetKey = '';
  private warp = makeWarp();
  private sparks = new Sparks();
  private titles = new Titles();
  private radii = new Map<string, number>();
  private ambience = new Ambience();
  /** Planets with an atmosphere, and how far out their pages go. */
  private airs: { n: Node; look: Atmosphere; reach: number }[] = [];
  /** Skies of planets on or off, for the whole view. */
  airOn = true;
  private wallpaper = new Wallpaper();
  /** Planets you can go into, and how far the pages in there reach. */
  private halls = new Map<string, { n: Node; reach: number }>();
  /** Inside which planet the viewer is, and how completely: 0 = among the stars, 1 = under its sky. */
  private within: { id: string | null; k: number } = { id: null, k: 0 };
  /** Position of each planet in its course, for those nobody chose a sky for. */
  private turns = new Map<string, number>();
  /** One clock for everything that turns by itself. */
  private clock = { value: 0 };
  /** Planets with a wallpaper of their own. */
  private walls: { n: Node; wall: Wall; reach: number }[] = [];
  /** While the settings of a wallpaper are being tried out. */
  private trying: { id: string; wall: Wall } | null = null;
  /** The wallpaper behind the view now, and how strongly. */
  private hung: { wall: Wall; amount: number; id: string } | null = null;
  /** How far the present sky or wallpaper hides the stars, 0–1. */
  private veil = 0;
  private reticle = makeReticle();
  private reticleFor: string | null = null;
  /** A slow sway while presenting, so models are seen in depth. */
  sway = false;
  /** While presenting, what you arrive at is in focus and the rest is not. */
  softFocus = false;
  private lens = new Lens();
  private lensAmount = 0;
  private lensOn: string | null = null;
  private lensTime = 0;
  /** A few stars, as the discs of light they become out of focus. */
  private glints: THREE.Points;
  /** A push against the end of the path, in pixels. */
  private give = { y: 0, v: 0, t: 0 };
  private swayFrom: { quat: THREE.Quaternion; start: number } | null = null;
  private backdrop: Backdrop = 'space';
  private ro: ResizeObserver;
  private lastLive = '';
  private lastCam = 0;
  private lastGalaxy: string | null | undefined = undefined;
  private modelQueue: Promise<void> = Promise.resolve();
  private offs: (() => void)[] = [];
  private warm: Warm;
  private sample = journeySample();
  /** A page once it has been written on, which happens on the way to it. */
  private page = new THREE.Mesh(cardShape(SLIDE_RATIO), new THREE.MeshBasicMaterial({ map: dot() }));

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    // Lets the drawing tools photograph the space like any other 3D view.
    this.canvas.dataset.webglCapture = '1';
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'block' });
    this.css = new CSS3DRenderer();
    Object.assign(this.css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    this.css.domElement.setAttribute('data-capture-ignore', '1');
    this.wallpaper.onReady = () => this.invalidate();
    this.ambience.onReady = () => this.invalidate();
    host.append(this.wallpaper.canvas, this.ambience.canvas, this.css.domElement, this.canvas, this.reticle.el);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x4a5568, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(4, 6, 9);
    this.scene.add(sun, this.camera);
    this.scene.children.forEach((x) => { if ((x as THREE.Light).isLight) x.layers.enable(FOCUS_LAYER); });
    this.stars = makeStars();
    this.glints = makeGlints(this.stars);
    this.stars.add(this.glints);
    this.fabric = makeFabric();
    this.scene.add(this.stars, this.fabric, this.sparks.points);
    this.camera.add(this.warp);
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 }));
    this.outline.visible = false;
    this.outline.matrixAutoUpdate = false;
    this.scene.add(this.outline);

    this.gizmo = new TransformControls(this.camera, host);
    this.gizmo.setSize(0.85);
    this.gizmoRoot = this.gizmo.getHelper();
    this.gizmoRoot.visible = false;
    this.gizmo.enabled = false;
    this.scene.add(this.gizmoRoot);
    const onChange = () => this.invalidate();
    const onDragging = (e: { value: unknown }) => { if (e.value) this.beginGizmo(); else this.endGizmo(); };
    const onObject = () => this.moveGizmo();
    this.gizmo.addEventListener('change', onChange);
    this.gizmo.addEventListener('dragging-changed', onDragging as never);
    this.gizmo.addEventListener('objectChange', onObject);

    this.warm = new Warm(this.renderer, this.scene, this.camera, () => !this.flight && !this.trip && !this.capturing, () => [...this.lens.samples(), { mesh: this.sample, toScreen: true }], () => [this.gizmoRoot], [this.page]);
    this.bindPointer();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    const lost = (e: Event) => { e.preventDefault(); };
    const back = () => { this.warm.forget(); this.nodes.forEach((n) => { n.key = ''; }); this.setScene(this.input); };
    this.canvas.addEventListener('webglcontextlost', lost);
    this.canvas.addEventListener('webglcontextrestored', back);
    // Whatever was written before the letters arrived is written again.
    void lettersReady().then(() => {
      if (this.dead) return;
      this.nodes.forEach((n) => { if (n.title) n.title.key = ''; if (n.o.kind === 'slide' || n.o.kind === 'note') n.key = ''; });
      this.setScene(this.input);
    });
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.offs.forEach((f) => f());
    this.gizmo.detach();
    this.gizmo.dispose();
    this.nodes.forEach((n) => this.dropNode(n));
    this.nodes.clear();
    this.scene.traverse((x) => freeObject(x));
    this.titles.scene.traverse((x) => freeObject(x));
    clearTimeout(this.calm);
    this.ambience.dispose();
    this.wallpaper.dispose();
    this.trip?.journey.dispose();
    this.warm.dispose();
    this.sample.geometry.dispose(); this.sample.material.dispose();
    freeObject(this.page);
    this.lens.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.css.domElement.remove();
    this.reticle.el.remove();
  }

  /* ---------------------------------------------------------------- *
   * Scene
   * ---------------------------------------------------------------- */

  setScene(input: SceneInput) {
    this.input = input;
    this.radii.clear();
    this.turns.clear();
    const count = new Map<string, number>();
    for (const p of input.objects.filter((o) => o.kind === 'planet' && !o.hidden).sort((a, b) => a.order - b.order)) { const i = count.get(p.courseId) ?? 0; count.set(p.courseId, i + 1); this.turns.set(p.id, i); }
    const seen = new Set<string>();
    // Parents first, so children always have somewhere to go.
    const rank = { galaxy: 0, planet: 1, slide: 2, star: 2, note: 2 };
    const list = [...input.objects].sort((a, b) => rank[a.kind] - rank[b.kind]);
    for (const o of list) {
      if (o.hidden && o.kind !== 'planet') continue;
      seen.add(o.id);
      let n = this.nodes.get(o.id);
      if (!n) {
        n = { o, group: new THREE.Group(), body: new THREE.Group(), key: '', title: null, open: 1, shownAs: '', tint: null, front: null, card: null, live: false, ratio: SLIDE_RATIO, detail: 'none', px: 0, leash: null };
        n.group.add(n.body);
        this.nodes.set(o.id, n);
      }
      n.o = o;
      const parent = (o.parentId && this.nodes.get(o.parentId)?.group) || (o.kind === 'galaxy' ? this.scene : this.nodes.get(this.galaxyOf(o.courseId))?.group) || this.scene;
      if (n.group.parent !== parent) parent.add(n.group);
      if (!(this.gizmo.dragging && this.selectedId === o.id)) {
        n.group.position.set(...o.pos);
        n.group.quaternion.set(...o.quat);
      }
      this.dress(n);
    }
    if (this.selectedId && !seen.has(this.selectedId)) this.select(null);
    this.nodes.forEach((n, id) => { if (!seen.has(id)) { this.dropNode(n); this.nodes.delete(id); } });
    this.scene.updateMatrixWorld(true);
    this.select(this.selectedId && this.nodes.has(this.selectedId) ? this.selectedId : null);
    this.lastLive = '\u0000';
    this.reticleFor = null;
    this.airs = []; this.walls = []; this.halls.clear();
    const pages = new Map<string, Node[]>();
    this.nodes.forEach((n) => {
      n.hall = undefined;
      const p = n.o.kind === 'slide' && n.o.parentId ? this.nodes.get(n.o.parentId) : undefined;
      if (p && isMuseum(p.o)) { const list = pages.get(p.o.id); if (list) list.push(n); else pages.set(p.o.id, [n]); }
    });
    pages.forEach((list, id) => {
      const planet = this.nodes.get(id)!;
      list.sort((a, b) => a.o.order - b.o.order);
      let reach = planet.o.size;
      list.forEach((n, i) => { n.hall = { id, spark: V().set(...sparkPlace(i, list.length)).multiplyScalar(planet.o.size), now: V() }; reach = Math.max(reach, Math.hypot(...n.o.pos) + n.o.size * 0.6); });
      this.halls.set(id, { n: planet, reach });
    });
    if (this.within.id && !this.halls.has(this.within.id)) this.within = { id: null, k: 0 };
    this.nodes.forEach((n) => {
      const planet = n.o.kind === 'planet' && !n.o.hidden;
      const look = planet && !this.skyless(n.o) ? this.lookFor(n.o) : undefined;
      const wall = planet ? n.o.wall : null;
      if (!look && !wall) return;
      // A sky belongs inside its planet. Outside there is open space, also round a planet without pages yet.
      if (isMuseum(n.o)) return;
      let reach = n.o.size * 1.6;
      this.nodes.forEach((c) => { if (c.o.parentId === n.o.id && c.o.kind === 'slide') reach = Math.max(reach, Math.hypot(...c.o.pos) + c.o.size * 0.6); });
      if (wall) this.walls.push({ n, wall, reach }); else if (look) this.airs.push({ n, look, reach });
    });
    this.weave();
    this.warm.soon();
    this.invalidate();
  }

  /** The sheet of space under the galaxies, dented by each of them. */
  private weave() {
    const wells: Well[] = [];
    this.nodes.forEach((n) => { if (n.o.kind === 'galaxy') { const p = n.group.getWorldPosition(V()); wells.push({ x: p.x, y: p.y, z: p.z, r: this.galaxyRadius(n.o.courseId) }); } });
    const key = `${this.backdrop}|${JSON.stringify(wells.map((w) => [w.x, w.y, w.z, w.r].map((v) => Math.round(v))))}`;
    if (key === this.sheetKey) return;
    this.sheetKey = key;
    if (this.sheet) { freeObject(this.sheet); this.sheet.removeFromParent(); this.sheet = null; }
    if (!wells.length) return;
    this.sheet = makeSheet(wells, this.backdrop === 'light' ? 0x64748b : 0x38a3c7);
    this.scene.add(this.sheet);
  }

  /** The nearest choice counts: a planet's own first, then what its course says. */
  private lookFor(o: SpaceObject) {
    const course = this.nodes.get(this.galaxyOf(o.courseId))?.o;
    // A course on plain light, or with a wallpaper meant for everywhere, has already said what is behind it.
    const free = !o.wall && (!course || course.backdrop === 'space' || course.backdrop === 'fabric' || (course.backdrop === 'wallpaper' && !!course.wall?.skies));
    return lookOf(o.look, course?.look ?? null, free ? this.turns.get(o.id) ?? 0 : null);
  }
  /** Its sky may give way to a wallpaper; the planet itself keeps its face. */
  private skyless(o: SpaceObject) {
    const course = this.nodes.get(this.galaxyOf(o.courseId))?.o;
    return !!o.wall || (course?.backdrop === 'wallpaper' && !!course.wall && !course.wall.skies);
  }

  /** The wallpaper behind a place, if one hangs there. */
  private wallAt(p: THREE.Vector3): { wall: Wall; amount: number; id: string; off: THREE.Vector3; near: number } | null {
    let found: { wall: Wall; amount: number; id: string; off: THREE.Vector3; near: number } | null = null;
    let closest = Infinity;
    this.nodes.forEach((n) => {
      if (n.o.kind !== 'galaxy') return;
      const r = this.galaxyRadius(n.o.courseId);
      const off = V().copy(p).sub(V().setFromMatrixPosition(n.group.matrixWorld)).divideScalar(r);
      const d = off.length();
      const trying = this.trying?.id === n.o.id ? this.trying.wall : null;
      // Courses lie side by side: the one you are looking at keeps its wallpaper, even from a step back.
      const rank = trying ? -1 : n.o.courseId === this.lastGalaxy && d < 6.4 ? d * 0.3 : d;
      if (rank >= closest) return;
      closest = rank;
      const wall = trying ?? (n.o.backdrop === 'wallpaper' ? n.o.wall : null);
      found = wall ? { wall, id: n.o.id, amount: 1 - ramp(d, 3.6, 6.4), off, near: 1 - ramp(d, 0.8, 2.8) } : null;
    });
    const course = found as { wall: Wall; amount: number; id: string; off: THREE.Vector3; near: number } | null;
    let planet: typeof course = null;
    closest = Infinity;
    for (const w of this.walls) {
      const off = V().copy(p).sub(V().setFromMatrixPosition(w.n.group.matrixWorld)).divideScalar(w.reach);
      const d = off.length();
      const amount = nearness(d, 1);
      if (d < closest && amount > (course ? 0.5 : 0.004)) { closest = d; planet = { wall: this.trying?.id === w.n.o.id ? this.trying.wall : w.wall, id: w.n.o.id, amount: course ? 1 : amount, off, near: 1 - ramp(d, 0.7, 1.8) }; }
    }
    const best = planet ?? course;
    return best && best.amount > 0.004 ? best : null;
  }
  /** While a slider is being moved. */
  previewWall(id: string, wall: Wall | null) { this.trying = wall ? { id, wall } : null; this.invalidate(); }
  private wallUrl(w: Wall) { return this.input.media.get(w.src)?.url ?? null; }

  /** Dark letters belong on this background. */
  private get bright() { return this.backdrop === 'light' || (!!this.hung && this.hung.amount > 0.5 && this.brightWall); }
  private brightWall = false;
  private toneKey = '';
  private tellTone(air: { look: Atmosphere; amount: number } | null) {
    let tone: Tone = this.backdrop === 'light' ? { mean: [226, 233, 241], low: 0.72, high: 0.98 } : this.backdrop === 'fabric' ? { mean: [38, 50, 70], low: 0.01, high: 0.06 } : { mean: [12, 18, 34], low: 0.002, high: 0.03 };
    const wall = this.wallpaper.tone;
    if (wall) tone = wall;
    if (air && air.amount > 0.5) {
      const s = air.look.sky;
      const seen = SKY_TONES[air.look.id];
      const c = [s.sky, s.horizon, s.ground].map((x) => x.map((v) => v * 255) as RGB);
      const l = c.map(luma).sort((a, b) => a - b);
      tone = seen ? { mean: seen.mean, low: seen.dark, high: seen.bright } : { mean: [0, 1, 2].map((i) => (c[0][i] + c[1][i] + c[2][i]) / 3) as RGB, low: l[0], high: l[2] };
    }
    const key = [tone.low, tone.high, ...tone.mean.map((v) => v / 255)].map((v) => v.toFixed(2)).join();
    if (key === this.toneKey || this.capturing) return;
    this.toneKey = key;
    this.events.onTone?.(tone);
    const bright = !!wall && (wall.low + wall.high) / 2 > 0.32;
    if (bright !== this.brightWall) { this.brightWall = bright; this.redress(); }
  }

  /** The sky at a place, and how strongly it is felt there. */
  private airAt(p: THREE.Vector3): { look: Atmosphere; amount: number; d: number } | null {
    let best: { look: Atmosphere; amount: number; d: number } | null = null;
    let closest = Infinity;
    if (this.airOn) for (const a of this.airs) {
      const d = V().setFromMatrixPosition(a.n.group.matrixWorld).distanceTo(p) / a.reach;
      if (d < closest) { closest = d; best = { look: a.look, amount: nearness(d, 1), d }; }
    }
    return best && best.amount > 0.004 ? best : null;
  }
  setAir(on: boolean) { if (this.airOn !== on) { this.airOn = on; this.invalidate(); } }

  private galaxyOf(courseId: string) {
    const g = this.input.objects.find((x) => x.kind === 'galaxy' && x.courseId === courseId);
    return g?.id ?? galaxyId(courseId);
  }

  private dropNode(n: Node) {
    if (n.card) { this.cssScene.remove(n.card); n.card.element.remove(); }
    // Children belong to other nodes: move them out before letting go.
    if (n.title) { this.titles.drop(n.title); n.title = null; }
    for (const c of [...n.group.children]) if (c !== n.body && c !== n.leash) n.group.remove(c);
    n.group.traverse((x) => freeObject(x));
    n.group.removeFromParent();
  }

  private clearBody(n: Node) {
    if (n.card && n.o.kind === 'star') { this.cssScene.remove(n.card); n.card.element.remove(); n.card = null; n.live = false; }
    n.body.traverse((x) => freeObject(x));
    n.body.clear();
    n.body.quaternion.identity();
    n.body.scale.setScalar(1);
    n.front = null;
    n.detail = 'none';
    n.shownAs = '';
  }

  /** Build or refresh what is drawn for one object. */
  private dress(n: Node) {
    const o = n.o;
    const m = o.mediaId ? this.input.media.get(o.mediaId) : undefined;
    const key = [o.kind, o.mediaId, m?.type, m?.name, m?.poster ? 1 : 0, o.color, o.kind === 'slide' ? `${o.label}|${this.input.topicText.get(o.topicId ?? '') ?? ''}|${JSON.stringify(this.input.topicInk(o.topicId ?? ''))}` : '', o.kind === 'note' ? o.label : '', o.kind === 'planet' ? `${o.hidden}|${this.lookFor(o)?.id ?? ''}` : ''].join('\u0001');
    if (n.key !== key) {
      n.key = key;
      this.clearBody(n);
      if (o.kind === 'slide') this.dressSlide(n);
      else if (o.kind === 'planet') this.dressPlanet(n, m);
      else if (o.kind === 'star') this.dressStar(n, m);
      else if (o.kind === 'note') this.dressNote(n);
      else n.body.add(makeSwirl(o.id));
    }
    if (o.kind === 'slide') n.body.scale.setScalar(o.size);
    else if (o.kind === 'planet') { n.body.scale.setScalar(o.size); n.body.quaternion.set(...o.modelQuat); }
    else if (o.kind === 'star') { n.body.scale.setScalar(o.size); n.body.quaternion.set(...(m?.type === 'model' ? o.modelQuat : [0, 0, 0, 1] as Quat)); }
    else if (o.kind === 'note') n.body.scale.setScalar(o.size);
    if (o.kind === 'planet' || o.kind === 'star') this.clearUp(n, o.see);

    const wantLabel = o.kind === 'galaxy' || (o.kind === 'planet' && !o.hidden) ? o.label : '';
    const dark = this.backdrop === 'wallpaper' ? this.bright : this.backdrop !== 'space';
    const titleKey = `${wantLabel}|${dark}`;
    if ((n.title?.key ?? `|${dark}`) !== titleKey) {
      if (n.title) { this.titles.drop(n.title); n.title = null; }
      if (wantLabel) { n.title = this.titles.make(wantLabel, o.kind === 'galaxy', dark); n.title.key = titleKey; }
    }
    // A note is tied to the point it explains.
    const wantLeash = o.kind === 'note' && o.pin ? JSON.stringify([o.pin, o.pos]) : '';
    if ((n.leash?.userData.key ?? '') !== wantLeash) {
      if (n.leash) { freeObject(n.leash); n.leash.removeFromParent(); n.leash = null; }
      if (wantLeash) {
        const inv = new THREE.Quaternion(...o.quat).invert();
        const pin = new THREE.Vector3(...o.pin!).sub(new THREE.Vector3(...o.pos)).applyQuaternion(inv);
        const g = new THREE.BufferGeometry().setFromPoints([V(), pin]);
        n.leash = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xfb923c }));
        n.leash.userData.key = wantLeash;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfb923c }));
        dot.position.copy(pin);
        n.leash.add(dot);
        n.group.add(n.leash);
      }
    }
  }

  private seen = new WeakMap<Node, string>();
  private clearUp(n: Node, see: number) {
    if (!see && !this.seen.get(n)) return;
    const key = `${see}|${n.key}|${n.detail}`;
    if (this.seen.get(n) === key) return;
    this.seen.set(n, key);
    glaze(n.body, see);
    n.shownAs = '';
  }
  /** While a slider is being moved. */
  preview(id: string, see: number) { const n = this.nodes.get(id); if (n) { this.clearUp(n, see); this.invalidate(); } }

  private dressSlide(n: Node) {
    const o = n.o;
    const g = cardShape(SLIDE_RATIO);
    n.ratio = SLIDE_RATIO;
    const ink = this.input.topicInk(o.topicId ?? '');
    // Blank paper first; the writing follows a few slides per frame.
    n.front = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: ink.paper }));
    n.toDraw = { front: true, back: true };
    const clear = (ink.alpha ?? 1) < 1;
    (n.front.material as THREE.Material).userData.clear = clear;
    if (clear) { (n.front.material as THREE.Material).transparent = true; (n.front.material as THREE.Material).opacity = 0.999; (n.front.material as THREE.Material).depthWrite = false; }
    n.front.userData = { id: o.id, picture: n.front.material, hole: punch() };
    // Seen from behind, a slide is a plain card with its title, not mirror writing.
    const back = new THREE.Mesh(g.clone(), new THREE.MeshBasicMaterial({ color: '#94a3b8' }));
    back.rotation.y = Math.PI;
    back.position.z = -0.002;
    back.userData = { id: o.id, back: true };
    // A white slide needs an edge to stand out from light surroundings.
    const edge = new THREE.Mesh(cardShape(SLIDE_RATIO).scale(1.004, 1.007, 1), new THREE.MeshBasicMaterial({ color: 0xb8c4d4 }));
    edge.position.z = -0.001;
    edge.userData = { id: o.id, edge: !clear };
    edge.visible = this.bright && !clear;
    n.body.add(n.front, edge, back);
    n.live = false;
  }

  private dressPlanet(n: Node, m?: MediaInfo) {
    if (n.o.hidden) return;
    n.ratio = 1;
    // A lesson or a film as a planet is a globe with its picture inside.
    const globe = !!m && (m.type === 'lesson' || m.type === 'video');
    if (m && !globe && m.type !== 'model' && m.type !== 'image') { this.dressStar(n, m); return; }
    const plain = !m || globe;
    const look = this.lookFor(n.o)?.ball;
    const whole = this.lookFor(n.o);
    if (plain && whole) {
      const ready = () => this.invalidate();
      if (whole.id === 'hole') { n.body.add(makeHole(n.o.id, ready)); return; }
      n.body.add(makeGlobe(n.o.id, whole, n.o.color, this.clock, ready), makeAir(n.o.color ?? whole.ball.glow, whole.ball.style === 'star'));
      if (whole.ball.ring) n.body.add(makeRing(whole.ball));
      return;
    }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...(plain ? { map: planetTexture(n.o.id, n.o.color) } : { color: 0x64748b, transparent: true, opacity: m!.type === 'model' ? 0.18 : 1 }) });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 32), mat);
    ball.userData = { id: n.o.id, stand: true };
    n.body.add(ball);
    if (look) {
      if (m?.type !== 'model') n.body.add(makeAir(look.glow));
      if (look.ring) n.body.add(makeRing(look));
    } else if (plain) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.66, 96), new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide, transparent: true, opacity: 0.35, depthWrite: false }));
      ring.rotation.x = Math.PI / 2.3;
      n.body.add(ring);
    }
  }

  private dressStar(n: Node, m?: MediaInfo) {
    n.ratio = m?.type === 'model' ? 1 : SLIDE_RATIO;
    if (m?.type === 'model') { this.dressPlanet(n, m); return; }
    const tex = iconPicture(m?.name ?? 'Missing file', m ? (m.type === 'document' && isWordName(m.fileName) ? 'word' : m.type) : 'missing');
    n.front = new THREE.Mesh(cardShape(SLIDE_RATIO), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true }));
    (n.front.material as THREE.Material).userData.clear = true;
    n.front.userData.id = n.o.id;
    n.body.add(n.front);
  }

  private dressNote(n: Node) {
    const pic = textPicture(n.o.label || 'Note', { note: true, dark: false });
    n.ratio = pic.h / pic.w;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: pic.texture, transparent: true }));
    s.scale.set(1, n.ratio, 1);
    s.userData.id = n.o.id;
    s.renderOrder = 5;
    n.body.add(s);
  }

  private drawnThisFrame = 0;
  /** Draw the side of a slide that faces the camera, within a budget per frame. */
  private write(n: Node, at: THREE.Vector3) {
    const todo = n.toDraw;
    if (!todo || (!todo.front && !todo.back) || n.px < 5) return;
    const facing = V().set(0, 0, 1).applyQuaternion(n.group.getWorldQuaternion(new THREE.Quaternion())).dot(V().copy(this.camera.position).sub(at)) > 0;
    const side = facing ? 'front' : 'back';
    if (!todo[side]) return;
    if (this.drawnThisFrame >= 16) { this.invalidate(); return; }
    this.drawnThisFrame += 1;
    todo[side] = false;
    const title = n.o.label || 'Untitled';
    const mesh = facing ? n.front : n.body.children.find((c) => c.userData.back) as THREE.Mesh | undefined;
    if (!mesh) return;
    const mat = (facing ? mesh.userData.picture : mesh.material) as THREE.MeshBasicMaterial;
    mat.map = facing ? slidePicture(title, this.input.topicText.get(n.o.topicId ?? '') ?? '', this.input.topicInk(n.o.topicId ?? '')) : slidePicture(title, '', { paper: '#94a3b8', ink: '#0f172a' });
    mat.color.set(0xffffff);
    mat.userData.base = undefined;
    n.shownAs = '';
    mat.needsUpdate = true;
    this.invalidate();
  }

  /** Swap a stand-in for the real picture or model once it is worth it. */
  private refine(n: Node) {
    const m = n.o.mediaId ? this.input.media.get(n.o.mediaId) : undefined;
    if (m && n.detail === 'failed' && n.failedSrc !== (m.type === 'image' || m.type === 'model' ? m.url : m.poster)) n.detail = 'none';
    if (!m || n.detail !== 'none' || n.o.hidden) return;
    const key = n.key;
    const stale = () => this.dead || n.key !== key || !this.nodes.has(n.o.id);
    if (m.type === 'model') {
      if (n.px < 26) return;
      n.detail = 'loading';
      // One at a time: opening several scans together would stall the view.
      this.modelQueue = this.modelQueue.then(async () => {
        if (stale()) return;
        try {
          const model = await loadModel(m.url, m.fileName, this.renderer);
          if (!stale()) await this.warm.first(model);
          if (stale()) { model.traverse((x) => freeObject(x)); return; }
          n.body.traverse((x) => freeObject(x));
          n.body.clear();
          model.traverse((x) => { x.userData.id = n.o.id; });
          n.body.add(model);
          const look = n.o.kind === 'planet' ? this.lookFor(n.o)?.ball : undefined;
          if (look?.ring) n.body.add(makeRing(look));
          n.shownAs = '';
          n.detail = 'ready';
          this.clearUp(n, n.o.see);
          this.trimModels();
          this.warm.soon();
        } catch (err) {
          console.warn('[space] model could not be opened', m.name, err);
          n.detail = 'failed'; n.failedSrc = m.url;
        }
        this.invalidate();
      });
      return;
    }
    const src = m.type === 'image' ? m.url : m.poster;
    if (!src || n.px < 14) return;
    n.detail = 'loading';
    loadPicture(src).then((pic) => {
      if (stale()) { pic.texture.dispose(); return; }
      n.detail = 'ready';
      if (n.o.kind === 'planet' && (m.type === 'lesson' || m.type === 'video')) {
        const ball = n.body.children[0] as THREE.Mesh;
        (ball.material as THREE.MeshStandardMaterial).map?.dispose();
        (ball.material as THREE.Material).dispose();
        ball.material = new THREE.MeshMatcapMaterial({ matcap: globePicture(pic.texture.image as HTMLCanvasElement) });
        pic.texture.dispose();
        n.shownAs = '';
        this.clearUp(n, n.o.see);
      } else if (n.o.kind === 'planet' && m.type === 'image') {
        const ball = n.body.children[0] as THREE.Mesh;
        const mat = ball.material as THREE.MeshStandardMaterial;
        mat.map = pic.texture; mat.color.set(0xffffff); mat.transparent = false; mat.needsUpdate = true;
      } else if (n.front) {
        const mat = n.front.material as THREE.MeshBasicMaterial;
        mat.map?.dispose();
        mat.map = pic.texture; mat.needsUpdate = true;
        n.ratio = pic.h / pic.w;
        n.front.geometry.dispose();
        n.front.geometry = cardShape(n.ratio);
        n.shownAs = '';
        if (m.type !== 'image') {
          const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: iconPicture('', m.type), transparent: true }));
          badge.material.userData.clear = true;
          badge.position.z = 0.004;
          badge.userData.id = n.o.id;
          n.body.add(badge);
        }
      }
      this.warm.soon();
      this.invalidate();
    }).catch(() => { n.detail = 'failed'; n.failedSrc = src; });
  }

  /** Keep memory bounded: put the smallest models on screen back to a stand-in. */
  private trimModels() {
    const ready = [...this.nodes.values()].filter((n) => n.detail === 'ready' && this.input.media.get(n.o.mediaId ?? '')?.type === 'model').sort((a, b) => a.px - b.px);
    while (ready.length > MAX_MODELS) { const n = ready.shift()!; n.key = ''; this.dress(n); }
  }

  setBackdrop(b: Backdrop) {
    if (this.backdrop === b) return;
    this.backdrop = b;
    this.redress();
    this.weave();
    this.invalidate();
  }

  /** Edges and titles follow how bright it is behind them. */
  private redress() {
    this.nodes.forEach((n) => n.body.children.forEach((c) => { if (c.userData.edge) c.visible = this.bright; }));
    this.nodes.forEach((n) => this.dress(n));
  }

  /** What hangs or drifts behind the view; returns the sky for the stars and the sheet. */
  private behind() {
    const hall = this.within.id && this.within.k > 0.002 ? this.halls.get(this.within.id) : undefined;
    const out = hall ? 1 - this.within.k : 1;
    let air = this.airAt(this.camera.position);
    let wall = this.wallAt(this.camera.position);
    if (hall) {
      // Inside a planet its own sky is all there is, whatever lies next door.
      const o = hall.n.o;
      const look = this.airOn && !this.skyless(o) ? this.lookFor(o) : undefined;
      const own = this.trying?.id === o.id ? this.trying.wall : o.wall;
      const off = V().copy(this.camera.position).sub(V().setFromMatrixPosition(hall.n.group.matrixWorld)).divideScalar(hall.reach);
      air = look ? { look, amount: this.within.k, d: 0 } : air && air.amount * out > 0.004 ? { ...air, amount: air.amount * out } : null;
      if (own) { wall = { wall: own, id: o.id, amount: wall ? 1 : this.within.k, off, near: 1 }; air = null; }
    }
    // A planet with a wallpaper of its own keeps the sky of its neighbour out.
    const hung = wall;
    const own = air && hung && this.walls.find((w) => w.n.o.id === hung.id);
    if (own && air && wall) {
      const d = V().setFromMatrixPosition(own.n.group.matrixWorld).distanceTo(this.camera.position) / own.reach;
      air.amount *= 1 - wall.amount * ramp(air.d - d, -0.2, 0.3);
    }
    this.hung = wall;
    this.veil = Math.max(air?.amount ?? 0, wall?.amount ?? 0);
    return { air, wall };
  }

  /* ---------------------------------------------------------------- *
   * Drawing one frame
   * ---------------------------------------------------------------- */

  invalidate() {
    if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => this.frame());
  }

  private calm = 0;
  private frame() {
    this.raf = 0;
    if (this.dead) return;
    if (this.flight && !this.capturing) this.stepFlight();
    if (this.trip && !this.capturing) this.stepTrip();
    const swaying = this.stepSway();
    const crossing = this.capturing ? false : this.stepWithin();
    if (!this.reducedMotion) this.clock.value = performance.now() / 1000;
    const focusing = this.stepLens();
    const giving = this.stepGive();
    this.aim();
    if (this.give.y) this.camera.position.addScaledVector(V().set(0, 1, 0).applyQuaternion(this.pose.quat), this.give.y / this.pixelsFrom(this.pose.dist, 1));
    this.camera.updateMatrixWorld(true);
    this.scene.updateMatrixWorld();
    const { air, wall } = this.behind();
    this.wallpaper.still = this.reducedMotion || this.capturing;
    // Behind a sky that is fully there, nobody sees the wallpaper.
    this.wallpaper.set(wall && !(air && air.amount > 0.99) ? wall.wall : null, wall ? this.wallUrl(wall.wall) : null, wall?.amount ?? 0, this.camera, wall?.off ?? V(), wall?.near ?? 0, this.lensAmount * 1.6);
    this.tellTone(air);
    this.ambience.still = this.reducedMotion;
    const page = this.settled?.kind === 'object' ? this.nodes.get(this.settled.id)?.o.kind === 'slide' : false;
    const k = this.within.k;
    this.ambience.set(air?.look ?? null, air?.amount ?? 0, this.facingIn(), Math.tan((FOV * Math.PI) / 360), this.camera.aspect, { soft: page || this.lensAmount > 0.6 ? this.lensAmount * 0.85 : 0, entering: k > 0 && k < 1 && !this.trip ? Math.sin(Math.PI * k) : 0, dim: this.softFocus && this.within.id ? this.lensAmount : 0 });
    this.measure();
    this.surround(Math.max(air?.amount ?? 0, wall?.amount ?? 0));
    this.placeOutline();
    this.placeWarp();
    this.placeReticle();
    this.paint();
    const naming = this.placeTitles();
    this.renderer.autoClear = false;
    this.renderer.render(this.titles.scene, this.titles.camera);
    if (this.trip && !this.capturing) this.trip.journey.render(this.renderer, Math.min(1, (performance.now() - this.trip.start) / this.trip.ms), this.camera.aspect);
    this.renderer.autoClear = true;
    this.css.render(this.cssScene, this.camera);
    if ((this.flight || this.trip || naming || focusing || giving || crossing) && !this.capturing) this.invalidate();
    // A slow sway needs no more pictures than a film, and leaves the laptop cool.
    else if (swaying && !this.capturing && !this.calm) this.calm = window.setTimeout(() => { this.calm = 0; this.invalidate(); }, 26);
  }

  private aim() {
    this.camera.quaternion.copy(this.pose.quat);
    this.camera.position.set(0, 0, 1).applyQuaternion(this.pose.quat).multiplyScalar(this.pose.dist).add(this.pose.target);
    this.camera.near = Math.max(0.001, this.pose.dist * 0.002);
    this.camera.updateProjectionMatrix();
  }

  /** Stars, fabric and the sheet of space round the camera. */
  private surround(amount: number) {
    this.stars.position.copy(this.camera.position);
    this.stars.visible = (this.backdrop === 'space' || this.backdrop === 'wallpaper') && this.veil < 0.99;
    // Out of focus they are soft lights; too many of those would be a pattern of their own.
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - this.veil) * (1 - 0.55 * this.lensAmount);
    this.fabric.position.copy(this.camera.position);
    this.fabric.visible = this.backdrop === 'fabric';
    if (this.sheet) {
      // Seen from afar it is a map; among the slides it fades to a hint.
      const m = this.sheet.material as THREE.LineBasicMaterial;
      const far = Math.min(1, Math.max(0, (this.pose.dist - 25) / 90));
      m.opacity = this.backdrop === 'fabric' ? 0.3 + far * 0.5 : 0.05 + far * 0.4;
      m.opacity *= 1 - amount;
    }
  }

  private paint() {
    // Pages seen as stars stay points of light, whatever else is out of focus.
    this.sparks.points.layers.set(this.lensAmount > 0.004 && this.lensOn ? FOCUS_LAYER : 0);
    this.glints.visible = this.lensAmount > 0.004;
    (this.glints.material as THREE.PointsMaterial).opacity = this.lensAmount * 0.34 * (1 - this.veil);
    (this.glints.material as THREE.PointsMaterial).size = (8 + this.lensAmount * 30) * (this.h / 1000) * this.renderer.getPixelRatio();
    // Inside a planet the sky blurs itself, and there is nothing else to blur.
    if (this.within.id && this.within.k > 0.98) { const keep = this.camera.layers.mask; this.camera.layers.enable(FOCUS_LAYER); this.renderer.render(this.scene, this.camera); this.camera.layers.mask = keep; }
    else if (this.lensAmount > 0.004 && this.lensOn) this.lens.render(this.renderer, this.scene, this.camera, this.lensAmount, this.backdrop === 'light' ? 0.14 : this.hung && this.hung.amount > 0.5 ? (this.brightWall ? 0.05 : 0.14) : 0.42 - this.veil * 0.2);
    else this.renderer.render(this.scene, this.camera);
  }

  /** One picture of a view, sky and all, without anybody noticing. */
  private still(pose: Pose, courseId: string | null, inside?: string | null): THREE.WebGLRenderTarget {
    const keep = { within: this.within, pose: this.pose, home: this.lastGalaxy, veil: this.veil, hung: this.hung, capturing: this.capturing, mask: this.camera.layers.mask };
    if (inside !== undefined) this.within = { id: inside, k: inside ? 1 : 0 };
    this.pose = pose; this.lastGalaxy = courseId ?? this.lastGalaxy; this.capturing = true; this.peeking = true;
    this.aim();
    this.camera.updateMatrixWorld(true);
    this.scene.updateMatrixWorld();
    const { air, wall } = this.behind();
    const cloth = wall ? this.wallpaper.picture(wall.wall, this.wallUrl(wall.wall), this.camera, wall.off, wall.near) : null;
    const sky = air ? this.ambience.picture(air.look, this.facingIn(), Math.tan((FOV * Math.PI) / 360), this.camera.aspect) : null;
    const course = this.input.objects.find((o) => o.kind === 'galaxy' && o.courseId === courseId);
    const back = backgroundOf(course?.backdrop ?? this.backdrop, sky, air?.amount ?? 0, cloth, wall?.amount ?? 0);
    this.measure();
    this.surround(Math.max(air?.amount ?? 0, wall?.amount ?? 0));
    const extras = [this.outline, this.gizmoRoot, this.warp, this.glints].map((x) => { const was = x.visible; x.visible = false; return () => { x.visible = was; }; });
    const target = new THREE.WebGLRenderTarget(Math.max(2, Math.round(this.w)), Math.max(2, Math.round(this.h)), { type: THREE.HalfFloatType, samples: 2 });
    this.camera.layers.enable(FOCUS_LAYER);
    this.scene.background = back;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.scene.background = null;
    back.dispose();
    extras.forEach((f) => f());
    this.camera.layers.mask = keep.mask;
    this.within = keep.within; this.pose = keep.pose; this.lastGalaxy = keep.home; this.veil = keep.veil; this.hung = keep.hung; this.capturing = keep.capturing; this.peeking = false;
    return target;
  }
  private peeking = false;

  /** Leave room around what you arrive at, so there is something to be out of focus. */
  setRoomy(on: boolean) {
    if (this.roomy === on) return;
    this.roomy = on;
    if (this.settled) this.jump(this.settled); else if (this.flight) this.retarget();
  }
  private roomy = false;

  setSoftFocus(on: boolean) { if (this.softFocus !== on) { this.softFocus = on; this.invalidate(); } }

  /** Pull focus onto what the camera is arriving at, and let go when it leaves. */
  private stepLens() {
    if (this.capturing) return false;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, now - this.lensTime) / 1000);
    this.lensTime = now;
    const f = this.flight;
    const near = this.trip?.there ? this.trip.target : f ? ((now - f.start) / f.ms > 0.62 ? f.target : null) : this.settled;
    const n = this.softFocus && near?.kind === 'object' ? this.nodes.get(near.id) : undefined;
    const want = n?.o.id ?? null;
    // One thing at a time: let go of the last subject before taking the next.
    if (want && want !== this.lensOn && this.lensAmount < 0.08) { this.focusOn(null); this.focusOn(want); }
    // A page takes all the attention. Around a planet its pages stay recognisable,
    // and around a course it is the other courses that fall back.
    const goal = n && want === this.lensOn ? (n.o.kind === 'planet' ? 0.45 : n.o.kind === 'galaxy' ? 0.6 : 1) : 0;
    this.lensAmount += (goal - this.lensAmount) * (this.reducedMotion ? 1 : 1 - Math.exp(-dt * (goal ? LENS_SPEED : LENS_SPEED * 1.8)));
    if (Math.abs(goal - this.lensAmount) < 0.004) this.lensAmount = goal;
    if (!this.lensAmount && !goal && this.lensOn) { this.focusOn(null); this.lens.release(); }
    else if (this.lensOn) this.focusOn(this.lensOn);
    return this.lensAmount !== goal || (!!want && want !== this.lensOn);
  }

  private focusOn(id: string | null) {
    const n = this.nodes.get(id ?? this.lensOn ?? '');
    // Pages travel inside their planet's group, so a planet is its body alone.
    (n?.o.kind === 'planet' ? n.body : n?.group)?.traverse((x) => x.layers.set(id ? FOCUS_LAYER : 0));
    this.lensOn = n && id ? id : null;
  }

  private inFocus(n: Node) {
    if (n.o.id === this.lensOn) return true;
    const subject = this.nodes.get(this.lensOn ?? '')?.o;
    return subject?.kind === 'galaxy' && subject.courseId === n.o.courseId;
  }

  /** The end of the path: the view gives a little and springs back. */
  nudge(dir: 1 | -1) {
    if (this.reducedMotion || this.frozen || this.flight) return;
    this.give.v += -dir * 900;
    this.give.t = performance.now();
    this.invalidate();
  }

  private stepGive() {
    const g = this.give;
    if (!g.y && !g.v) return false;
    const now = performance.now();
    const dt = Math.min(0.034, Math.max(0, now - g.t) / 1000) / 6;
    g.t = now;
    const w = 15;
    for (let i = 0; i < 6; i++) { g.v += (-w * w * g.y - 2 * 0.72 * w * g.v) * dt; g.y += g.v * dt; }
    if (this.capturing || (Math.abs(g.y) < 0.15 && Math.abs(g.v) < 4)) { g.y = 0; g.v = 0; }
    this.host.style.setProperty('--space-give', `${g.y.toFixed(2)}px`);
    return !!(g.y || g.v);
  }

  private stepSway() {
    const t = this.settled;
    if (!this.sway || !t || this.flight || this.frozen || this.capturing || this.reducedMotion || document.hidden) { this.swayFrom = null; return false; }
    const o = t.kind === 'object' ? this.nodes.get(t.id)?.o : null;
    const model = !!o && this.input.media.get(o.mediaId ?? '')?.type === 'model';
    const reach = t.kind === 'universe' ? 12 : o?.kind === 'galaxy' ? 9 : o?.kind === 'planet' || model ? 26 : 0;
    if (!reach) return false;
    this.swayFrom ??= { quat: this.pose.quat.clone(), start: performance.now() };
    const s = (performance.now() - this.swayFrom.start) / 1000;
    const period = 26;
    // Rests again after a few turns: nobody is watching a screen left alone.
    const angle = s > period * 5 ? 0 : Math.sin((s / period) * Math.PI * 2) * reach * (Math.PI / 180);
    this.pose.quat.copy(this.swayFrom.quat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle));
    return s <= period * 5;
  }

  /** Streaks of light on the way from one course to another. */
  private placeWarp() {
    const f = this.flight;
    const far = !!f && !this.capturing && f.from.target.distanceTo(f.to.target) > 40;
    this.warp.visible = far && !this.bright;
    if (!f || !this.warp.visible) return;
    const k = Math.min(1, (performance.now() - f.start) / f.ms);
    this.warp.scale.setScalar(this.camera.near * 40);
    stretchWarp(this.warp, k, Math.sin(Math.PI * k));
  }

  /** Brackets and a caption around what the pointer is on. */
  private placeReticle() {
    const { el, title, detail } = this.reticle;
    const id = this.hoverId;
    const n = id ? this.nodes.get(id) : null;
    const free = !!n && !this.flight && !this.trip && !this.frozen && !this.capturing && !this.gizmo.dragging && this.selectedId !== id && !(this.settled?.kind === 'object' && this.settled.id === id);
    if (!n || !free || !this.events.describe) { el.style.display = 'none'; return; }
    const spark = !!n.hall && n.open < 0.6;
    const at = spark ? n.hall!.now.clone() : n.group.getWorldPosition(V());
    const galaxy = n.o.kind === 'galaxy';
    const w = spark ? 34 : this.pixels(galaxy ? this.galaxyRadius(n.o.courseId) * 2 : n.o.size, at) * 1.08 + 12;
    const h = galaxy ? w * 0.8 : w * n.ratio;
    at.project(this.camera);
    if (w > this.w * 0.85 || at.z > 1) { el.style.display = 'none'; return; }
    if (this.reticleFor !== id) {
      const text = this.events.describe(n.o.id);
      this.reticleFor = id;
      title.textContent = text?.title ?? '';
      detail.textContent = text?.detail ?? '';
    }
    Object.assign(el.style, { display: 'block', width: `${w}px`, height: `${h}px`, transform: `translate(${((at.x + 1) / 2) * this.w - w / 2}px, ${((1 - at.y) / 2) * this.h - h / 2}px)` });
  }

  /** Pixels covered by `size` world units at a point. */
  private pixels(size: number, at: THREE.Vector3) { return this.pixelsFrom(this.camera.position.distanceTo(at), size); }
  private pixelsFrom(d: number, size: number) {
    return (size / Math.max(d, 1e-4)) * (this.h / (2 * Math.tan((FOV * Math.PI) / 360)));
  }

  private wishes: Wish[] = [];
  private things: Box[] = [];
  private placeTitles() {
    // While presenting, what you arrive at is announced on its own.
    const strength = this.trip ? 0 : Math.max(0, 1 - this.lensAmount * 1.7) * (this.flight && this.flight.from.target.distanceTo(this.flight.to.target) > 40 ? 0 : 1);
    const all = [...this.nodes.values()].map((n) => n.title).filter((t): t is Title => !!t);
    return this.titles.place(all, this.wishes, this.things, this.w, this.h, strength, this.reducedMotion || this.capturing);
  }

  /** A page of glass that is shown in full by the host: what is behind it must be seen, not a second copy. */
  setFaced(id: string | null) {
    if (this.faced === id) return;
    for (const n of [this.nodes.get(this.faced ?? ''), this.nodes.get(id ?? '')]) if (n) n.shownAs = '';
    this.faced = id;
    this.invalidate();
  }
  private faced: string | null = null;

  /** Page or point of light, and how much of the light reaches it. */
  private show(n: Node, open: number, dim: number) {
    n.open = open;
    const key = `${open.toFixed(2)}|${dim.toFixed(2)}`;
    if (n.shownAs === key) return;
    n.shownAs = key;
    n.body.visible = open > 0.01 && n.o.id !== this.faced;
    n.body.traverse((x) => {
      const mat = (x.userData.picture ?? (x as THREE.Mesh).material) as THREE.MeshBasicMaterial | undefined;
      if (!mat?.color) return;
      const base = (mat.userData.base ??= mat.color.clone()) as THREE.Color;
      mat.color.copy(base).multiplyScalar(dim);
      const own = (mat.userData.own ??= { opacity: mat.opacity, clear: mat.transparent }) as { opacity: number; clear: boolean };
      mat.opacity = open * own.opacity;
      const clear = open < 1 || own.clear || !!mat.userData.clear;
      if (mat.transparent !== clear) { mat.transparent = clear; mat.needsUpdate = true; }
    });
  }

  private measure() {
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const at = V();
    const normal = V();
    const ball = new THREE.Sphere();
    const live: Node[] = [];
    let nearest: string | null = null;
    let nearestD = Infinity;
    this.drawnThisFrame = 0;
    const subject = this.nodes.get(this.lensOn ?? '');
    const subjectAway = subject ? subject.group.getWorldPosition(V()).distanceTo(this.camera.position) : 0;
    this.sparks.begin();
    this.wishes = []; this.things = [];
    const home = this.lastGalaxy;
    // Inside a course, the others are scenery: they shine, but do not call out their names.
    const homeNode = home ? this.nodes.get(this.galaxyOf(home)) : undefined;
    const homePx = homeNode ? this.pixels(this.galaxyRadius(home!), V().setFromMatrixPosition(homeNode.group.matrixWorld)) : 0;
    const inside = homePx >= 330;
    // Their planets fade away as you come in, and only a breath of their star dust stays in the distance.
    const others = 1 - ramp(homePx, 200, 340);
    const scr = V();
    const dpr = this.renderer.getPixelRatio();
    const onScreen = () => { scr.copy(at).project(this.camera); return scr.z < 1 ? { x: ((scr.x + 1) / 2) * this.w, y: ((1 - scr.y) / 2) * this.h } : null; };
    this.nodes.forEach((n) => {
      at.setFromMatrixPosition(n.group.matrixWorld);
      const own = n.hall && n.hall.id === this.within.id ? this.within.k : 0;
      const spread = n.hall ? ramp(own, 0.12, 0.82) : 1;
      if (n.hall) {
        // From outside it is a spark near its planet; on the way in it flies out to its place and opens.
        const planet = this.nodes.get(n.hall.id)!;
        at.lerp(V().copy(n.hall.spark).applyMatrix4(planet.group.matrixWorld), 1 - spread);
        n.hall.now.copy(at);
      }
      // Whatever is not in here with you is out of sight.
      const apart = this.within.id && n.o.id !== this.within.id && n.hall?.id !== this.within.id && n.o.parentId !== this.within.id ? 1 - ramp(this.within.k, 0, 0.55) : 1;
      const inView = frustum.intersectsSphere(ball.set(at, Math.max(n.o.size, 0.1)));
      n.px = this.pixels(n.o.size, at);
      if (n.o.kind === 'galaxy') {
        const d = this.pose.target.distanceTo(at);
        if (d < nearestD) { nearestD = d; nearest = n.o.courseId; }
        const r = this.galaxyRadius(n.o.courseId);
        const px = this.pixels(r, at);
        // The swirl shows a course from afar and gives way once you are inside.
        const before = n.o.courseId !== home && this.lensOn && at.distanceTo(this.camera.position) < subjectAway * 1.6 ? Math.max(0, 1 - this.lensAmount * 2.4) : 1;
        const swirl = n.body.children[0] as THREE.Points | undefined;
        if (swirl) {
          swirl.scale.setScalar(r * 1.35);
          const m = swirl.material as THREE.PointsMaterial;
          m.opacity = Math.max(0, Math.min(1, 1.6 - px / (this.h * 0.2))) * (this.bright ? 0.55 : 0.8) * (1 - this.veil) * apart * before * (n.o.courseId === home ? 1 : (1 - 0.8 * this.lensAmount) * (0.13 + 0.87 * others));
          swirl.visible = m.opacity > 0.01;
        }
        const p = n.title && !inside && apart > 0.5 && px < 330 && px > 6 ? onScreen() : null;
        if (p) this.wishes.push({ title: n.title!, ...p, r: px * 0.8, size: px > 60 ? 22 : 18, strong: true, above: true });
        return;
      }
      const foreign = n.o.courseId !== home;
      // The planet itself opens round you, unless something stands in the middle of it.
      const round = n.o.kind === 'planet' && this.halls.has(n.o.id);
      const shell = round && n.o.id === this.within.id && !this.standing(n) ? 1 - ramp(this.within.k, 0.02, 0.42) : apart;
      if (inView && n.o.kind === 'planet' && !n.o.hidden && shell > 0.5) {
        const p = n.px > (foreign ? 60 : 24) ? onScreen() : null;
        if (p) {
          this.things.push({ x: p.x - n.px / 2, y: p.y - n.px / 2, w: n.px, h: n.px });
          if (n.title && (!foreign || others > 0.5) && !(this.within.id === n.o.id && this.within.k > 0.3) && n.px < this.h * 0.62 && !(this.softFocus && n.o.id === this.lensOn)) this.wishes.push({ title: n.title, ...p, r: n.px / 2, size: n.px > 90 ? 17 : 15, strong: false, above: false });
        }
      }
      // Out of its hall a page is only a star, and its star may be off screen while the place it hung is not.
      if (n.hall && own < 0.02 && n.open) this.show(n, 0, 1);
      if (!inView) return;
      // Other courses do not shine through a daylight sky.
      // Nor do they pass in front of what you are looking at.
      const clear = (foreign ? others * Math.max(0, 1 - this.veil * 1.25) * (1 - 0.8 * this.lensAmount) * (this.lensOn && at.distanceTo(this.camera.position) < subjectAway * 1.6 ? Math.max(0, 1 - this.lensAmount * 2.4) : 1) : 1) * shell;
      if (n.o.kind === 'planet' && !n.o.hidden) this.show(n, clear, 1);
      if (clear < 0.02) { if (n.o.kind !== 'planet') this.show(n, 0, 1); return; }
      if (!opens(n) && n.o.kind !== 'planet') this.show(n, clear, 1);
      if (opens(n)) {
        const open = n.o.id === this.selectedId || (n.live && !n.hall) ? 1 : n.live && n.hall ? (own > 0.5 ? 1 : 0) : n.hall ? clear * ramp(own, 0.60, 0.97) * ramp(n.px, 14, 34) : clear * ramp(n.px, foreign ? 90 : 60, foreign ? 170 : 120);
        const px = n.hall ? this.pixels(n.o.size * (0.32 + 0.68 * spread), at) : n.px;
        // The real page is there from the start and only becomes visible; nothing stands in for it.
        const seen = n.hall && own < 0.97 ? ramp(own, 0.55, 0.95).toFixed(2) : '';
        if (n.card && n.veiled !== seen) { n.veiled = seen; n.card.element.style.opacity = seen; }
        if (open < 1 || (n.hall && own < 0.9)) this.sparks.add(at, n.tint ??= courseTint(n.o.courseId), Math.min(n.hall ? 15 + 12 * spread : 26, 6 + px * 0.42) * dpr, (n.hall ? 1 - ramp(own, 0.55, 0.9) : 1 - open) * clear * Math.min(1, 0.45 + px * 0.05) * (1 - this.veil * (foreign ? 1 : n.hall && own ? 0 : 0.4)));
        // Far pages take on the dark around them; the one you read is as bright as paper.
        const aside = this.lensOn && !this.inFocus(n) ? 1 - this.lensAmount * 0.45 : 1;
        this.show(n, open, (this.bright || own > 0 ? 1 : 0.62 + 0.38 * ramp(n.px, 50, 210)) * aside);
        if (open > 0.25 && n.px > 40) { const p = onScreen(); if (p) this.things.push({ x: p.x - n.px / 2, y: p.y - (n.px * n.ratio) / 2, w: n.px, h: n.px * n.ratio }); }
        if (open <= 0.01 && !(n.hall && own > 0.1)) return;
      }
      this.refine(n);
      if (n.o.kind === 'slide') this.write(n, at);
      if (n.o.kind === 'slide' && this.pixels(n.o.size, n.group.getWorldPosition(V())) >= (n.hall && this.flight?.target?.kind === 'object' && this.flight.target.id === n.o.id ? 60 : LIVE_PX) && (!n.hall || own > 0.1)) {
        normal.set(0, 0, 1).applyQuaternion(n.group.getWorldQuaternion(new THREE.Quaternion()));
        if (normal.dot(V().copy(this.camera.position).sub(at)) > 0) live.push(n);
      } else if (n.o.kind === 'star' && n.detail === 'ready' && n.px >= 90 && this.moving(n)) live.push(n);
    });
    this.sparks.end(this.bright);
    if (this.capturing) live.length = 0;
    live.sort((a, b) => b.px - a.px);
    const chosen = new Set(live.slice(0, MAX_LIVE).map((n) => n.o.id));
    this.nodes.forEach((n) => this.setLive(n, chosen.has(n.o.id)));
    const sig = [...chosen].sort().join();
    if (this.peeking) return;
    if (sig !== this.lastLive && !this.capturing) { this.lastLive = sig; this.events.onLive?.([...chosen]); }
    const now = performance.now();
    if (nearest !== this.lastGalaxy || now - this.lastCam > 120 || !this.flight) {
      this.lastCam = now; this.lastGalaxy = nearest;
      this.events.onCamera?.({ nearestGalaxy: nearest, angles: this.pose.quat.toArray() as Quat, dist: this.pose.dist });
    }
  }

  /** GIFs only move as real pictures, not as textures. */
  private moving(n: Node) {
    const m = this.input.media.get(n.o.mediaId ?? '');
    return m?.type === 'image' && /\.gif$/i.test(m.fileName);
  }

  private setLive(n: Node, live: boolean) {
    if (!n.front || (n.o.kind !== 'slide' && !n.card && !live)) return;
    if (live && n.o.kind === 'star' && !n.card) {
      const img = document.createElement('img');
      img.src = this.input.media.get(n.o.mediaId!)!.url;
      img.alt = '';
      Object.assign(img.style, { width: `${CARD_W}px`, height: `${CARD_W * n.ratio}px`, pointerEvents: 'none', borderRadius: `${CARD_W * CARD_CORNER}px` });
      img.style.setProperty('corner-shape', 'squircle');
      n.card = new CSS3DObject(img);
      n.card.matrixAutoUpdate = false;
      this.cssScene.add(n.card);
      const hole = punch();
      hole.side = THREE.DoubleSide;
      n.front.userData.picture = n.front.material;
      n.front.userData.hole = hole;
    }
    if (live && !n.card) {
      const el = document.createElement('div');
      Object.assign(el.style, { width: `${CARD_W}px`, height: `${CARD_H}px`, backfaceVisibility: 'hidden', pointerEvents: 'none' });
      el.dataset.spaceCard = n.o.id;
      n.card = new CSS3DObject(el);
      n.card.matrixAutoUpdate = false;
      this.cssScene.add(n.card);
    }
    if (n.card) {
      n.card.visible = live && n.o.id !== this.faced;
      // The blur is painted into the page itself, in a few steps, and then simply
      // moves along with it. On the card it would be worked out again for every frame.
      const haze = live && this.lensOn && !this.inFocus(n) ? Math.round(this.lensAmount * 4) * 6.5 : 0;
      if (n.haze !== haze) {
        n.haze = haze;
        const look = haze ? `blur(${haze}px) brightness(${(1 - (haze / 26) * 0.3).toFixed(2)})` : '';
        if (n.o.kind === 'slide') { n.card.element.style.setProperty('--haze', look || 'none'); n.card.element.toggleAttribute('data-hazy', !!look); } else n.card.element.style.filter = look;
      }
      if (live) {
        const k = n.o.size / CARD_W;
        n.card.matrix.copy(n.group.matrixWorld).multiply(new THREE.Matrix4().makeScale(k, k, k));
        n.card.matrixWorldNeedsUpdate = true;
      }
    }
    if (n.live !== live) {
      n.live = live;
      n.front.material = live ? n.front.userData.hole : n.front.userData.picture;
    }
  }

  /** The element a slide's HTML goes into. */
  cardElement(id: string): HTMLElement | null { return this.nodes.get(id)?.card?.element ?? null; }

  private placeOutline() {
    const id = this.selectedId ?? (this.canEdit ? this.hoverId : null);
    const n = id ? this.nodes.get(id) : null;
    // From inside a planet its own handles would only stand in front of its pages.
    const inside = !!n && n.o.kind === 'planet' && n.o.id === this.within.id && this.within.k > 0.5 && !this.standing(n);
    if (this.selectedId && n && this.gizmo.object) { this.gizmoRoot.visible = !inside; this.gizmo.enabled = !inside; }
    this.outline.visible = !!n && this.canEdit && n.o.kind !== 'galaxy' && !inside;
    if (!n || !this.outline.visible) return;
    const s = n.o.size * 1.03;
    const box = n.o.kind === 'planet' || this.input.media.get(n.o.mediaId ?? '')?.type === 'model';
    if (n.o.kind === 'note') {
      this.outline.matrix.compose(n.group.getWorldPosition(V()), this.pose.quat, new THREE.Vector3(s, s * n.ratio, 0.001));
    } else {
      this.outline.matrix.copy(n.group.matrixWorld).multiply(new THREE.Matrix4().makeScale(s, box ? s : s * n.ratio, box ? s : 0.001));
    }
    this.outline.matrixWorldNeedsUpdate = true;
    this.outline.updateMatrixWorld(true);
    (this.outline.material as THREE.LineBasicMaterial).opacity = this.selectedId ? 0.95 : 0.4;
  }

  setFrozen(on: boolean) { if (this.frozen !== on) { this.frozen = on; this.invalidate(); } }
  setBoost(v: number) {
    if (this.boost === v) return;
    this.boost = v;
    if (this.settled) this.jump(this.settled);
    else if (this.flight) this.retarget();
  }

  /** Photographs cannot see the HTML layer, so slides show their picture meanwhile. */
  beginCapture() { this.capturing = true; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } this.frame(); }
  endCapture() { this.capturing = false; this.invalidate(); }
  private capturing = false;

  private resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    // Side panels opening must not change how much of the subject is in view.
    const before = this.camera.aspect;
    this.w = this.host.clientWidth; this.h = this.host.clientHeight;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(this.w, this.h, false);
    this.css.setSize(this.w, this.h);
    this.camera.aspect = this.w / this.h;
    if (this.settled) this.jump(this.settled);
    else if (this.trip) this.jump(this.trip.target);
    else if (this.flight && before !== this.camera.aspect) this.retarget();
    this.invalidate();
  }

  /* ---------------------------------------------------------------- *
   * Camera
   * ---------------------------------------------------------------- */

  /** Where the camera rests, until the person moves it. */
  private settled: Target | null = null;
  /** Presenter's +/- : 1 = fitted. */
  boost = 1;

  galaxyRadius(courseId: string) {
    const known = this.radii.get(courseId);
    if (known !== undefined) return known;
    let r = 0;
    const p = V();
    const g = this.nodes.get(this.galaxyOf(courseId));
    if (!g) return 20;
    const c = g.group.getWorldPosition(V());
    this.nodes.forEach((n) => {
      if (n.o.courseId !== courseId || n === g || (n.o.kind === 'planet' && n.o.hidden)) return;
      if (n.hall) { const h = this.nodes.get(n.hall.id)!; r = Math.max(r, h.group.getWorldPosition(p).distanceTo(c) + h.o.size * 1.1); return; }
      r = Math.max(r, n.group.getWorldPosition(p).distanceTo(c) + n.o.size * 0.55);
    });
    r = Math.max(8, r);
    if (!this.gizmo.dragging) this.radii.set(courseId, r);
    return r;
  }

  poseFor(t: Target): Pose | null {
    this.scene.updateMatrixWorld();
    const f = Math.tan((FOV * Math.PI) / 360);
    const ballDist = (r: number) => (r / Math.sin(Math.atan(f * Math.min(1, this.camera.aspect)))) * 1.02;
    if (t.kind === 'universe') {
      const all: { p: THREE.Vector3; r: number }[] = [];
      this.nodes.forEach((n) => { if (n.o.kind === 'galaxy') all.push({ p: n.group.getWorldPosition(V()), r: this.galaxyRadius(n.o.courseId) }); });
      if (!all.length) return null;
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.62, 0.35, 0, 'YXZ'));
      const inv = quat.clone().invert();
      const target = all.reduce((c, a) => c.addScaledVector(a.p, 1 / all.length), V());
      let dist = ballDist(Math.max(...all.map((a) => a.p.distanceTo(target) + a.r)));
      // Near galaxies look larger, so centre on what the eye sees, not on the map.
      for (let i = 0; i < 6; i += 1) {
        const box = new THREE.Box2();
        for (const a of all) {
          const v = a.p.clone().sub(target).applyQuaternion(inv);
          const depth = Math.max(dist * 0.1, dist - v.z);
          const x = v.x / (depth * f * this.camera.aspect);
          const y = v.y / (depth * f);
          const rx = a.r / (depth * f * this.camera.aspect);
          box.expandByPoint(new THREE.Vector2(x - rx, y - (a.r * 0.8) / (depth * f)));
          box.expandByPoint(new THREE.Vector2(x + rx, y + (a.r * 1.45) / (depth * f)));
        }
        const c = box.getCenter(new THREE.Vector2());
        const size = box.getSize(new THREE.Vector2());
        target.add(new THREE.Vector3(c.x * dist * f * this.camera.aspect, c.y * dist * f, 0).applyQuaternion(quat));
        dist = clampDist(dist * Math.max(0.3, Math.max(size.x, size.y) / 1.62));
      }
      return { target, quat, dist: clampDist(dist / this.boost) };
    }
    const n = this.nodes.get(t.id);
    if (!n) return null;
    const target = n.group.getWorldPosition(V());
    const quat = n.group.getWorldQuaternion(new THREE.Quaternion());
    let dist: number;
    if (n.o.kind === 'galaxy') dist = ballDist(this.galaxyRadius(n.o.courseId));
    else if (n.o.kind === 'planet') {
      const o = n.o;
      if (o.hidden) return null;
      dist = ballDist(o.size * 0.78);
      if (o.id === coreId(o.courseId) || !o.mediaId) dist = ballDist(o.size * 0.95);
      const hall = t.around ? this.halls.get(o.id) : undefined;
      if (hall) {
        // Stand at one side of the room and look across it.
        const w = 0.32;
        quat.multiply(new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), -w));
        return { target: target.clone().add(V().set(0, 0, -hall.reach * 0.1).applyQuaternion(quat)), quat, dist: clampDist((hall.reach * 0.92) / this.boost) };
      }
      if (this.halls.has(o.id)) dist = Math.max(dist, ballDist(o.size * 1.02));
      if (t.around) {
        let r = o.size / 2;
        this.nodes.forEach((m) => { if (m.o.kind === 'slide' && m.o.parentId === o.id && !m.o.hidden) r = Math.max(r, m.group.getWorldPosition(V()).distanceTo(target) + m.o.size * 0.6); });
        dist = ballDist(r);
      }
    } else if (n.o.kind === 'note') { quat.copy(this.pose.quat); dist = fitDistance(n.o.size, n.o.size * n.ratio, FOV, this.camera.aspect, 0.45); }
    else if (this.input.media.get(n.o.mediaId ?? '')?.type === 'model') dist = ballDist(n.o.size * 0.72);
    else dist = fitDistance(n.o.size, n.o.size * n.ratio, FOV, this.camera.aspect, this.roomy ? 0.8 : 0.9);
    return { target, quat, dist: clampDist(dist / this.boost) };
  }

  jump(t: Target) {
    const p = this.poseFor(t);
    if (!p) return;
    this.endTrip();
    this.swayFrom = null;
    this.flight = null; this.pose = p; this.settled = t;
    this.noteArrival();
    this.invalidate();
    this.events.onArrive?.(t);
  }

  /** Fly somewhere. `pace` 1 = normal; larger is slower. */
  fly(t: Target, pace = 1, how?: Arrival) {
    const to = this.poseFor(t);
    if (!to) return;
    // Pressed again on the way: be there, and go on from there.
    if (this.trip) { this.pose = this.trip.to; this.endTrip(); }
    const way = how ?? this.wayTo(t);
    if (this.reducedMotion || pace === 0) { this.jump(t); return; }
    const from: Pose = { target: this.pose.target.clone(), quat: this.pose.quat.clone(), dist: this.pose.dist };
    const path = zoomFlight(from.target.distanceTo(to.target), from.dist, to.dist);
    const turn = from.quat.angleTo(to.quat);
    const ms = Math.min(2800, Math.max(450, 520 + path.length * 430 + turn * 380)) * pace;
    if (path.length < 1e-4 && turn < 1e-4) { this.jump(t); return; }
    const course = t.kind === 'object' ? this.nodes.get(t.id)?.o.courseId ?? null : null;
    this.settled = null;
    this.stayed = t.kind === 'object' ? { course, planet: this.planetOf(t.id)?.id ?? null } : null;
    if (way === 'wormhole' || way === 'blackhole') { this.flight = null; this.depart(way, from, to, t, course, pace); return; }
    // A neighbour is reached in one easy curve, leaning into it a little.
    const side = V().copy(to.target).sub(from.target).applyQuaternion(from.quat.clone().invert());
    const glide = way === 'glide' ? Math.max(-1, Math.min(1, side.x / Math.max(1e-6, side.length()))) || 0.3 : undefined;
    const inside = { from: this.within.k > 0.5 ? this.within.id : null, to: this.hallFor(t) };
    const walk = this.walkTo(t, from, to, inside);
    // Going into a planet takes the time it needs to be seen.
    const time = walk ? Math.min(2300, 760 + Math.abs(walk.a[1] - walk.a[0]) * 620) * pace : inside.from !== inside.to ? Math.max(ms, (inside.from && inside.to ? 3000 : 2000) * pace) : way === 'glide' ? Math.min(2300, ms * 1.05) : ms;
    this.flight = { from, to, path, start: performance.now(), ms: time, target: t, glide: walk ? undefined : glide, inside, walk };
    this.invalidate();
  }

  /** Something real stands in the middle of a planet: a model, a lesson, a picture. */
  private standing(n: Node) { return !!n.o.mediaId && this.input.media.has(n.o.mediaId); }

  /** The planet you are in when you are at `t`; null among the stars. A planet itself is looked at from outside. */
  private hallFor(t: Target | null): string | null {
    const n = t?.kind === 'object' ? this.nodes.get(t.id) : undefined;
    if (!n) return null;
    if (n.o.kind === 'planet') return t?.kind === 'object' && t.around && this.halls.has(n.o.id) ? n.o.id : null;
    return n.o.parentId && this.halls.has(n.o.parentId) && (n.o.kind === 'slide' || n.o.kind === 'star') ? n.o.parentId : null;
  }

  private withinAt = 0;
  /** In or out, and how far along. Returns whether that is still changing. */
  private stepWithin(): boolean {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, now - this.withinAt) / 1000);
    this.withinAt = now;
    const f = this.flight;
    if (this.trip) { const id = this.trip.there ? this.hallFor(this.trip.target) : this.trip.from; this.within = { id, k: id ? 1 : 0 }; return false; }
    if (f?.inside) {
      const p = Math.min(1, (now - f.start) / f.ms);
      const { from, to } = f.inside;
      if (from === to) this.within = { id: from, k: from ? 1 : 0 };
      else if (from && (p < 0.46 || !to)) this.within = { id: from, k: 1 - ramp(p, 0.04, to ? 0.44 : 0.66) };
      else this.within = to ? { id: to, k: ramp(p, from ? 0.56 : 0.30, 0.90) } : { id: null, k: 0 };
      if (to) { const look = this.lookFor(this.halls.get(to)!.n.o); if (look) this.ambience.prepare(look.id); }
      return true;
    }
    if (this.settled) { const id = this.hallFor(this.settled); this.within = { id, k: id ? 1 : 0 }; this.ahead(); return false; }
    // Moving about freely: through the surface you are in, and far enough out you are outside again.
    const at = this.camera.position;
    let goal = 0;
    const here = this.within.id ? this.halls.get(this.within.id) : undefined;
    if (here) goal = at.distanceTo(V().setFromMatrixPosition(here.n.group.matrixWorld)) < here.reach * 2.1 ? 1 : 0;
    else for (const [id, h] of this.halls) if (at.distanceTo(V().setFromMatrixPosition(h.n.group.matrixWorld)) < h.n.o.size * 0.66 && !this.standing(h.n)) { this.within = { id, k: 0.001 }; goal = 1; break; }
    if (!this.within.id) return false;
    const k = this.reducedMotion ? goal : this.within.k + Math.sign(goal - this.within.k) * Math.min(Math.abs(goal - this.within.k), dt * 1.5);
    this.within = k <= 0 ? { id: null, k: 0 } : { id: this.within.id, k };
    return k !== goal;
  }

  private readied = '';
  /** While somebody reads, the sky of the next planet is unpacked, so it is there when they go. */
  private ahead() {
    const t = this.settled;
    const o = t?.kind === 'object' ? this.nodes.get(t.id)?.o : undefined;
    if (!o || this.readied === o.id) return;
    this.readied = o.id;
    const planets = this.input.objects.filter((x) => x.kind === 'planet' && !x.hidden && x.courseId === o.courseId).sort((a, b) => a.order - b.order);
    const here = o.kind === 'planet' ? o : planets.find((p) => p.id === o.parentId);
    const next = here ? planets[planets.indexOf(planets.find((p) => p.id === here.id)!) + 1] : planets[0];
    const looks = [here, next].map((p) => (p && !this.skyless(p) ? this.lookFor(p)?.id : undefined)).filter((x): x is string => !!x);
    looks.forEach((id, i) => window.setTimeout(() => { if (!this.dead) this.ambience.prepare(id); }, i * 900 + 60));
  }

  /** Which way the viewer faces inside the planet they are in: its horizon stays level when the planet is tilted. */
  private facingIn() {
    const h = this.within.id ? this.halls.get(this.within.id) : undefined;
    return h ? h.n.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.camera.quaternion) : this.camera.quaternion.clone();
  }

  /** For the map: place in the room as a share of its size, and which way the viewer looks, in degrees from the entrance. */
  whereInside(): { x: number; z: number; turn: number } | null {
    const h = this.within.id ? this.halls.get(this.within.id) : undefined;
    if (!h) return null;
    const inv = h.n.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const p = this.camera.position.clone().sub(h.n.group.getWorldPosition(V())).applyQuaternion(inv).divideScalar(h.reach);
    const d = V().set(0, 0, -1).applyQuaternion(inv.multiply(this.camera.quaternion));
    const far = Math.max(1, Math.hypot(p.x, p.z));
    return { x: p.x / far, z: p.z / far, turn: (Math.atan2(d.x, -d.z) * 180) / Math.PI };
  }

  private walkTo(t: Target, from: Pose, to: Pose, inside: { from: string | null; to: string | null }): Walk | undefined {
    if (!inside.to || inside.from !== inside.to || t.kind !== 'object') return undefined;
    const hall = this.halls.get(inside.to)!.n;
    const goal = this.nodes.get(t.id);
    if (!goal?.o.stored) return undefined;
    const inv = hall.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const c = hall.group.getWorldPosition(V());
    const local = (p: Pose) => { const x = p.target.clone().sub(c).applyQuaternion(inv); return { a: Math.atan2(x.x, -x.z), y: x.y, r: Math.hypot(x.x, x.z) }; };
    const [p, q] = [local(from), local(to)];
    // Only from page to page: from anywhere else the straight way is the natural one.
    const yaw = new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), -p.a);
    if (p.r < 1e-3 || inv.clone().multiply(from.quat).angleTo(yaw) > 0.05) return undefined;
    let turn = q.a - p.a;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    return { hall, a: [p.a, p.a + turn], y: [p.y, q.y], r: [p.r, q.r], d: [from.dist, to.dist], back: goal.o.size * Math.min(0.62, 0.16 + Math.abs(turn) * 0.24) };
  }

  /** The place the camera last went to. */
  private stayed: { course: string | null; planet: string | null } | null = null;
  private planetOf(id: string): SpaceObject | undefined {
    const o = this.nodes.get(id)?.o;
    return o?.kind === 'planet' ? o : o?.parentId ? this.nodes.get(o.parentId)?.o : undefined;
  }
  /** Neighbours by a glide, strangers through a wormhole, unless the place itself says otherwise. */
  private wayTo(t: Target): Arrival {
    if (!this.journeys || t.kind !== 'object' || !this.stayed) return 'auto';
    const o = this.nodes.get(t.id)?.o;
    if (!o) return 'auto';
    const planet = this.planetOf(t.id);
    const stranger = !!this.stayed.course && this.stayed.course !== o.courseId;
    const moved = !!planet && planet.id !== this.stayed.planet;
    const own = moved && planet.arrive !== 'auto' ? planet.arrive : stranger ? this.nodes.get(this.galaxyOf(o.courseId))?.o.arrive ?? 'auto' : 'auto';
    if (own !== 'auto') return own;
    return stranger ? 'wormhole' : moved && this.stayed.planet ? 'glide' : 'auto';
  }

  private depart(kind: JourneyKind, from: Pose, to: Pose, target: Target, course: string | null, pace: number) {
    const light = (id: string | null | undefined) => { const n = id ? this.nodes.get(id) : undefined; const look = n ? this.lookFor(n.o) : undefined; return look ? new THREE.Color(look.ball.glow) : null; };
    const here = this.still(from, this.lastGalaxy ?? null);
    const there = this.still(to, course, this.hallFor(target));
    const a = courseTint(this.lastGalaxy ?? '').clone();
    const b = light(target.kind === 'object' ? this.planetOf(target.id)?.id : null) ?? courseTint(course ?? '').clone();
    this.trip = { journey: new Journey(kind, here, there, a, b, this.camera.aspect), start: performance.now(), ms: JOURNEY_MS[kind] * Math.max(0.6, Math.min(1.5, pace)), to, target, there: false, from: this.within.k > 0.5 ? this.within.id : null };
    this.invalidate();
  }
  private stepTrip() {
    const trip = this.trip!;
    const k = (performance.now() - trip.start) / trip.ms;
    // While the view is covered the camera is already there, so pages have time to load.
    if (k >= JOURNEY_SWAP && !trip.there) { trip.there = true; this.pose = { target: trip.to.target.clone(), quat: trip.to.quat.clone(), dist: trip.to.dist }; }
    if (k >= JOURNEY_END) { this.endTrip(); this.pose = trip.to; this.settled = trip.target; this.noteArrival(); this.events.onArrive?.(trip.target); }
  }
  private endTrip() { this.trip?.journey.dispose(); this.trip = null; }

  /** The view changed shape on the way: aim for the new resting distance. */
  private retarget() {
    const f = this.flight!;
    const to = f.target && this.poseFor(f.target);
    if (!to) return;
    f.to = to;
    if (f.walk) f.walk.d[1] = to.dist;
    f.path = zoomFlight(f.from.target.distanceTo(to.target), f.from.dist, to.dist);
  }

  private stepFlight() {
    const f = this.flight!;
    // Things may have been moved while flying there.
    const k = Math.min(1, (performance.now() - f.start) / f.ms);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    if (f.walk) {
      const w = f.walk;
      const mid = (x: [number, number]) => x[0] + (x[1] - x[0]) * e;
      const a = mid(w.a);
      const arc = Math.sin(Math.PI * e);
      const q = w.hall.group.getWorldQuaternion(new THREE.Quaternion());
      this.pose.target.set(Math.sin(a) * mid(w.r), mid(w.y), -Math.cos(a) * mid(w.r)).applyQuaternion(q).add(w.hall.group.getWorldPosition(V()));
      this.pose.quat.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(V().set(0, 1, 0), -a)).multiply(new THREE.Quaternion().setFromAxisAngle(V().set(0, 0, 1), Math.sign(w.a[0] - w.a[1]) * arc * 0.018));
      this.pose.dist = mid(w.d) + arc * w.back;
      if (k >= 1) { this.pose = f.to; this.flight = null; this.settled = f.target; this.noteArrival(); if (f.target) this.events.onArrive?.(f.target); }
      return;
    }
    const s = f.path.at(e);
    this.pose.target.lerpVectors(f.from.target, f.to.target, s.along);
    this.pose.quat.slerpQuaternions(f.from.quat, f.to.quat, e);
    this.pose.dist = s.dist;
    if (f.glide !== undefined && k < 1) {
      const arc = Math.sin(Math.PI * e);
      this.pose.target.addScaledVector(V().set(0, 1, 0).applyQuaternion(this.pose.quat), arc * f.from.target.distanceTo(f.to.target) * 0.07);
      this.pose.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V().set(0, 0, 1), -f.glide * arc * 0.11));
    }
    if (k >= 1) { this.flight = null; this.settled = f.target; this.noteArrival(); if (f.target) this.events.onArrive?.(f.target); }
  }

  private arrivals = 0;
  /** Visible to tools that watch the page for a new view, like the magnifier. */
  private noteArrival() { this.arrivals += 1; this.host.style.setProperty('--space-arrivals', String(this.arrivals)); }

  get flying() { return !!this.flight || !!this.trip; }
  getPose(): Pose { return { target: this.pose.target.clone(), quat: this.pose.quat.clone(), dist: this.pose.dist }; }
  setPose(p: Pose) { this.pose = { target: p.target.clone(), quat: p.quat.clone(), dist: p.dist }; this.flight = null; this.endTrip(); this.settled = null; this.invalidate(); }

  private free() { if (this.trip) this.pose = this.trip.to; this.endTrip(); this.flight = null; if (this.settled) this.settled = null; this.events.onFree?.(); }

  /** Turn the view about its own axes, in degrees. */
  turn(yaw: number, pitch: number, roll: number) {
    if (this.frozen) return;
    this.free();
    const r = Math.PI / 180;
    this.pose.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * r, yaw * r, roll * r, 'YXZ'))).normalize();
    this.invalidate();
  }

  /** Look in an exact direction. */
  setAngles(q: Quat) { if (this.frozen) return; this.free(); this.pose.quat.set(...q).normalize(); this.invalidate(); }

  /** Stand upright and look straight ahead again, keeping the direction. */
  level() {
    if (this.frozen) return;
    this.free();
    const e = new THREE.Euler().setFromQuaternion(this.pose.quat, 'YXZ');
    const to = { target: this.pose.target.clone(), dist: this.pose.dist, quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e.y, 0, 'YXZ')) };
    const from = this.getPose();
    if (this.reducedMotion) { this.setPose(to); return; }
    this.flight = { from, to, path: zoomFlight(0, from.dist, to.dist), start: performance.now(), ms: 500, target: null, inside: { from: this.within.id, to: this.within.id } };
    this.invalidate();
  }

  zoom(factor: number, clientX?: number, clientY?: number) {
    if (this.frozen) return;
    this.free();
    if (clientX === undefined) { this.pose.dist = clampDist(this.pose.dist * factor); this.invalidate(); return; }
    // Keep whatever is under the pointer under the pointer.
    const hit = this.pick(clientX, clientY!);
    const anchor = hit?.point ?? this.pointAt(clientX, clientY!);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.pose.quat);
    const eye = this.camera.position.clone();
    const depth = Math.max(0.02, anchor.clone().sub(eye).dot(forward));
    eye.lerp(anchor, 1 - factor);
    const dist = clampDist((hit && factor < 1 ? depth : this.pose.dist) * factor);
    this.pose.dist = dist;
    this.pose.target.copy(eye).addScaledVector(forward, dist);
    this.camera.position.copy(eye);
    this.invalidate();
  }

  /** The point under the pointer, at the depth the camera is looking at. */
  pointAt(clientX: number, clientY: number): THREE.Vector3 {
    const ray = this.ray(clientX, clientY);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(this.pose.quat), this.pose.target);
    return ray.intersectPlane(plane, V()) ?? this.pose.target.clone();
  }

  private ray(clientX: number, clientY: number) {
    const r = this.host.getBoundingClientRect();
    const c = new THREE.Raycaster();
    c.layers.enable(FOCUS_LAYER);
    c.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return c.ray;
  }

  /** What is under the pointer. `exact` tests a model's real surface. */
  pick(clientX: number, clientY: number, exact = false): Hit | null {
    const ray = this.ray(clientX, clientY);
    const caster = new THREE.Raycaster(ray.origin, ray.direction);
    caster.layers.enable(FOCUS_LAYER);
    caster.camera = this.camera;
    let best: { id: string; d: number; point: THREE.Vector3 } | null = null;
    const take = (id: string, d: number, point: THREE.Vector3) => { if (d > 0 && (!best || d < best.d)) best = { id, d, point }; };
    const at = V();
    this.nodes.forEach((n) => {
      if (n.px < 3 && n.o.kind !== 'galaxy') return;
      if (n.hall && n.open < 0.6) at.copy(n.hall.now); else n.group.getWorldPosition(at);
      // Out of sight is out of reach.
      if (this.within.k > 0.5 && n.o.id !== this.within.id && n.o.parentId !== this.within.id) return;
      if (this.within.k > 0.5 && n.o.id === this.within.id && !this.standing(n)) return;
      if (n.o.kind === 'galaxy') {
        // Seen from outside a course is one thing; from inside it is a place.
        const r = this.galaxyRadius(n.o.courseId);
        if (this.pixels(r, at) > this.h * 0.36 || (this.veil > 0.6 && n.o.courseId !== this.lastGalaxy)) return;
        const p = ray.intersectSphere(new THREE.Sphere(at.clone(), r), V());
        if (p) take(n.o.id, p.distanceTo(ray.origin) - r, p);
        return;
      }
      if (n.o.hidden) return;
      const round = n.o.kind === 'planet' || this.input.media.get(n.o.mediaId ?? '')?.type === 'model';
      if (round && !(exact && n.detail === 'ready')) {
        const p = ray.intersectSphere(new THREE.Sphere(at.clone(), n.o.size * 0.5), V());
        if (p) take(n.o.id, p.distanceTo(ray.origin), p);
        return;
      }
      if (opens(n) && n.open < 0.6) {
        // A star is small; being close to it is enough.
        const p = ray.intersectSphere(new THREE.Sphere(at.clone(), Math.max(n.hall ? n.o.size * 0.05 : n.o.size * 0.3, (9 * n.o.size) / Math.max(n.px, 0.1))), V());
        if (p) take(n.o.id, p.distanceTo(ray.origin), p);
        return;
      }
      const hit = caster.intersectObject(n.body, true)[0];
      if (hit) take(n.o.id, hit.distance, hit.point.clone());
    });
    return best ? { id: (best as Hit).id, point: (best as Hit).point } : null;
  }

  /* ---------------------------------------------------------------- *
   * Places for new things
   * ---------------------------------------------------------------- */

  /** A place facing the camera, given in the parent's own coordinates. */
  placeInView(parentId: string, share = 0.5, clientX?: number, clientY?: number): Pick<SpaceObject, 'pos' | 'quat' | 'size'> {
    const p = clientX === undefined ? this.pose.target.clone() : this.pointAt(clientX, clientY!);
    const visibleW = 2 * this.pose.dist * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    return { ...this.toLocal(parentId, p, this.pose.quat), size: Math.max(0.05, visibleW * share) };
  }

  toLocal(parentId: string | null, p: THREE.Vector3, q: THREE.Quaternion): { pos: Vec3; quat: Quat } {
    const g = parentId ? this.nodes.get(parentId)?.group : null;
    if (!g) return { pos: p.toArray() as Vec3, quat: q.toArray() as Quat };
    g.updateWorldMatrix(true, false);
    const inv = g.getWorldQuaternion(new THREE.Quaternion()).invert();
    return { pos: g.worldToLocal(p.clone()).toArray() as Vec3, quat: inv.multiply(q).normalize().toArray() as Quat };
  }

  /** Same place in the world, expressed for another parent. */
  reparent(id: string, parentId: string): { pos: Vec3; quat: Quat } | null {
    const g = this.nodes.get(id)?.group;
    if (!g) return null;
    g.updateWorldMatrix(true, false);
    return this.toLocal(parentId, g.getWorldPosition(V()), g.getWorldQuaternion(new THREE.Quaternion()));
  }

  /** The course a point on screen belongs to: the one you are in, or the nearest one from outside. */
  courseAt(clientX: number, clientY: number): string | null {
    const box = this.host.getBoundingClientRect();
    let best: string | null = null;
    let bestD = Infinity;
    const p = V();
    this.nodes.forEach((n) => {
      if (n.o.kind !== 'galaxy') return;
      n.group.getWorldPosition(p);
      const r = this.pixels(this.galaxyRadius(n.o.courseId), p);
      if (p.project(this.camera).z > 1) return;
      const d = Math.hypot(((p.x + 1) / 2) * this.w - (clientX - box.left), ((1 - p.y) / 2) * this.h - (clientY - box.top)) / Math.max(12, r);
      if (d < bestD) { bestD = d; best = n.o.courseId; }
    });
    return best;
  }

  /** The angle that makes an object face the viewer exactly. */
  facingView(id: string): Quat | null {
    const g = this.nodes.get(id)?.group;
    return g?.parent ? this.toLocalQuat(g.parent, this.pose.quat) : null;
  }
  private toLocalQuat(parent: THREE.Object3D, q: THREE.Quaternion): Quat {
    return parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q).normalize().toArray() as Quat;
  }

  /** Highlight what a dragged library item would land on. */
  hover(id: string | null) { if (this.hoverId !== id) { this.hoverId = id; this.invalidate(); } }

  /**
   * A free place in front of the camera for something new, facing the camera.
   * Looks sideways, then above and below, until it covers nothing.
   */
  freePlace(parentId: string, courseId: string, share: number, likeId?: string | null): Pick<SpaceObject, 'pos' | 'quat' | 'size'> {
    const visibleW = 2 * this.pose.dist * Math.tan((FOV * Math.PI) / 360) * this.camera.aspect;
    const like = likeId ? this.nodes.get(likeId) : null;
    let size = like && like.o.kind === 'slide' ? like.o.size : Math.max(0.05, visibleW * share);
    if (!like && likeId !== undefined) {
      // Match the neighbours, unless the view is clearly at another scale.
      const sizes = [...this.nodes.values()].filter((n) => n.o.kind === 'slide' && n.o.courseId === courseId).map((n) => n.o.size).sort((a, b) => a - b);
      const usual = sizes[Math.floor(sizes.length / 2)] ?? SLIDE_SIZE;
      if (!sizes.length || (size > usual / 3 && size < usual * 4)) size = usual;
    }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.pose.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.pose.quat);
    const others: { p: THREE.Vector3; r: number }[] = [];
    this.nodes.forEach((n) => { if (n.o.courseId === courseId && n.o.kind !== 'galaxy' && !n.o.hidden) others.push({ p: n.group.getWorldPosition(V()), r: n.o.size * (n.o.kind === 'planet' ? 0.62 : 0.5) }); });
    const spots: [number, number][] = [[0, 0]];
    for (let ring = 1; ring < 14; ring += 1) for (const [x, y] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]]) spots.push([x * ring * 0.62, y * ring * 0.42]);
    let p = this.pose.target.clone();
    for (const [x, y] of spots) {
      const at = this.pose.target.clone().addScaledVector(right, x * size).addScaledVector(up, y * size);
      if (others.every((o) => o.p.distanceTo(at) > o.r + size * 0.55)) { p = at; break; }
    }
    return { ...this.toLocal(parentId, p, this.pose.quat), size };
  }

  /** Closest planet of a course to where the camera looks, if reasonably near. */
  nearestPlanet(courseId: string): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    const p = V();
    this.nodes.forEach((n) => {
      if (n.o.kind !== 'planet' || n.o.courseId !== courseId || n.o.hidden) return;
      const d = n.group.getWorldPosition(p).distanceTo(this.pose.target);
      if (d < bestD && d < n.o.size * 5) { bestD = d; best = n.o.id; }
    });
    return best;
  }

  /** Where a slide sits on screen when the camera rests on it. */
  restingRect(id: string): { left: number; top: number; width: number; height: number } | null {
    const n = this.nodes.get(id);
    if (!n || !this.settled || this.settled.kind !== 'object' || this.settled.id !== id) return null;
    // From the pose, not the camera: the camera only takes the pose on the next frame.
    const width = this.pixelsFrom(this.pose.dist, n.o.size);
    const height = width * n.ratio;
    return { left: (this.w - width) / 2, top: (this.h - height) / 2, width, height };
  }

  /* ---------------------------------------------------------------- *
   * Selecting and shaping
   * ---------------------------------------------------------------- */

  select(id: string | null) {
    this.selectedId = id;
    const n = id ? this.nodes.get(id) : null;
    if (n && this.canEdit && !this.frozen) {
      if (this.gizmo.object !== n.group) this.gizmo.attach(n.group);
      this.gizmo.enabled = true;
      this.gizmoRoot.visible = true;
      if ((n.o.kind === 'galaxy' || n.o.kind === 'note') && this.gizmo.mode !== 'translate') this.gizmo.setMode('translate');
    } else {
      this.gizmo.detach();
      this.gizmo.enabled = false;
      this.gizmoRoot.visible = false;
    }
    this.invalidate();
  }

  setTool(mode: ToolMode) {
    this.gizmo.setMode(mode === 'move' ? 'translate' : mode === 'turn' ? 'rotate' : 'scale');
    this.gizmo.setSpace('local');
    this.invalidate();
  }

  private snapshot(n: Node) { return { pos: n.group.position.toArray() as Vec3, quat: n.group.quaternion.toArray() as Quat, size: n.o.size }; }
  private beginGizmo() {
    const n = this.selectedId ? this.nodes.get(this.selectedId) : null;
    if (n) this.gizmoFrom = this.snapshot(n);
  }
  private scaleOf(g: THREE.Object3D) {
    return [g.scale.x, g.scale.y, g.scale.z].reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a), 1);
  }
  private moveGizmo() {
    const n = this.selectedId ? this.nodes.get(this.selectedId) : null;
    if (!n || !this.gizmoFrom) return;
    if (this.gizmo.mode === 'scale') {
      // One size for the whole thing: stretching a slide would distort it.
      const size = Math.min(5000, Math.max(0.05, this.gizmoFrom.size * Math.max(0.02, Math.abs(this.scaleOf(n.group)))));
      n.group.scale.setScalar(1);
      n.o = { ...n.o, size };
      n.body.scale.setScalar(size);
    }
    this.invalidate();
  }
  private endGizmo() {
    const n = this.selectedId ? this.nodes.get(this.selectedId) : null;
    const from = this.gizmoFrom;
    this.gizmoFrom = null;
    if (!n || !from) return;
    n.group.scale.setScalar(1);
    const now = this.snapshot(n);
    if (JSON.stringify(now) === JSON.stringify(from)) return;
    const label = this.gizmo.mode === 'translate' ? 'Move' : this.gizmo.mode === 'rotate' ? 'Turn' : 'Resize';
    this.events.onEdit?.(new Map([[n.o.id, now]]), label);
  }

  /** The object's local place as currently shown, for the number fields. */
  liveState(id: string) { const n = this.nodes.get(id); return n ? this.snapshot(n) : null; }

  /* ---------------------------------------------------------------- *
   * Mouse, touch and pen
   * ---------------------------------------------------------------- */

  private bindPointer() {
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      this.host.addEventListener(type, fn as EventListener, opts);
      this.offs.push(() => this.host.removeEventListener(type, fn as EventListener, opts));
    };
    type Drag = { mode: 'orbit' | 'pan' | 'roll' | 'carry'; x: number; y: number; moved: boolean; hit: string | null; carry?: { n: Node; plane: THREE.Plane; off: THREE.Vector3; from: ReturnType<SpaceEngine['snapshot']> } };
    let drag: Drag | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; a: number; x: number; y: number } | null = null;
    const readPinch = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const own = (e: Event) => !(e.target as HTMLElement | null)?.closest?.(CLICKABLE);
    const face = (e: Event) => (e.target as HTMLElement | null)?.closest?.('[data-space-face]') as HTMLElement | null;
    /** Long text on a slide scrolls before the wheel starts zooming. */
    const scrolls = (e: WheelEvent) => {
      const stop = face(e);
      if (!stop) return false;
      for (let x = e.target as HTMLElement | null; x && x !== stop; x = x.parentElement) {
        const room = x.scrollHeight - x.clientHeight;
        if (room > 1 && /auto|scroll/.test(getComputedStyle(x).overflowY) && (e.deltaY > 0 ? x.scrollTop < room - 1 : x.scrollTop > 0)) return true;
      }
      return false;
    };

    on('pointerdown', (e) => {
      if (!own(e) || this.frozen) return;
      if (e.pointerType === 'touch') { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2) { drag = null; pinch = readPinch(); return; } }
      if (this.gizmo.dragging || (this.gizmo.enabled && this.gizmo.axis)) return;
      const hit = this.pick(e.clientX, e.clientY);
      const mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : e.altKey ? 'roll' : 'orbit';
      drag = { mode, x: e.clientX, y: e.clientY, moved: false, hit: hit?.id ?? null };
      // A selected thing can simply be dragged; anywhere else turns the view.
      if (mode === 'orbit' && this.canEdit && hit && hit.id === this.selectedId) {
        const n = this.nodes.get(hit.id)!;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(this.pose.quat), hit.point);
        drag.mode = 'carry';
        drag.carry = { n, plane, off: n.group.getWorldPosition(V()).sub(hit.point), from: this.snapshot(n) };
      }
    });
    on('pointermove', (e) => {
      if (this.frozen) return;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const now = readPinch();
        this.zoom(pinch.d / Math.max(1, now.d), now.x, now.y);
        this.pan(now.x - pinch.x, now.y - pinch.y);
        this.turn(0, 0, ((now.a - pinch.a) * 180) / Math.PI);
        pinch = now;
        return;
      }
      if (!drag) {
        if (e.pointerType === 'mouse' && own(e) && !this.gizmo.dragging) {
          const id = this.pick(e.clientX, e.clientY)?.id ?? null;
          this.host.style.cursor = id ? 'pointer' : 'grab';
          if (id !== this.hoverId) { this.hoverId = id; this.invalidate(); }
        }
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) try { this.host.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      drag.moved = true;
      drag.x = e.clientX; drag.y = e.clientY;
      this.host.style.cursor = 'grabbing';
      if (drag.mode === 'carry' && drag.carry) {
        const p = this.ray(e.clientX, e.clientY).intersectPlane(drag.carry.plane, V());
        const g = drag.carry.n.group;
        if (p && g.parent) { g.position.copy(g.parent.worldToLocal(p.add(drag.carry.off))); this.radii.clear(); this.invalidate(); }
        return;
      }
      if (drag.mode === 'pan') this.pan(dx, dy);
      else if (drag.mode === 'roll') this.turn(0, 0, -dx * 0.35);
      else this.turn(-dx * 0.28, -dy * 0.28, 0);
    });
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (pinch) { if (touches.size < 2) pinch = null; return; }
      const d = drag;
      drag = null;
      if (!d) return;
      this.host.style.cursor = 'grab';
      if (e.type === 'pointercancel') { if (d.carry) { d.carry.n.group.position.set(...d.carry.from.pos); this.invalidate(); } return; }
      if (!d.moved) { if (e.button === 0) this.events.onPress?.(d.hit, e); return; }
      if (d.carry) this.events.onEdit?.(new Map([[d.carry.n.o.id, this.snapshot(d.carry.n)]]), 'Move');
    };
    on('pointerup', up);
    on('pointercancel', up);
    on('dblclick', (e) => { if (!own(e) || this.frozen) return; const h = this.pick(e.clientX, e.clientY); if (h) this.events.onOpen?.(h.id); });
    on('contextmenu', (e) => e.preventDefault());
    on('pointerleave', () => { if (this.hoverId && !drag) { this.hoverId = null; this.invalidate(); } });
    on('wheel', (e) => {
      if (scrolls(e)) return;
      e.preventDefault();
      if (this.frozen) return;
      const d = Math.max(-240, Math.min(240, e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY));
      this.zoom(Math.exp(d * 0.0014), e.clientX, e.clientY);
    }, { passive: false });
  }

  pan(dx: number, dy: number) {
    if (this.frozen) return;
    this.free();
    const k = (2 * this.pose.dist * Math.tan((FOV * Math.PI) / 360)) / this.h;
    this.pose.target.add(new THREE.Vector3(-dx * k, dy * k, 0).applyQuaternion(this.pose.quat));
    this.invalidate();
  }
}

/* ------------------------------------------------------------------ */

function dot() { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }

function makeStars() {
  const n = 2600;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i += 1) {
    const y = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 5000, y * 5000, Math.sin(a) * r * 5000], i * 3);
    const b = 0.35 + rnd() * 0.65;
    col.set(rnd() > 0.8 ? [b, b * 0.88, b * 0.7] : [b * 0.85, b * 0.92, b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
  // Far beyond everything and tested for depth, so they stay behind it all.
  p.renderOrder = -10;
  p.frustumCulled = false;
  return p;
}

/** Two dusty spiral arms, always the same for the same course. */
function makeSwirl(id: string) {
  let seed = 1;
  for (const ch of id) seed = (seed * 33 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const n = 900;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const tint = new THREE.Color().setHSL(rnd(), 0.55, 0.66);
  const warm = new THREE.Color(0xffe9c9);
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 1) {
    const r = Math.pow(rnd(), 0.65);
    const a = r * 4.4 + (i % 2) * Math.PI + (rnd() - 0.5) * (0.9 - r * 0.35);
    pos.set([Math.cos(a) * r, (rnd() - 0.5) * 0.12 * (1.2 - r), Math.sin(a) * r], i * 3);
    c.copy(warm).lerp(tint, Math.min(1, r * 1.3)).multiplyScalar(0.55 + rnd() * 0.45);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
}

function makeGlints(stars: THREE.Points) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  // Even inside with a slightly brighter rim, as a lens draws them.
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(0.78, 'rgba(255,255,255,.62)'); r.addColorStop(0.9, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const all = stars.geometry;
  const pos: number[] = []; const col: number[] = [];
  for (let i = 0; i < all.attributes.position.count; i += 11) for (let k = 0; k < 3; k += 1) { pos.push(all.attributes.position.array[i * 3 + k]); col.push(all.attributes.color.array[i * 3 + k]); }
  const some = new THREE.BufferGeometry();
  some.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  some.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const p = new THREE.Points(some, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 8, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
  p.renderOrder = -9;
  p.frustumCulled = false;
  p.visible = false;
  return p;
}

interface Well { x: number; y: number; z: number; r: number }

/** A grid of light that flows under every galaxy and sinks beneath it. */
function makeSheet(wells: Well[], color: number) {
  const box = new THREE.Box2();
  wells.forEach((w) => { box.expandByPoint(new THREE.Vector2(w.x - w.r * 3, w.z - w.r * 3)); box.expandByPoint(new THREE.Vector2(w.x + w.r * 3, w.z + w.r * 3)); });
  const size = box.getSize(new THREE.Vector2());
  const mid = box.getCenter(new THREE.Vector2());
  const span = Math.max(size.x, size.y, 120) * 1.15;
  const n = 84;
  const at = (i: number, j: number): [number, number, number, number] => {
    const x = mid.x + (i / n - 0.5) * span;
    const z = mid.y + (j / n - 0.5) * span;
    let sum = 0;
    let level = 0;
    let dent = 0;
    for (const w of wells) {
      const d2 = (x - w.x) ** 2 + (z - w.z) ** 2;
      const near = 1 / (d2 + w.r * w.r);
      sum += near; level += near * (w.y - w.r * 1.25);
      dent += (w.r * 0.95) / (1 + d2 / (w.r * w.r * 0.55));
    }
    // Fades out towards its rim.
    const edge = Math.max(0, 1 - Math.hypot(i / n - 0.5, j / n - 0.5) * 2);
    return [x, level / sum - dent, z, Math.min(1, edge * 1.8)];
  };
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color(color);
  const add = (p: [number, number, number, number]) => { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b, p[3]); };
  for (let i = 0; i <= n; i += 1) for (let j = 0; j < n; j += 1) { add(at(i, j)); add(at(i, j + 1)); add(at(j, i)); add(at(j + 1, i)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  l.renderOrder = -5;
  l.frustumCulled = false;
  return l;
}

/** Streaks around the line of sight; hidden except on long flights. */
function makeWarp() {
  const n = 260;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9bdcff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  l.renderOrder = 40;
  l.frustumCulled = false;
  l.visible = false;
  l.userData.seeds = Array.from({ length: n }, (_, i) => ({ a: i * 2.39996, r: 0.35 + ((i * 7919) % 1000) / 1000, z: ((i * 104729) % 1000) / 1000 }));
  return l;
}
function stretchWarp(l: THREE.LineSegments, k: number, strength: number) {
  const p = l.geometry.getAttribute('position') as THREE.BufferAttribute;
  (l.userData.seeds as { a: number; r: number; z: number }[]).forEach((s, i) => {
    const z = -0.6 - ((s.z + 1 - k * 1.6 + 1) % 1) * 5;
    const x = Math.cos(s.a) * s.r;
    const y = Math.sin(s.a) * s.r;
    p.setXYZ(i * 2, x, y, z);
    p.setXYZ(i * 2 + 1, x, y, z - 0.05 - strength * 1.5);
  });
  p.needsUpdate = true;
  (l.material as THREE.LineBasicMaterial).opacity = strength * 0.5;
}

function makeReticle() {
  const el = document.createElement('div');
  el.setAttribute('data-capture-ignore', '1');
  el.dataset.spaceReticle = '1';
  Object.assign(el.style, { position: 'absolute', left: '0', top: '0', display: 'none', pointerEvents: 'none', zIndex: '5' });
  for (const [v, h] of [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']]) {
    const c = document.createElement('i');
    Object.assign(c.style, { position: 'absolute', width: '16px', height: '16px', [v]: '0', [h]: '0' });
    c.style.setProperty(`border-${v}`, '2px solid #67e8f9');
    c.style.setProperty(`border-${h}`, '2px solid #67e8f9');
    el.append(c);
  }
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'absolute', left: '50%', top: 'calc(100% + 8px)', transform: 'translateX(-50%)', maxWidth: '280px', padding: '5px 10px', borderRadius: '8px', background: 'rgba(4, 16, 28, .86)', color: '#e6fbff', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden' });
  const title = document.createElement('div');
  Object.assign(title.style, { fontSize: '13px', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis' });
  const detail = document.createElement('div');
  Object.assign(detail.style, { fontSize: '11px', color: '#9fdcea', overflow: 'hidden', textOverflow: 'ellipsis' });
  box.append(title, detail);
  el.append(box);
  return { el, title, detail };
}

/** A soft woven sphere around the viewer. */
function makeFabric() {
  const g = new THREE.EdgesGeometry(new THREE.SphereGeometry(5000, 48, 32), 0.1);
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x36455c, depthWrite: false, depthTest: false }));
  l.renderOrder = -10;
  l.frustumCulled = false;
  return l;
}

function freeObject(x: THREE.Object3D) {
  const m = x as THREE.Mesh;
  if (m.geometry && !(x as THREE.Sprite).isSprite) m.geometry.dispose();
  const mats = [...(Array.isArray(m.material) ? m.material : m.material ? [m.material] : []), ...([x.userData?.picture, x.userData?.hole].filter(Boolean) as THREE.Material[])];
  for (const mat of mats) {
    for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
    mat.dispose();
  }
}
