/**
 * The 3D space: what is in it and where.
 *
 * Universe  – every course the person can see
 * Galaxy    – one course
 * Planet    – a topic group with something at its centre (a 3D model, a picture
 *             or a plain sphere); slides, stars and notes can belong to it and
 *             travel with it
 * Slide     – one topic, at its own place, angle and size
 * Star      – a floating library item
 * Note      – floating text, optionally pinned to a point on a planet
 *
 * Everything is stored in the existing `canvas_elements` table (kinds
 * `space-*`), so access rules, sharing and backups already apply to it. The 2D
 * canvas uses other tables and is never touched from here.
 *
 * A course nobody has arranged yet still has a place: `resolveSpace` lays it
 * out in memory. A row is written only for the things a person changes.
 */
import { readWall, wallMedia, type Wall } from './walls';
import { hallOf, hang, unhang } from './hall';

export type SpaceKind = 'galaxy' | 'planet' | 'slide' | 'star' | 'note';
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Backdrop = 'space' | 'fabric' | 'light' | 'wallpaper';
/** How you arrive somewhere. `auto`: gently inside a course, through a wormhole to an unrelated one. */
export type Arrival = 'auto' | 'glide' | 'wormhole' | 'blackhole';
export type Arrangement = 'museum' | 'halo' | 'orbit' | 'wall' | 'helix' | 'sphere';

export interface SpaceObject {
  id: string;
  courseId: string;
  kind: SpaceKind;
  /** Position and orientation inside the parent (planet, else galaxy, else universe). */
  pos: Vec3;
  quat: Quat;
  /** Slide/star: width. Planet: diameter. Note: text width. */
  size: number;
  parentId: string | null;
  topicId: string | null;
  mediaId: string | null;
  label: string;
  order: number;
  /** A stop in the presentation. */
  inPath: boolean;
  hidden: boolean;
  color: string | null;
  /** Turns the model itself without turning what belongs to the planet. */
  modelQuat: Quat;
  /** Note only: the point on the parent planet the note refers to. */
  pin: Vec3 | null;
  /** Galaxy only. */
  backdrop: Backdrop;
  /** Planet: its atmosphere, `space` for none. Galaxy: the one its planets have unless they say otherwise. */
  look: string | null;
  /** Planet or model: 0 = solid, 1 = as clear as glass. */
  see: number;
  arrive: Arrival;
  /** Galaxy: the wallpaper, used when `backdrop` says so. Planet: one of its own, instead of the course's. */
  wall: Wall | null;
  /** How far the pages are see-through when presenting, 0–1. Slide: its own, null = as its course. */
  glass: number | null;
  /** Planet: its pages hang in a museum inside it, unless `free` keeps them where they were put. */
  inside?: 'museum' | 'free';
  /** Slide in a museum: put there by hand, so it keeps its own place. */
  own?: boolean;
  /** Slide hung by a museum: the place it would have otherwise. Never lost, never shown. */
  stored?: { pos: Vec3; quat: Quat; hung: Vec3; turned: Quat };
  /** False while the place is worked out in memory and no row exists. */
  saved: boolean;
}

/** The part of a `canvas_elements` row this feature uses. */
export interface SpaceRow {
  id: string;
  course_id: string;
  admin_name: string | null;
  kind: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  label: string | null;
  order_index: number;
  style: Record<string, unknown>;
}

export interface CourseLike {
  id: string;
  title: string;
  admin_name?: string | null;
  created_at?: string;
  topics?: { id: string; title: string }[];
}

export const SPACE_KINDS = ['space-galaxy', 'space-planet', 'space-slide', 'space-star', 'space-note'] as const;
export const IDENTITY: Quat = [0, 0, 0, 1];
export const SLIDE_RATIO = 9 / 16;
export const PLANET_SIZE = 9;
export const SLIDE_SIZE = 6.4;
export const GALAXY_GAP = 62;

export const galaxyId = (courseId: string) => `space-galaxy-${courseId}`;
export const coreId = (courseId: string) => `space-core-${courseId}`;
export const slideId = (topicId: string) => `space-slide-${topicId}`;

