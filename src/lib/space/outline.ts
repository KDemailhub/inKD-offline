/**
 * A course as an outline: each planet is a topic heading with its pages below.
 *
 * Planets and pages live in the 3D space and pages also have an order of their
 * own in the course, which the editor, the presenter and the podcast follow.
 * Every change made to the outline is worked out here for both at once, so a
 * page that moves in the list moves in the space and in the running order too.
 *
 * Nothing here stores or draws anything.
 */
import {
  PLANET_SIZE, SLIDE_SIZE, arrange, blankObject, coreId, nextOrder, slideId,
  type CourseLike, type Quat, type SpaceObject, type Vec3,
} from './model';

export interface OutlineGroup {
  /** The planet, or `loose` for pages that belong to no topic. */
  id: string;
  /** Null for pages that need no heading because they come first. */
  label: string | null;
  planet: SpaceObject | null;
  topicIds: string[];
}
export interface OutlineChange {
  /** The course's pages in their new order. */
  topicIds: string[];
  /** Changed places in the 3D space. */
  objects: SpaceObject[];
}
type Named = { get(id: string): { display_name: string } | undefined };

export const LOOSE = 'loose';
export const UNNAMED_TOPIC = 'Untitled topic';
const NO_MEDIA: Named = new Map();

const planetName = (p: SpaceObject, media: Named) => p.label.trim() || media.get(p.mediaId ?? '')?.display_name || '';
const sameCourse = (course: CourseLike, objects: SpaceObject[]) => objects.filter((o) => o.courseId === course.id);
const byOrder = (list: SpaceObject[]) => list.map((o, i) => ({ o, i })).sort((a, b) => a.o.order - b.o.order || a.i - b.i).map(({ o }) => o);
const flatten = (groups: OutlineGroup[]) => groups.flatMap((g) => g.topicIds);

/**
 * Topics in the order their first page plays. The planet every course starts
 * with is a heading only once it has a name, so a plain course stays a plain
 * list. Topics without pages keep their place in the 3D running order.
 */
export function outlineOf(course: CourseLike, objects: SpaceObject[], media: Named = NO_MEDIA): OutlineGroup[] {
  const own = sameCourse(course, objects);
  const planets = new Map(own.filter((o) => o.kind === 'planet' && !o.hidden && (o.id !== coreId(course.id) || planetName(o, media))).map((o) => [o.id, o]));
  const parentOf = new Map(own.filter((o) => o.kind === 'slide' && o.topicId).map((o) => [o.topicId!, o.parentId]));
  const groups: OutlineGroup[] = [];
  const found = new Map<string, OutlineGroup>();
  for (const t of course.topics ?? []) {
    const planet = planets.get(parentOf.get(t.id) ?? '') ?? null;
    const id = planet?.id ?? LOOSE;
    let g = found.get(id);
    if (!g) {
      g = { id, label: planet ? planetName(planet, media) || UNNAMED_TOPIC : groups.length ? 'Other pages' : null, planet, topicIds: [] };
      found.set(id, g);
      groups.push(g);
    }
    g.topicIds.push(t.id);
  }
  for (const planet of byOrder([...planets.values()])) {
    if (found.has(planet.id)) continue;
    const g: OutlineGroup = { id: planet.id, label: planetName(planet, media) || UNNAMED_TOPIC, planet, topicIds: [] };
    let at = -1;
    groups.forEach((x, i) => { if (x.planet && x.planet.order <= planet.order) at = i; });
    const first = groups.findIndex((x) => x.planet);
    groups.splice(at >= 0 ? at + 1 : first >= 0 ? first : groups.length, 0, g);
  }
  return groups;
}

export const hasTopics = (groups: OutlineGroup[]) => groups.some((g) => g.planet);
/** False when pages were moved between planets in 3D and play in another order than listed. */
export const playsAsListed = (course: CourseLike, groups: OutlineGroup[]) => {
  const order = flatten(groups);
  return (course.topics ?? []).every((t, i) => t.id === order[i]);
};

export interface PlayedSection<T> { key: string; label: string | null; planet: SpaceObject | null; pages: T[] }

/**
 * Pages in the order they play, cut into their topics. When a topic's pages are
 * not played together its heading comes back, so the list never lies about what
 * is next. Topics without a page on offer are left out.
 */
