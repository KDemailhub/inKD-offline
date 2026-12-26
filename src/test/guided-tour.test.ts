import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRACTICE, TOUR, TOUR_FILES, tourObjects, type TourFile } from '@/lib/space/guidedTour';
import { pathStops, resolveSpace } from '@/lib/space/model';
import { classifyFile } from '@/lib/media/acceptedFiles';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

const pages = TOUR.flatMap((p) => p.slides);

describe('guided tour', () => {
  it('ships every file it needs, each of a kind the library accepts', () => {
    const shipped = readdirSync('public/samples/tour');
    for (const { file, name } of Object.values(TOUR_FILES)) {
      expect(shipped).toContain(file);
      expect(classifyFile(new File(['x'], `${name}${file.slice(file.lastIndexOf('.'))}`)).ok).toBe(true);
    }
    expect(shipped.length).toBe(Object.keys(TOUR_FILES).length);
  });

  it('presents topic by topic, each planet followed by its own pages', () => {
    const topics = pages.map((_, i) => `t${i}`);
    const objects = tourObjects('c', topics, (key) => `m-${key}`);
    const all = resolveSpace([{ id: 'c', title: 'Tour', topics: topics.map((id, i) => ({ id, title: pages[i].title })) }], objects.map((o) => ({ ...o, saved: true })));
    const stops = pathStops(all, 'c');
    expect(stops.map((o) => o.label)).toEqual(TOUR.flatMap((p) => [p.label, ...p.slides.map((s) => s.title)]));
    let planet = '';
    for (const o of stops) { if (o.kind === 'planet') planet = o.id; else expect(o.parentId).toBe(planet); }
    expect(new Set(stops.map((o) => o.id)).size).toBe(stops.length);
  });

  it('writes pages the slide cleaner leaves untouched', () => {
    const url = (key: TourFile) => `/media/${key}`;
    for (const s of [...pages, ...PRACTICE]) {
      const doc = new DOMParser().parseFromString(sanitizeHtml(s.html(url)), 'text/html');
      const items = doc.querySelectorAll<HTMLElement>('.inkd-stage > .inkd-stage-item');
      expect(items.length).toBeGreaterThan(1);
      items.forEach((el) => expect(el.style.left).toMatch(/%$/));
    }
  });
});