const num = (v: unknown, fallback: number) => {
  const n = typeof v === 'number' ? v : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
};
const tuple = <T extends number[]>(v: unknown, fallback: T): T =>
  Array.isArray(v) && v.length === fallback.length && v.every((n) => typeof n === 'number' && Number.isFinite(n))
    ? (v as T)
    : fallback;
const text = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** Unit length; a damaged or zero rotation becomes "no rotation". */
export function normQuat(q: Quat): Quat {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return l > 1e-6 && Number.isFinite(l) ? [q[0] / l, q[1] / l, q[2] / l, q[3] / l] : [...IDENTITY];
}

export function rowToObject(row: SpaceRow): SpaceObject | null {
  if (!row.kind?.startsWith('space-')) return null;
  const kind = row.kind.slice(6) as SpaceKind;
  if (!['galaxy', 'planet', 'slide', 'star', 'note'].includes(kind)) return null;
  const s = row.style ?? {};
  return {
    id: row.id,
    courseId: row.course_id,
    kind,
    pos: [num(row.x, 0), num(row.y, 0), num(row.z, 0)],
    quat: normQuat(tuple<Quat>(s.quat, IDENTITY)),
    size: Math.min(5000, Math.max(0.01, num(row.width, SLIDE_SIZE))),
    parentId: text(s.parent_id),
    topicId: text(s.topic_id),
    mediaId: text(s.media_id),
    label: row.label ?? '',
    order: num(row.order_index, 0),
    inPath: s.in_path !== false,
    hidden: s.hidden === true,
    color: text(s.color),
    modelQuat: normQuat(tuple<Quat>(s.model_quat, IDENTITY)),
    pin: Array.isArray(s.pin) ? tuple<Vec3>(s.pin, [0, 0, 0]) : null,
    backdrop: s.backdrop === 'fabric' || s.backdrop === 'light' || s.backdrop === 'wallpaper' ? s.backdrop : 'space',
    look: text(s.look),
    see: Math.min(1, Math.max(0, num(s.see, 0))),
    arrive: s.arrive === 'glide' || s.arrive === 'wormhole' || s.arrive === 'blackhole' ? s.arrive : 'auto',
    wall: readWall(s.wall),
    inside: s.inside === 'free' ? 'free' : 'museum',
    own: s.own === true,
    glass: typeof s.glass === 'number' ? Math.min(1, Math.max(0, num(s.glass, 0))) : null,
    saved: true,
  };
}

export function objectToRow(o: SpaceObject, adminName: string | null): SpaceRow {
  const { pos, quat } = unhang(o);
  return {
    id: o.id,
    course_id: o.courseId,
    admin_name: adminName,
    kind: `space-${o.kind}`,
    x: pos[0],
    y: pos[1],
    z: pos[2],
    width: o.size,
    height: o.kind === 'slide' ? o.size * SLIDE_RATIO : o.size,
    label: o.label || null,
    order_index: Math.round(o.order),
    style: {
      quat,
      parent_id: o.parentId,
      topic_id: o.topicId,
      media_id: o.mediaId,
      in_path: o.inPath,
      hidden: o.hidden,
      color: o.color,
      model_quat: o.modelQuat,
      pin: o.pin,
      backdrop: o.backdrop,
      look: o.look,
      see: o.see,
      arrive: o.arrive,
      wall: o.wall,
      glass: o.glass,
      ...(o.inside === 'free' ? { inside: 'free' } : {}),
      ...(o.own ? { own: true } : {}),
    },
  };
}

export function blankObject(kind: SpaceKind, courseId: string, patch: Partial<SpaceObject> & { id: string }): SpaceObject {
  return {
    courseId, kind, pos: [0, 0, 0], quat: [...IDENTITY], size: kind === 'planet' ? PLANET_SIZE : SLIDE_SIZE,
    parentId: null, topicId: null, mediaId: null, label: '', order: 0, inPath: kind !== 'note' && kind !== 'galaxy',
    hidden: false, color: null, modelQuat: [...IDENTITY], pin: null, backdrop: 'space', look: null, see: 0, inside: 'museum', own: false, arrive: 'auto', wall: null, glass: null, saved: false, ...patch,
  };
}

/* ------------------------------------------------------------------ *
 * Rotation helpers (no 3D library, so tests and the hook stay light)
 * ------------------------------------------------------------------ */