export function sectionsInOrder<T extends { id: string }>(pages: T[], groups: OutlineGroup[]): PlayedSection<T>[] {
  const groupOf = new Map(groups.flatMap((g) => g.topicIds.map((id) => [id, g] as const)));
  const out: (PlayedSection<T> & { group: string })[] = [];
  for (const page of pages) {
    const g = groupOf.get(page.id);
    const planet = g?.planet ?? null;
    const group = planet?.id ?? LOOSE;
    const last = out[out.length - 1];
    if (last?.group === group) { last.pages.push(page); continue; }
    out.push({ key: `${group}:${out.length}`, group, planet, label: planet ? g!.label : out.length ? 'Other pages' : null, pages: [page] });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Places in the space
 * ------------------------------------------------------------------ */

const middle = (list: number[], fallback: number) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : fallback);
const usualSlide = (own: SpaceObject[]) => middle(own.filter((o) => o.kind === 'slide').map((o) => o.size), SLIDE_SIZE);

function turn([qx, qy, qz, qw]: Quat, [x, y, z]: Vec3): Vec3 {
  const [tx, ty, tz] = [2 * (qy * z - qz * y), 2 * (qz * x - qx * z), 2 * (qx * y - qy * x)];
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
}
const times = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz,
];
/** The same spot, no longer attached to its planet. */
function detach(o: SpaceObject, planet: SpaceObject | undefined): SpaceObject {
  if (!planet) return { ...o, parentId: null };
  const p = turn(planet.quat, o.pos);
  return { ...o, parentId: null, pos: [p[0] + planet.pos[0], p[1] + planet.pos[1], p[2] + planet.pos[2]], quat: times(planet.quat, o.quat) };
}

/** A free spot round a planet for one more slide. */
function spotAround(planet: SpaceObject, own: SpaceObject[], size: number): Pick<SpaceObject, 'pos' | 'quat' | 'size'> {
  const near = own.filter((o) => o.parentId === planet.id && !o.hidden && (o.kind === 'slide' || o.kind === 'star'));
  const spots = near.length ? arrange('halo', near.length + 24, size, planet.size) : arrange('halo', 3, size, planet.size);
  const free = spots.find((s) => near.every((o) => Math.hypot(...s.pos.map((v, k) => v - o.pos[k])) > (o.size + size) * 0.42));
  return { ...(free ?? spots[spots.length - 1]), size };
}

/** How far a planet and what belongs to it reach. */
const reachOf = (planet: SpaceObject, own: SpaceObject[]) =>
  own.reduce((r, o) => (o.parentId === planet.id && !o.hidden && !o.stored ? Math.max(r, Math.hypot(...o.pos) + o.size / 2) : r), planet.size * 0.6);
const reachWith = (planet: number, slide: number) => (planet / 2 + slide * 0.75) * 1.12 + slide / 2;

/** An empty spot in the course for a new planet, close to the others. */
function freePlanetPlace(own: SpaceObject[], reach: number): Vec3 {
  const bodies = own.filter((o) => !o.hidden && (o.kind === 'planet' || (o.kind !== 'galaxy' && !o.parentId)))
    .map((o) => ({ pos: o.pos, r: o.kind === 'planet' ? reachOf(o, own) : o.size / 2 }));
  if (!bodies.length) return [0, 0, 0];
  const c = [0, 1].map((k) => bodies.reduce((s, b) => s + b.pos[k], 0) / bodies.length);
  for (let r = 0; ; r += reach * 0.4) {
    // To the right first, then below, so a course grows the way it is read.
    for (let i = 0; i < 16; i += 1) {
      const a = -(i / 16) * Math.PI * 2;
      const at: Vec3 = [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, 0];
      if (bodies.every((b) => Math.hypot(b.pos[0] - at[0], b.pos[1] - at[1], b.pos[2]) > b.r + reach)) return at;
      if (r === 0) break;
    }
  }
}

/* ------------------------------------------------------------------ *
 * The 3D running order
 * ------------------------------------------------------------------ */

const inPathOrder = (own: SpaceObject[]) => byOrder(own.filter((o) => o.kind === 'planet' || o.kind === 'slide' || o.kind === 'star'));

/** Give `list` the order it is in; only what changes is returned. */
const numbered = (list: SpaceObject[]) => list.map((o, i) => ({ o, order: (i + 1) * 10 })).filter(({ o, order }) => o.order !== order).map(({ o, order }) => ({ ...o, order }));

const mergeInto = (own: SpaceObject[], changed: SpaceObject[]) => {
  const map = new Map(changed.map((o) => [o.id, o]));
  return [...own.map((o) => map.get(o.id) ?? o), ...changed.filter((o) => !own.some((x) => x.id === o.id))];
};
const differing = (before: SpaceObject[], after: SpaceObject[]) => {
  const was = new Map(before.map((o) => [o.id, o]));
  return after.filter((o) => was.get(o.id) !== o);
};

