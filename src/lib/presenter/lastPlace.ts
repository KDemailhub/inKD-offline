export interface Place { course: string; page: string; at: number }
const KEY = 'inkd.last.places';
export function lastPlaces(): Place[] {
  try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
}
/** Where a talk was left. At its end there is nothing to continue. */
export function keepPlace(course: string, page: string | null, atEnd: boolean) {
  const rest = lastPlaces().filter((p) => p.course !== course);
  if (page && !atEnd) rest.unshift({ course, page, at: Date.now() });
  try { localStorage.setItem(KEY, JSON.stringify(rest.slice(0, 20))); } catch { /* full */ }
}
