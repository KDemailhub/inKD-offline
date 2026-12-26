type Box = { x: number; y: number; w: number; h: number };
const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * Where something new stands in nobody's way: below what is there, beside it,
 * or nowhere (null) when the page is full. All in percent of the page.
 * height: what it likes; least: the height it can live with across the page.
 */
export function freeSpot(items: Box[], height: number, least = height): Box | null {
  const low = Math.max(4, ...items.map((i) => i.y + i.h)) + 2;
  if (96 - low >= least) return { x: 8, y: low, w: 84, h: Math.min(height, 96 - low) };
  for (const h of [Math.min(80, height * 1.25), height]) for (const x of [52, 5]) for (const y of [(100 - h) / 2 + 6, 96 - h, 16]) {
    const s = { x, y: Math.max(4, Math.min(y, 98 - h)), w: 43, h };
    if (items.every((i) => over(s, i) < 40)) return s;
  }
  return null;
}
