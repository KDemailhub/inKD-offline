/**
 * Wallpapers: a picture (or one of the ready-made cloths) hung behind a course
 * or a single planet as a surface with depth. Drawn by components/space/wallpaper.ts.
 */
export type WallShape = 'smooth' | 'silk' | 'waves';
export interface Wall {
  /** `cloth:<id>` for a ready-made one, otherwise the id of a library picture. */
  src: string;
  shape: WallShape;
  /** 0 = flat, 1 = deep folds and a strong sense of distance. */
  depth: number;
  /** 0 = as bright as the picture, 1 = black. */
  dim: number;
  /** Course: planets with a sky of their own show it when you are there, instead of this. */
  skies: boolean;
}

export interface Cloth { id: string; name: string; /** Three colours across, then two pools of light. */ colours: [string, string, string]; pools: [string, string]; weave: number }
export const CLOTHS: Cloth[] = [
  { id: 'midnight', name: 'Midnight', colours: ['#0b1733', '#16305e', '#0a1226'], pools: ['#3b6bb5', '#1d3b78'], weave: 0 },
  { id: 'graphite', name: 'Graphite', colours: ['#1c1f26', '#343a45', '#14161b'], pools: ['#5a6373', '#2b313c'], weave: 0.5 },
  { id: 'emerald', name: 'Emerald', colours: ['#04261f', '#0c4a3b', '#031a15'], pools: ['#2aa07a', '#0f6a58'], weave: 0 },
  { id: 'plum', name: 'Plum', colours: ['#24102f', '#512a5e', '#1a0b24'], pools: ['#9a5d9c', '#3b3174'], weave: 0 },
  { id: 'lagoon', name: 'Lagoon', colours: ['#062a3d', '#0c6078', '#08203a'], pools: ['#37aab0', '#2b4f9c'], weave: 0 },
  { id: 'dusk', name: 'Dusk', colours: ['#3a2d63', '#a0587b', '#e79a72'], pools: ['#f7bd8b', '#5a4596'], weave: 0 },
  { id: 'pearl', name: 'Pearl', colours: ['#f6f4ef', '#e4e6ec', '#f3eeea'], pools: ['#ffffff', '#cfd8e6'], weave: 0 },
  { id: 'linen', name: 'Linen', colours: ['#efe7d9', '#e2d6c2', '#f3ede2'], pools: ['#fffaf0', '#d3c3a8'], weave: 1 },
  { id: 'mist', name: 'Mist', colours: ['#dfe8ee', '#bccdd9', '#e8eef2'], pools: ['#ffffff', '#9db8c9'], weave: 0 },
  { id: 'sage', name: 'Sage', colours: ['#dfe7da', '#b9c9b2', '#e6ebdf'], pools: ['#f8fbf3', '#93ab8d'], weave: 0.6 },
  { id: 'morning', name: 'Morning', colours: ['#cfe3f5', '#f6dccb', '#e2d5ee'], pools: ['#fff6ea', '#a9c9ec'], weave: 0 },
  { id: 'sand', name: 'Sand', colours: ['#d9b98c', '#b98a5a', '#e2c79d'], pools: ['#f4dfb8', '#94683f'], weave: 0.4 },
];
export const WALL_SHAPES: [WallShape, string][] = [['smooth', 'Smooth'], ['silk', 'Silk folds'], ['waves', 'Soft waves']];
export const DEFAULT_WALL: Wall = { src: 'cloth:midnight', shape: 'silk', depth: 0.55, dim: 0, skies: true };

export const clothOf = (src: string) => (src.startsWith('cloth:') ? CLOTHS.find((c) => c.id === src.slice(6)) : undefined);
/** The library picture a wallpaper uses, if it uses one. */
export const wallMedia = (w: Wall | null | undefined) => (w && !w.src.startsWith('cloth:') ? w.src : null);

const share = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
export function readWall(v: unknown): Wall | null {
  const w = v as Partial<Wall> | null;
  if (!w || typeof w !== 'object' || typeof w.src !== 'string' || !w.src) return null;
  return { src: w.src, shape: w.shape === 'smooth' || w.shape === 'waves' ? w.shape : 'silk', depth: share(w.depth, DEFAULT_WALL.depth), dim: share(w.dim, 0), skies: w.skies === true };
}

/**
 * How a picture is laid out. A panorama wraps round the whole view and an even
 * number of copies, each the mirror of the next, close the circle without a
 * seam. Any other picture stays framed in front of the camera, which pans
 * across it, so its middle is never cut and its edges never meet.
 */
export function layOf(width: number, height: number, cloth: boolean): { around: number } {
  const aspect = width / Math.max(1, height);
  return { around: cloth ? 4 : aspect >= 2.4 ? (aspect >= 5 ? 1 : 2) : 0 };
}

/** What a background looks like to the eye, for choosing letters on top of it. */
export interface Tone { mean: [number, number, number]; /** Brightness (0–1) of its darker and its lighter parts. */ low: number; high: number }
