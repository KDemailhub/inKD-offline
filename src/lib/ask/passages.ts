/** Finds the passages of the user's own pages that speak about a question, and nothing else. */
export interface Part { text: string; /** Above 1 for the page or course that is open now. */ weight?: number }
export interface Found { texts: string[]; from: number[]; /** False when no page mentions any word of the question. */ any: boolean }

/** Scripts spell I P R for the voice; it is one word. */
const joined = (s: string) => s.replace(/\b(?:[A-Z] ){1,5}[A-Z]\b/g, (m) => m.replace(/ /g, ''));
const words = (s: string): string[] => (joined(s).toLowerCase().match(/[\p{L}\p{N}]+(?:\.\d+)?/gu) || []).filter((w: string) => w.length > 2 || /^\d/.test(w) || w === 'ii' || w === 'iv');
const SMALL = new Set('the and for are was were has have had how what when where which who why can could should would will does did this that these those with from into about than then them they you your our out not use used using tell give show explain describe please there their its also all any one two between much many need needs may might must very more most some such each per via just like know want make made get got say says said mean means do i me my is it in on of to a an be or as at by if we us no so'.split(' '));
const ODD: Record<string, string> = { teeth: 'tooth', children: 'child', feet: 'foot', ipr: 'ipr' };
/** remove, removed, removing and removal are one word here. */
export function stem(w: string): string {
  if (ODD[w]) return ODD[w];
  if (/\d/.test(w)) return w;
  if (w.length < 5) return w.length > 3 ? w.replace(/([^s])s$/, '$1').replace(/e$/, '') : w;
  let s = w.replace(/(ations?|ings?|edly|ed|ly|ments?|als?|ies|es|s|ion|ions)$/, '');
  if (s.length < 4) s = w.replace(/s$/, '');
  s = s.replace(/(.)\1$/, '$1').replace(/[ey]$/, '');
  return s.replace(/ct$/, 'c');
}
/** "When should I not…" is answered by pages that say avoid, risk or contraindicated. */
const AGAINST = ['avoid', 'contraindication', 'contraindicated', 'never', 'caution', 'risk', 'refuse', 'wrong'].map(stem);
const LENGTH = 1100, STEP = 900;

export function findPassages(parts: Part[], question: string, maxChars = 9000): Found {
  const passages: { part: number; order: number; text: string; terms: Map<string, number>; score: number }[] = [];
  parts.forEach(({ text }, part) => {
    const heading = text.split('\n')[0].slice(0, 160);
    for (let at = 0, order = 0; order === 0 || at < text.length - (LENGTH - STEP); at += STEP, order++) {
      const slice = text.slice(at, at + LENGTH);
      const body = order === 0 ? slice : `${heading} (continued)\n${slice}`;
      const terms = new Map<string, number>();
      for (const w of words(body)) { const t = stem(w); terms.set(t, (terms.get(t) ?? 0) + 1); }
      // A page called after the question is about it.
      for (const w of new Set(words(heading))) { const t = stem(w); terms.set(t, (terms.get(t) ?? 0) + 1.5); }
      passages.push({ part, order, text: body, terms, score: 0 });
    }
  });
  const asked = [...new Set(words(question).filter((w) => !SMALL.has(w)).map(stem))];
  const extra = new Set(/\b(not|never|avoid|against|contraindicat\w*)\b|n['’]t\b/i.test(question) ? AGAINST.filter((t) => !asked.includes(t)) : []);
  const inHow = new Map([...asked, ...extra].map((t) => [t, passages.reduce((n, p) => n + (p.terms.has(t) ? 1 : 0), 0)]));
  for (const p of passages) {
    let score = 0, hits = 0;
    for (const t of asked) {
      const n = p.terms.get(t);
      if (!n) continue;
      hits++;
      score += Math.log(1 + passages.length / inHow.get(t)!) * (n / (n + 1.2));
    }
    if (hits) for (const t of extra) { const n = p.terms.get(t); if (n) score += 0.6 * Math.log(1 + passages.length / inHow.get(t)!) * (n / (n + 1.2)); }
    // Two of the words together say far more than one of them often.
    p.score = score * (0.55 + 0.45 * (hits / Math.max(1, asked.length))) * (parts[p.part].weight ?? 1);
  }
  const sorted = passages.filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.part - b.part || a.order - b.order);
  const top = sorted[0]?.score ?? 0;
  const best = new Map<number, number>();
  for (const p of sorted) if (!best.has(p.part)) best.set(p.part, p.score);
  // A copied course says the same again; once is enough.
  const title = (part: number) => parts[part].text.split('\n')[0].replace(/ \(course: .*/, '').toLowerCase();
  const named = new Set<string>();
  const from = [...best].filter(([, s]) => s >= top * 0.6).map(([part]) => part).filter((part) => !named.has(title(part)) && named.add(title(part))).slice(0, 3);
  const chosen: typeof passages = [];
  let used = 0;
  const said = new Set<string>();
  for (const p of sorted) {
    if (p.score < top * 0.3) break;
    const body = p.text.slice(p.text.indexOf('\n') + 1);
    if (used + p.text.length > maxChars || said.has(body)) continue;
    said.add(body);
    chosen.push(p); used += p.text.length;
  }
  chosen.sort((a, b) => (best.get(b.part) ?? 0) - (best.get(a.part) ?? 0) || a.order - b.order);
  return { texts: chosen.map((p) => p.text), from, any: top > 0 || asked.length === 0 };
}
