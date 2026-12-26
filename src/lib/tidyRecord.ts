/**
 * Remembers which pages of a course were tidied, so they can be put back long
 * after Undo has forgotten: the old page itself is a snapshot in its History.
 */
import { supabase } from '@/integrations/supabase/client';

interface TidyRecord { at: number; pages: { id: string; revision: string; now: string }[] }
const key = (courseId: string) => `inkd.tidied.${courseId}`;

/** A short sign of some text, to see whether it is still the same. */
export function signOf(s: string): string {
  let a = 5381;
  for (let i = 0; i < s.length; i += 1) a = ((a * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}-${a.toString(36)}`;
}

const read = (courseId: string): TidyRecord | null => {
  try { const r = JSON.parse(localStorage.getItem(key(courseId)) ?? 'null'); return Array.isArray(r?.pages) ? r : null; } catch { return null; }
};
const write = (courseId: string, r: TidyRecord | null) => {
  try { if (r?.pages.length) localStorage.setItem(key(courseId), JSON.stringify(r)); else localStorage.removeItem(key(courseId)); } catch { /* Undo still works */ }
};

/** Pages that look exactly as tidying left them; one that was changed since is not touched. */
export function putBackable(courseId: string, topics: { id: string; content?: string | null }[]) {
  const r = read(courseId);
  if (!r) return null;
  const now = new Map(topics.map((t) => [t.id, signOf(t.content ?? '')]));
  const pages = r.pages.filter((p) => now.get(p.id) === p.now);
  return pages.length ? { at: r.at, pages } : null;
}

type Page = { id: string; title: string; content?: string | null; podcast_script?: string | null; admin_name?: string | null };

/** Keep every page as it is now in its History. Throws when that fails: then nothing may be changed. */
export async function keepBefore(pages: Page[]): Promise<Map<string, string>> {
  const { data: u } = await supabase.auth.getUser();
  const ids = new Map<string, string>();
  for (const p of pages) {
    const id = crypto.randomUUID();
    const { error } = await (supabase as any).from('topic_revisions').insert({ id, topic_id: p.id, admin_name: p.admin_name ?? undefined, title: p.title, content: p.content ?? '', podcast_script: p.podcast_script ?? undefined, saved_by: u?.user?.id ?? undefined });
    if (error) throw new Error(error.message || 'The old pages could not be kept');
    ids.set(p.id, id);
  }
  return ids;
}

export function remember(courseId: string, pages: { id: string; content: string }[], revisions: Map<string, string>) {
  const fresh = new Set(pages.map((p) => p.id));
  const old = read(courseId)?.pages.filter((p) => !fresh.has(p.id)) ?? [];
  write(courseId, { at: Date.now(), pages: [...old, ...pages.map((p) => ({ id: p.id, revision: revisions.get(p.id)!, now: signOf(p.content) }))] });
}

/** The pages as they were. */
export async function fetchBefore(pages: { id: string; revision: string }[]): Promise<{ id: string; content: string }[]> {
  const { data, error } = await (supabase as any).from('topic_revisions').select('id, topic_id, content').in('id', pages.map((p) => p.revision));
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any) => ({ id: r.topic_id, content: r.content ?? '' }));
}
export const forget = (courseId: string) => write(courseId, null);
