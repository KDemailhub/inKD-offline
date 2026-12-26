/**
 * What it feels like to be at a planet: its sky, light and weather.
 *
 * Every atmosphere is the same small painting with other numbers, so one can
 * melt into the next and none costs more than another. The colours are kept in
 * the middle of the range on purpose: a page in front always stands out, and
 * nothing glares in a dark room.
 */
type RGB = [number, number, number];
export interface Sky {
  sky: RGB; horizon: RGB; ground: RGB; hill: RGB; light: RGB; cloud: RGB; shade: RGB; mote: RGB;
  /** Where the sun stands (degrees) and its size; `glow` is the light around it. */
  az: number; el: number; sun: number; glow: number;
  /** 0 = clear, 1 = closed. */
  cover: number; soft: number; wind: number; scale: number;
  /** Height of the land on the horizon and how jagged it is. */
  hills: number; rough: number; water: number;
  rain: number; snow: number; motes: number; haze: number;
  /** How much of the starry sky shows through. */
  stars: number; aurora: number; nebula: number;
  /** A giant planet on the sky, its rings, and a black hole. */
  giant: number; ring: number; hole: number;
}
/** How a planet without a 3D object of its own looks. */
export interface Ball { style: 'earth' | 'rock' | 'bands' | 'star'; base: string; second: string; third: string; glow: string; ring?: boolean }
export interface Atmosphere { id: string; name: string; group: 'Earth' | 'Planets' | 'Deep space'; sky: Sky; ball: Ball }

const hex = (s: string): RGB => [0, 2, 4].map((i) => parseInt(s.slice(i + 1, i + 3), 16) / 255) as RGB;
const NOTHING: Sky = {
  sky: hex('#0a1020'), horizon: hex('#14213d'), ground: hex('#05070d'), hill: hex('#0b1220'), light: hex('#ffffff'), cloud: hex('#8899aa'), shade: hex('#445566'), mote: hex('#ffffff'),
  az: 28, el: 24, sun: 0, glow: 0, cover: 0, soft: 0.35, wind: 0.5, scale: 1, hills: 0, rough: 0.4, water: 0, rain: 0, snow: 0, motes: 0, haze: 0, stars: 1, aurora: 0, nebula: 0, giant: 0, ring: 0, hole: 0,
};
type Colours = 'sky' | 'horizon' | 'ground' | 'hill' | 'light' | 'cloud' | 'shade' | 'mote';
type Recipe = Partial<Omit<Sky, Colours>> & Partial<Record<Colours, string>>;
const make = (r: Recipe): Sky => Object.fromEntries(Object.entries({ ...NOTHING, ...r }).map(([k, v]) => [k, typeof v === 'string' ? hex(v) : v])) as unknown as Sky;

const earth = (glow: string, base = '#2563a8', second = '#4f8a4c', third = '#eef4f8'): Ball => ({ style: 'earth', base, second, third, glow });
const day: Recipe = { sky: '#3f78b4', horizon: '#a9c8dd', ground: '#5f7f5a', hill: '#6f8f78', light: '#fff1cf', cloud: '#f1f5f8', shade: '#9db2c4', stars: 0, sun: 0.05, glow: 0.8, hills: 0.07, cover: 0.42 };

