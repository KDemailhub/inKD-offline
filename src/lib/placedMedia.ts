/**
 * Library items standing on a page: pictures, films, sound, 3D and lessons.
 *
 * On the page every one of them is an ordinary picture (its own, its still, or
 * a small card with its name) that also carries the item's id in its class. So
 * a page stays plain HTML that every view, the offline export and older copies
 * of the app can show, and views that know the library bring it to life.
 */
import type { MediaItem } from '@/hooks/useMedia';
import { modelStill } from '@/lib/media/modelStill';
import { canonicalizeHtmlMedia } from '@/lib/mediaUrl';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import { isStageHtml, parseStage, serializeStage, type StageItem } from '@/components/editor/StagePlacementLayer';

/** Where something was dropped, in % of the page; `block`: before which paragraph. */
export interface PageSpot { x: number; y: number; block?: number | null }

const ID = /\binkd-m-([\w-]+)/;
export const placedId = (cls: string | null | undefined) => ID.exec(cls ?? '')?.[1] ?? null;
export const placedIds = (html: string) => new Set([...(html || '').matchAll(/\binkd-m-([\w-]+)/g)].map((m) => m[1]));
const kindOf = (m: MediaItem) => (m.type === 'model' || (m.type as string) === 'lesson' ? '3d' : m.type);
export const placedClass = (m: MediaItem) => (m.type === 'image' ? `inkd-m-${m.id}` : `inkd-m-${m.id} inkd-media-${kindOf(m)}`);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** What stands on the page when an item has no picture of its own. */
function card(m: MediaItem): string {
  const [w, h] = m.type === 'audio' ? [960, 180] : [960, 540];
  const sign = { video: 'M-26 -34 L38 0 L-26 34 Z', audio: 'M-8 -34 L-8 18 M-8 -34 L24 -26 L24 8 M-20 18 a12 9 0 1 0 12 0 M12 10 a12 9 0 1 0 12 0' }[m.type as string] ?? 'M0 -38 L34 -19 L34 19 L0 38 L-34 19 L-34 -19 Z M-34 -19 L0 0 L34 -19 M0 0 L0 38';
  const name = m.display_name.length > 44 ? `${m.display_name.slice(0, 43)}…` : m.display_name;
  const at = m.type === 'audio' ? 'translate(96 90)' : 'translate(480 226)';
  const words = m.type === 'audio' ? `<text x="180" y="102" font-size="38" fill="#e2e8f0" font-family="system-ui,sans-serif">${esc(name)}</text>` : `<text x="480" y="372" font-size="36" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,sans-serif">${esc(name)}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="40" fill="#14213d"/><path d="${sign}" transform="${at} scale(1.6)" fill="${m.type === 'video' ? '#67e8f9' : 'none'}" stroke="#67e8f9" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>${words}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
export const placedPicture = (m: MediaItem) => (m.type === 'image' ? m.url : m.poster_url || card(m));

/** A 3D model that has no picture yet gets one before it goes on a page. */
export async function withStill(m: MediaItem, save: (id: string, path: string, blob: Blob) => Promise<string | null>): Promise<MediaItem> {
  if (m.type !== 'model' || m.poster_url || !m.url) return m;
  const still = await modelStill(m.url, m.name).catch(() => null);
  const url = still && await save(m.id, m.storage_path, still);
  return url ? { ...m, poster_url: url } : m;
}

/** Width divided by height, read from the item itself. */
export async function placedRatio(m: MediaItem): Promise<number> {
  if (m.type === 'audio') return 960 / 180;
  const src = placedPicture(m);
  return new Promise((done) => {
    const img = new window.Image();
    const t = window.setTimeout(() => done(16 / 9), 4000);
    img.onload = () => { clearTimeout(t); done(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 16 / 9); };
    img.onerror = () => { clearTimeout(t); done(16 / 9); };
    img.src = src;
  });
}

const titleItem = (title: string): StageItem => ({ id: 'title', type: 'text', html: `<h1>${esc(title)}</h1>`, x: 5, y: 6, w: 90, h: 16, z: 1 });
/** A new page: only its title, placed freely. */
export const titlePage = (title: string) => serializeStage([titleItem(title)]);

const inside = (v: number, size: number) => Math.min(Math.max(0, 100 - size), Math.max(0, v));
const blank = (html: string) => !/<(img|video|table|hr)\b/i.test(html) && !html.replace(/<[^>]*>|&nbsp;|\s/g, '');

/** The page's HTML with one more item on it, where it was dropped. */
export function putOnPage(html: string, title: string, m: MediaItem, ratio: number, at: PageSpot | null): string {
  const src = placedPicture(m);
  const cls = placedClass(m);
  const alt = m.display_name;
  if (isStageHtml(html) || blank(html)) {
    const items: StageItem[] = isStageHtml(html) ? parseStage(html) : [titleItem(title)];
    let w = m.type === 'audio' ? 44 : 40;
    let h = (w / ratio) * (16 / 9);
    const most = isStageHtml(html) ? 76 : 68;
    if (h > most) { w *= most / h; h = most; }
    const shift = (items.length % 6) * 6;
    const spot = at ?? { x: (isStageHtml(html) ? 12 + shift : 50 - w / 2) + w / 2, y: (isStageHtml(html) ? 12 + shift : 26) + h / 2 };
    items.push({ id: `m${m.id}`, type: 'image', html: src, alt, cls, x: inside(spot.x - w / 2, w), y: inside(spot.y - h / 2, h), w, h, z: items.reduce((z, i) => Math.max(z, i.z), 0) + 1 });
    return canonicalizeHtmlMedia(serializeStage(items));
  }
  // Written pages: beside the text when dropped to one side, between the paragraphs otherwise.
  const doc = new DOMParser().parseFromString(sanitizeHtml(html), 'text/html');
  const side = !at || m.type === 'audio' ? 'none' : at.x > 62 ? 'right' : at.x < 38 ? 'left' : 'none';
  const wrap = doc.createElement('span');
  wrap.className = 'img-resize-wrap';
  const width = m.type === 'audio' ? 60 : side === 'none' ? (ratio < 1 ? 36 : 60) : 42;
  wrap.setAttribute('style', `display:${side === 'none' ? 'block' : 'inline-block'};overflow:hidden;resize:both;vertical-align:top;max-width:100%;width:${width}%;height:auto;${side === 'none' ? 'margin:0 auto 12px' : side === 'right' ? 'float:right;margin:0 0 8px 12px' : 'float:left;margin:0 12px 8px 0'}`);
  const img = doc.createElement('img');
  img.setAttribute('src', src); img.setAttribute('alt', alt); img.className = cls;
  img.setAttribute('style', 'width:100%;height:100%;object-fit:contain;display:block;');
  wrap.appendChild(img);
  const before = at?.block === undefined || at.block === null ? null : doc.body.children[at.block] ?? null;
  doc.body.insertBefore(wrap, before);
  return canonicalizeHtmlMedia(doc.body.innerHTML);
}

/** Which paragraph a height on screen belongs to; null = after the last one. */
export function blockAt(root: Element | null | undefined, clientY: number): number | null {
  if (!root) return null;
  const list = [...root.children];
  const i = list.findIndex((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && clientY < r.top + r.height * 0.6; });
  return i < 0 ? null : i;
}

/** For the page in front of the audience: films and sound become players. */
export function wakePlaced(html: string, library: Map<string, MediaItem>): string {
  if (!/\binkd-media-(video|audio)\b/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll<HTMLImageElement>('img.inkd-media-video, img.inkd-media-audio').forEach((img) => {
    const m = library.get(placedId(img.className) ?? '');
    if (!m?.url) return;
    const el = doc.createElement(m.type === 'audio' ? 'audio' : 'video');
    el.setAttribute('src', m.url); el.setAttribute('controls', ''); el.setAttribute('preload', 'metadata');
    if (m.type === 'video') { el.setAttribute('playsinline', ''); if (m.poster_url) el.setAttribute('poster', m.poster_url); }
    el.className = `${img.className} inkd-player`;
    const holder = img.parentElement?.classList.contains('inkd-zoomable') ? img.parentElement : img;
    holder.replaceWith(el);
  });
  return doc.body.innerHTML;
}

/** The pictures of a page as a list to step through, live items included. */
export function openList(imgs: HTMLImageElement[], find: (id: string) => MediaItem | undefined) {
  return imgs.map((img) => {
    const m = find(placedId(img.className) ?? '');
    return m && m.type !== 'image'
      ? { id: m.id, url: m.url, type: m.type as string, name: m.display_name, fileName: m.name, posterUrl: m.poster_url ?? null }
      : { url: img.getAttribute('src') || '', type: 'image', name: img.getAttribute('alt') || 'Image' };
  }).filter((i) => !!i.url);
}