/** Yaw (about up), pitch (about right), roll (about the viewing line), in degrees. */
export function fromAngles(yaw: number, pitch: number, roll: number): Quat {
  const r = Math.PI / 360;
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw * r), Math.sin(yaw * r), Math.cos(pitch * r), Math.sin(pitch * r), Math.cos(roll * r), Math.sin(roll * r)];
  return [sp * cy * cr + cp * sy * sr, cp * sy * cr - sp * cy * sr, cp * cy * sr - sp * sy * cr, cp * cy * cr + sp * sy * sr];
}

export function toAngles([x, y, z, w]: Quat): { yaw: number; pitch: number; roll: number } {
  const d = 180 / Math.PI;
  const m23 = 2 * (y * z - w * x);
  const pitch = Math.asin(-Math.max(-1, Math.min(1, m23)));
  if (Math.abs(m23) < 0.9999999) {
    return {
      yaw: Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) * d,
      pitch: pitch * d,
      roll: Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) * d,
    };
  }
  return { yaw: Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z)) * d, pitch: pitch * d, roll: 0 };
}

/** Orientation whose front (+Z) points from `from` to `to`, with no roll. */
export function facing(from: Vec3, to: Vec3): Quat {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const flat = Math.hypot(dx, dz);
  if (flat < 1e-9 && Math.abs(dy) < 1e-9) return [...IDENTITY];
  return fromAngles((Math.atan2(dx, dz) * 180) / Math.PI, (-Math.atan2(dy, flat) * 180) / Math.PI, 0);
}

/* ------------------------------------------------------------------ *
 * Arrangements
 * ------------------------------------------------------------------ */

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Place `count` slides of width `size` round a planet of diameter `planet`.
 * Radii grow with the number of slides so neighbours never overlap.
 */
export function arrange(kind: Arrangement, count: number, size: number, planet: number): { pos: Vec3; quat: Quat }[] {
  const n = Math.max(1, count);
  const out: { pos: Vec3; quat: Quat }[] = [];
  const near = planet / 2 + size * 0.75;
  if (kind === 'museum') return hallOf(Array(count).fill(size)).spots.map(({ pos, quat }) => ({ pos, quat }));
  for (let i = 0; i < count; i += 1) {
    if (kind === 'halo') {
      // Rings of slides round the planet as seen from the front, each leaning in.
      let ring = 0;
      let first = 0;
      let r = near;
      let cap = 0;
      for (;;) {
        r = near + ring * size * 0.8;
        cap = Math.max(3, Math.floor((2 * Math.PI * r) / (size * 1.12)));
        if (i < first + cap) break;
        first += cap;
        ring += 1;
      }
      const inRing = Math.min(cap, n - first);
      const a = Math.PI / 2 - ((i - first) / inRing) * Math.PI * 2;
      const pos: Vec3 = [Math.cos(a) * (near * 1.12 + ring * size * 1.06), Math.sin(a) * r, ring * size * 0.35];
      out.push({ pos, quat: facing(pos, [0, 0, r * 3.2]) });
    } else if (kind === 'orbit') {
      const r = Math.max(near, (n * size * 1.18) / (2 * Math.PI));
      const a = (i / n) * Math.PI * 2;
      const pos: Vec3 = [Math.sin(a) * r, Math.sin(a * 2) * size * 0.12, Math.cos(a) * r];
      out.push({ pos, quat: facing([0, 0, 0], [pos[0], 0, pos[2]]) });
    } else if (kind === 'wall') {
      // A curved wall behind the planet; you stand in front of both.
      const rows = Math.max(1, Math.ceil(n / 5));
      const cols = Math.ceil(n / rows);
      const r = Math.max(planet * 1.5, (cols * size * 1.12) / 2.4);
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, n - row * cols);
      const a = inRow > 1 ? ((i % cols) / (inRow - 1) - 0.5) * Math.min(2.4, (inRow * size * 1.12) / r) : 0;
      const y = planet * 0.5 + size * 0.5 + (rows - 1 - row) * size * 0.68;
      const pos: Vec3 = [Math.sin(a) * r, y, -Math.cos(a) * r + r * 0.45];
      out.push({ pos, quat: facing([pos[0], 0, pos[2]], [0, 0, r * 0.45 + r]) });
    } else if (kind === 'helix') {
      const r = near * 1.1;
      const step = Math.max(0.5, (size * 1.15) / r);
      const a = i * step;
      const pos: Vec3 = [Math.sin(a) * r, ((n - 1) / 2 - i) * size * 0.6 * (step / (Math.PI * 2)) * 1.25, Math.cos(a) * r];
      out.push({ pos, quat: facing([0, 0, 0], [pos[0], 0, pos[2]]) });
    } else {
      const r = Math.max(near, size * 0.62 * Math.sqrt(n));
      const y = n === 1 ? 0 : 1 - ((i + 0.5) / n) * 2;
      const flat = Math.sqrt(Math.max(0, 1 - y * y));
      const pos: Vec3 = [Math.sin(i * GOLDEN) * flat * r, y * r, Math.cos(i * GOLDEN) * flat * r];
      out.push({ pos, quat: facing([0, 0, 0], pos) });
    }
  }
  return out;
}

