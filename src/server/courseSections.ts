/**
 * Splits a document module into sub-topics without rewriting it.
 *
 * The teaching text is kept word for word. The offline AI only names each
 * section and suggests bullets and tags, which is quicker and cannot drop or
 * alter clinical content the way re-typing it through a model could.
 */
const TARGET_CHARS = 3500;
const MIN_CHARS = 350;

export interface Section {
  heading: string | null;
  text: string;
}

function headingOf(line: string): string | null {
  const t = line.trim();
  if (t.length < 3 || t.length > 90) return null;
  const md = /^#{1,6}\s+(.+)$/.exec(t);
  if (md) return md[1].trim();
  if (/^[•\-*–]/.test(t) || /[.!?;,]$/.test(t)) return null;
  const numbered = /^(?:(?:chapter|section|topic|lesson|part|unit|module)\s+)?\d+(?:\.\d+)*[.):\s-]+\s*([A-Z].*)$/i.exec(t);
  if (numbered && numbered[1].split(/\s+/).length <= 10) return numbered[1].trim();
  if (t.endsWith(':')) return t.split(/\s+/).length <= 8 ? t.slice(0, -1).trim() : null;
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return t;
  const parts = t.split(/\s+/);
  const major = parts.filter((w) => w.length > 3);
  return parts.length <= 9 && major.length > 0 && major.every((w) => /^[\p{Lu}\d(]/u.test(w)) ? t : null;
}

function splitLong(section: Section): Section[] {
  if (section.text.length <= TARGET_CHARS * 1.6) return [section];
  const out: Section[] = [];
  let buf = '';
  for (const para of section.text.split('\n')) {
    if (buf && buf.length + para.length > TARGET_CHARS) {
      out.push({ heading: out.length === 0 ? section.heading : null, text: buf });
      buf = '';
    }
    buf = buf ? `${buf}\n${para}` : para;
  }
  if (buf) out.push({ heading: out.length === 0 ? section.heading : null, text: buf });
  return out;
}

export function splitIntoSections(text: string): Section[] {
  const raw: Section[] = [];
  let current: Section = { heading: null, text: '' };
  const push = () => {
    if (current.heading || current.text.trim()) raw.push({ ...current, text: current.text.trim() });
  };
  for (const line of text.split('\n')) {
    const heading = headingOf(line);
    if (heading) {
      push();
      current = { heading, text: '' };
    } else {
      current.text += `${line}\n`;
    }
  }
  push();

  // Fold very short sections into the previous one, keeping their heading.
  const merged: Section[] = [];
  for (const s of raw) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.text.length < MIN_CHARS || s.text.length < MIN_CHARS) && prev.text.length + s.text.length < TARGET_CHARS) {
      prev.text = [prev.text, s.heading ? `### ${s.heading}` : '', s.text].filter(Boolean).join('\n');
    } else {
      merged.push({ ...s });
    }
  }
  return merged.flatMap(splitLong);
}

/** Plain extracted text to Markdown: bullets become lists, lines paragraphs. */
export function sectionToMarkdown(text: string): string {
  const out: string[] = [];
  let inList = false;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    const bullet = /^[•●▪◦‣–*-]\s*(.+)$/.exec(t);
    if (bullet) {
      if (!inList && out.length) out.push('');
      out.push(`- ${bullet[1]}`);
      inList = true;
    } else {
      out.push('', t);
      inList = false;
    }
  }
  return out.join('\n').trim();
}
