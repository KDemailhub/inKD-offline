import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: new Map<string, any>(), refuse: false, writes: 0, hold: null as Promise<void> | null }));
vi.mock('@/integrations/supabase/client', () => {
  const from = () => {
    let op = 'select'; let body: any; let id: string | null = null;
    const q: any = {
      select: () => q, order: () => q, in: () => q, range: () => q,
      insert: (b: any) => { op = 'insert'; body = b; return q; },
      update: (b: any) => { op = 'update'; body = b; return q; },
      delete: () => { op = 'delete'; return q; },
      eq: (_: string, v: string) => { id = v; return q; },
      then: (ok: any, bad: any) => Promise.resolve().then(async () => {
        if (op === 'select' && !id && db.hold) { const data = [...db.rows.values()]; await db.hold; return { data, error: null }; }
        if (op === 'select') return { data: id ? (db.rows.has(id) ? [{ id }] : []) : [...db.rows.values()], error: null };
        db.writes += 1;
        if (db.refuse) return { data: [], error: null };
        const key = id ?? body.id;
        if (op === 'delete') db.rows.delete(key); else db.rows.set(key, JSON.parse(JSON.stringify(body)));
        return { data: [{ id: key }], error: null };
      }).then(ok, bad),
    };
    return q;
  };
  return { supabase: { from } };
});

import { blankObject } from '@/lib/space/model';
import { spaceBelongsTo } from '@/hooks/useSpace';
import { commitSpace, flushSpace, getSpaceState, loadSpace, onSpaceError, redoSpace, resetSpace, undoSpace } from '@/lib/space/store';

const star = (id: string, x = 0) => blankObject('star', 'c', { id, mediaId: 'm', pos: [x, 0, 0] });

describe('space store', () => {
  beforeEach(async () => { db.rows.clear(); db.refuse = false; db.writes = 0; resetSpace(); await loadSpace(); });

  it('saves, undoes and redoes, on screen and in the database', async () => {
    commitSpace('Add', [star('a', 1)]);
    commitSpace('Move', [star('a', 2)]);
    await flushSpace();
    expect(db.rows.get('a').x).toBe(2);
    expect(db.writes).toBe(1);
    undoSpace(); await flushSpace();
    expect(db.rows.get('a').x).toBe(1);
    undoSpace(); await flushSpace();
    expect(db.rows.size).toBe(0);
    expect(undoSpace()).toBe(false);
    redoSpace(); redoSpace(); await flushSpace();
    expect(db.rows.get('a').x).toBe(2);
    expect(getSpaceState().saved[0].pos[0]).toBe(2);
    commitSpace('Remove', [{ id: 'a', remove: true }]);
    expect(getSpaceState().saved).toHaveLength(0);
    expect(redoSpace()).toBe(false);
  });

  it('keeps an edit made while loading', async () => {
    db.rows.set('b', { ...(await import('@/lib/space/model')).objectToRow(star('b', 5), null) });
    const l = loadSpace();
    commitSpace('Move', [star('b', 9)]);
    await l; await flushSpace();
    expect(getSpaceState().saved[0].pos[0]).toBe(9);
    expect(db.rows.get('b').x).toBe(9);
  });

  it('keeps changes that were saved while an older answer was on its way', async () => {
    commitSpace('Add', [star('gone', 1)]); await flushSpace();
    let answer = () => {};
    db.hold = new Promise((r) => { answer = r; });
    const l = loadSpace();
    await new Promise((r) => setTimeout(r, 5));
    commitSpace('Add', [star('new', 3), { id: 'gone', remove: true }]);
    await flushSpace();
    expect([...db.rows.keys()]).toEqual(['new']);
    answer(); await l; db.hold = null;
    expect(getSpaceState().saved.map((o) => o.id)).toEqual(['new']);
    commitSpace('Remove', [{ id: 'new', remove: true }]); await flushSpace();
    expect(db.rows.size).toBe(0);
  });

  it('forgets everything for another person, but not for a view that does not know who is signed in yet', async () => {
    spaceBelongsTo('me');
    commitSpace('Add', [star('a', 1)]);
    spaceBelongsTo(null); spaceBelongsTo('me');
    expect(getSpaceState().saved).toHaveLength(1);
    await flushSpace();
    expect(db.rows.size).toBe(1);
    spaceBelongsTo('someone else');
    expect(getSpaceState().saved).toHaveLength(0);
  });

  it('goes back to the stored version when the database refuses', async () => {
    commitSpace('Add', [star('a', 1)]); await flushSpace();
    const said = vi.fn(); const off = onSpaceError(said);
    db.refuse = true;
    commitSpace('Move', [star('a', 50)]);
    await flushSpace();
    await new Promise((r) => setTimeout(r, 30));
    expect(said).toHaveBeenCalledOnce();
    expect(getSpaceState().saved[0].pos[0]).toBe(1);
    off();
  });
});
