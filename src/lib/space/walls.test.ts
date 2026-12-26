import { describe, expect, it } from 'vitest';
import { CLOTHS, DEFAULT_WALL, readWall, wallMedia } from './walls';
import { contrast, glassOf, luma, readColour, readable, suitLetters, type RGB } from './glass';

describe('wallpaper settings', () => {
  it('survives saving and reading back', () => {
    const wall = { ...DEFAULT_WALL, src: 'cloth:pearl', shape: 'waves' as const, depth: 0.8, dim: 0.2, skies: true };
    expect(readWall(JSON.parse(JSON.stringify(wall)))).toEqual(wall);
  });
  it('refuses nonsense and keeps numbers in range', () => {
    expect(readWall(null)).toBeNull();
    expect(readWall({ shape: 'silk' })).toBeNull();
    const w = readWall({ src: 'cloth:midnight', shape: 'knitted', depth: 9, dim: -4 })!;
    expect(w.depth).toBeLessThanOrEqual(1);
    expect(w.dim).toBeGreaterThanOrEqual(0);
    expect(['smooth', 'silk', 'waves']).toContain(w.shape);
  });
  it('knows which file it uses', () => {
    expect(wallMedia({ ...DEFAULT_WALL, src: 'cloth:midnight' })).toBeNull();
    expect(wallMedia({ ...DEFAULT_WALL, src: '3f1f0a52-0000-4000-8000-000000000001' })).toBe('3f1f0a52-0000-4000-8000-000000000001');
  });
});

describe('letters on see-through pages', () => {
  const tone = (hex: string, spread = 0.08) => { const mean = readColour(hex)!.c; const l = luma(mean); return { mean, low: Math.max(0, l - spread), high: Math.min(1, l + spread) }; };
  const white: RGB = [255, 255, 255];
  it('can be read on every ready-made cloth, at every step', () => {
    for (const cloth of CLOTHS) for (const colour of cloth.colours) for (const see of [0.2, 0.35, 0.6, 0.85]) {
      const g = glassOf(white, tone(colour), see);
      expect(contrast(luma(g.ink), g.behind), `${cloth.name} ${colour} ${see}`).toBeGreaterThan(4.5);
    }
  });
  it('turn light on a dark background and dark on a bright one', () => {
    expect(glassOf(white, tone('#0b1733'), 0.6).dark).toBe(true);
    expect(glassOf(white, tone('#f6f4ef'), 0.6).dark).toBe(false);
  });
  it('are left alone on solid paper', () => {
    const g = glassOf(white, tone('#0b1733'), 0);
    expect(g.dark).toBe(false);
    expect(g.alpha).toBe(1);
    expect(g.halo).toBe(0);
  });
  it('keep their hue when they have to be lightened', () => {
    const teal: RGB = [14, 90, 100];
    const lifted = readable(teal, 0.02);
    expect(contrast(luma(lifted), 0.02)).toBeGreaterThanOrEqual(4.5);
    expect(lifted[2]).toBeGreaterThan(lifted[0]);
  });
  it('and boxes get back exactly what they had', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p style="color: rgb(20, 30, 40)">a</p><div style="background-color: rgb(224, 242, 246)"><span style="color: rgb(10, 60, 70)">b</span></div><div style="background-color: rgb(255, 255, 255)"><img alt=""><b>c</b></div>';
    document.body.append(root);
    const before = root.innerHTML;
    const restore = suitLetters(root, glassOf(white, tone('#0b1733'), 0.6));
    expect(root.innerHTML).not.toBe(before);
    // A white ground behind a picture stays white.
    expect((root.children[2] as HTMLElement).style.backgroundColor).toBe('rgb(255, 255, 255)');
    restore();
    expect(root.innerHTML).toBe(before);
    root.remove();
  });
});
