/**
 * The flat formats from before the 3D space: Regular slides, the Cinematic
 * canvas and the podcast shown as pages. The space does all of it, so they are
 * put away. Nothing that was made for them is deleted: an administrator can
 * bring them back, and they come back by themselves where 3D cannot start.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'inkd.olderFormats';
let works: boolean | null = null;
/** Whether this computer can draw the space at all. Looked at once. */
export function spaceWorks(): boolean {
  if (works !== null) return works;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    works = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { works = false; }
  return works;
}
const wanted = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const listeners = new Set<() => void>();
export const olderFormats = () => wanted() || !spaceWorks();
export function setOlderFormats(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* lasts for this session only */ }
  listeners.forEach((f) => f());
}
let request: string | null = null;
/** "Present this course", asked from another screen. */
export const askToPresent = (courseId: string) => { request = courseId; };
export const takePresentRequest = () => { const id = request; request = null; return id; };
export const useOlderFormats = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, olderFormats, () => false);
