import { describe, expect, it } from 'vitest';
import { blankObject, coreId, pathStops, resolveSpace, slideId, type SpaceObject } from '@/lib/space/model';
import {
  LOOSE, addTopicGroup, hasTopics, moveTopicGroup, outlineOf, placePage, plannedOutline, playsAsListed, removeTopicGroup, sectionsInOrder, shiftPage,
  type OutlineChange, type OutlinePlan,
} from '@/lib/space/outline';

let n = 0;
const newId = () => `p${(n += 1)}`;
const courseOf = (...ids: string[]) => ({ id: 'c', title: 'C', topics: ids.map((id) => ({ id, title: id.toUpperCase() })) });
const setup = (plan: OutlinePlan[]) => {
  const course = courseOf(...plan.flatMap((g) => g.topicIds));
  return { course, objects: resolveSpace([course], plannedOutline('c', plan, newId).map((o) => ({ ...o, saved: true }))) };
};
const after = (s: { objects: SpaceObject[] }, r: OutlineChange) => {
  const course = courseOf(...r.topicIds);
  const ids = new Set(r.objects.map((o) => o.id));
  return { course, objects: resolveSpace([course], [...s.objects.filter((o) => !ids.has(o.id)), ...r.objects].map((o) => ({ ...o, saved: true }))) };
};
const text = (s: { course: any; objects: SpaceObject[] }) => outlineOf(s.course, s.objects).map((g) => `${g.label ?? '-'}:${g.topicIds.join('')}`).join(' ');
/** What the 3D presentation visits, as topics and pages. */
const path = (s: { objects: SpaceObject[] }) => pathStops(s.objects, 'c').map((o) => (o.kind === 'planet' ? o.label : o.topicId)).join(' ');
const id = (s: { course: any; objects: SpaceObject[] }, label: string) => outlineOf(s.course, s.objects).find((g) => g.label === label)!.id;
const three = () => setup([{ label: 'One', topicIds: ['a', 'b'] }, { label: 'Two', topicIds: ['d', 'e'] }, { label: 'Three', topicIds: ['f'] }]);

