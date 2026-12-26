/**
 * Whole courses in and out of the app: words, order, notes, tags, albums,
 * folders, places in the 3D space and the files themselves.
 *
 * Reads an export from the online version (a JSON file, plus the ZIP of its
 * media folder) as well as the single ZIP this app writes. Files are stored
 * first and courses last, so an import that stops halfway never leaves a
 * course with holes in it.
 */
import { supabase } from '@/integrations/supabase/client';
import { canonicalMediaUrl, storagePathFromUrl } from '@/lib/mediaUrl';
import { SPACE_KINDS, galaxyPlaces, remapSpaceRows, rowToObject, type CourseLike, type SpaceRow } from '@/lib/space/model';
import { wallMedia } from '@/lib/space/walls';
import { readZip, writeZip } from './zip';
import { tidyPage } from './tidyPage';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
export interface CourseData {
  version: string;
  exportedAt: string;
  /** `desktop`: written by this app, so its pages need no tidying. */
  madeBy?: string;
  courses: Row[];
  topics: Row[];
  mediaItems: Row[];
  mediaTags: Row[];
  topicMedia: Row[];
  sentenceMediaLinks: Row[];
  albums: Row[];
  albumMedia: Row[];
  mediaFolders: Row[];
  mediaFolderItems: Row[];
  topicFrames?: Row[];
  spaceObjects?: Row[];
}
export interface MediaFile { name: string; size: number; blob: () => Promise<Blob> }
export interface ImportSource { data: CourseData | null; files: MediaFile[] }
export interface ImportReport { courses: number; pages: number; media: number; reused: number; stored: number; missing: string[] }
export type Progress = (share: number, what: string) => void;

const LISTS = ['courses', 'topics', 'mediaItems', 'mediaTags', 'topicMedia', 'sentenceMediaLinks', 'albums', 'albumMedia', 'mediaFolders', 'mediaFolderItems'] as const;
const base = (path: string) => path.split(/[\\/]/).pop() ?? path;
const loose = (name: string) => base(name).toLowerCase().replace(/[^a-z0-9.]+/g, '_');
export const isGone = (r: Row) => !!r.is_deleted || !!r.deleted_at;

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg',
  pdf: 'application/pdf', glb: 'model/gltf-binary', gltf: 'model/gltf+json', html: 'text/html', zip: 'application/zip',
};
export const contentTypeOf = (name: string) => TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

export function parseCourseData(text: string): CourseData | null {
  let d: any;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || !Array.isArray(d.courses) || !Array.isArray(d.topics)) return null;
  const out: any = { ...d };
  for (const k of LISTS) out[k] = Array.isArray(d[k]) ? d[k] : [];
  return out;
}

/** Whatever was picked or dropped: JSON, ZIPs and loose files, in any order. */
export async function readSources(picked: File[]): Promise<ImportSource> {
  let data: CourseData | null = null;
  const files: MediaFile[] = [];
  const add = async (name: string, size: number, blob: () => Promise<Blob>) => {
    if (/\.json$/i.test(name)) {
      const found = parseCourseData(await (await blob()).text());
      if (found) {
        if (data) throw new Error('There are two course files here. Import them one at a time.');
        data = found;
        return;
      }
    }
    files.push({ name, size, blob });
  };
  for (const f of picked) {
    if (/\.zip$/i.test(f.name)) for (const e of await readZip(f)) await add(e.name, e.size, e.blob);
    else await add(f.name, f.size, async () => f);
  }
  return { data, files };
}

/** Finds the file that belongs to a stored address, also after a cloud drive renamed it slightly. */
export function fileFinder(files: MediaFile[]) {
  const whole = new Map(files.map((f) => [f.name.replace(/^\.?\/+/, ''), f]));
  const exact = new Map<string, MediaFile>();
  const near = new Map<string, MediaFile>();
  for (const f of files) { if (!exact.has(base(f.name))) exact.set(base(f.name), f); if (!near.has(loose(f.name))) near.set(loose(f.name), f); }
  return (path: string): MediaFile | undefined => whole.get(`media/${path}`) ?? whole.get(path) ?? exact.get(base(path)) ?? near.get(loose(path));
}

