/** Runs in a browser page: paints tiles of a panorama and hands back a picture. */
window.__brush = (source) => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const gl = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
  let kinds = {}, last = "", p = null;
  const prepare = (consts) => {
  const code = source.replace("precision highp float;", consts + "\nprecision highp float;");
  if (consts === last) return; last = consts; if (p) gl.deleteProgram(p); p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; out vec2 v; void main() { v = p; gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, code]]) {
    const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error((gl.isContextLost() ? "lost " : "") + gl.getShaderInfoLog(x));
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
  kinds = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i += 1) { const u = gl.getActiveUniform(p, i); kinds[u.name] = [gl.getUniformLocation(p, u.name), u.type]; }
  };
  const set = (k, v) => { const u = kinds[k]; if (!u) return; const f = { [gl.FLOAT]: () => gl.uniform1f(u[0], v), [gl.INT]: () => gl.uniform1i(u[0], v), [gl.FLOAT_VEC2]: () => gl.uniform2f(u[0], ...v), [gl.FLOAT_VEC3]: () => gl.uniform3f(u[0], ...v), [gl.FLOAT_VEC4]: () => gl.uniform4f(u[0], ...v) }[u[1]]; f(); };
  /** `part`: x, y, w, h in pixels of the full panorama, y from the bottom. */
  return async (recipe, layer, W, H, part, samples, tile = recipe.tile ?? 64) => {
    const r = { ...recipe, ...(layer >= 2 ? { trees: recipe.ballTrees ?? 0, snowline: recipe.ballCap ?? 0 } : {}) };
    prepare([["LAYER", layer], ...["land", "deep", "giant", "ball", "aurora"].map((k) => [k, r[k]])].map(([k, v]) => `#define ${k} ${v}`).join("\n"));
    for (const [k, v] of Object.entries(r)) set(k, v);
    set('size', [W, H]);
    c.width = c.height = tile; gl.viewport(0, 0, tile, tile);
    const [X, Y, w, h] = part; const out = new Uint8ClampedArray(w * h * 4); const buf = new Uint8Array(tile * tile * 4);
    const spots = [[0, 0], [0.25, -0.25], [-0.25, 0.25], [-0.25, -0.25], [0.25, 0.25]].slice(samples > 1 ? 1 : 0, samples > 1 ? samples + 1 : 1);
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        const sum = new Float32Array(tile * tile * 4);
        for (const j of spots) { set('origin', [X + x, Y + y]); set('jitter', j); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, tile, tile, gl.RGBA, gl.UNSIGNED_BYTE, buf); for (let i = 0; i < buf.length; i += 1) sum[i] += buf[i]; }
        for (let b = 0; b < tile && y + b < h; b += 1) for (let a = 0; a < tile && x + a < w; a += 1) { const i = (b * tile + a) * 4, o = ((h - 1 - y - b) * w + x + a) * 4; for (let k = 0; k < 4; k += 1) out[o + k] = sum[i + k] / spots.length; }
      }
      await new Promise((f) => setTimeout(f, 4));
    }
    return { data: out, w, h };
  };
};
window.__picture = async ({ data, w, h }, type, q) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const copy = new Uint8ClampedArray(data); for (let i = 3; i < copy.length; i += 4) copy[i] = 255;
  c.getContext('2d').putImageData(new ImageData(copy, w, h), 0, 0);
  const b = await new Promise((f) => c.toBlob(f, type, q)); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
};