/* ------------------------------------------------------------------ *
 * Changes
 * ------------------------------------------------------------------ */

/**
 * Put a page under a topic, before `beforeId` or last. Works for a page that is
 * new to the course as well. A course without headings only changes its order.
 */
export function placePage(course: CourseLike, objects: SpaceObject[], topicId: string, groupId: string, beforeId: string | null = null): OutlineChange {
  const own = sameCourse(course, objects);
  const groups = outlineOf(course, own).map((g) => ({ ...g, topicIds: g.topicIds.filter((id) => id !== topicId) }));
  let group = groups.find((g) => g.id === groupId);
  if (!group) { group = { id: LOOSE, label: null, planet: null, topicIds: [] }; groups.unshift(group); }
  const at = beforeId ? group.topicIds.indexOf(beforeId) : -1;
  group.topicIds.splice(at < 0 ? group.topicIds.length : at, 0, topicId);
  const topicIds = flatten(groups);
  if (!hasTopics(groups)) return { topicIds, objects: [] };

  const title = course.topics?.find((t) => t.id === topicId)?.title ?? '';
  const planets = new Map(own.filter((o) => o.kind === 'planet').map((o) => [o.id, o]));
  const known = own.find((o) => o.kind === 'slide' && o.topicId === topicId);
  let slide = known ?? blankObject('slide', course.id, { id: slideId(topicId), topicId, label: title, size: usualSlide(own), order: nextOrder(own, course.id) });
  const from = slide.parentId ? planets.get(slide.parentId) : undefined;
  // Pages without a topic live round the unnamed planet the course started with, while it is there.
  const core = planets.get(coreId(course.id));
  const home = group.planet ?? (core && !core.hidden && !groups.some((g) => g.planet?.id === core.id) ? core : null);
  if (home) {
    if (slide.parentId !== home.id && (group.planet || !known || from)) slide = { ...slide, parentId: home.id, ...spotAround(home, own.filter((o) => o !== known), slide.size) };
  } else if (!known || (from && !from.hidden && groups.some((g) => g.planet?.id === from.id))) {
    slide = detach(slide, from);
    if (known) {
      // Clear of the topic it left, otherwise it still looks like a part of it.
      slide = { ...slide, pos: freePlanetPlace(own.filter((o) => o !== known), slide.size * 0.6), quat: [0, 0, 0, 1] };
    }
  }

  const rest = inPathOrder(own).filter((o) => o.topicId !== topicId || o.kind !== 'slide');
  const where = (id: string) => rest.findIndex((o) => o.kind === 'slide' && o.topicId === id);
  const i = group.topicIds.indexOf(topicId);
  const prev = i > 0 ? where(group.topicIds[i - 1]) : group.planet ? rest.findIndex((o) => o.id === group!.planet!.id) : -1;
  const next = i + 1 < group.topicIds.length ? where(group.topicIds[i + 1]) : -1;
  rest.splice(prev >= 0 ? prev + 1 : next >= 0 ? next : rest.length, 0, slide);
  const after = mergeInto(mergeInto(own, [slide]), numbered(rest));
  return { topicIds, objects: differing(own, after) };
}

/** Move a page one step in the list, into the neighbouring topic at the edges. Null at either end. */
export function shiftPage(course: CourseLike, objects: SpaceObject[], topicId: string, delta: -1 | 1): OutlineChange | null {
  const groups = outlineOf(course, objects);
  const g = groups.findIndex((x) => x.topicIds.includes(topicId));
  if (g < 0) return null;
  const ids = groups[g].topicIds;
  const i = ids.indexOf(topicId);
  if (delta < 0 && i > 0) return placePage(course, objects, topicId, groups[g].id, ids[i - 1]);
  if (delta > 0 && i < ids.length - 1) return placePage(course, objects, topicId, groups[g].id, ids[i + 2] ?? null);
  const to = groups[g + delta];
  return to ? placePage(course, objects, topicId, to.id, delta > 0 ? to.topicIds[0] ?? null : null) : null;
}