/** Storage paths of the pictures inside a page. */
export function picturesIn(html: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (html ?? '').matchAll(/<img[^>]*?\ssrc="([^"]+)"/gi)) { const p = storagePathFromUrl(m[1].replace(/&amp;/g, '&')); if (p) out.push(p); }
  return out;
}

async function done<T = any>(query: PromiseLike<{ data: any; error: any }>, what: string): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(`${what}: ${error.message ?? 'the database refused it'}`);
  return data as T;
}
const table = (name: string) => (supabase as any).from(name);
async function insertAll(name: string, rows: Row[], what: string, size = 100) {
  for (let i = 0; i < rows.length; i += size) await done(table(name).insert(rows.slice(i, i + size)), what);
}
export async function readAll(name: string, select = '*', filter?: (q: any) => any): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let q = table(name).select(select).range(from, from + 999);
    if (filter) q = filter(q);
    const rows = await done<Row[]>(q, 'Reading your data');
    out.push(...(rows ?? []));
    if (!rows || rows.length < 1000) return out;
  }
}
const inLots = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const addressOf = (path: string) => { const url = supabase.storage.from('media').getPublicUrl(path).data.publicUrl; return canonicalMediaUrl(url) ?? url; };

export interface ImportOptions {
  /** Courses to bring in, by their id in the file. */
  courseIds: Set<string>;
  /** Also bring library items that none of these courses use. */
  wholeLibrary: boolean;
  replace: boolean;
  userId: string | null | undefined;
  adminName: string | null;
  onProgress?: Progress;
}

/** A page keeps its recording under the file's new number, or goes on without it. */
function ownVoice(extras: Row | null | undefined, media: Map<string, string>) {
  if (!extras?.voice) return extras ?? null;
  const { voice, ...rest } = extras;
  const id = media.get(voice.media);
  return id ? { ...rest, voice: { ...voice, media: id } } : Object.keys(rest).length ? rest : null;
}

/** Everything a set of courses uses from the library. */
export function mediaUsedBy(data: CourseData, courseIds: Set<string>): Set<string> {
  const topicIds = new Set(data.topics.filter((t) => courseIds.has(t.course_id) && !isGone(t)).map((t) => t.id));
  const used = new Set<string>();
  for (const l of [...data.topicMedia, ...data.sentenceMediaLinks]) if (topicIds.has(l.topic_id)) used.add(l.media_id);
  for (const r of data.spaceObjects ?? []) { const o = rowToObject(r as SpaceRow); if (!o || !courseIds.has(o.courseId)) continue; for (const id of [o.mediaId, wallMedia(o.wall)]) if (id) used.add(id); }
  const byPath = new Map(data.mediaItems.map((m) => [m.storage_path, m.id]));
  for (const t of data.topics) if (topicIds.has(t.id)) {
    for (const p of picturesIn(t.content)) { const id = byPath.get(p); if (id) used.add(id); }
    for (const m of (t.content ?? '').matchAll(/\binkd-m-([\w-]+)/g)) used.add(m[1]);
    if (t.extras?.voice?.media) used.add(t.extras.voice.media);
  }
  return used;
}

async function clearOld(adminName: string | null) {
  const own = async (name: string) => (await readAll(name, 'id', adminName ? (q) => q.eq('admin_name', adminName) : undefined)).map((r) => r.id as string);
  const [topics, albums, media, folders, courses] = await Promise.all(['topics', 'albums', 'media_items', 'media_folders', 'courses'].map(own));
  const wipe = async (name: string, column: string, ids: string[]) => { for (const lot of inLots(ids, 200)) await done(table(name).delete().in(column, lot), 'Clearing the old data'); };
  await wipe('sentence_media_links', 'topic_id', topics);
  await wipe('topic_media', 'media_id', media);
  await wipe('album_media', 'album_id', albums);
  await wipe('media_folder_items', 'folder_id', folders);
  await wipe('media_folders', 'id', folders);
  await wipe('topics', 'id', topics);
  await wipe('courses', 'id', courses);
  await wipe('albums', 'id', albums);
}

