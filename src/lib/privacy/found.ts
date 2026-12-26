/**
 * Which pictures may show who a patient is.
 *
 * Pure rules, shared by the server (which looks at new pictures) and the
 * screens (which ask about them). The words that were read are never stored,
 * only where they stand.
 */

/** x, y, width, height as shares of the picture (0 to 1). */
export type Box = [number, number, number, number];
export interface Found { box: Box; why: 'face' | 'text' }
export interface Privacy {
  v: number;
  found: Found[];
  /** The person looked at it: nothing to hide. */
  fine?: boolean;
}
export interface Looked { lines: { t: string; b: Box }[]; faces: [number, number, number, number, number][] }

/** Raise it when the rules change; every picture is then looked at once more. */
export const LOOK_VERSION = 1;

const AGE_AND_SEX = /\b\d{1,3}\s*(y|yr|yrs|years?)?\s*[/,|]?\s*(m|f|male|female)\b/i;
const LABEL = /\b(?:patient(?:'s)?\s*(?:name|id|no)|name|dob|d\.o\.b\.?|uhid|mrn|reg\.?\s*no|date of birth)\s*[:#]|\bpatient\s*:/i;
const DATE = /\b\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)?\d\d\b|\b(?:19|20)\d\d[-/.]\d{1,2}[-/.]\d{1,2}\b/;
const PHONE = /(?:\d[\s-]?){10,12}/;
const WORD = /[a-z]{3,}/i;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const grow = ([x, y, w, h]: Box, dx: number, dy: number): Box => {
  const [l, t, r, b] = [clamp(x - dx), clamp(y - dy), clamp(x + w + dx), clamp(y + h + dy)];
  return [l, t, r - l, b - t].map((n) => Math.round(n * 1e4) / 1e4) as Box;
};
/** Rows of one flat colour across the eyes: somebody already covered them. */
const alreadyCovered = (face: Looked['faces'][number]) => face[4] >= 3;

export function judge({ lines, faces }: Looked): Found[] {
  const out: Found[] = [];

  // One picture often holds many faces. When most already wear a bar, the rest do too: those are only harder to see.
  const open = faces.filter((f) => !alreadyCovered(f));
  if (open.length > faces.length - open.length) {
    for (const [x, y, w, h] of open) out.push({ why: 'face', box: grow([x, y + h * 0.24, w, h * 0.26], w * 0.03, 0) });
  }

  // Few lines of writing: an X-ray or a photo with a stamp. Many: a page of text, where a stray "8 F" means nothing.
  const few = lines.length <= 12;
  const hit = lines.filter(({ t }) => LABEL.test(t) || (few && AGE_AND_SEX.test(t) && WORD.test(t.replace(AGE_AND_SEX, ''))));
  const stamped = few && lines.some(({ t }) => DATE.test(t)) && lines.some(({ t }) => PHONE.test(t));
  if (hit.length || stamped) {
    const hide = lines.length <= 8 ? lines : hit;
    for (const { b } of hide) out.push({ why: 'text', box: grow(b, Math.max(0.006, b[3] * 0.4), Math.max(0.004, b[3] * 0.3)) });
  }
  return out;
}

interface HasPrivacy { type?: string; metadata?: unknown }
const meta = (item: HasPrivacy) => (item.metadata && typeof item.metadata === 'object' ? (item.metadata as Record<string, unknown>) : {});
export const privacyOf = (item: HasPrivacy) => meta(item).privacy as Privacy | undefined;
export const coversOf = (item: HasPrivacy): Box[] => {
  const c = meta(item).covers as { boxes?: Box[] } | undefined;
  return Array.isArray(c?.boxes) ? c.boxes : [];
};
/** Something was found, and nobody has covered it or said that it is fine. */
export function toCheck(item: HasPrivacy): boolean {
  const p = privacyOf(item);
  return item.type === 'image' && !!p?.found?.length && !p.fine && !coversOf(item).length;
}
/** A moving picture would freeze and a drawing (SVG) keeps its words as text, so those are left alone. */
export const canCover = (item: { type?: string; name?: string | null; storage_path?: string | null; file_missing?: boolean }) =>
  item.type === 'image' && !item.file_missing && !/\.(gif|svg)$/i.test(item.storage_path || item.name || '');
