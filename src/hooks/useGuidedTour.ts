import { useEffect, useRef, useState } from 'react';
import { useCourses } from '@/hooks/useCourses';
import { useMedia, type MediaItem } from '@/hooks/useMedia';
import { canonicalMediaUrl } from '@/lib/mediaUrl';
import { commitSpace, flushSpace } from '@/lib/space/store';
import { PRACTICE, PRACTICE_TITLE, TOUR, TOUR_CORRECTIONS, TOUR_FILES, TOUR_TITLE, tourObjects, type TourFile, type TourSlide } from '@/lib/space/guidedTour';
import type { HonestProgressState } from '@/components/ui/HonestProgressBar';

/** Adds the guided tour and its practice galaxy to the person's own courses. */
export function useGuidedTour() {
  const { courses, addCourse, addTopic, updateTopic, updateCourse, deleteCourse } = useCourses();
  const { uploadMedia, linkMediaToTopic } = useMedia();
  const [progress, setProgress] = useState<HonestProgressState | null>(null);
  const busy = useRef(false);
  const existing = courses.find((c) => c.title === TOUR_TITLE) ?? null;

  // A tour added by an earlier version still says what the editor used to look like.
  const outdated = existing?.topics?.find((t) => TOUR_CORRECTIONS.every(([was]) => t.content?.includes(`>${was}</td>`)));
  const corrected = useRef(false);
  useEffect(() => {
    if (!outdated || corrected.current) return;
    corrected.current = true;
    const content = TOUR_CORRECTIONS.reduce((html, [was, now]) => html.replace(`>${was}</td>`, `>${now}</td>`), outdated.content);
    updateTopic(outdated.id, { content }).catch(() => undefined);
  }, [outdated, updateTopic]);

  const create = async (): Promise<string | null> => {
    if (busy.current) return null;
    if (existing) return existing.id;
    busy.current = true;
    const files = Object.keys(TOUR_FILES) as TourFile[];
    const pages = TOUR.flatMap((p) => p.slides);
    const total = files.length + pages.length + PRACTICE.length;
    let done = 0;
    const made: string[] = [];
    try {
      const media = new Map<TourFile, MediaItem>();
      for (const key of files) {
        const { file, name } = TOUR_FILES[key];
        setProgress({ step: 'Adding pictures and 3D', completed: done, total, detail: name });
        const answer = await fetch(`/samples/tour/${file}`);
        if (!answer.ok) throw new Error(`${file} is missing from the app`);
        const ext = file.slice(file.lastIndexOf('.'));
        const blob = await answer.blob();
        const type = ({ '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.zip': 'application/zip' } as Record<string, string>)[ext];
        const r = await uploadMedia(new File([blob], `${name}${ext}`, { type }));
        if (r.ok === false) throw new Error((r as any).error?.message ?? `${name} could not be added`);
        media.set(key, r.data);
        done += 1;
      }
      const url = (key: TourFile) => { const m = media.get(key)!; return canonicalMediaUrl(m.url) ?? m.url; };
      const addPages = async (courseId: string, slides: TourSlide[], step: string) => {
        const ids: string[] = [];
        for (const [i, s] of slides.entries()) {
          setProgress({ step, completed: done, total, detail: s.title });
          const topic = await addTopic(courseId, s.title);
          await updateTopic(topic.id, { content: s.html(url), sort_order: i, status: 'published' } as any);
          for (const key of s.media ?? []) await linkMediaToTopic(media.get(key)!.id, topic.id);
          ids.push(topic.id);
          done += 1;
        }
        return ids;
      };
      const tour = await addCourse(TOUR_TITLE, 'What universe, galaxy, planet and slide mean, how to move between them and how to present.');
      made.push(tour.id);
      const ids = await addPages(tour.id, pages, 'Writing the tour');
      commitSpace('Add guided tour', tourObjects(tour.id, ids, (key) => media.get(key)?.id ?? null));
      const practice = await addCourse(PRACTICE_TITLE, 'A course to try things out in.');
      made.push(practice.id);
      await updateCourse(practice.id, { sort_order: tour.sort_order + 1 });
      await addPages(practice.id, PRACTICE, 'Making the practice galaxy');
      setProgress({ step: 'Placing everything in the space', completed: total, total });
      await flushSpace();
      return tour.id;
    } catch (err) {
      // Never leave half a tour behind.
      for (const id of made) await deleteCourse(id).catch(() => undefined);
      throw err;
    } finally { busy.current = false; setProgress(null); }
  };
  return { create, progress, existing };
}