/** Place of the nth course: an opening spiral, lifted in turn above and below. */
/**
 * A planet that grows pushes what surrounds it outwards by as much, and lets it
 * come back when it shrinks, so nothing ends up inside it. Returns only what moved.
 */
export function makeRoom(planet: SpaceObject, size: number, objects: SpaceObject[]): SpaceObject[] {
  const by = (size - planet.size) / 2;
  if (Math.abs(by) < 1e-6) return [];
  // Pages in a museum are inside anyway, and find their places by themselves.
  return objects.filter((o) => o.parentId === planet.id && !o.hidden && !o.stored).map((o) => {
    if (o.pin) {
      const k = size / planet.size;
      return { ...o, pin: o.pin.map((v) => v * k) as Vec3, pos: o.pos.map((v) => v * k) as Vec3, size: o.size * k };
    }
    const d = Math.hypot(...o.pos);
    // Something placed inside on purpose stays inside.
    if (d < planet.size * 0.5) { const k = size / planet.size; return { ...o, pos: o.pos.map((v) => v * k) as Vec3 }; }
    const to = Math.max(size / 2 + Math.min(d - planet.size / 2, o.size * 0.3), d + by);
    return { ...o, pos: o.pos.map((v) => (v / d) * to) as Vec3 };
  });
}

export function galaxyPlace(index: number): Vec3 {
  if (index === 0) return [0, 0, 0];
  const r = GALAXY_GAP * Math.sqrt(index) * 1.15;
  const a = index * GOLDEN;
  return [Math.cos(a) * r, Math.sin(index * 1.7) * GALAXY_GAP * 0.28, Math.sin(a) * r];
}

/**
 * Where the courses nobody has moved go. Counted by age, not by their order in
 * the list, so adding or reordering courses leaves the others where they are;
 * a spot that a moved course has taken is swapped for one further out.
 */
export function galaxyPlaces(courses: CourseLike[], moved: Vec3[]): Map<string, Vec3> {
  const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const byAge = courses.map((c, i) => ({ id: c.id, at: c.created_at ?? '', i })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i));
  const out = new Map<string, Vec3>();
  let spare = byAge.length;
  byAge.forEach((c, n) => {
    let pos = galaxyPlace(n);
    while (moved.some((m) => gap(m, pos) < GALAXY_GAP * 0.75)) pos = galaxyPlace(spare++);
    out.set(c.id, pos);
  });
  return out;
}

/* ------------------------------------------------------------------ *
 * What is shown
 * ------------------------------------------------------------------ */

/**
 * Saved rows plus an in-memory place for everything that has none. Objects
 * whose topic or course no longer exists are left out, never deleted.
 */
