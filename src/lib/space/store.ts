/**
 * One shared copy of the 3D space, with autosave and undo.
 *
 * The space view and the presenter read the same store, so what was just
 * arranged is what gets presented. Changes show at once and are written shortly
 * after; if the database refuses one, the stored state is loaded again rather
 * than leaving something on screen that was never saved.
 */
import { supabase } from '@/integrations/supabase/client';
import { mutate } from '@/lib/db/write';
import { unhang } from './hall';
import { SPACE_KINDS, objectToRow, rowToObject, type SpaceObject, type SpaceRow } from './model';

type Entry = { label: string; before: Map<string, SpaceObject | null>; after: Map<string, SpaceObject | null> };
export interface SpaceState {
  loaded: boolean;
  error: string | null;
  saved: SpaceObject[];
  saving: 'idle' | 'saving' | 'saved' | 'error';
  undoLabel: string | null;
  redoLabel: string | null;
}

const PAGE = 1000;
const SAVE_DELAY = 350;
const MAX_UNDO = 100;

let rows = new Map<string, SpaceObject>();
let onServer = new Set<string>();
let pending = new Map<string, SpaceObject | null>();
let undoStack: Entry[] = [];
let redoStack: Entry[] = [];
let state: SpaceState = { loaded: false, error: null, saved: [], saving: 'idle', undoLabel: null, redoLabel: null };
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let loading: Promise<void> | null = null;
/** What changed and what was written while an answer from the database was on its way. */
let since: { changed: Map<string, SpaceObject | null>; written: Map<string, boolean> } | null = null;
let adminOf: (courseId: string) => string | null = () => null;
const listeners = new Set<() => void>();
const errorListeners = new Set<(message: string) => void>();

function emit(patch: Partial<SpaceState> = {}) {
  state = { ...state, ...patch, undoLabel: undoStack[undoStack.length - 1]?.label ?? null, redoLabel: redoStack[redoStack.length - 1]?.label ?? null };
  listeners.forEach((l) => l());
}

export const getSpaceState = () => state;
export function subscribeSpace(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function onSpaceError(fn: (message: string) => void) { errorListeners.add(fn); return () => { errorListeners.delete(fn); }; }
export function setCourseAdminLookup(fn: (courseId: string) => string | null) { adminOf = fn; }

const table = () => (supabase as any).from('canvas_elements');

/** Read the stored space. Anything still waiting to be saved goes first. */
export function loadSpace(): Promise<void> {
  loading ??= (async () => {
    await flushSpace();
    since = { changed: new Map(pending), written: new Map() };
    try {
      const out: SpaceRow[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await table().select('*').in('kind', [...SPACE_KINDS]).order('id', { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw error;
        out.push(...((data as SpaceRow[]) ?? []));
        if (!data || data.length < PAGE) break;
      }
      rows = new Map();
      for (const r of out) { const o = rowToObject(r); if (o) rows.set(o.id, o); }
      onServer = new Set(out.map((r) => r.id));
      // Edits made while the answer was on its way win over what it says, saved by now or not.
      since?.changed.forEach((o, id) => { if (o) rows.set(id, { ...o, saved: true }); else rows.delete(id); });
      since?.written.forEach((there, id) => { if (there) onServer.add(id); else onServer.delete(id); });
      emit({ loaded: true, error: null, saved: [...rows.values()] });
    } catch (err) {
      console.error('[space] load failed', err);
      emit({ error: 'The 3D space could not be loaded.' });
    } finally { loading = null; since = null; }
  })();
  return loading;
}

/** Forget everything, for example when another person signs in. */
export function resetSpace() {
  if (timer) clearTimeout(timer);
  timer = null;
  rows = new Map(); onServer = new Set(); pending = new Map(); undoStack = []; redoStack = []; since = null;
  emit({ loaded: false, error: null, saved: [], saving: 'idle' });
}

function apply(change: Map<string, SpaceObject | null>) {
  change.forEach((o, id) => {
    if (o) rows.set(id, { ...unhang(o), saved: true }); else rows.delete(id);
    pending.set(id, o);
    since?.changed.set(id, o);
  });
  emit({ saved: [...rows.values()], saving: 'saving' });
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void flushSpace(); }, SAVE_DELAY);
}

/**
 * Change one or more objects as a single undo step. `null` removes the row;
 * for a topic's slide or a course that means "back to its automatic place".
 * `undoTo` overrides what undoing goes back to.
 */
export function commitSpace(label: string, objects: (SpaceObject | { id: string; remove: true })[], undoTo?: Map<string, SpaceObject | null>) {
  if (!objects.length) return;
  const before = new Map<string, SpaceObject | null>();
  const after = new Map<string, SpaceObject | null>();
  for (const o of objects) {
    before.set(o.id, undoTo?.has(o.id) ? undoTo.get(o.id)! : rows.get(o.id) ?? null);
    after.set(o.id, 'remove' in o ? null : o);
  }
  undoStack = [...undoStack, { label, before, after }].slice(-MAX_UNDO);
  redoStack = [];
  apply(after);
}

export function undoSpace(): boolean {
  const e = undoStack[undoStack.length - 1];
  if (!e) return false;
  undoStack = undoStack.slice(0, -1);
  redoStack = [...redoStack, e];
  apply(e.before);
  return true;
}

export function redoSpace(): boolean {
  const e = redoStack[redoStack.length - 1];
  if (!e) return false;
  redoStack = redoStack.slice(0, -1);
  undoStack = [...undoStack, e];
  apply(e.after);
  return true;
}

async function write(id: string, o: SpaceObject | null) {
  if (!o) {
    if (!onServer.has(id)) return;
    await mutate({ table: 'canvas_elements', op: 'delete', id, label: '3D space item' }, () => table().delete().eq('id', id).select('id'));
    onServer.delete(id);
    since?.written.set(id, false);
    return;
  }
  const row = objectToRow(o, adminOf(o.courseId));
  const update = () => mutate({ table: 'canvas_elements', op: 'update', id, label: '3D space item' }, () => table().update(row).eq('id', id).select('id'));
  if (onServer.has(id)) { await update(); return; }
  const { data } = await table().select('id').eq('id', id);
  if (data?.length) await update();
  else await mutate({ table: 'canvas_elements', op: 'insert', id, label: '3D space item' }, () => table().insert(row).select('id'));
  onServer.add(id);
  since?.written.set(id, true);
}

/** Write everything that is waiting. Safe to call at any time. */
export function flushSpace(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  if (running) return running;
  if (!pending.size) return Promise.resolve();
  running = (async () => {
    try {
      while (pending.size) {
        const batch = [...pending];
        pending = new Map();
        // Side by side, but never two writes of the same item at once.
        for (let i = 0; i < batch.length; i += 8) await Promise.all(batch.slice(i, i + 8).map(([id, o]) => write(id, o)));
      }
      if (state.saving === 'saving') emit({ saving: 'saved' });
    } catch (err) {
      console.error('[space] save failed', err);
      pending = new Map(); undoStack = []; redoStack = [];
      since?.changed.clear();
      emit({ saving: 'error' });
      errorListeners.forEach((l) => l('That change to the 3D space could not be saved, so the last saved version is shown.'));
      setTimeout(() => { void (loading ?? Promise.resolve()).then(loadSpace); }, 0);
    } finally { running = null; }
  })();
  return running ?? Promise.resolve();
}
