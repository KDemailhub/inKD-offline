/**
 * Paints the panoramas in public/skies. Needed only after changing paint.glsl
 * or recipes.mjs; it takes about half an hour on a laptop.
 *
 *   node scripts/skies/make.mjs <debug port of any Chromium> [ids] [balls]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECIPES } from './recipes.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.SKIES_OUT ?? path.join(here, '../../public/skies');
const [, , port = '9444', only = 'all', part = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => { ws.onopen = ok; });
let id = 0; const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } };
const run = async (expression) => {
  const m = await new Promise((ok) => { wait.set(++id, ok); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  if (m.error || m.result.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails.exception?.description).slice(0, 900));
  return m.result.result.value;
};
await run(fs.readFileSync(path.join(here, 'brush.js'), 'utf8'));
await run(`window.__b = __brush(${JSON.stringify(fs.readFileSync(path.join(here, 'paint.glsl'), 'utf8'))}); 0`);
const save = (name, data) => fs.writeFileSync(path.join(out, name), Buffer.from(data, 'base64'));
for (const name of only === 'all' ? Object.keys(RECIPES) : only.split(',')) {
  const r = `const r = ${JSON.stringify(RECIPES[name])};`;
  const t = Date.now();
  // The globe seen from outside: its face, and height over cloud in one grey picture.
  const ball = await run(`(async () => { ${r} const a = await __b(r, 2, 1024, 512, [0, 0, 1024, 512], 4); const h = await __b(r, 3, 1024, 512, [0, 0, 1024, 512], 2); const d = new Uint8ClampedArray(1024 * 1024 * 4); for (let i = 0; i < 1024 * 512; i++) for (let k = 0; k < 3; k++) { d[i * 4 + k] = h.data[i * 4]; d[(i + 1024 * 512) * 4 + k] = h.data[i * 4 + 1]; } return [await __picture(a, 'image/webp', 0.86), await __picture({ data: d, w: 1024, h: 1024 }, 'image/webp', 0.86)]; })()`);
  save(`${name}-ball.webp`, ball[0]); save(`${name}-relief.webp`, ball[1]);
  if (part !== 'balls') {
    const sky = await run(`(async () => { ${r} const a = await __b(r, 0, 4096, 2048, [0, 0, 4096, 2048], 2); const m = new Uint8ClampedArray(2048 * 1024 * 4); for (let y = 0; y < 512; y++) for (let x = 0; x < 2048; x++) { const o = ((y + 512) * 2048 + x) * 4; let s = 0; for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += a.data[((y * 2 + q) * 4096 + x * 2 + p) * 4 + 3]; m[o] = m[o + 1] = m[o + 2] = s / 4; }
      const back = await __picture(a, 'image/webp', 0.88); let colour = null; if (r.cloud[0] > 0 || r.aurora) { const c = await __b(r, 1, 2048, 1024, [0, 512, 2048, 512], 2); for (let i = 0; i < 2048 * 512; i++) m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = c.data[i * 4 + 3]; colour = await __picture(c, 'image/webp', 0.86); } return [back, await __picture({ data: m, w: 2048, h: 1024 }, 'image/webp', 0.9), colour]; })()`);
    save(`${name}.webp`, sky[0]); save(`${name}-mask.webp`, sky[1]); if (sky[2]) save(`${name}-cloud.webp`, sky[2]);
  }
  console.log(name, Math.round((Date.now() - t) / 1000), 's');
}
process.exit();