/** Move a topic with all its pages in front of or behind another one. */
export function moveTopicGroup(course: CourseLike, objects: SpaceObject[], groupId: string, targetId: string, side: 'before' | 'after'): OutlineChange | null {
  const own = sameCourse(course, objects);
  const groups = outlineOf(course, own);
  const moving = groups.find((g) => g.id === groupId);
  const target = groups.find((g) => g.id === targetId);
  if (!moving || !target || moving === target) return null;
  const left = groups.filter((g) => g !== moving);
  left.splice(left.indexOf(target) + (side === 'after' ? 1 : 0), 0, moving);

  const headings = new Set(groups.filter((g) => g.planet).map((g) => g.id));
  const groupOf = (o: SpaceObject) => (headings.has(o.id) ? o.id : o.parentId && headings.has(o.parentId) ? o.parentId : LOOSE);
  const path = inPathOrder(own);
  const block = path.filter((o) => groupOf(o) === groupId);
  const rest = path.filter((o) => groupOf(o) !== groupId);
  const spots = rest.map((o, i) => (groupOf(o) === targetId ? i : -1)).filter((i) => i >= 0);
  rest.splice(!spots.length ? rest.length : side === 'before' ? spots[0] : spots[spots.length - 1] + 1, 0, ...block);
  return { topicIds: flatten(left), objects: numbered(rest) };
}

/** A new, still empty topic after the others. A course that has no pages yet names its first planet. */
export function addTopicGroup(course: CourseLike, objects: SpaceObject[], label: string, newId: () => string): { id: string; objects: SpaceObject[] } {
  const own = sameCourse(course, objects);
  const core = own.find((o) => o.id === coreId(course.id));
  if (core && !core.hidden && !core.label && !core.mediaId && !course.topics?.length) return { id: core.id, objects: [{ ...core, label, inPath: true }] };
  const planets = own.filter((o) => o.kind === 'planet' && !o.hidden);
  const size = middle(planets.map((o) => o.size), PLANET_SIZE);
  const id = newId();
  return { id, objects: [blankObject('planet', course.id, { id, label, size, order: nextOrder(own, course.id), pos: freePlanetPlace(own, reachWith(size, usualSlide(own))) })] };
}

/** Take a topic away; its pages and everything else around it stay where they are. */
export function removeTopicGroup(course: CourseLike, objects: SpaceObject[], groupId: string): (SpaceObject | { id: string; remove: true })[] {
  const own = sameCourse(course, objects);
  const planet = own.find((o) => o.id === groupId && o.kind === 'planet');
  if (!planet) return [];
  // The planet every course starts with has no row to delete: it is put away instead.
  if (planet.id === coreId(course.id)) return [{ ...planet, hidden: true }];
  const around = own.filter((o) => o.parentId === groupId);
  return [
    ...around.filter((o) => !o.pin).map((o) => detach(o, planet)),
    ...around.filter((o) => o.pin).map((o) => ({ id: o.id, remove: true as const })),
    { id: groupId, remove: true },
  ];
}

export interface OutlinePlan { label: string | null; color?: string | null; topicIds: string[] }

/** Places for a course that arrives with its topics already known. */
export function plannedOutline(courseId: string, plan: OutlinePlan[], newId: () => string): SpaceObject[] {
  const named = plan.filter((g) => g.label);
  if (!named.length) return [];
  const size = 5.6;
  const slide = 5.4;
  const reach = Math.max(...plan.map((g) => arrange('halo', g.topicIds.length, slide, size).reduce((r, s) => Math.max(r, Math.hypot(...s.pos) + slide / 2), reachWith(size, slide))));
  const cols = Math.ceil(Math.sqrt(plan.length));
  const rows = Math.ceil(plan.length / cols);
  const out: SpaceObject[] = [];
  plan.forEach((g, n) => {
    const pos: Vec3 = [((n % cols) - (cols - 1) / 2) * reach * 2.1, ((rows - 1) / 2 - Math.floor(n / cols)) * reach * 2.1, n % 2 ? -3 : 0];
    const planet = g.label ? blankObject('planet', courseId, {
      id: g === named[0] ? coreId(courseId) : newId(), label: g.label, color: g.color ?? null, size, pos, order: (out.length + 1) * 10,
    }) : null;
    if (planet) out.push(planet);
    arrange('halo', g.topicIds.length, slide, size).forEach((s, i) => {
      const o = blankObject('slide', courseId, { id: slideId(g.topicIds[i]), topicId: g.topicIds[i], size: slide, order: (out.length + 1) * 10, parentId: planet?.id ?? null, ...s });
      out.push(planet ? o : { ...o, pos: [s.pos[0] + pos[0], s.pos[1] + pos[1], s.pos[2] + pos[2]] });
    });
  });
  return out;
}
