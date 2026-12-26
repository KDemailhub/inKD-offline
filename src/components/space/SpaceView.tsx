/**
 * 3D Space: every course as a galaxy, its slides around planets, library media
 * floating as stars. Slides open in the same editor as in the Course Editor,
 * and presenting flies through exactly what is arranged here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Globe2, GraduationCap, Hand, Image as ImageIcon, ListOrdered, Loader2, Maximize2, Minus, Move, Pencil, Play, Plus, Redo2, RotateCcw, RotateCw, Rotate3d, Scaling, Search, Sparkles, StickyNote, Undo2, X, Compass, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAppContext } from '@/contexts/AppContext';
import { useLicense } from '@/contexts/LicenseContext';
import { useCourses, type Course } from '@/hooks/useCourses';
import { useMediaWithActivity } from '@/hooks/useMediaWithActivity';
import type { MediaItem } from '@/hooks/useMedia';
import { useSaveDrawing } from '@/hooks/useSaveDrawing';
import { useSpace } from '@/hooks/useSpace';
import { useGuidedTour } from '@/hooks/useGuidedTour';
import { HonestProgressBar } from '@/components/ui/HonestProgressBar';
import { useToastContext } from '@/hooks/useToast.tsx';
import { TopicEditor, type InsertRequest } from '@/components/TopicEditor';
import { TidyPagesDialog } from '@/components/TidyPagesDialog';
import { isStageHtml, serializeStage } from '@/components/editor/StagePlacementLayer';
import { blockAt, placedRatio, putOnPage, titlePage, withStill, type PageSpot } from '@/lib/placedMedia';
import { useCheckFirst } from '@/components/privacy/checkFirst';
import { CinematicPresenter } from '@/components/canvas/CinematicPresenter';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { LessonViewer } from '@/components/media/LessonViewer';
import { PromptDialog } from '@/components/ui/prompt-dialog';
import { REFUSAL_MS } from '@/lib/media/acceptedFiles';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { canonicalMediaUrl } from '@/lib/mediaUrl';
import { commitSpace, flushSpace, onSpaceError, redoSpace, undoSpace } from '@/lib/space/store';
import { movedByHand } from '@/lib/space/hall';
import { arrange, blankObject, coreId, fromAngles, galaxyId, makeRoom, nextOrder, SLIDE_RATIO, slideId, toAngles, type Quat, type SpaceObject, type Vec3 } from '@/lib/space/model';
import { variedLook } from '@/lib/space/atmospheres';
import { cn } from '@/lib/utils';
import { PlanetMap } from './PlanetMap';
import SpaceStage from './SpaceStage';
import { SpaceNavigator } from './SpaceNavigator';
import type { SpaceEngine, Target, ToolMode } from './engine';
import { Inspector, MEDIA_DRAG_TYPE, MediaDrawer, NumberField, PathPanel } from './SpacePanels';
import * as THREE from 'three';

const bar = 'dock';
const btn = 'dock-key';
/** Beside the space, on the light panel. */
const sideBtn = 'inline-flex h-9 shrink-0 items-center gap-1.5 squircle-sm tap-press bg-secondary px-3 text-sm font-medium hover:bg-secondary/80 disabled:opacity-40';
const sideMain = 'bg-primary text-primary-foreground hover:bg-primary/90';