export function resolveSpace(courses: CourseLike[], saved: SpaceObject[]): SpaceObject[] {
  const byCourse = new Map<string, SpaceObject[]>();
  for (const o of saved) {
    const list = byCourse.get(o.courseId);
    if (list) list.push(o); else byCourse.set(o.courseId, [o]);
  }
  const out: SpaceObject[] = [];
  const moved = new Map<string, SpaceObject>();
  for (const c of courses) { const g = byCourse.get(c.id)?.find((o) => o.kind === 'galaxy'); if (g) moved.set(c.id, g); }
  const places = galaxyPlaces(courses, [...moved.values()].map((g) => g.pos));
  courses.forEach((course) => {
    const own = byCourse.get(course.id) ?? [];
    const topics = course.topics ?? [];
    const topicIndex = new Map(topics.map((t, i) => [t.id, i]));
    const galaxy = moved.get(course.id);
    out.push(galaxy
      ? { ...galaxy, label: course.title, parentId: null }
      : blankObject('galaxy', course.id, { id: galaxyId(course.id), pos: places.get(course.id)!, label: course.title }));

    let core = own.find((o) => o.id === coreId(course.id));
    if (!core) {
      core = blankObject('planet', course.id, { id: coreId(course.id), order: -10, inPath: false });
    }
    out.push(core);
    const planets = new Set([core.id]);
    for (const o of own) {
      if (o.kind === 'planet' && o.id !== core.id) { out.push(o); planets.add(o.id); }
    }

    const placed = new Set<string>();
    for (const o of own) {
      if (o.kind === 'galaxy' || o.kind === 'planet') continue;
      if (o.kind === 'slide') {
        const index = o.topicId ? topicIndex.get(o.topicId) : undefined;
        if (index === undefined || placed.has(o.topicId!)) continue;
        placed.add(o.topicId!);
        out.push({ ...o, label: topics[index].title, parentId: o.parentId && planets.has(o.parentId) ? o.parentId : null });
      } else {
        out.push({ ...o, parentId: o.parentId && planets.has(o.parentId) ? o.parentId : null });
      }
    }
    if (placed.size < topics.length) {
      // Slides added later take free spots; those already placed stay put.
      const taken = out.filter((o) => o.courseId === course.id && o.kind === 'slide' && !o.hidden);
      const spots = arrange('halo', topics.length, SLIDE_SIZE, core.size);
      const free = taken.length === 0 ? [] : arrange('halo', topics.length + 24, SLIDE_SIZE, core.size)
        .filter((s) => taken.every((o) => o.parentId !== core!.id || Math.hypot(...s.pos.map((v, k) => v - o.pos[k])) > (o.size + SLIDE_SIZE) * 0.42));
      topics.forEach((t, i) => {
        if (placed.has(t.id)) return;
        out.push(blankObject('slide', course.id, {
          id: slideId(t.id), topicId: t.id, label: t.title, order: i * 10,
          parentId: core!.id, ...(taken.length === 0 ? spots[i] : free.shift() ?? spots[i]),
        }));
      });
    }
  });
  return hang(out);
}

const PATH_KINDS: SpaceKind[] = ['planet', 'slide', 'star'];

/** Everything in a galaxy that can be a stop, in presenting order. */
export function pathCandidates(objects: SpaceObject[], courseId: string): SpaceObject[] {
  return objects
    .filter((o) => o.courseId === courseId && !o.hidden && PATH_KINDS.includes(o.kind))
    .map((o, i) => ({ o, i }))
    .sort((a, b) => a.o.order - b.o.order || a.i - b.i)
    .map(({ o }) => o);
}

export const pathStops = (objects: SpaceObject[], courseId: string) =>
  pathCandidates(objects, courseId).filter((o) => o.inPath);

/** Order value for something added after everything else. */
export const nextOrder = (objects: SpaceObject[], courseId: string) =>
  objects.reduce((m, o) => (o.courseId === courseId ? Math.max(m, o.order) : m), 0) + 10;

/* ------------------------------------------------------------------ *
 * Camera flight
 * ------------------------------------------------------------------ */

export interface ZoomFlight {
  /** Length of the flight in "perceived" units; use it to choose a duration. */
  length: number;
  /** t 0..1 → fraction of the way between the two targets, and the distance. */
  at: (t: number) => { along: number; dist: number };
}

/**
 * Smooth zoom-and-pan (van Wijk & Nuij): pulls back far enough to show the
 * journey, then closes in, at an even perceived speed. Works for a hop between
 * neighbouring slides and for a jump across galaxies alike.
 */