export async function importCourses(source: ImportSource, o: ImportOptions): Promise<ImportReport> {
  const data = source.data;
  if (!data) throw new Error('No course file was found.');
  const say = o.onProgress ?? (() => {});
  const find = fileFinder(source.files);
  const admin = (r: Row) => o.adminName || r.admin_name || null;
  const courses = data.courses.filter((c) => o.courseIds.has(c.id) && !isGone(c));
  const courseIds = new Set(courses.map((c) => c.id));
  const topics = data.topics.filter((t) => courseIds.has(t.course_id) && !isGone(t)).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const used = mediaUsedBy(data, courseIds);
  const items = data.mediaItems.filter((m) => m.storage_path && (used.has(m.id) || (o.wholeLibrary && !isGone(m))));

  /* ---- files ---- */
  say(0, 'Looking at what is already here');
  const known = new Map((await readAll('media_items', 'id, storage_path, is_deleted')).map((m) => [m.storage_path as string, m]));
  const wanted = new Map<string, MediaFile>();
  const missing = new Set<string>();
  const want = (path: string, label: string) => { const f = find(path); if (f) wanted.set(path, f); else if (!known.has(path)) missing.add(label); };
  const posters = new Map<string, string>();
  for (const m of items) {
    want(m.storage_path, m.display_name || base(m.storage_path));
    const own = storagePathFromUrl(m.poster_url);
    const p = [own, `${m.storage_path}.poster.jpg`, `${m.storage_path}.poster.png`].find((x) => x && find(x));
    if (p) { wanted.set(p, find(p)!); posters.set(m.id, p); }
  }
  for (const t of topics) for (const p of [...picturesIn(t.content), storagePathFromUrl(t.background_url)]) if (p && !wanted.has(p)) want(p, `${base(p)} on “${t.title}”`);
  for (const c of courses) { const p = storagePathFromUrl(c.background_url); if (p) want(p, base(p)); }

  const total = [...wanted.values()].reduce((n, f) => n + f.size, 0) || 1;
  const queue = [...wanted];
  let bytes = 0;
  let stored = 0;
  const upload = async (path: string, blob: Blob) => {
    const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: contentTypeOf(path), upsert: false });
    if (error && (error as any).statusCode !== 409) throw new Error(`“${base(path)}” could not be stored: ${error.message}`);
    if (!error) stored += 1;
  };
  // A few at a time: quicker than one by one, without filling the memory.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [path, f] = job;
      let blob: Blob;
      try { blob = await f.blob(); } catch (e) { missing.add(`${base(path)} (${(e as Error).message})`); bytes += f.size; continue; }
      await upload(path, blob);
      bytes += f.size;
      say(0.85 * (bytes / total), `Storing files: ${wanted.size - queue.length} of ${wanted.size}`);
    }
  }));

  /* ---- library ---- */
  say(0.86, 'Filling the library');
  const mediaMap = new Map<string, string>();
  const fresh: Row[] = [];
  let reused = 0;
  for (const m of items) {
    const had = known.get(m.storage_path);
    if (had) {
      mediaMap.set(m.id, had.id); reused += 1;
      if (had.is_deleted) await done(table('media_items').update({ is_deleted: false, deleted_at: null, deleted_by: null }).eq('id', had.id), 'Restoring a library item');
      continue;
    }
    const id = crypto.randomUUID();
    mediaMap.set(m.id, id);
    const poster = posters.get(m.id);
    fresh.push({ ...m, id, user_id: o.userId, admin_name: admin(m), is_deleted: false, deleted_at: null, deleted_by: null, file_missing: false, public_url: addressOf(m.storage_path), poster_url: poster ? addressOf(poster) : null });
  }
  await insertAll('media_items', fresh, 'The library');
  const freshIds = new Set(fresh.map((m) => m.id));
  const tags = new Map<string, Row>();
  for (const t of data.mediaTags) { const id = mediaMap.get(t.media_id); if (id && freshIds.has(id)) tags.set(`${id} ${t.tag}`, { media_id: id, tag: t.tag }); }
  await insertAll('media_tags', [...tags.values()], 'Tags');

  /* ---- courses and pages ---- */
  say(0.9, 'Adding courses and pages');
  if (o.replace) await clearOld(o.adminName);
  const last = (await readAll('courses', 'id, sort_order')).reduce((n, c) => Math.max(n, c.sort_order ?? 0), -1);
  const courseMap = new Map(courses.map((c) => [c.id as string, crypto.randomUUID() as string]));
  const topicMap = new Map(topics.map((t) => [t.id as string, crypto.randomUUID() as string]));
  const local = (url: string | null | undefined) => { const p = storagePathFromUrl(url); return p ? addressOf(p) : url ?? null; };
  await insertAll('courses', [...courses].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((c, i) => ({
    ...c, id: courseMap.get(c.id), user_id: o.userId, admin_name: admin(c), sort_order: last + 1 + i, background_url: local(c.background_url),
  })), 'Courses');
  const pages: Row[] = [];
  for (const t of topics) {
    const id = topicMap.get(t.id)!;
    const typed: [string, string][] = [];
    const content = tidyPage(t.content ?? '', {
      own: data.madeBy === 'desktop',
      picture: (src, i) => {
        const p = storagePathFromUrl(src);
        if (p) return addressOf(p);
        const m = /^data:image\/([a-z0-9.+-]+);base64,/i.exec(src);
        if (!m) return null;
        // Pictures typed into the page itself become ordinary files; the page stays light.
        const path = `imported/${id}-${i}.${m[1] === 'jpeg' ? 'jpg' : m[1] === 'svg+xml' ? 'svg' : m[1]}`;
        typed.push([path, src]);
        return addressOf(path);
      },
    });
    // Library items standing on the page follow their new numbers.
    const settled = content.replace(/\binkd-m-([\w-]+)/g, (all, old) => (mediaMap.has(old) ? `inkd-m-${mediaMap.get(old)}` : all));
    for (const [path, src] of typed) await upload(path, await (await fetch(src)).blob());
    pages.push({ ...t, id, course_id: courseMap.get(t.course_id), user_id: o.userId, admin_name: admin(t), content: settled, extras: ownVoice(t.extras, mediaMap), background_url: local(t.background_url) });
  }
  await insertAll('topics', pages, 'Pages', 20);

  /* ---- everything that ties them together ---- */
  say(0.95, 'Linking media to pages');
  const topicMedia = new Map<string, Row>();
  for (const l of data.topicMedia) {
    const [topic, media] = [topicMap.get(l.topic_id), mediaMap.get(l.media_id)];
    if (topic && media) topicMedia.set(`${topic} ${media}`, { id: crypto.randomUUID(), topic_id: topic, media_id: media, sort_order: l.sort_order ?? 0 });
  }
  await insertAll('topic_media', [...topicMedia.values()], 'Media on pages');
  const spoken = new Map(data.sentenceMediaLinks.filter((l) => topicMap.has(l.topic_id) && mediaMap.has(l.media_id)).map((l) => [`${l.topic_id} ${l.sentence_index}`, {
    ...l, id: crypto.randomUUID(), topic_id: topicMap.get(l.topic_id), media_id: mediaMap.get(l.media_id),
  }]));
  await insertAll('sentence_media_links', [...spoken.values()], 'Pictures that go with sentences');
  const frames = (data.topicFrames ?? []).filter((f) => topicMap.has(f.topic_id));
  const frameMap = new Map(frames.map((f) => [f.id as string, crypto.randomUUID() as string]));
  await insertAll('topic_frames', frames.map((f) => ({
    ...f, id: frameMap.get(f.id), parent_frame_id: frameMap.get(f.parent_frame_id) ?? null, topic_id: topicMap.get(f.topic_id), course_id: courseMap.get(f.course_id) ?? f.course_id, admin_name: admin(f), background_url: local(f.background_url),
  })), 'Page backgrounds');

  const group = async (list: Row[], name: string, title: string, links: Row[], linkTable: string, key: string, extra: (r: Row, map: Map<string, string>) => Row | null) => {
    const here = await readAll(name, '*');
    const map = new Map<string, string>();
    const depth = (r: Row): number => { const up = list.find((x) => x.id === r.parent_id); return up && up !== r ? 1 + depth(up) : 0; };
    for (const r of [...list].filter((x) => !isGone(x)).sort((a, b) => depth(a) - depth(b))) {
      const more = extra(r, map);
      if (!more) continue;
      const same = here.find((h) => h[title] === r[title] && !isGone(h) && (h.parent_id ?? null) === (more.parent_id ?? null) && (h.admin_name ?? null) === admin(r));
      if (same) { map.set(r.id, same.id); continue; }
      const id = crypto.randomUUID() as string;
      map.set(r.id, id);
      await done(table(name).insert({ ...r, ...more, id, user_id: o.userId, admin_name: admin(r) }), 'Albums and folders');
    }
    const have = new Set((await readAll(linkTable, `${key}, media_id`)).map((l) => `${l[key]} ${l.media_id}`));
    const rows: Row[] = [];
    for (const l of links) {
      const [g, m] = [map.get(l[key]), mediaMap.get(l.media_id)];
      if (!g || !m || have.has(`${g} ${m}`)) continue;
      have.add(`${g} ${m}`);
      rows.push({ id: crypto.randomUUID(), [key]: g, media_id: m, ...(l.sort_order === undefined ? {} : { sort_order: l.sort_order ?? 0 }) });
    }
    await insertAll(linkTable, rows, 'Albums and folders');
  };
  const holds = (links: Row[], key: string) => { const s = new Set(links.filter((l) => mediaMap.has(l.media_id)).map((l) => l[key])); return (r: Row) => o.wholeLibrary || s.has(r.id); };
  const albumOk = holds(data.albumMedia, 'album_id');
  await group(data.albums.filter(albumOk), 'albums', data.albums.some((a) => 'title' in a) ? 'title' : 'name', data.albumMedia, 'album_media', 'album_id',
    (a) => ({ cover_media_id: mediaMap.get(a.cover_media_id) ?? null }));
  const folderOk = holds(data.mediaFolderItems, 'folder_id');
  const folders = data.mediaFolders.filter((f) => folderOk(f) || data.mediaFolders.some((x) => x.parent_id === f.id && folderOk(x)));
  await group(folders, 'media_folders', 'name', data.mediaFolderItems, 'media_folder_items', 'folder_id',
    (f, map) => ({ parent_id: f.parent_id ? map.get(f.parent_id) ?? null : null }));

  if (data.spaceObjects?.length) {
    say(0.98, 'Arranging the 3D space');
    // New courses take a free place among the ones that are here already.
    const [here, set] = o.replace ? [[], []] : await Promise.all([readAll('courses', 'id, title, admin_name, created_at'), readAll('canvas_elements', '*', (q) => q.eq('kind', 'space-galaxy'))]);
    const places = o.replace ? null : galaxyPlaces(here as CourseLike[], set.map((r) => rowToObject(r as SpaceRow)!.pos));
    const rows = remapSpaceRows(data.spaceObjects as SpaceRow[], { course: courseMap, topic: topicMap, media: mediaMap }, () => crypto.randomUUID(), o.replace, (id) => places?.get(id));
    await insertAll('canvas_elements', rows.map((r: any) => ({ ...r, admin_name: o.adminName || r.admin_name || null })), 'The 3D space');
  }
  say(1, 'Done');
  return { courses: courses.length, pages: topics.length, media: fresh.length, reused, stored, missing: [...missing] };
}