export function SpaceView() {
  const saveDrawing = useSaveDrawing();
  const { selectedCourseId, setSelectedCourseId, selectedTopicId, setSelectedTopicId } = useAppContext();
  const { courses, addCourse, addTopic, updateCourse, updateTopic, loading: coursesLoading } = useCourses();
  const { isLicenseValid, canEditContent, canManageMedia, canPresent, canAccessCourse } = useLicense();
  const { mediaItems, linkMediaToTopic, uploadMedia, saveModelPoster } = useMediaWithActivity();
  const { addToast } = useToastContext();
  const may = useCallback((c: Course | undefined) => isLicenseValid && !!c && canEditContent((c as any).admin_name ?? null), [isLicenseValid, canEditContent]);
  // Drafts are for those who can edit the course, as in the Presenter tab.
  const seen = useMemo(() => courses.filter((c) => canAccessCourse(c.id)).map((c) => (may(c) || !c.topics?.some((t) => t.status === 'draft') ? c : { ...c, topics: c.topics.filter((t) => t.status !== 'draft') })), [courses, canAccessCourse, may]);
  const { objects, loaded, error, saving, undoLabel, redoLabel } = useSpace(seen);
  const visible = objects;
  const media = useMemo(() => new Map<string, MediaItem>(mediaItems.map((m: MediaItem) => [m.id, m])), [mediaItems]);

  const engine = useRef<SpaceEngine | null>(null);
  const [mode, setMode] = useState<'open' | 'arrange'>('open');
  const [tool, setTool] = useState<ToolMode>('move');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [left, setLeft] = useState<'media' | 'path' | null>(null);
  const [nearest, setNearest] = useState<string | null>(selectedCourseId);
  const [flight, setFlight] = useState<{ target: Target; key: number }>(() => ({ target: selectedCourseId ? { kind: 'object', id: galaxyId(selectedCourseId) } : { kind: 'universe' }, key: 0 }));
  const [presenting, setPresenting] = useState<string | null>(null);
  const [ask, setAsk] = useState<'slide' | 'course' | null>(null);
  const [noting, setNoting] = useState(false);
  const [finding, setFinding] = useState(false);
  const [tryGlass, setTryGlass] = useState<number | null>(null);
  useEffect(() => { setTryGlass(null); }, [selectedId]);
  const [uploading, setUploading] = useState(false);
  const [insert, setInsert] = useState<InsertRequest | null>(null);
  const [adding, setAdding] = useState(false);
  const [pageHost, setPageHost] = useState<HTMLElement | null>(null);
  const [lesson, setLesson] = useState<MediaItem | null>(null);
  const [tidyId, setTidyId] = useState<string | null>(null);
  const tidyCourse = tidyId ? courses.find((c) => c.id === tidyId) : null;
  const hud = useRef<((q: Quat) => void) | null>(null);

  const course = seen.find((c) => c.id === (nearest ?? selectedCourseId)) ?? seen[0];
  const canEdit = may(course);
  const byId = useMemo(() => new Map(visible.map((o) => [o.id, o])), [visible]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const openSlideObject = editing ? visible.find((o) => o.kind === 'slide' && o.topicId === selectedTopicId) ?? null : null;
  const galaxyOf = useCallback((courseId: string) => visible.find((o) => o.kind === 'galaxy' && o.courseId === courseId)?.id ?? galaxyId(courseId), [visible]);

  useEffect(() => onSpaceError((m) => addToast(m, 'error')), [addToast]);
  // A course that was open elsewhere may be gone.
  useEffect(() => {
    if (!coursesLoading && loaded && flight.target.kind === 'object' && !byId.size) return;
    if (loaded && flight.key === 0 && flight.target.kind === 'object' && !byId.has(flight.target.id)) setFlight({ target: { kind: 'universe' }, key: 1 });
  }, [loaded, coursesLoading, byId, flight]);

  const fly = useCallback((target: Target) => setFlight((f) => ({ target, key: f.key + 1 })), []);

  /** Save changes; the rest of the course keeps the place it has right now. */
  const change = useCallback((label: string, items: SpaceObject[], undoTo?: Map<string, SpaceObject | null>) => {
    const own = new Set(items.map((o) => o.id));
    const touched = new Set(items.map((o) => o.courseId));
    const pins = objects.filter((o) => !o.saved && touched.has(o.courseId) && !own.has(o.id));
    commitSpace(label, [...pins, ...items], undoTo);
  }, [objects]);

  const openSlide = useCallback((o: SpaceObject) => {
    setSelectedCourseId(o.courseId);
    setSelectedTopicId(o.topicId);
    setSelectedId(null);
    setEditing(true);
    fly({ kind: 'object', id: o.id });
  }, [setSelectedCourseId, setSelectedTopicId, fly]);

  // Previous/next inside the editor travels in the space as well.
  const flownTopic = useRef<string | null>(null);
  useEffect(() => {
    if (!editing) { flownTopic.current = null; return; }
    if (!openSlideObject) { if (loaded && !visible.some((o) => o.topicId === selectedTopicId)) setEditing(false); return; }
    if (flownTopic.current && flownTopic.current !== openSlideObject.id) fly({ kind: 'object', id: openSlideObject.id });
    flownTopic.current = openSlideObject.id;
  }, [editing, openSlideObject, selectedTopicId, loaded, visible, fly]);

  const flyOut = useCallback(() => {
    setEditing(false); setSelectedId(null); setNoting(false);
    if (course) fly({ kind: 'object', id: galaxyOf(course.id) });
  }, [course, fly, galaxyOf]);

  /* ---- adding things ---- */

  /** Where a new page belongs: the planet you chose, or stand in, or else the nearest one. */
  const homeFor = (c: Course) => {
    const near = objects.find((o) => o.id === selectedId && o.courseId === c.id && !o.hidden);
    const chosen = near?.kind === 'planet' ? near.id : near?.kind === 'slide' ? near.parentId : null;
    return chosen ?? engine.current?.nearestPlanet(c.id) ?? galaxyOf(c.id);
  };

  const addSlide = async (title: string) => {
    setAsk(null);
    const e = engine.current;
    if (!e || !course || !canEdit || adding) return;
    // The view as it is now decides place, angle and size.
    const parentId = homeFor(course);
    const place = e.freePlace(parentId, course.id, 0.42, openSlideObject?.id ?? null);
    setAdding(true);
    try {
      const topic = await addTopic(course.id, title);
      // The page starts with its title on it, ready to be worked on.
      await updateTopic(topic.id, { content: titlePage(title) });
      const o = blankObject('slide', course.id, { id: slideId(topic.id), topicId: topic.id, label: title, order: nextOrder(objects, course.id), parentId: parentId === galaxyOf(course.id) ? null : parentId, ...place });
      change(`Add “${title}”`, [o], new Map([[o.id, { ...o, hidden: true }]]));
      openSlide(o);
    } catch (err) {
      console.error('[space] add slide failed', err);
      addToast('The slide could not be added', 'error');
    } finally { setAdding(false); }
  };

  const addPlanet = (item?: MediaItem, at?: Pick<SpaceObject, 'pos' | 'quat' | 'size'>) => {
    const e = engine.current;
    if (!e || !course || !canEdit) return;
    const home = galaxyOf(course.id);
    const place = at ?? e.freePlace(home, course.id, 0.34);
    const o = blankObject('planet', course.id, { id: crypto.randomUUID(), mediaId: item?.id ?? null, label: item?.display_name ?? 'New planet', order: nextOrder(objects, course.id), ...place });
    change('Add planet', [o]);
    setSelectedId(o.id);
    // Go there, so that the next page is made in it. Dropped on a spot, it is in view already.
    if (!at) window.setTimeout(() => fly({ kind: 'object', id: o.id }), 60);
    return o;
  };

  const addCourseHere = async (title: string) => {
    setAsk(null);
    if (adding) return;
    setAdding(true);
    try {
      const c = await addCourse(title);
      setEditing(false); setSelectedId(null);
      setSelectedCourseId(c.id); setSelectedTopicId(null);
      fly({ kind: 'object', id: galaxyId(c.id) });
    } catch { addToast('The course could not be created', 'error'); } finally { setAdding(false); }
  };

  const tour = useGuidedTour();
  const mayTour = isLicenseValid && canEditContent(null) && canManageMedia;
  const openTour = async () => {
    try {
      const id = await tour.create();
      if (!id) return;
      setEditing(false); setSelectedId(null);
      setSelectedCourseId(id); setSelectedTopicId(null);
      fly({ kind: 'object', id: galaxyId(id) });
    } catch (err) { addToast(`The guided tour was not added. ${err instanceof Error ? err.message : ''}`, 'error', { durationMs: REFUSAL_MS }); }
  };

  const linkTo = async (item: MediaItem, topicId: string) => {
    const c = seen.find((x) => x.topics?.some((t) => t.id === topicId));
    const topic = c?.topics?.find((t) => t.id === topicId);
    if (!topic || !may(c)) return;
    try {
      await linkMediaToTopic(item.id, topicId, topic.title, c!.title);
      addToast(`“${item.display_name}” is on “${topic.title}”`, 'success');
    } catch { addToast('It could not be added to the slide', 'error'); }
  };

  /** Put a library item on a page, where it was dropped. */
  const latest = useRef(seen);
  latest.current = seen;
  const putItem = async (picked: MediaItem, page: SpaceObject, at: PageSpot | null) => {
    if (editing && openSlideObject?.id === page.id) { setInsert({ key: Date.now() + Math.random(), item: picked, at }); return; }
    const item = await withStill(picked, saveModelPoster);
    const ratio = await placedRatio(item);
    const c = latest.current.find((x) => x.id === page.courseId);
    const topic = c?.topics?.find((t) => t.id === page.topicId);
    if (!topic || !may(c)) return;
    try {
      await updateTopic(topic.id, { content: putOnPage(topic.content || '', topic.title, item, ratio, at) });
      await linkMediaToTopic(item.id, topic.id, topic.title, c!.title);
      addToast(`“${item.display_name}” is on “${topic.title}”`, 'success');
    } catch { addToast('It could not be added to the page', 'error'); }
  };

  /** Put a library item into the space, where it was dropped or in front of you. */
  const placeMedia = useCallback(async (item: MediaItem, clientX?: number, clientY?: number) => {
    const e = engine.current;
    if (!e || !course) return;
    const hit = clientX === undefined ? null : e.pick(clientX, clientY!);
    const onto = hit ? byId.get(hit.id) : undefined;
    // Beside everything it still belongs to the course you are looking at.
    const at = clientX === undefined ? null : e.courseAt(clientX, clientY!);
    const target = seen.find((c) => c.id === (onto?.courseId ?? at)) ?? course;
    if (!target || !may(target)) { addToast('You cannot change this course', 'error'); return; }
    if (onto?.kind === 'slide' && onto.topicId) {
      const [x, y] = e.toLocal(onto.id, hit!.point, e.getPose().quat).pos;
      await putItem(item, onto, { x: (x / onto.size + 0.5) * 100, y: (0.5 - y / (onto.size * SLIDE_RATIO)) * 100, block: blockAt(e.cardElement(onto.id)?.querySelector('.inkd-slide-content'), clientY!) });
      return;
    }
    if (onto?.kind === 'planet' && (item.type === 'model' || (item.type as string) === 'lesson')) {
      change('Change planet', [{ ...onto, mediaId: item.id, hidden: false }]);
      setSelectedId(onto.id);
      return;
    }
    if (item.type === 'model') { addPlanet(item, clientX === undefined ? undefined : e.placeInView(galaxyOf(target.id), 0.3, clientX, clientY)); return; }
    const parentId = onto?.kind === 'planet' ? onto.id : homeFor(target);
    const place = clientX === undefined ? e.freePlace(parentId, target.id, 0.24) : e.placeInView(parentId, 0.24, clientX, clientY);
    if (hit && onto?.kind === 'planet') {
      // On a planet it floats just off the surface, facing you.
      const toMe = new THREE.Vector3(0, 0, 1).applyQuaternion(e.getPose().quat);
      place.pos = e.toLocal(parentId, hit.point.clone().addScaledVector(toMe, place.size * 0.4), e.getPose().quat).pos;
    }
    const o = blankObject('star', target.id, { id: crypto.randomUUID(), mediaId: item.id, label: item.display_name, order: nextOrder(objects, target.id), inPath: false, parentId: parentId === galaxyOf(target.id) ? null : parentId, ...place });
    change(`Add “${item.display_name}”`, [o]);
    setSelectedId(o.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, byId, seen, may, change, objects, galaxyOf]);

  const pickMedia = (item: MediaItem) => {
    if (editing && openSlideObject?.topicId) {
      void putItem(item, openSlideObject, null);
      return;
    }
    void placeMedia(item);
  };

  const uploadFiles = async (files: File[], x?: number, y?: number) => {
    if (!files.length) return;
    if (!canManageMedia) { addToast('You cannot add files to the library', 'error'); return; }
    setUploading(true);
    try {
      for (const f of files) {
        try {
          const r = await uploadMedia(f);
          if (r.ok === true) { if (x !== undefined) await placeMedia(r.data as MediaItem, x, y); else addToast(`“${f.name}” is in the library`, 'success'); }
          else addToast(`“${f.name}” was not added. ${(r as any).error?.message ?? ''}`, 'error', { durationMs: REFUSAL_MS });
        } catch (err) { addToast(err instanceof Error ? err.message : `“${f.name}” could not be added`, 'error'); }
      }
    } finally { setUploading(false); }
  };

  const addNote = (hitId: string | null, clientX: number, clientY: number) => {
    const e = engine.current;
    setNoting(false);
    if (!e || !course || !canEdit) return;
    const exact = hitId ? e.pick(clientX, clientY, true) : null;
    const onto = exact ? byId.get(exact.id) : undefined;
    let o: SpaceObject;
    if (exact && onto?.kind === 'planet') {
      const pin = e.toLocal(onto.id, exact.point, e.getPose().quat).pos;
      const out = new THREE.Vector3(...pin).normalize().multiplyScalar(onto.size * 0.28).add(new THREE.Vector3(...pin)).toArray() as Vec3;
      o = blankObject('note', onto.courseId, { id: crypto.randomUUID(), label: 'New note', parentId: onto.id, pin, pos: out, size: onto.size * 0.55 });
    } else {
      const parentId = homeFor(course);
      o = blankObject('note', course.id, { id: crypto.randomUUID(), label: 'New note', parentId: parentId === galaxyOf(course.id) ? null : parentId, ...e.placeInView(parentId, 0.2, clientX, clientY) });
    }
    change('Add note', [o]);
    setSelectedId(o.id);
  };

  /* ---- working on what is there ---- */

  const onPress = (id: string | null, ev: PointerEvent) => {
    if (noting) { addNote(id, ev.clientX, ev.clientY); return; }
    const o = id ? byId.get(id) : null;
    if (!o) {
      if (selectedId) setSelectedId(null);
      else if (mode === 'open') flyOut();
      return;
    }
    if (o.kind === 'galaxy') { setSelectedId(mode === 'arrange' ? o.id : null); setEditing(false); fly({ kind: 'object', id: o.id }); return; }
    if (mode === 'arrange' && !editing) { setSelectedId(o.id); return; }
    if (o.kind === 'slide') { if (openSlideObject?.id !== o.id) openSlide(o); else fly({ kind: 'object', id: o.id }); return; }
    setEditing(false); setSelectedId(o.id);
    // The first click goes to a planet, the next one into it.
    const at = flight.target;
    fly({ kind: 'object', id: o.id, around: o.kind === 'planet' && at.kind === 'object' && at.id === o.id && !at.around });
  };
  const onOpen = (id: string) => {
    const o = byId.get(id);
    if (!o || mode !== 'arrange') return;
    if (o.kind === 'slide') openSlide(o); else fly({ kind: 'object', id, around: o.kind === 'planet' });
  };

  /** One change to one thing; a planet that grows takes its pages along. */
  const withRoom = (before: SpaceObject, after: SpaceObject) => (before.kind === 'planet' && after.size !== before.size ? [after, ...makeRoom(before, after.size, visible)] : [movedByHand(before, after)]);
  const patchSelected = (label: string, patch: Partial<SpaceObject>) => { if (selected) change(label, withRoom(selected, { ...selected, ...patch })); };

  /** Stand where people come from, then travel here the way they will. */
  const tryArrival = () => {
    const e = engine.current;
    if (!e || !selected) return;
    const near = selected.kind === 'planet' ? visible.find((o) => o.kind === 'planet' && o.courseId === selected.courseId && o.id !== selected.id && !o.hidden) : undefined;
    const far = visible.find((o) => o.kind === 'galaxy' && o.courseId !== selected.courseId);
    const from = selected.arrive === 'wormhole' || selected.kind === 'galaxy' ? far ?? near : near ?? far;
    if (!from) { fly({ kind: 'object', id: selected.id }); return; }
    const how = selected.arrive !== 'auto' ? selected.arrive : from === far ? 'wormhole' : 'glide';
    e.jump({ kind: 'object', id: from.id });
    const to = selected.id;
    window.setTimeout(() => engine.current?.fly({ kind: 'object', id: to }, 1, how), 650);
  };

  const remove = useCallback((o: SpaceObject) => {
    if (o.kind === 'galaxy') return;
    setSelectedId(null);
    if (o.kind === 'slide' || o.id === coreId(o.courseId)) { change('Take out', [{ ...o, hidden: true }]); return; }
    if (o.kind === 'planet') {
      // What belonged to it stays exactly where it is.
      const home = galaxyOf(o.courseId);
      const left = visible.filter((x) => x.parentId === o.id && !x.pin).map((x) => ({ ...x, ...(engine.current?.reparent(x.id, home) ?? {}), parentId: null }));
      const notes = visible.filter((x) => x.parentId === o.id && x.pin);
      const pins = objects.filter((x) => !x.saved && x.courseId === o.courseId && x.parentId !== o.id);
      commitSpace('Remove planet', [...pins, ...left, ...notes.map((n) => ({ id: n.id, remove: true as const })), { id: o.id, remove: true }]);
      return;
    }
    commitSpace('Remove', [{ id: o.id, remove: true }]);
  }, [change, galaxyOf, visible, objects]);

  const rename = async (o: SpaceObject, name: string) => {
    try {
      if (o.kind === 'slide' && o.topicId) await updateTopic(o.topicId, { title: name });
      else if (o.kind === 'galaxy') await updateCourse(o.courseId, { title: name });
      else change('Rename', [{ ...o, label: name }]);
    } catch { addToast('The name could not be saved', 'error'); }
  };

  const makeSlide = async (star: SpaceObject) => {
    const item = media.get(star.mediaId ?? '');
    if (!item || adding) return;
    setAdding(true);
    try {
      const topic = await addTopic(star.courseId, item.display_name);
      if (item.type === 'image') {
        await updateTopic(topic.id, { content: serializeStage([{ id: 'a', type: 'image', html: canonicalMediaUrl(item.url) ?? item.url, alt: item.display_name, x: 4, y: 4, w: 92, h: 92, z: 1 }]) });
      }
      await linkMediaToTopic(item.id, topic.id, item.display_name);
      const o = blankObject('slide', star.courseId, { id: slideId(topic.id), topicId: topic.id, label: item.display_name, order: nextOrder(objects, star.courseId), pos: star.pos, quat: star.quat, size: star.size, parentId: star.parentId });
      const pins = objects.filter((x) => !x.saved && x.courseId === star.courseId);
      commitSpace('Make a slide', [...pins, o, { id: star.id, remove: true }], new Map([[o.id, { ...o, hidden: true }]]));
      openSlide(o);
    } catch { addToast('The slide could not be made', 'error'); } finally { setAdding(false); }
  };

  const reorder = (ids: string[]) => {
    const items = ids.map((id, i) => ({ o: byId.get(id)!, order: (i + 1) * 10 })).filter(({ o, order }) => o.order !== order).map(({ o, order }) => ({ ...o, order }));
    change('Change order', items);
  };

  /* ---- keys ---- */
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (shouldIgnoreShortcut(e) || presenting || ask || finding || document.querySelector('[role="dialog"][data-state="open"]')) return;
    const eng = engine.current;
    if (!eng) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinding(true); return; }
    // The start button of a clicker.
    if (e.key === 'F5' && canPresent && course) { e.preventDefault(); presentFrom(course); return; }
    // While a slide is open its editor owns the keyboard.
    if (editing) { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement | null)?.closest?.('[data-space-editor]')) flyOut(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redoSpace(); else undoSpace(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redoSpace(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 15 : 5;
    const act: Record<string, () => void> = {
      ArrowLeft: () => eng.turn(step, 0, 0), ArrowRight: () => eng.turn(-step, 0, 0), ArrowUp: () => eng.turn(0, step, 0), ArrowDown: () => eng.turn(0, -step, 0),
      q: () => eng.turn(0, 0, step), e: () => eng.turn(0, 0, -step), '+': () => eng.zoom(0.8), '=': () => eng.zoom(0.8), '-': () => eng.zoom(1.25),
      '/': () => setFinding(true), l: () => eng.level(), o: () => fly({ kind: 'universe' }),
      f: () => { if (selectedId) fly({ kind: 'object', id: selectedId }); else flyOut(); },
      n: () => { if (canEdit) setAsk('slide'); },
      m: () => setLeft((v) => (v === 'media' ? null : 'media')),
      Escape: () => { if (noting) setNoting(false); else if (selectedId) setSelectedId(null); else flyOut(); },
      Delete: () => { if (selected && canEdit) remove(selected); }, Backspace: () => { if (selected && canEdit) remove(selected); },
    };
    const run = act[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (run) { e.preventDefault(); run(); }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---- dragging in ---- */
  const accepts = (e: React.DragEvent) => canEdit && (e.dataTransfer.types.includes(MEDIA_DRAG_TYPE) || e.dataTransfer.types.includes('Files'));
  const onDragOver = (e: React.DragEvent) => {
    if (!accepts(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    engine.current?.hover(engine.current.pick(e.clientX, e.clientY)?.id ?? null);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!accepts(e)) return;
    e.preventDefault();
    engine.current?.hover(null);
    const item = media.get(e.dataTransfer.getData(MEDIA_DRAG_TYPE));
    if (item) void placeMedia(item, e.clientX, e.clientY);
    else void uploadFiles(Array.from(e.dataTransfer.files), e.clientX, e.clientY);
  };

  // A freely placed page is worked on where it stands, so it gets the room.
  const onPage = editing && !!openSlideObject && canEdit && isStageHtml(course?.topics?.find((t) => t.id === openSlideObject.topicId)?.content ?? '');
  const checkFirst = useCheckFirst();
  const presentFrom = (c: Course | undefined) => { if (!c) return; void flushSpace(); setSelectedId(null); checkFirst([c], () => setPresenting(c.id)); };

  if (presenting) {
    const c = seen.find((x) => x.id === presenting);
    if (c) {
      // On top of the whole window: the app's header would otherwise stay visible.
      return createPortal(
        <CinematicPresenter
          course={c}
          onSaveDrawing={saveDrawing}
          space={{ courses: seen, allCourses: seen, onCourseChange: setPresenting }}
          initialTopicId={editing ? selectedTopicId : null}
          onTopicChange={(id) => { if (editing) setSelectedTopicId(id); }}
          onExit={() => { setPresenting(null); if (!editing) setFlight((f) => ({ target: { kind: 'object', id: galaxyOf(c.id) }, key: f.key + 1 })); else setSelectedCourseId(c.id); }}
        />,
        document.body,
      );
    }
  }

  const waiting = !loaded && !error;
  return (
    <div className="flex h-full min-h-0" data-space-view="1">
      {left && (
        <aside className="flex w-72 flex-shrink-0 flex-col border-r border-border bg-background">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <h2 className="text-sm font-semibold">{left === 'media' ? 'Media library' : 'Presentation path'}</h2>
            <button onClick={() => setLeft(null)} aria-label="Close panel" className="rounded p-1.5 hover:bg-muted"><X className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1">
            {left === 'media' ? (
              <MediaDrawer
                items={mediaItems} canUpload={canManageMedia} uploading={uploading} onPick={pickMedia} onUpload={(f) => void uploadFiles(f)}
                hint={!canEdit ? 'You can look, but this course is read-only for you.' : editing ? 'Drag onto the page, where it should appear. Films play there, 3D and lessons open from there. A click adds it too.' : 'Drag onto a page, where it should appear, onto a planet or into empty space. Or click to place it in front of you.'}
              />
            ) : (
              <PathPanel
                course={course} objects={visible} media={media} canEdit={canEdit} currentId={openSlideObject?.id ?? selectedId}
                onGo={(o) => { if (o.kind === 'slide' && (editing || mode === 'open')) openSlide(o); else { setEditing(false); setSelectedId(o.id); fly({ kind: 'object', id: o.id }); } }}
                onReorder={reorder}
                onToggle={(o) => change(o.inPath ? 'Leave out of path' : 'Add to path', [{ ...o, inPath: !o.inPath }])}
                onRestore={(o) => change('Put back', [{ ...o, hidden: false }])}
              />
            )}
          </div>
        </aside>
      )}

      <div className="relative min-w-0 flex-1" onDragOver={onDragOver} onDragLeave={() => engine.current?.hover(null)} onDrop={onDrop}>
        {loaded && (
          <SpaceStage
            className={cn('absolute inset-0', noting && '[&_[data-space-stage]]:!cursor-crosshair')}
            courses={seen} objects={visible} target={flight.target} flightKey={flight.key} engineRef={engine} glass={tryGlass}
            canEdit={canEdit && mode === 'arrange' && !editing && !noting}
            selectedId={editing ? null : selectedId} tool={tool}
            surface={onPage && openSlideObject ? { objectId: openSlideObject.id, onReady: setPageHost } : null}
            events={{
              onPress, onOpen,
              onEdit: (patches, label) => { const items = [...patches].flatMap(([id, p]) => { const o = byId.get(id); return o ? withRoom(o, { ...o, ...p }) : []; }); change(label, items); },
              onCamera: (i) => { hud.current?.(i.angles); if (i.nearestGalaxy !== nearest) setNearest(i.nearestGalaxy); },
            }}
          />
        )}
        {(waiting || error) && <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">{waiting ? <><Loader2 className="h-4 w-4 animate-spin" />Opening the space…</> : error}</div>}
        {loaded && !coursesLoading && seen.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
            <p className="text-lg font-semibold">Your space is empty</p>
            <p className="text-sm text-white/75">A course is a galaxy. Create the first one to start placing pages.</p>
            {isLicenseValid && canEditContent(null) && <button onClick={() => setAsk('course')} className={cn(btn, 'main')}><Plus />Create a course</button>}
            {mayTour && <button onClick={() => void openTour()} disabled={!!tour.progress} className={cn(btn, 'bg-white/10')}><GraduationCap className="h-4 w-4" />Start with the guided tour</button>}
          </div>
        )}

        {/* Top: where you are, what you can add */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2 [&>*]:pointer-events-auto">
          <div className={bar}>
            <button onClick={() => { setEditing(false); setSelectedId(null); fly({ kind: 'universe' }); }} className={btn} title="See every course (O)"><Globe2 className="h-4 w-4" />All</button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button className={btn} aria-label="Fly to a course" title="Fly to a course"><span className="max-w-[200px] truncate">{course?.title ?? 'Courses'}</span><ChevronDown className="!h-3.5 !w-3.5 opacity-60" /></button></DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={10} className="dock-menu max-h-[60dvh] w-72 overflow-y-auto">
                {seen.map((c) => <DropdownMenuItem key={c.id} className="dock-row focus:bg-white/10 focus:text-white" onSelect={() => { setEditing(false); setSelectedId(null); fly({ kind: 'object', id: galaxyOf(c.id) }); }}><span className="flex-1 truncate">{c.title}</span>{c.id === course?.id && <Check />}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
            <button onClick={() => { if (course) { setEditing(false); setSelectedId(galaxyOf(course.id)); } }} disabled={!course} className={btn} title="This course: surroundings and layout" aria-label="Course settings"><SlidersHorizontal /></button>
            {mayTour && <button onClick={() => void openTour()} disabled={!!tour.progress} className={btn} title={tour.existing ? 'Fly to the guided tour' : 'Add the guided tour: a course that explains this space'} aria-label="Guided tour"><GraduationCap className="h-4 w-4" /></button>}
          </div>
          {canEdit && !editing && (
            <div className={bar}>
              <button onClick={() => setAsk('slide')} disabled={adding} className={cn(btn, 'main')} title="New page, placed the way you are looking now (N)"><Plus />Page</button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><button className={btn} aria-label="Add something else" title="Add something else">Add<ChevronDown className="!h-3.5 !w-3.5 opacity-60" /></button></DropdownMenuTrigger>
                <DropdownMenuContent align="center" sideOffset={10} className="dock-menu w-64">
                  <DropdownMenuItem className="dock-row focus:bg-white/10 focus:text-white" onSelect={() => addPlanet()}><Globe2 />Planet<span className="ml-auto text-[11px] opacity-50">a topic</span></DropdownMenuItem>
                  <DropdownMenuItem className="dock-row focus:bg-white/10 focus:text-white" onSelect={() => setNoting(true)}><StickyNote />Note<span className="ml-auto text-[11px] opacity-50">on a model</span></DropdownMenuItem>
                  {canEditContent(null) && <DropdownMenuItem className="dock-row focus:bg-white/10 focus:text-white" onSelect={() => setAsk('course')}><Sparkles />Course<span className="ml-auto text-[11px] opacity-50">a galaxy</span></DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          <div className={bar}>
            <button onClick={() => setFinding(true)} className={btn} title="Find and fly to a slide, course, model or picture (/ or Ctrl+K)"><Search className="h-4 w-4" />Find</button>
            <button onClick={() => setLeft((v) => (v === 'media' ? null : 'media'))} aria-pressed={left === 'media'} className={btn} title="Media library (M)"><ImageIcon className="h-4 w-4" />Media</button>
            <button onClick={() => setLeft((v) => (v === 'path' ? null : 'path'))} aria-pressed={left === 'path'} className={btn} title="Order of the presentation"><ListOrdered className="h-4 w-4" />Path</button>
            {canPresent && <button onClick={() => presentFrom(course)} disabled={!course} className={cn(btn, 'main')} title="Fly through it as a presentation"><Play className="h-4 w-4" />Present</button>}
          </div>
        </div>

        {tidyCourse && <TidyPagesDialog key={tidyCourse.id} course={tidyCourse} onClose={() => setTidyId(null)} />}
        {/* Over the space, not beside it: selecting something must not shift the view. */}
        {!editing && selected && (
        <aside className="absolute bottom-24 right-3 top-[68px] z-10 w-72 overflow-hidden border border-border/60 bg-background shadow-2xl squircle">
          <Inspector
            object={selected} objects={visible} media={media} course={seen.find((c) => c.id === selected.courseId)} canEdit={may(seen.find((c) => c.id === selected.courseId))}
            onChange={patchSelected}
            onFly={() => fly({ kind: 'object', id: selected.id })}
            onFaceMe={() => { const quat = engine.current?.facingView(selected.id); if (quat) patchSelected('Face me', { quat }); }}
            onOpenSlide={() => openSlide(selected)}
            onArrange={(kind) => {
              const mine = visible.filter((o) => o.kind === 'slide' && o.parentId === selected.id && !o.hidden).sort((a, b) => a.order - b.order);
              const size = [...mine].sort((a, b) => a.size - b.size)[Math.floor(mine.length / 2)]?.size ?? 6;
              if (kind === 'museum') {
                change('Museum', [{ ...selected, inside: 'museum' }, ...mine.filter((o) => o.own).map((o) => ({ ...o, own: false }))]);
                fly({ kind: 'object', id: selected.id, around: true });
                return;
              }
              const spots = arrange(kind, mine.length, size, selected.size);
              change('Arrange pages', [{ ...selected, inside: 'free' }, ...mine.map((o, i) => ({ ...o, ...spots[i], size, own: false }))]);
              fly({ kind: 'object', id: selected.id, around: true });
            }}
            onRemove={() => remove(selected)}
            onRename={(name) => void rename(selected, name)}
            onMakeSlide={() => void makeSlide(selected)}
            onPutOnSlide={(topicId) => { const item = media.get(selected.mediaId ?? ''); if (item) void linkTo(item, topicId); }}
            onTidy={() => setTidyId(selected.courseId)}
            onResetLayout={() => {
              const rows = visible.filter((o) => o.courseId === selected.courseId && o.saved && o.kind === 'slide').map((o) => ({ id: o.id, remove: true as const }));
              if (rows.length) { commitSpace('Lay out again', rows); fly({ kind: 'object', id: selected.id }); }
            }}
            onVary={() => {
              const planets = visible.filter((o) => o.kind === 'planet' && o.courseId === selected.courseId && !o.hidden).sort((a, b) => a.order - b.order);
              change('Atmospheres', planets.map((o, i) => ({ ...o, look: variedLook(i), color: null })));
            }}
            onSeeing={(see) => engine.current?.preview(selected.id, see)}
            onTryArrival={tryArrival}
            onOpenLesson={() => { const item = media.get(selected.mediaId ?? ''); if (item) setLesson(item); }}
            onClose={() => setSelectedId(null)}
            onWall={(w) => engine.current?.previewWall(selected.id, w)}
            onGlass={setTryGlass}
            onAddPicture={canManageMedia ? async (f) => {
              const r = await uploadMedia(f);
              if (r.ok === true) return (r.data as MediaItem).id;
              addToast(`“${f.name}” was not added. ${(r as any).error?.message ?? ''}`, 'error', { durationMs: REFUSAL_MS });
              return null;
            } : undefined}
          />
        </aside>
        )}

        {finding && (
          <SpaceNavigator
            courses={seen} objects={visible} mediaItems={mediaItems} currentTopicId={openSlideObject?.topicId ?? selected?.topicId}
            onClose={() => setFinding(false)}
            onGo={(to) => {
              const o = byId.get(to.objectId);
              setFinding(false);
              if (!o) return;
              if (o.kind === 'slide') openSlide(o);
              else { setEditing(false); setSelectedId(o.kind === 'galaxy' ? null : o.id); fly({ kind: 'object', id: o.id }); }
            }}
          />
        )}

        <HonestProgressBar progress={tour.progress} />
        {noting && <p className="dock pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 !px-4 !py-2 text-sm">Click the spot the note is about. Esc cancels.</p>}

        {/* Bottom: tools and camera */}
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2 [&>*]:pointer-events-auto">
          {canEdit && !editing ? (
            <div className={bar}>
              <button onClick={() => { setMode('open'); setSelectedId(null); }} aria-pressed={mode === 'open'} className={btn} title="Click a slide to fly in and edit it"><Pencil className="h-4 w-4" />Open</button>
              <button onClick={() => setMode('arrange')} aria-pressed={mode === 'arrange'} className={btn} title="Click something to move, turn or resize it"><Hand className="h-4 w-4" />Arrange</button>
              {mode === 'arrange' && ([['move', Move, 'Move'], ['turn', Rotate3d, 'Turn'], ['size', Scaling, 'Resize']] as const).map(([id, Icon, label]) => (
                <button key={id} onClick={() => setTool(id)} aria-pressed={tool === id} aria-label={label} title={label} className={btn}><Icon className="h-4 w-4" /></button>
              ))}
              <i />
              <button onClick={() => undoSpace()} disabled={!undoLabel} className={btn} aria-label="Undo" title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'}><Undo2 className="h-4 w-4" /></button>
              <button onClick={() => redoSpace()} disabled={!redoLabel} className={btn} aria-label="Redo" title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Nothing to redo'}><Redo2 className="h-4 w-4" /></button>
              <span role="status" className="px-1.5 text-xs text-white/60 empty:hidden">{saving === 'saving' ? 'Saving…' : saving === 'saved' ? <span className="inline-flex items-center gap-1"><Check className="h-3 w-3" />Saved</span> : saving === 'error' ? 'Not saved' : ''}</span>
            </div>
          ) : <span />}
          <div className="flex items-end gap-3">
          <PlanetMap objects={visible} currentId={openSlideObject?.id ?? selectedId ?? (flight.target.kind === 'object' ? flight.target.id : null)} engine={engine} onGo={(id) => { const o = byId.get(id); if (!o) return; if (o.kind === 'slide' && editing) openSlide(o); else { setSelectedId(null); fly({ kind: 'object', id }); } }} />
          <CameraBar engine={engine} listen={hud} onFit={() => { if (openSlideObject) fly({ kind: 'object', id: openSlideObject.id }); else if (selectedId) fly({ kind: 'object', id: selectedId }); else flyOut(); }} />
          </div>
        </div>
      </div>

      {editing && openSlideObject?.topicId ? (
        <aside data-space-editor="1" className={cn('flex min-w-[380px] flex-shrink-0 flex-col border-l border-border bg-background', onPage ? 'w-[400px]' : 'w-[min(46vw,760px)]')}>
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <button onClick={flyOut} className={sideBtn} title="Zoom back out"><ArrowLeft className="h-4 w-4" />Space</button>
            <TitleField key={openSlideObject.id} value={openSlideObject.label} disabled={!canEdit} onCommit={(v) => void rename(openSlideObject, v)} />
            {canPresent && <button onClick={() => presentFrom(course)} className={cn(sideBtn, sideMain)} title="Play from this page. Esc brings you back here"><Play className="h-4 w-4" />Play</button>}
            <button onClick={() => { const id = openSlideObject.id; setEditing(false); setMode('arrange'); setSelectedId(id); }} className={sideBtn} aria-label="Move or resize this page" title="Move, turn or resize this page"><Move className="h-4 w-4" /></button>
          </div>
          <div className="flex min-h-0 flex-1">
            <TopicEditor key={openSlideObject.topicId} courseId={openSlideObject.courseId} topicId={openSlideObject.topicId} compact insertRequest={insert} pageHost={pageHost} />
          </div>
        </aside>
      ) : null}

      <Dialog open={!!lesson} onOpenChange={(v) => { if (!v) setLesson(null); }}>
        <DialogContent className="flex h-[86vh] max-w-[min(94vw,1400px)] flex-col gap-2 p-3">
          <DialogTitle className="px-1 text-sm">{lesson?.display_name}</DialogTitle>
          {lesson && <LessonViewer url={lesson.url} name={lesson.display_name} posterUrl={lesson.poster_url} className="min-h-0 flex-1" />}
        </DialogContent>
      </Dialog>
      <PromptDialog open={ask === 'slide'} title={`New slide in ${course?.title ?? 'this course'}`} defaultValue={`Slide ${(course?.topics?.length ?? 0) + 1}`} confirmLabel="Add slide" onClose={() => setAsk(null)} onSubmit={(v) => void addSlide(v)} />
      <PromptDialog open={ask === 'course'} title="New course" defaultValue="New course" confirmLabel="Create" onClose={() => setAsk(null)} onSubmit={(v) => void addCourseHere(v)} />
    </div>
  );
}

function TitleField({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <input
      aria-label="Slide title" value={draft} disabled={disabled} onChange={(e) => setDraft(e.target.value)}
      onBlur={() => { const v = draft.trim(); if (v && v !== value) onCommit(v); else setDraft(value); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold hover:border-border focus:border-primary focus:outline-none"
    />
  );
}

/** Zoom and fit; exact angles on request. Dragging, the wheel and the arrow keys do the rest. */
function CameraBar({ engine, listen, onFit }: { engine: React.MutableRefObject<SpaceEngine | null>; listen: React.MutableRefObject<((q: Quat) => void) | null>; onFit: () => void }) {
  const [quat, setQuat] = useState<Quat>([0, 0, 0, 1]);
  useEffect(() => { listen.current = setQuat; return () => { listen.current = null; }; }, [listen]);
  const a = toAngles(quat);
  const set = (k: 'yaw' | 'pitch' | 'roll', v: number) => { const n = { ...a, [k]: v }; engine.current?.setAngles(fromAngles(n.yaw, n.pitch, n.roll)); };
  const [exact, setExact] = useState(false);
  const step = (label: string, run: () => void, icon: React.ReactNode, more?: object) => <button onClick={run} aria-label={label} title={label} className={btn} {...more}>{icon}</button>;
  const e = engine;
  return (
    <div className={cn(bar, 'relative')} role="toolbar" aria-label="Camera">
      {exact && (
        <div className="dock-menu absolute bottom-full right-0 mb-2.5 w-60 !p-3 max-sm:hidden">
          {([['yaw', 'Turn', <ArrowLeft />, <ArrowRight />, [15, 0, 0]], ['pitch', 'Tilt', <ArrowUp />, <ArrowDown />, [0, 15, 0]], ['roll', 'Roll', <RotateCcw />, <RotateCw />, [0, 0, 15]]] as const).map(([k, name, less, moreIcon, by]) => (
            <div key={k} className="flex items-center gap-1 text-[13px]">
              <span className="flex-1">{name}</span>
              {step(`${name} one way`, () => e.current?.turn(by[0], by[1], by[2]), less)}
              <NumberField label="" suffix="°" className="w-16 [&_input]:!mt-0 [&_input]:!border-white/10 [&_input]:!bg-white/10 [&_input]:text-center [&_input]:!text-white" value={a[k]} onCommit={(v) => set(k, v)} />
              {step(`${name} the other way`, () => e.current?.turn(-by[0], -by[1], -by[2]), moreIcon)}
            </div>
          ))}
          <button onClick={() => e.current?.level()} className="dock-row mt-1 justify-center bg-white/10" title="L">Straighten</button>
        </div>
      )}
      {step('Zoom out (−)', () => e.current?.zoom(1.3), <Minus />)}
      {step('Zoom in (+)', () => e.current?.zoom(0.77), <Plus />)}
      {step('Fit (F)', onFit, <Maximize2 />)}
      {step('Exact angles', () => setExact((v) => !v), <Compass />, { 'aria-pressed': exact })}
    </div>
  );
}
