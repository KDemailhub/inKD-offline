/**
 * The museum inside a planet.
 *
 * From outside a planet shows itself; its pages are only sparks of light round
 * it. Go in, and you stand under its sky with the pages hung round you, each
 * turned to the middle. The next page is always to the right, so moving on is
 * turning and walking along, never a jump.
 */
import { facing, type Quat, type SpaceObject, type Vec3 } from './model';

/** Where the first page hangs, seen from the middle: a little to the left of the light. */
const FIRST = (-14 * Math.PI) / 180;
/** Room between two pages, as a share of their width. */
const GAP = 1.36;
const WIDEST = (43 * Math.PI) / 180;

export interface Hall { spots: { pos: Vec3; quat: Quat; angle: number }[]; radius: number }

/** Places for pages of these widths. `core` is the diameter of what stands in the middle, 0 for nothing. */
export function hallOf(sizes: number[], core = 0): Hall {
  const n = sizes.length;
  if (!n) return { spots: [], radius: 0 };
  const typical = [...sizes].sort((a, b) => a - b)[n >> 1];
  const total = sizes.reduce((s, w) => s + w * GAP, 0);
  // Near enough to walk, far enough that a page never stands in the way of the next.
  const least = Math.max(typical * 1.75, core / 2 + typical * 1.05, Math.max(...sizes) * 1.1);
  const radius = Math.min(Math.max(least, total / (Math.PI * 2)), Math.max(least, typical * 3.1));
  const spots: Hall['spots'] = [];
  const stair = total / radius > Math.PI * 2 + 0.01;
  const near = (i: number, j: number) => (((sizes[i] + sizes[j]) / 2) * GAP) / radius;
  const even = Math.min(WIDEST, (Math.PI * 2) / Math.max(n, 8));
  // Evenly spread where there is room for it; otherwise only as far apart as their widths ask for.
  const spread = sizes.reduce((s, _, i) => s + (i ? Math.max(near(i - 1, i), even) : near(n - 1, 0)), 0) <= Math.PI * 2 + 1e-6;
  let a = FIRST;
  sizes.forEach((w, i) => {
    if (i) a += Math.max(near(i - 1, i), stair || spread ? even : 0);
    // More pages than fit round once go on above, like a stair along the wall.
    const turn = (a - FIRST) / (Math.PI * 2);
    const y = stair ? turn * typical * 0.86 : 0;
    const r = radius * (1 + (n > 2 ? 0.05 * Math.sin(i * 2.4) : 0));
    const pos: Vec3 = [Math.sin(a) * r, y, -Math.cos(a) * r];
    spots.push({ pos, quat: facing(pos, [0, y, 0]), angle: a });
  });
  return { spots, radius };
}

/** Pages of a planet hang in its museum unless somebody chose another arrangement for it. */
export const isMuseum = (o: SpaceObject | undefined | null) => !!o && o.kind === 'planet' && !o.hidden && o.inside !== 'free';

/** Hang the pages of every museum. Their own places stay remembered in `stored`. */
export function hang(objects: SpaceObject[], hasCore: (o: SpaceObject) => boolean = (o) => !!o.mediaId): SpaceObject[] {
  const museums = new Map(objects.filter(isMuseum).map((o) => [o.id, o]));
  if (!museums.size) return objects;
  const pages = new Map<string, SpaceObject[]>();
  for (const o of objects) {
    if (o.kind !== 'slide' || o.hidden || !o.parentId || !museums.has(o.parentId)) continue;
    const list = pages.get(o.parentId);
    if (list) list.push(o); else pages.set(o.parentId, [o]);
  }
  const placed = new Map<string, SpaceObject>();
  pages.forEach((list, id) => {
    const planet = museums.get(id)!;
    const inOrder = list.map((o, i) => ({ o, i })).sort((a, b) => a.o.order - b.o.order || a.i - b.i).map((x) => x.o);
    const { spots } = hallOf(inOrder.map((o) => o.size), hasCore(planet) ? planet.size : 0);
    // A page put elsewhere by hand leaves its place free, so nothing else shifts.
    inOrder.forEach((o, i) => !o.own && placed.set(o.id, { ...o, stored: { ...(o.stored ?? { pos: o.pos, quat: o.quat }), hung: spots[i].pos, turned: spots[i].quat }, pos: spots[i].pos, quat: spots[i].quat }));
  });
  return objects.map((o) => placed.get(o.id) ?? o);
}

/**
 * What is kept of a page that a museum hung: the place it had before. A page that
 * was moved since then keeps its new place instead.
 */
export function unhang(o: SpaceObject): SpaceObject {
  if (!o.stored) return o;
  const { stored, ...rest } = o;
  const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  return { ...rest, pos: same(o.pos, stored.hung) ? stored.pos : o.pos, quat: same(o.quat, stored.turned) ? stored.quat : o.quat };
}

/** A page moved or turned by hand stays where it was put; the museum keeps its place in the row free. */
export function movedByHand(before: SpaceObject, after: SpaceObject): SpaceObject {
  if (!before.stored) return after;
  const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);
  if (same(before.pos, after.pos) && same(before.quat, after.quat)) return after;
  const { stored: _, ...rest } = after;
  return { ...rest, own: true };
}

/** Where the sparks of its pages circle a planet, for a planet one unit wide. The same every time. */
export function sparkPlace(i: number, n: number): Vec3 {
  const y = n < 2 ? 0.15 : (1 - ((i + 0.5) / n) * 2) * 0.62;
  const a = i * Math.PI * (3 - Math.sqrt(5)) + 0.7;
  const r = 0.72 + 0.26 * (((i * 7919) % 97) / 97);
  const flat = Math.sqrt(1 - y * y);
  return [Math.sin(a) * flat * r * 1.12, y * r, Math.cos(a) * flat * r * 1.12];
}