export function zoomFlight(gap: number, from: number, to: number, rho = 1.25): ZoomFlight {
  const w0 = Math.max(1e-6, from);
  const w1 = Math.max(1e-6, to);
  if (!(gap > 1e-6 * Math.max(w0, w1))) {
    const k = Math.log(w1 / w0);
    return { length: Math.abs(k) / rho, at: (t) => ({ along: t, dist: t >= 1 ? w1 : w0 * Math.exp(k * t) }) };
  }
  const r2 = rho * rho;
  const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * gap * gap) / (2 * w0 * r2 * gap);
  const b1 = (w1 * w1 - w0 * w0 - r2 * r2 * gap * gap) / (2 * w1 * r2 * gap);
  const s0 = -Math.asinh(b0);
  const s1 = -Math.asinh(b1);
  const length = (s1 - s0) / rho;
  return {
    length,
    at: (t) => {
      if (t <= 0) return { along: 0, dist: w0 };
      if (t >= 1) return { along: 1, dist: w1 };
      const s = rho * length * t + s0;
      const u = (w0 / r2) * (Math.cosh(s0) * Math.tanh(s) - Math.sinh(s0));
      return { along: Math.max(0, Math.min(1, u / gap)), dist: (w0 * Math.cosh(s0)) / Math.cosh(s) };
    },
  };
}

/** Distance at which a w×h rectangle fills `fill` of the view. `fov` in degrees. */
export function fitDistance(w: number, h: number, fov: number, aspect: number, fill = 0.9): number {
  const t = Math.tan((fov * Math.PI) / 360);
  return Math.max(h / (2 * t), w / (2 * t * Math.max(0.05, aspect))) / fill;
}

/* ------------------------------------------------------------------ *
 * Data export / import
 * ------------------------------------------------------------------ */

/**
 * Re-address exported rows to the new ids an import hands out. Rows whose
 * course, topic or media did not come along are dropped. When importing next to
 * existing courses the galaxy's own place is dropped too, so it finds a free one.
 */
/** A course whose surroundings somebody chose. */
const hasSettings = (o: SpaceObject) => o.backdrop !== 'space' || !!o.look || o.arrive !== 'auto' || !!o.wall || o.glass !== null;


export function remapSpaceRows(
  rows: SpaceRow[],
  ids: { course: Map<string, string>; topic: Map<string, string>; media: Map<string, string> },
  newId: () => string,
  keepGalaxyPlaces: boolean,
  /** Where a course joins the ones that are already there; its settings come along. */
  placeOf?: (courseId: string) => Vec3 | undefined,
): SpaceRow[] {
  const objects = rows.map((r) => ({ row: r, o: rowToObject(r) })).filter((x) => x.o && ids.course.has(x.o.courseId));
  const idMap = new Map<string, string>();
  const out: SpaceRow[] = [];
  const taken = new Set<string>();
  for (const { o } of objects) {
    const course = ids.course.get(o!.courseId)!;
    const topic = o!.topicId ? ids.topic.get(o!.topicId) : undefined;
    const id = o!.kind === 'galaxy' ? galaxyId(course)
      : o!.id === coreId(o!.courseId) ? coreId(course)
      : o!.kind === 'slide' ? (topic ? slideId(topic) : '')
      : newId();
    if (id && !taken.has(id)) { idMap.set(o!.id, id); taken.add(id); }
  }
  for (const { row, o } of objects) {
    const id = idMap.get(o!.id);
    if (!id) continue;
    let pos = o!.pos;
    if (o!.kind === 'galaxy' && !keepGalaxyPlaces) {
      const place = placeOf?.(ids.course.get(o!.courseId)!);
      if (!place || !hasSettings(o!)) continue;
      pos = place;
    }
    const mediaId = o!.mediaId ? ids.media.get(o!.mediaId) ?? null : null;
    const picture = wallMedia(o!.wall);
    const wall = !picture ? o!.wall : ids.media.has(picture) ? { ...o!.wall!, src: ids.media.get(picture)! } : null;
    if (o!.kind === 'star' && !mediaId) continue;
    out.push(objectToRow({
      ...o!, id, pos, wall, courseId: ids.course.get(o!.courseId)!, mediaId,
      topicId: o!.topicId ? ids.topic.get(o!.topicId) ?? null : null,
      // The first planet exists even when nobody ever moved it.
      parentId: !o!.parentId ? null : o!.parentId === coreId(o!.courseId) ? coreId(ids.course.get(o!.courseId)!) : idMap.get(o!.parentId) ?? null,
    }, row.admin_name));
  }
  return out;
}
