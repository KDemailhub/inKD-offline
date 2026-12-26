/** Short captions for things in the space: the reticle, search and breadcrumbs. */
import type { SpaceObject } from './model';

export interface NamedMedia { id: string; type: string; display_name: string; tags?: string[]; topic_ids?: string[] }
interface NamedCourse { id: string; title: string; topics?: { id: string; title: string }[] }

const TYPE: Record<string, string> = { image: 'Picture', video: 'Video', model: '3D model', lesson: '3D lesson', document: 'Document', audio: 'Audio' };
export const mediaKind = (type: string | undefined) => TYPE[type ?? ''] ?? 'File';
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function nameOf(o: SpaceObject, media: Map<string, { display_name: string }>): string {
  if (o.kind === 'star') return media.get(o.mediaId ?? '')?.display_name ?? 'Missing file';
  if (o.kind === 'planet') return o.label || media.get(o.mediaId ?? '')?.display_name || 'Planet';
  return o.label || (o.kind === 'note' ? 'Note' : 'Untitled');
}

export function describeObject(o: SpaceObject, objects: SpaceObject[], courses: NamedCourse[], media: Map<string, NamedMedia>): { title: string; detail: string } {
  const mine = objects.filter((x) => x.courseId === o.courseId && !x.hidden);
  const item = o.mediaId ? media.get(o.mediaId) : undefined;
  const title = nameOf(o, media);
  if (o.kind === 'galaxy') {
    const models = mine.filter((x) => media.get(x.mediaId ?? '')?.type === 'model').length;
    return { title, detail: ['Course', count(mine.filter((x) => x.kind === 'slide').length, 'slide'), models ? count(models, '3D model') : ''].filter(Boolean).join(' · ') };
  }
  if (o.kind === 'planet') {
    const slides = mine.filter((x) => x.kind === 'slide' && x.parentId === o.id).length;
    return { title, detail: [item ? mediaKind(item.type) : 'Planet', slides ? `${count(slides, 'slide')} ${o.inside === 'free' ? 'around it' : 'inside'}` : ''].filter(Boolean).join(' · ') };
  }
  if (o.kind === 'slide') {
    let linked = 0;
    media.forEach((m) => { if (o.topicId && m.topic_ids?.includes(o.topicId)) linked += 1; });
    return { title, detail: [courses.find((c) => c.id === o.courseId)?.title ?? 'Slide', linked ? `${linked} media` : ''].filter(Boolean).join(' · ') };
  }
  return { title, detail: o.kind === 'star' ? mediaKind(item?.type) : '' };
}
