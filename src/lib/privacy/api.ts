import { getAuthFetchHeaders } from '@/lib/authFetch';
import type { MediaItem } from '@/hooks/useMedia';
import type { Box } from './found';

type Saved = { metadata: Record<string, unknown>; file_size: number; url?: string };

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/privacy/${path}`, { ...init, headers: { ...(await getAuthFetchHeaders()), ...(init.headers as Record<string, string>) } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'That did not work. Please try again.');
  return res.json();
}

export const lookAtPictures = () =>
  call<{ supported: boolean; looked: { id: string; metadata: Record<string, unknown> }[]; left: number }>('look', { method: 'POST' });

export const sayFine = (id: string, fine = true) =>
  call<Saved>(`fine/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fine }) });

export async function openOriginal(id: string): Promise<ImageBitmap> {
  const res = await fetch(`/api/privacy/original/${id}`, { headers: await getAuthFetchHeaders(), cache: 'no-store' });
  if (!res.ok) throw new Error('This picture could not be opened.');
  return createImageBitmap(await res.blob());
}

/**
 * Paints soft covers over parts of a picture.
 *
 * Each part is boiled down to a handful of average colours first, so nothing
 * underneath can be worked out from the result.
 */
export function paintCovers(ctx: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, boxes: Box[]) {
  for (const [bx, by, bw, bh] of boxes) {
    const [x, y, w, h] = [bx * width, by * height, bw * width, bh * height];
    if (w < 1 || h < 1) continue;
    const short = Math.min(w, h);
    const cols = Math.max(1, Math.min(5, Math.round((w / short) * 1.2)));
    const rows = Math.max(1, Math.min(5, Math.round((h / short) * 1.2)));
    // Halving step by step mixes every point in; one big jump would only pick a few.
    let [cw, ch] = [Math.max(cols, Math.min(640, Math.round(w))), Math.max(rows, Math.min(640, Math.round(h)))];
    let step = sheet(cw, ch);
    const scale = [(source as ImageBitmap).width / width, (source as ImageBitmap).height / height];
    step.getContext('2d')!.drawImage(source, x * scale[0], y * scale[1], w * scale[0], h * scale[1], 0, 0, cw, ch);
    while (cw > cols || ch > rows) {
      const [nw, nh] = [Math.max(cols, Math.ceil(cw / 2)), Math.max(rows, Math.ceil(ch / 2))];
      const next = sheet(nw, nh);
      const g = next.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(step, 0, 0, cw, ch, 0, 0, nw, nh);
      [step, cw, ch] = [next, nw, nh];
    }
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, short * 0.24);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(step, 0, 0, cw, ch, x, y, w, h);
    ctx.restore();
  }
}
function sheet(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Covers for good (the original is kept aside), or with no boxes: brings the original back. */
export async function saveCovers(media: Pick<MediaItem, 'id' | 'storage_path'>, boxes: Box[], original?: ImageBitmap): Promise<Saved> {
  if (!boxes.length) return call<Saved>(`cover/${media.id}`, { method: 'DELETE' });
  const picture = original ?? (await openOriginal(media.id));
  const c = sheet(picture.width, picture.height);
  const g = c.getContext('2d')!;
  g.drawImage(picture, 0, 0);
  paintCovers(g, picture, c.width, c.height, boxes);
  const type = /\.png$/i.test(media.storage_path) ? 'image/png' : /\.webp$/i.test(media.storage_path) ? 'image/webp' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.94));
  if (!original) picture.close();
  if (!blob) throw new Error('The covered picture could not be made.');
  return call<Saved>(`cover/${media.id}?boxes=${encodeURIComponent(JSON.stringify(boxes))}`, { method: 'POST', headers: { 'Content-Type': type }, body: blob });
}