describe('course outline', () => {
  it('leaves a course without topics a plain list, and only reorders it', () => {
    const course = courseOf('a', 'b', 'c');
    const objects = resolveSpace([course], []);
    const groups = outlineOf(course, objects);
    expect(hasTopics(groups)).toBe(false);
    expect(groups).toHaveLength(1);
    expect(placePage(course, objects, 'c', LOOSE, 'a')).toEqual({ topicIds: ['c', 'a', 'b'], objects: [] });
  });

  it('lists pages under their planet, in playing order', () => {
    const s = three();
    expect(text(s)).toBe('One:ab Two:de Three:f');
    expect(path(s)).toBe('One a b Two d e Three f');
    expect(playsAsListed(s.course, outlineOf(s.course, s.objects))).toBe(true);
  });

  it('moves a page into another topic everywhere at once', () => {
    let s = three();
    s = after(s, placePage(s.course, s.objects, 'b', id(s, 'Two'), 'e'));
    expect(text(s)).toBe('One:a Two:dbe Three:f');
    expect(path(s)).toBe('One a Two d b e Three f');
    const around = s.objects.filter((o) => o.kind === 'slide' && o.parentId === id(s, 'Two'));
    for (const a of around) for (const b of around) if (a !== b) expect(Math.hypot(...a.pos.map((v, k) => v - b.pos[k]))).toBeGreaterThan(a.size * 0.8);
  });

  it('puts a new page last in the topic it was added to', () => {
    const s = three();
    const course = { ...s.course, topics: [...s.course.topics, { id: 'x', title: 'X' }] };
    const next = after(s, placePage(course, resolveSpace([course], s.objects), 'x', id(s, 'One')));
    expect(text(next)).toBe('One:abx Two:de Three:f');
    expect(path(next)).toBe('One a b x Two d e Three f');
  });

  it('steps across topic edges and stops at the ends', () => {
    let s = three();
    s = after(s, shiftPage(s.course, s.objects, 'b', 1)!);
    expect(text(s)).toBe('One:a Two:bde Three:f');
    s = after(s, shiftPage(s.course, s.objects, 'b', 1)!);
    expect(text(s)).toBe('One:a Two:dbe Three:f');
    s = after(s, shiftPage(s.course, s.objects, 'f', -1)!);
    expect(text(s)).toBe('One:a Two:dbef Three:');
    expect(path(s)).toBe('One a Two d b e f Three');
    expect(shiftPage(s.course, s.objects, 'a', -1)).toBeNull();
  });

  it('moves a whole topic with its pages', () => {
    let s = three();
    s = after(s, moveTopicGroup(s.course, s.objects, id(s, 'Three'), id(s, 'One'), 'before')!);
    expect(text(s)).toBe('Three:f One:ab Two:de');
    expect(path(s)).toBe('Three f One a b Two d e');
    s = after(s, moveTopicGroup(s.course, s.objects, id(s, 'Three'), id(s, 'Two'), 'after')!);
    expect(path(s)).toBe('One a b Two d e Three f');
  });

  it('adds a topic in a free spot, and names the first planet of an empty course', () => {
    const s = three();
    const made = addTopicGroup(s.course, s.objects, 'Four', newId);
    const next = after(s, { topicIds: s.course.topics.map((t) => t.id), objects: made.objects });
    expect(text(next)).toBe('One:ab Two:de Three:f Four:');
    const planets = next.objects.filter((o) => o.kind === 'planet');
    // Pages hang inside their planet, so what must not touch are the planets themselves.
    for (const p of planets) if (p.id !== made.id) expect(Math.hypot(...p.pos.map((v, k) => v - made.objects[0].pos[k]))).toBeGreaterThan((p.size + made.objects[0].size) * 1.2);
    const empty = courseOf();
    expect(addTopicGroup(empty, resolveSpace([empty], []), 'Start', newId).id).toBe(coreId('c'));
  });

  it('keeps a plain course above the first topic it gets', () => {
    const course = courseOf('a', 'b');
    const objects = resolveSpace([course], []);
    const made = addTopicGroup(course, objects, 'New', newId);
    let s = after({ objects }, { topicIds: ['a', 'b'], objects: made.objects });
    expect(text(s)).toBe('-:ab New:');
    s = after(s, placePage(s.course, s.objects, 'a', made.id));
    expect(text(s)).toBe('-:b New:a');
    s = after(s, placePage(s.course, s.objects, 'a', LOOSE, 'b'));
    expect(text(s)).toBe('-:ab New:');
  });

  it('removes a topic but none of its pages, which stay in place', () => {
    const s = three();
    const two = s.objects.find((o) => o.label === 'Two')!;
    const before = s.objects.find((o) => o.id === slideId('d'))!;
    const change = removeTopicGroup(s.course, s.objects, two.id);
    const gone = new Set(change.filter((o) => 'remove' in o).map((o) => o.id));
    const next = after({ objects: s.objects.filter((o) => !gone.has(o.id)) }, { topicIds: s.course.topics.map((t) => t.id), objects: change.filter((o): o is SpaceObject => !('remove' in o)) });
    expect(text(next)).toBe('One:ab Other pages:de Three:f');
    next.objects.find((o) => o.id === slideId('d'))!.pos.forEach((v, k) => expect(v).toBeCloseTo(before.pos[k] + two.pos[k]));
    expect(removeTopicGroup(s.course, s.objects, coreId('c'))).toMatchObject([{ id: coreId('c'), hidden: true }]);
  });

  it('notices when pages play in another order than listed', () => {
    const s = three();
    const mixed = courseOf('a', 'd', 'b', 'e', 'f');
    expect(playsAsListed(mixed, outlineOf(mixed, s.objects))).toBe(false);
  });

  it('cuts what plays into topics without changing the order', () => {
    const s = three();
    const groups = outlineOf(s.course, s.objects);
    const cut = (...ids: string[]) => sectionsInOrder(ids.map((id) => ({ id })), groups).map((x) => `${x.label ?? '-'}:${x.pages.map((p) => p.id).join('')}`).join(' ');
    expect(cut('a', 'b', 'd', 'e', 'f')).toBe('One:ab Two:de Three:f');
    // Drafts are not on offer, and neither is a topic that only has drafts.
    expect(cut('b', 'f')).toBe('One:b Three:f');
    expect(cut('a', 'd', 'b')).toBe('One:a Two:d One:b');
    expect(cut('new', 'a', 'other')).toBe('-:new One:a Other pages:other');
    expect(sectionsInOrder([{ id: 'a' }, { id: 'b' }], [])).toMatchObject([{ label: null, pages: [{ id: 'a' }, { id: 'b' }] }]);
  });

  it('names a topic after its 3D model when it has no name', () => {
    const course = courseOf('a');
    const p = blankObject('planet', 'c', { id: 'm', mediaId: 'skull' });
    const groups = outlineOf(course, resolveSpace([course], [p]), new Map([['skull', { display_name: 'Skull' }]]));
    expect(groups.map((g) => g.label)).toContain('Skull');
  });
});