/* ------------------------------------------------------------------ *
 * Out
 * ------------------------------------------------------------------ */

/** The chosen courses with everything they use, or (all courses) the complete workspace. */
export async function collectCourses(courseIds: Set<string> | null): Promise<CourseData> {
  const [courses, topics, mediaItems, mediaTags, topicMedia, sentenceMediaLinks, albums, albumMedia, mediaFolders, mediaFolderItems, topicFrames, spaceObjects] = await Promise.all([
    'courses', 'topics', 'media_items', 'media_tags', 'topic_media', 'sentence_media_links', 'albums', 'album_media', 'media_folders', 'media_folder_items', 'topic_frames',
  ].map((t) => readAll(t)).concat(readAll('canvas_elements', '*', (q) => q.in('kind', [...SPACE_KINDS]))));
  const live = courses.filter((c) => !isGone(c) && (!courseIds || courseIds.has(c.id)));
  const ids = new Set(live.map((c) => c.id as string));
  const pages = topics.filter((t) => ids.has(t.course_id) && !isGone(t));
  const pageIds = new Set(pages.map((t) => t.id));
  const all: CourseData = {
    version: '3.1', madeBy: 'desktop', exportedAt: new Date().toISOString(), courses: live, topics: pages, mediaItems, mediaTags,
    topicMedia: topicMedia.filter((l) => pageIds.has(l.topic_id)), sentenceMediaLinks: sentenceMediaLinks.filter((l) => pageIds.has(l.topic_id)),
    albums, albumMedia, mediaFolders, mediaFolderItems, topicFrames: topicFrames.filter((f) => pageIds.has(f.topic_id)),
    spaceObjects: spaceObjects.filter((o) => ids.has(o.course_id)),
  };
  const used = mediaUsedBy(all, ids);
  all.mediaItems = mediaItems.filter((m) => used.has(m.id) || (!courseIds && !isGone(m)));
  const kept = new Set(all.mediaItems.map((m) => m.id));
  const keep = (l: Row) => kept.has(l.media_id);
  all.mediaTags = mediaTags.filter(keep); all.topicMedia = all.topicMedia.filter(keep); all.sentenceMediaLinks = all.sentenceMediaLinks.filter(keep);
  all.albumMedia = courseIds ? [] : albumMedia.filter(keep); all.mediaFolderItems = courseIds ? [] : mediaFolderItems.filter(keep);
  if (courseIds) { all.albums = []; all.mediaFolders = []; }
  return all;
}

/** One ZIP with the courses and every file they need. */
export async function packCourses(data: CourseData, onProgress?: Progress): Promise<{ blob: Blob; missing: string[] }> {
  const paths = new Set<string>();
  for (const m of data.mediaItems) { paths.add(m.storage_path); const p = storagePathFromUrl(m.poster_url); if (p) paths.add(p); }
  for (const t of data.topics) for (const p of [...picturesIn(t.content), storagePathFromUrl(t.background_url)]) if (p) paths.add(p);
  for (const r of [...data.courses, ...(data.topicFrames ?? [])]) { const p = storagePathFromUrl(r.background_url); if (p) paths.add(p); }
  const missing: string[] = [];
  async function* files() {
    yield { name: 'courses.json', blob: new Blob([JSON.stringify(data)], { type: 'application/json' }) };
    let n = 0;
    for (const path of paths) {
      onProgress?.(n / paths.size, `Adding files: ${n + 1} of ${paths.size}`);
      n += 1;
      const { data: blob, error } = await supabase.storage.from('media').download(path);
      if (error || !blob) { missing.push(base(path)); continue; }
      yield { name: `media/${path}`, blob };
    }
  }
  const blob = await writeZip(files());
  onProgress?.(1, 'Done');
  return { blob, missing };
}
