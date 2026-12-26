import { describe, expect, it } from 'vitest';
import { findPassages, stem } from './passages';
const pages = [
  { text: 'Change these words\nIn 3D Space, click this page. It opens for editing beside the space.' },
  { text: 'Wire set two\nTags: none' },
  { text: 'How much can come off\nUp to half of the proximal enamel can be removed safely: about 0.3 mm on each contact between front teeth, and 0.5 mm further back.' },
  { text: 'Fluoride\nUse fluoride after reduction to protect the enamel.' },
  { text: `Brackets\n${'A bracket is bonded to the tooth. '.repeat(80)}The debonding force is lowest at the wings.` },
];
describe('finding the pages that answer', () => {
  it('finds the page about it, not pages that share small words', () => {
    const f = findPassages(pages, 'How much enamel can be removed safely between two teeth?');
    expect(f.from[0]).toBe(2); expect(f.from).not.toContain(0); expect(f.from).not.toContain(1); expect(f.texts[0]).toContain('0.3 mm');
  });
  it('treats forms of a word alike', () => {
    expect(new Set(['remove', 'removed', 'removing', 'removal'].map(stem)).size).toBe(1);
    expect(stem('reduction')).toBe(stem('reduce')); expect(stem('teeth')).toBe(stem('tooth')); expect(stem('brackets')).toBe(stem('bracket')); expect(stem('wires')).toBe(stem('wire'));
  });
  it('finds a line deep inside a long page', () => { const f = findPassages(pages, 'debonding force'); expect(f.from).toEqual([4]); expect(f.texts.join()).toContain('lowest at the wings'); });
  it('knows when no page speaks about it', () => { const f = findPassages(pages, 'What is the capital of France?'); expect(f.any).toBe(false); expect(f.texts).toEqual([]); });
  it('prefers the open course when two pages fit alike', () => {
    const two = [{ text: 'Torque\nTorque turns the root.' }, { text: 'Torque\nTorque turns the root.', weight: 1.2 }];
    expect(findPassages(two, 'torque').from[0]).toBe(1);
  });
  it('reads a copied page once, and a spelled-out short form as one word', () => {
    const two = [{ text: 'Rules of I P R (course: A)\nI P R is done once.' }, { text: 'Rules of I P R (course: A (Copy))\nI P R is done once.' }];
    const f = findPassages(two, 'What are the rules of IPR?');
    expect(f.from).toEqual([0]); expect(f.texts).toHaveLength(1);
  });
  it('looks for warnings when asked when not to', () => {
    const p = [{ text: 'Doing IPR\nIPR makes space.' }, { text: 'Gums first\nAvoid IPR when the gums bleed; it is contraindicated there.' }, { text: 'IPR tools\nStrips and discs.' }];
    expect(findPassages(p, 'When should I not do IPR?').from[0]).toBe(1);
  });
  it('stays inside its size', () => { expect(findPassages(pages, 'bracket tooth', 1500).texts.join('').length).toBeLessThanOrEqual(1500); });
});