export const ATMOSPHERES: Atmosphere[] = [
  { id: 'sunny', name: 'Sunny day', group: 'Earth', sky: make(day), ball: earth('#7ec4ff') },
  { id: 'cloudy', name: 'Cloudy', group: 'Earth', sky: make({ ...day, sky: '#6f8597', horizon: '#aebbc4', ground: '#5d6b62', hill: '#71807b', cloud: '#cdd6dc', shade: '#75868f', cover: 0.8, soft: 0.5, glow: 0.35, sun: 0, wind: 0.8 }), ball: earth('#a7bccb', '#4b708f', '#647d64') },
  { id: 'rain', name: 'Rainy season', group: 'Earth', sky: make({ ...day, sky: '#3f4f5e', horizon: '#73858f', ground: '#364540', hill: '#475852', cloud: '#7d8d98', shade: '#3d4b57', cover: 0.92, soft: 0.6, glow: 0.08, sun: 0, wind: 1.4, rain: 0.75, haze: 0.35 }), ball: earth('#7f97a8', '#35597a', '#3f6650') },
  { id: 'snow', name: 'Winter snow', group: 'Earth', sky: make({ ...day, sky: '#7b94ab', horizon: '#c0cdd8', ground: '#c3d0da', hill: '#a5b7c6', light: '#fff6e8', cloud: '#dde5ec', shade: '#98a9b8', cover: 0.66, soft: 0.6, glow: 0.4, sun: 0.03, el: 14, hills: 0.14, rough: 0.75, snow: 0.8 }), ball: earth('#dcecf8', '#5f88ad', '#dfe8ee') },
  { id: 'sunset', name: 'Golden evening', group: 'Earth', sky: make({ ...day, sky: '#3b4a7a', horizon: '#e0935c', ground: '#3a2f35', hill: '#5a4147', light: '#ffc07a', cloud: '#e7a47f', shade: '#6d5674', el: 5, sun: 0.055, glow: 1.15, cover: 0.55, soft: 0.45, stars: 0.12 }), ball: earth('#ffb27a', '#33508a', '#8a6a48') },
  { id: 'grass', name: 'Grasslands', group: 'Earth', sky: make({ ...day, sky: '#4a86b8', horizon: '#c0d8cf', ground: '#5b8a3f', hill: '#7aa35a', cover: 0.34, hills: 0.1, rough: 0.2, motes: 0.35, mote: '#fdf6c9' }), ball: earth('#b7e39a', '#3a7ca5', '#5d9b41') },
  { id: 'autumn', name: 'Autumn', group: 'Earth', sky: make({ ...day, sky: '#66819a', horizon: '#dcc3a1', ground: '#7a5a34', hill: '#a5713a', light: '#ffdca6', cover: 0.5, hills: 0.12, rough: 0.35, motes: 0.55, mote: '#e08a3c', el: 16, haze: 0.2 }), ball: earth('#f0b978', '#4a7190', '#b06a2c') },
  { id: 'desert', name: 'Desert, dry season', group: 'Earth', sky: make({ ...day, sky: '#5c86a8', horizon: '#e6cba2', ground: '#c0925a', hill: '#cfa368', light: '#fff0c4', cover: 0.08, sun: 0.06, glow: 1.1, el: 30, hills: 0.11, rough: 0.12, motes: 0.25, mote: '#f3dcb0', haze: 0.3 }), ball: { style: 'rock', base: '#c99a5e', second: '#a8743d', third: '#e8c891', glow: '#f2d29b' } },
  { id: 'ocean', name: 'Open ocean', group: 'Earth', sky: make({ ...day, sky: '#3a7bb0', horizon: '#b3d5df', ground: '#1f5f7d', hill: '#2f7893', hills: 0, water: 1, cover: 0.4, el: 18 }), ball: earth('#7fd0ee', '#1e6d9c', '#3e8f86') },
  { id: 'night', name: 'Starry night', group: 'Earth', sky: make({ sky: '#0b1430', horizon: '#24385f', ground: '#0a1020', hill: '#111b30', light: '#dfe8ff', sun: 0.045, glow: 0.3, el: 32, cover: 0.3, soft: 0.6, cloud: '#33456b', shade: '#1a2744', hills: 0.08, stars: 0.95 }), ball: earth('#4d6fb0', '#14284f', '#22382f', '#31466f') },
  { id: 'aurora', name: 'Northern lights', group: 'Earth', sky: make({ sky: '#08142a', horizon: '#173a4c', ground: '#0c1a24', hill: '#11242f', hills: 0.13, rough: 0.7, aurora: 0.9, stars: 0.85, snow: 0.18, mote: '#ffffff' }), ball: earth('#5ff0bd', '#123a56', '#cfdde6') },
  { id: 'mars', name: 'Mars', group: 'Planets', sky: make({ sky: '#7d5741', horizon: '#cd9a74', ground: '#7c432b', hill: '#94553a', light: '#dfe7f2', sun: 0.026, glow: 0.45, el: 13, cover: 0.12, cloud: '#d9ab87', shade: '#a87657', hills: 0.13, rough: 0.6, haze: 0.45, motes: 0.3, mote: '#e8b894', stars: 0.05, wind: 0.9 }), ball: { style: 'rock', base: '#b5532c', second: '#7e3318', third: '#e0a37a', glow: '#e59a6c' } },
  { id: 'moon', name: 'Moon', group: 'Planets', sky: make({ sky: '#05070c', horizon: '#0b0e15', ground: '#6b6d72', hill: '#85878c', light: '#ffffff', sun: 0.03, glow: 0.35, el: 20, hills: 0.09, rough: 0.55, stars: 1, giant: 0.55, cloud: '#3f78b4', shade: '#e8eef4' }), ball: { style: 'rock', base: '#9a9da3', second: '#6b6e75', third: '#c9ccd1', glow: '#c9d3e0' } },
  { id: 'saturn', name: 'Saturn', group: 'Planets', sky: make({ sky: '#2a2433', horizon: '#8b7350', ground: '#5d4a34', hill: '#6d593f', light: '#ffe9c2', sun: 0.02, glow: 0.4, el: 12, cover: 0.35, soft: 0.8, scale: 0.5, cloud: '#b79a6d', shade: '#6d593f', stars: 0.7, ring: 1, giant: 0, haze: 0.2 }), ball: { style: 'bands', base: '#d9bd86', second: '#b8945a', third: '#efe0bb', glow: '#e8cf9a', ring: true } },
  { id: 'jupiter', name: 'Jupiter', group: 'Planets', sky: make({ sky: '#1d1a26', horizon: '#7a5642', ground: '#4c382e', hill: '#64483a', light: '#ffe6c4', sun: 0.018, glow: 0.35, el: 22, stars: 0.75, giant: 1, cloud: '#c99a6d', shade: '#8a5238', haze: 0.15, hills: 0.06, rough: 0.5 }), ball: { style: 'bands', base: '#c79468', second: '#8f5a3c', third: '#ecd7bb', glow: '#dfa877' } },
  { id: 'ice', name: 'Ice world', group: 'Planets', sky: make({ sky: '#173754', horizon: '#83b5c9', ground: '#8fb9ca', hill: '#a9cfdc', light: '#eaf8ff', sun: 0.024, glow: 0.6, el: 16, cover: 0.3, soft: 0.8, cloud: '#bfe0ea', shade: '#5f93ab', hills: 0.16, rough: 0.9, snow: 0.3, stars: 0.35 }), ball: { style: 'rock', base: '#8fc7da', second: '#5b97b4', third: '#e8f7fb', glow: '#a8e6f7' } },
  { id: 'venus', name: 'Venus', group: 'Planets', sky: make({ sky: '#8a5b2e', horizon: '#d9a45a', ground: '#6d3f22', hill: '#84502c', light: '#fff0c2', glow: 0.8, el: 26, cover: 0.85, soft: 0.8, cloud: '#e2b878', shade: '#9d6a38', haze: 0.5, wind: 1.1, stars: 0 }), ball: { style: 'bands', base: '#d9a860', second: '#b77f3c', third: '#f2dba8', glow: '#f0c980' } },
  { id: 'nebula', name: 'Nebula', group: 'Deep space', sky: make({ sky: '#0b0a1c', horizon: '#141030', ground: '#070713', light: '#ffd9f0', cloud: '#a14b8c', shade: '#2f6f9f', nebula: 1, stars: 1 }), ball: { style: 'star', base: '#7c4dbd', second: '#c25a9c', third: '#f4d6ff', glow: '#c58cff' } },
  { id: 'core', name: 'Heart of the galaxy', group: 'Deep space', sky: make({ sky: '#0a0b16', horizon: '#2a2026', ground: '#0a0b16', light: '#ffe2b0', cloud: '#c79a62', shade: '#5a4a6a', nebula: 0.75, stars: 1, sun: 0.02, glow: 1.2, el: 8, az: 20 }), ball: { style: 'star', base: '#d9a04e', second: '#a8602c', third: '#fff0c9', glow: '#ffcf86' } },
  { id: 'hole', name: 'Black hole', group: 'Deep space', sky: make({ sky: '#06070d', horizon: '#0c0d18', ground: '#05060b', light: '#ffc27d', cloud: '#5a3a30', shade: '#24304a', nebula: 0.25, stars: 1, hole: 1, az: 24, el: 15 }), ball: { style: 'star', base: '#1a1410', second: '#0a0807', third: '#ffb25e', glow: '#ff9a45', ring: true } },
];
const BY_ID = new Map(ATMOSPHERES.map((a) => [a.id, a]));
/** `space` is a choice too: only stars, whatever the course says. */
export const OPEN_SPACE = 'space';
export const atmosphere = (id: string | null | undefined) => (id ? BY_ID.get(id) : undefined);

