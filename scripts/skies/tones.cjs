/** After make.mjs: small stills for the picker, and the colours each sky really has. node tones.cjs <canvas module> <skies folder> <skyTones.ts> */
const fs = require('fs');
const { createCanvas, loadImage } = require(process.argv[2]);
const [, , , dir, out] = process.argv;
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
(async () => {
  if (fs.existsSync(`${dir}/hole.webp`)) {
    // The black hole as it is seen from afar: cut out of its own sky, straight ahead.
    const img = await loadImage(`${dir}/hole.webp`); const a = createCanvas(4096, 2048), ag = a.getContext('2d'); ag.drawImage(img, 0, 0); const src = ag.getImageData(0, 0, 4096, 2048).data;
    const N = 768, c = createCanvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N); const rad = Math.PI / 180, az = 18 * rad, el = 13 * rad, t = Number(process.env.HOLE_VIEW ?? 0.36);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = ((x + 0.5) / N * 2 - 1) * t, Y = (1 - (y + 0.5) / N * 2) * t; const y1 = Y * Math.cos(el) + Math.sin(el), z1 = Y * Math.sin(el) - Math.cos(el); const x2 = X * Math.cos(az) - z1 * Math.sin(az), z2 = X * Math.sin(az) + z1 * Math.cos(az); const l = Math.hypot(x2, y1, z2);
      const u = Math.floor((Math.atan2(x2, -z2) / 2 / Math.PI + 0.5) * 4096) & 4095, v = Math.floor((0.5 - Math.asin(y1 / l) / Math.PI) * 2048); for (let k = 0; k < 4; k++) im.data[(y * N + x) * 4 + k] = src[(v * 4096 + u) * 4 + k];
    }
    g.putImageData(im, 0, 0); fs.writeFileSync(`${dir}/hole-disc.webp`, await c.encode('webp', 90)); if (process.env.HOLE_LOOK) fs.writeFileSync(process.env.HOLE_LOOK, await c.encode('jpeg', 88));
  }
  const lines = [];
  for (const f of fs.readdirSync(dir).filter((x) => /^[a-z]+\.webp$/.test(x))) {
    const id = f.replace('.webp', '');
    const back = await loadImage(`${dir}/${f}`);
    const cloud = fs.existsSync(`${dir}/${id}-cloud.webp`) ? await loadImage(`${dir}/${id}-cloud.webp`) : null;
    const mask = await loadImage(`${dir}/${id}-mask.webp`);
    // The view towards the light, clouds and all: 64 by 36 degrees.
    const [W, H] = [640, 360];
    const c = createCanvas(W, H), g = c.getContext('2d');
    const view = [2048 + (18 - 32) / 360 * 4096, 1024 - 26 / 180 * 2048, 64 / 360 * 4096, 36 / 180 * 2048];
    g.drawImage(back, ...view, 0, 0, W, H);
    if (cloud) {
      const m = createCanvas(W, H), mg = m.getContext('2d'); const up = 26 / 36 * H;
      mg.drawImage(mask, view[0] / 2, (90 - 26) / 90 * 512, view[2] / 2, 26 / 90 * 512, 0, 0, W, up);
      const a = mg.getImageData(0, 0, W, H).data; mg.drawImage(mask, view[0] / 2, 512 + (90 - 26) / 90 * 512, view[2] / 2, 26 / 90 * 512, 0, 0, W, up); const o = mg.getImageData(0, 0, W, H).data;
      const k = createCanvas(W, H), kg = k.getContext('2d'); kg.drawImage(cloud, view[0] / 2, (90 - 26) / 90 * 512, view[2] / 2, 26 / 90 * 512, 0, 0, W, up); const kd = kg.getImageData(0, 0, W, H);
      for (let i = 0; i < kd.data.length; i += 4) kd.data[i + 3] = i / 4 < W * Math.floor(up) ? a[i] * o[i] / 255 : 0;
      kg.putImageData(kd, 0, 0); g.drawImage(k, 0, 0);
    }
    const small = createCanvas(320, 180); small.getContext('2d').drawImage(c, 0, 0, 320, 180); fs.writeFileSync(`${dir}/${id}-still.webp`, await small.encode('webp', 82));
    const d = g.getImageData(0, 0, W, H).data; const lum = [], sum = [0, 0, 0];
    const band = (y0, y1) => { const s = [0, 0, 0]; let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x += 2) { for (let j = 0; j < 3; j++) s[j] += d[(y * W + x) * 4 + j]; n++; } return s.map((v) => +(v / n / 255).toFixed(3)); };
    for (let i = 0; i < d.length; i += 16) { for (let j = 0; j < 3; j++) sum[j] += d[i + j]; lum.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2])); }
    lum.sort((a, b) => a - b); const at = (q) => +lum[Math.floor(q * (lum.length - 1))].toFixed(4);
    lines.push(`  ${id}: { mean: [${sum.map((v) => Math.round(v / lum.length))}], dark: ${at(0.08)}, bright: ${at(0.92)}, high: [${band(0, 40)}], horizon: [${band(232, 262)}], low: [${band(310, 360)}] },`);
  }
  fs.writeFileSync(out, `/** Measured from the panoramas by scripts/skies/tones.cjs: what stands behind a page there. */\ntype RGB = [number, number, number];\nexport const SKY_TONES: Record<string, { mean: RGB; dark: number; bright: number; high: RGB; horizon: RGB; low: RGB }> = {\n${lines.join('\n')}\n};\n`);
})();
