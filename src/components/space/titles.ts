/**
 * Names of courses and topics, kept clear of what they name and of each other.
 *
 * They are drawn flat on top of the space, in screen pixels, so they are always
 * sharp and the same size. Each looks for a free spot below, above or beside
 * its planet; one that finds none steps back instead of covering something.
 */
import * as THREE from 'three';
import { textPicture } from './visuals';

export interface Box { x: number; y: number; w: number; h: number }
export interface Title {
  sprite: THREE.Sprite;
  key: string;
  /** Picture size for 1px letters. */
  w: number;
  h: number;
  shown: number;
  spot: number;
}
export interface Wish { title: Title; x: number; y: number; r: number; size: number; strong: boolean; above: boolean }

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Where a title may go around something round, best first. */
function spots(w: Wish, tw: number, th: number): Box[] {
  const gap = 6;
  const box = (x: number, y: number): Box => ({ x: x - tw / 2, y: y - th / 2, w: tw, h: th });
  const below = box(w.x, w.y + w.r + gap + th / 2);
  const above = box(w.x, w.y - w.r - gap - th / 2);
  return [...(w.above ? [above, below] : [below, above]), box(w.x + w.r + gap + tw / 2, w.y), box(w.x - w.r - gap - tw / 2, w.y)];
}

/** Chooses a spot for every title. Returns what each one covers, 0 = nothing. */
export function settle(wishes: Wish[], things: Box[], width: number, height: number): Map<Title, { box: Box; cost: number; spot: number }> {
  const out = new Map<Title, { box: Box; cost: number; spot: number }>();
  const taken: Box[] = [];
  for (const w of [...wishes].sort((a, b) => Number(b.strong) - Number(a.strong) || b.r - a.r)) {
    const tw = w.title.w * w.size;
    const th = w.title.h * w.size;
    let best: { box: Box; cost: number; spot: number } | null = null;
    spots(w, tw, th).forEach((box, spot) => {
      const area = tw * th;
      let cost = spot * 0.02 - (w.title.spot === spot && w.title.shown > 0 ? 0.12 : 0);
      for (const t of taken) cost += (3 * overlap(box, t)) / area;
      for (const t of things) cost += overlap(box, t) / area;
      const inside = overlap(box, { x: 0, y: 0, w: width, h: height }) / area;
      cost += (1 - inside) * 1.5;
      if (!best || cost < best.cost) best = { box, cost, spot };
    });
    if (!best) continue;
    out.set(w.title, best);
    if ((best as { cost: number }).cost < LIMIT) taken.push((best as { box: Box }).box);
  }
  return out;
}
export const LIMIT = 0.3;

export class Titles {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
  private last = 0;

  make(text: string, bold: boolean, dark: boolean): Title {
    const pic = textPicture(text, { bold, dark });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: pic.texture, transparent: true, depthTest: false, depthWrite: false, opacity: 0 }));
    sprite.visible = false;
    this.scene.add(sprite);
    return { sprite, key: '', w: pic.w / pic.font, h: pic.h / pic.font, shown: 0, spot: -1 };
  }
  drop(t: Title) { t.sprite.material.map?.dispose(); t.sprite.material.dispose(); t.sprite.removeFromParent(); }

  /** Moves titles to their places and fades them. True while something still fades. */
  place(all: Iterable<Title>, wishes: Wish[], things: Box[], width: number, height: number, strength: number, instant: boolean): boolean {
    this.camera.left = 0; this.camera.right = width; this.camera.top = height; this.camera.bottom = 0;
    this.camera.updateProjectionMatrix();
    const now = performance.now();
    const step = instant ? 1 : 1 - Math.exp(-Math.min(0.05, Math.max(0, now - this.last) / 1000) * 11);
    this.last = now;
    const spot = settle(wishes, things, width, height);
    let busy = false;
    for (const t of all) {
      const s = spot.get(t);
      const goal = s && s.cost < LIMIT ? strength : 0;
      // A title that has to move fades at its old spot first.
      const moved = !!s && t.spot !== s.spot && t.shown > 0.05 && !instant;
      const to = moved ? 0 : goal;
      t.shown += (to - t.shown) * (moved ? Math.min(1, step * 1.8) : step);
      if (Math.abs(to - t.shown) < 0.02) t.shown = to; else busy = true;
      if (moved) busy = true;
      if (s && !moved) {
        t.spot = s.spot;
        t.sprite.scale.set(s.box.w, s.box.h, 1);
        t.sprite.position.set(s.box.x + s.box.w / 2, height - s.box.y - s.box.h / 2, 0);
      }
      t.sprite.material.opacity = t.shown;
      t.sprite.visible = t.shown > 0.01 && !!s;
    }
    return busy;
  }
}