/** The atmosphere of a planet: its own, else the one its course gives to all. */
/** With nothing chosen anywhere, `turn` picks one, so that no planet is a bare ball. */
export const lookOf = (own: string | null, course: string | null, turn: number | null = null) => (own === OPEN_SPACE || (!own && course === OPEN_SPACE) ? undefined : atmosphere(own ?? course ?? (turn === null ? null : variedLook(turn))));

export function mixSky(a: Sky, b: Sky, k: number): Sky {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(a) as (keyof Sky)[]) {
    const [x, y] = [a[key], b[key]];
    out[key] = Array.isArray(x) ? x.map((v, i) => v + ((y as RGB)[i] - v) * k) : (x as number) + ((y as number) - (x as number)) * k;
  }
  return out as unknown as Sky;
}

/** Different places one after another, so a course never repeats itself next door. */
const VARIED = ['sunny', 'mars', 'ocean', 'saturn', 'grass', 'aurora', 'desert', 'jupiter', 'sunset', 'ice', 'autumn', 'nebula', 'snow', 'venus', 'moon', 'cloudy'];
export const variedLook = (i: number) => VARIED[i % VARIED.length];

/** 1 = fully at the planet, 0 = back among the stars. `reach` is how far its pages go out. */
export function nearness(distance: number, reach: number): number {
  const k = Math.min(1, Math.max(0, (2.55 * reach - distance) / (0.95 * reach)));
  return k * k * (3 - 2 * k);
}
