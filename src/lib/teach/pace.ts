import type { Topic } from '@/hooks/useCourses';
import { extrasOf } from './steps';

const MIN = 60_000;
export const plannedMinutes = (pages: Topic[]) => pages.reduce((n, t) => n + (extrasOf(t).minutes ?? 0), 0);

/**
 * How the talk stands against its plan.
 * here: time left on this page (below zero: over), or null without a plan for it.
 * late: how far behind the whole talk is; the time a page is entitled to never counts as late.
 */
export function pace(pages: Topic[], now: string | null, spentHere: number, total: number): { here: number | null; late: number } {
  const at = pages.findIndex((t) => t.id === now);
  const mine = at >= 0 ? extrasOf(pages[at]).minutes : undefined;
  const before = plannedMinutes(at >= 0 ? pages.slice(0, at) : []) * MIN;
  const fair = Math.min(spentHere, (mine ?? 0) * MIN);
  return { here: mine ? mine * MIN - spentHere : null, late: at < 0 ? 0 : total - before - fair };
}

/** "35 min", "1 h 10 min" */
export const lengthText = (min: number) => (min < 60 ? `${+min.toFixed(1)} min` : `${Math.floor(min / 60)} h${Math.round(min % 60) ? ` ${Math.round(min % 60)} min` : ''}`);
