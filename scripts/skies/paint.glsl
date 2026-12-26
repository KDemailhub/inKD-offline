#version 300 es
// Paints one direction of a panorama. Slow on purpose: it runs once, when the
// pictures in public/skies are made, never in the program itself.
precision highp float; precision highp int;
uniform vec2 size, origin, jitter; // layer, land, deep, giant and ball are set as constants, so each picture gets a small program
uniform vec4 sun;      // azimuth, elevation (degrees), strength, size
uniform vec3 betaR, betaM, tint; uniform float mieG, exposure, night;
// 0 none 1 hills 2 dunes 3 craters 4 water 5 sea of cloud 6 ice
uniform vec4 relief;   // height, frequency, distance where it starts, sharpness
uniform vec3 soil, soil2, rock, top; uniform float snowline, fog, trees; uniform vec3 leafA, leafB, leafC;
uniform vec4 cloud;    // cover, base, thickness, scale
uniform vec3 cloudTint; uniform float cloudDense, cirrus;
// 0 no 1 nebula 2 heart of the galaxy 3 black hole
uniform float stars, milky; uniform vec4 giantAt; uniform float ring, seed;
uniform vec3 ballA, ballB, ballC, ballD;
in vec2 v; out vec4 o;
#define PI 3.14159265
uint h1(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
float rnd(ivec3 p) { return float(h1(uint(p.x) + h1(uint(p.y) + h1(uint(p.z) + uint(int(seed)))))) / 4294967295.0; }
vec3 rnd3(ivec3 p) { uint a = h1(uint(p.x) + h1(uint(p.y) + h1(uint(p.z) + uint(int(seed))))); uint b = h1(a + 1u), c = h1(a + 2u); return vec3(a, b, c) / 4294967295.0; }
float noise(vec3 x) { vec3 i = floor(x), f = x - i; ivec3 p = ivec3(i); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(rnd(p), rnd(p + ivec3(1, 0, 0)), f.x), mix(rnd(p + ivec3(0, 1, 0)), rnd(p + ivec3(1, 1, 0)), f.x), f.y), mix(mix(rnd(p + ivec3(0, 0, 1)), rnd(p + ivec3(1, 0, 1)), f.x), mix(rnd(p + ivec3(0, 1, 1)), rnd(p + ivec3(1, 1, 1)), f.x), f.y), f.z); }
const mat3 R3 = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float fbm(vec3 p, int n) { float s = 0.0, a = 0.5, t = 0.0; for (int i = 0; i < n; i++) { s += a * noise(p); t += a; a *= 0.5; p = R3 * p * 2.02 + 3.1; } return s / t; }
vec3 noised(vec2 x) { vec2 i = floor(x), f = x - i; vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0); ivec3 p = ivec3(ivec2(i), 7);
  float a = rnd(p), b = rnd(p + ivec3(1, 0, 0)), c = rnd(p + ivec3(0, 1, 0)), d = rnd(p + ivec3(1, 1, 0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx)); }
float worley(vec3 x) { ivec3 p = ivec3(floor(x)); vec3 f = fract(x); float m = 1.0; for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 r = vec3(i, j, k) + rnd3(p + ivec3(i, j, k)) - f; m = min(m, dot(r, r)); } return 1.0 - sqrt(m); }
vec3 toward(float az, float el) { return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
vec3 sunDir() { return toward(radians(sun.x), radians(sun.y)); }

/* ---- air ---- */
const float RE = 6371e3, RA = 6451e3;
vec2 hit(vec3 ro, vec3 rd, float r) { float b = dot(ro, rd), h = b * b - dot(ro, ro) + r * r; if (h < 0.0) return vec2(1e9, -1e9); h = sqrt(h); return vec2(-b - h, -b + h); }
// Ozone takes the green out of low sunlight; without it evenings turn lemon yellow.
const vec3 OZ = vec3(0.85, 2.3, 0.11) * 1e-6; uniform float ozone, treeline;
float high(float h) { return max(0.0, 1.0 - abs(h - 25000.0) / 15000.0); }
vec3 through(vec3 p, vec3 l) { float t = hit(p, l, RA).y / 16.0; vec3 d = vec3(0.0); for (int i = 0; i < 16; i++) { float h = length(p + l * (float(i) + 0.5) * t) - RE; d += vec3(exp(-max(h, -2000.0) / vec2(8000.0, 1600.0)), high(h)) * t; } return exp(-betaR * d.x - betaM * 1.1 * d.y - OZ * ozone * d.z); }
vec3 air(vec3 rd) {
  vec3 ro = vec3(0.0, RE + 60.0, 0.0), l = sunDir(); rd.y = max(rd.y, 0.0015); rd = normalize(rd);
  float t = hit(ro, rd, RA).y, st = t / 28.0, mu = dot(rd, l); vec3 od = vec3(0.0); vec3 r = vec3(0.0), m = vec3(0.0), amb = vec3(0.0);
  for (int i = 0; i < 28; i++) { vec3 p = ro + rd * (float(i) + 0.5) * st; float h = length(p) - RE; vec2 d = exp(-h / vec2(8000.0, 1600.0)) * st; od += vec3(d, high(h) * st); vec3 a = exp(-betaR * od.x - betaM * 1.1 * od.y - OZ * ozone * od.z); vec3 s = a * through(p, l); r += s * d.x; m += s * d.y; amb += a * (d.x * betaR + d.y * betaM); }
  float g = mieG, pr = 0.0597 * (1.0 + mu * mu), pm = 0.1194 * (1.0 - g * g) * (1.0 + mu * mu) / ((2.0 + g * g) * pow(max(1e-4, 1.0 + g * g - 2.0 * g * mu), 1.5));
  return ((r * betaR * pr + m * betaM * pm) + amb * 0.028 * smoothstep(-0.12, 0.5, l.y)) * sun.z * tint;
}
vec3 sunlight() { return through(vec3(0.0, RE + 200.0, 0.0), sunDir()) * sun.z * 0.16 * tint; }

/* ---- stars and deep space ---- */
vec3 starfield(vec3 d, float many) {
  // One star at most in each square of a cube round the viewer: no seams, no crowding at the poles.
  vec3 a = abs(d); int face = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2; vec3 q = face == 0 ? d.yzx : face == 1 ? d.zxy : d.xyz; int side = q.z > 0.0 ? face : face + 3; vec2 uv = q.xy / abs(q.z); vec3 c = vec3(0.0);
  for (int k = 0; k < 4; k++) { float n = 9.0 + float(k) * float(k) * 13.0 + float(k) * 9.0; vec2 g = uv * n; ivec2 i = ivec2(floor(g)); vec3 r = rnd3(ivec3(i, side * 31 + k * 7)), s = rnd3(ivec3(i, side * 31 + k * 7 + 3)); if (r.x > many * 0.085) continue;
    vec2 off = (vec2(i) + 0.15 + 0.7 * s.xy - g) / n; float px = length(off) / (1.0 + dot(uv, uv) * 0.35) * 652.0; float mag = (0.07 + 0.35 * r.y * r.y + 3.0 * pow(r.y, 12.0)) * (k == 0 ? 1.5 : 1.0); vec3 hue = mix(vec3(1.0, 0.76, 0.55), vec3(0.62, 0.77, 1.0), r.z);
    c += hue * mag * (exp(-px * px * 1.1) + 0.03 * exp(-px * 0.6) * step(0.9, mag)); }
  return c;
}
vec3 milkyway(vec3 d, float bright) {
  vec3 n = normalize(vec3(0.42, 0.72, 0.36)); float b = dot(d, n); vec3 c = normalize(vec3(0.35, 0.18, -1.0)); c = normalize(c - n * dot(c, n)); float along = dot(d, c);
  float core = exp(-pow(b / 0.20, 2.0)) * (0.25 + 1.1 * smoothstep(-0.4, 1.0, along)) + 1.5 * exp(-pow(b / 0.17, 2.0) - pow((1.0 - along) / 0.16, 1.0));
  float w = fbm(d * 3.0 + 4.0, 6), dust = smoothstep(0.40, 0.68, fbm(d * 5.0 + w * 2.0, 7)) * exp(-pow((b + (w - 0.5) * 0.18) / 0.075, 2.0));
  vec3 glow = mix(vec3(0.55, 0.62, 0.85), vec3(1.0, 0.80, 0.58), clamp(core * 0.75, 0.0, 1.0)) * core * (0.35 + 1.1 * pow(fbm(d * 7.0 + w, 6), 1.6));
  glow *= 1.0 - 0.88 * dust; glow += vec3(0.75, 0.22, 0.32) * pow(fbm(d * 9.0 + 30.0, 5), 5.0) * core * 1.6;
  return glow * bright + starfield(normalize(d + 0.0001), 0.5) * core * bright * 0.5;
}
vec3 nebula(vec3 d) {
  vec3 q = d * 1.25 + 3.0; vec3 w = vec3(fbm(q + 1.7, 5), fbm(q + 9.2, 5), fbm(q + 4.4, 5)) - 0.5; vec3 p = q + w * 1.5; vec3 w2 = vec3(fbm(p * 1.7 + 8.0, 6), fbm(p * 1.7 + 2.8, 6), fbm(p * 1.7 + 5.1, 6)) - 0.5; p += w2 * 0.9;
  float a = fbm(p * 1.3, 9), b = fbm(p * 1.1 + 13.0, 9), ridge = 1.0 - abs(fbm(p * 2.6 + 21.0, 8) * 2.0 - 1.0), dust = smoothstep(0.46, 0.66, fbm(p * 2.1 + 40.0, 9));
  vec3 c = soil * pow(smoothstep(0.34, 0.82, a), 2.4) * 0.95 + soil2 * pow(smoothstep(0.36, 0.84, b), 2.4) * 0.9 + top * pow(ridge, 12.0) * smoothstep(0.46, 0.74, a) * 0.42;
  c *= mix(1.0, 0.13, dust); c += rock * pow(dust, 2.0) * 0.07;
  float hot = pow(smoothstep(0.52, 0.8, a * b * 2.05), 2.0); return c + top * hot * 0.16;
}
vec3 deepSky(vec3 d) {
  vec3 c = vec3(0.0026, 0.0032, 0.0062);
  if (deep == 1) { c += nebula(d); c += starfield(d, 0.34) * 0.9; }
  if (deep == 2) { vec3 n = normalize(vec3(0.10, 1.0, 0.16)); float b = dot(d, n); vec3 k = toward(radians(sun.x), radians(sun.y)); float al = dot(d, k);
    float w = fbm(d * 3.0 + 2.0, 7); float bulge = exp(-acos(clamp(al, -1.0, 1.0)) * 5.0); float disc = exp(-pow(b / 0.19, 2.0)) * (0.32 + smoothstep(-0.5, 1.0, al));
    float dust = smoothstep(0.42, 0.66, fbm(d * vec3(4.0, 7.0, 4.0) + w * 2.2, 8)) * exp(-pow((b - (w - 0.5) * 0.22) / 0.10, 2.0));
    vec3 g = mix(vec3(0.62, 0.55, 0.72), vec3(1.0, 0.76, 0.48), clamp(bulge * 1.7 + 0.25, 0.0, 1.0)) * (disc * 0.30 * (0.4 + 1.2 * pow(fbm(d * 8.0 + w * 2.0, 7), 1.7)) + bulge * 1.25);
    c += g * (1.0 - 0.90 * dust) + vec3(0.9, 0.3, 0.36) * pow(fbm(d * 10.0 + 7.0, 5), 5.0) * disc * 1.8; c += starfield(d, 0.75) * (0.8 + disc); c += starfield(normalize(d.zxy), 0.9) * disc * 0.8; }
  if (deep == 3) { c += nebula(d) * 0.16; c += milkyway(d, 0.12); c += starfield(d, 0.4); }
  return c;
}
vec3 blackhole(vec3 d) {
  // Light is followed on its bent path round the hole (Schwarzschild), as it would really travel.
  vec3 c = toward(radians(sun.x), radians(sun.y)); vec3 rx = normalize(cross(vec3(0, 1, 0), c)), ry = cross(c, rx); float tilt = radians(9.0), roll = radians(-14.0);
  float dist = 26.0; vec3 l = vec3(dot(d, rx), dot(d, ry), -dot(d, c)); l.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * l.xy;
  vec3 pos = vec3(0.0, sin(tilt), cos(tilt)) * dist; vec3 f = -normalize(pos), r = vec3(1, 0, 0), u = cross(r, f) * 1.0; u = cross(f, r) * -1.0; u = normalize(cross(r, f)); vec3 vel = normalize(r * l.x + u * l.y + f * -l.z);
  if (l.z > -0.30) return deepSky(d);
  float h2 = dot(cross(pos, vel), cross(pos, vel)); vec3 col = vec3(0.0); float keep = 1.0; bool gone = false;
  for (int i = 0; i < 900; i++) { float R = length(pos); if (R < 1.0) { gone = true; break; } if (R > 34.0 && dot(pos, vel) > 0.0) break; float st = clamp(R * 0.045, 0.012, 0.6); vec3 was = pos;
    vel += -1.5 * h2 * pos / pow(R, 5.0) * st; pos += vel * st;
    if (was.y * pos.y < 0.0) { vec3 p = mix(was, pos, was.y / (was.y - pos.y)); float q = length(p.xz); if (q > 2.5 && q < 11.5) { float a = atan(p.z, p.x); float spin = a + 9.0 / pow(q, 0.75);
      float fine = fbm(vec3(cos(spin) * q * 0.7, q * 5.0, sin(spin) * q * 0.7), 6), broad = fbm(vec3(q * 1.7, cos(spin) * 1.3, sin(spin) * 1.3), 4); float lane = smoothstep(0.24, 0.74, fine * 0.62 + broad * 0.44);
      float edge = smoothstep(2.5, 3.1, q) * smoothstep(11.5, 6.0, q); float hot = pow(3.1 / q, 1.9); vec3 dirv = normalize(vec3(-p.z, 0.0, p.x)) * sqrt(0.5 / max(q - 1.0, 0.6)); float dop = pow(1.0 / (1.0 + dot(dirv, normalize(vel)) * 0.85), 2.6);
      vec3 heat = mix(vec3(1.0, 0.33, 0.08), vec3(1.0, 0.80, 0.55), clamp(hot * dop * 0.75, 0.0, 1.0)); float dens = edge * (0.12 + 0.88 * lane); col += keep * heat * hot * dop * dens * 1.7; keep *= 1.0 - dens * 0.72; } }
    if (keep < 0.01) break; }
  if (!gone) { vec3 b = normalize(vel); vec3 e = r * dot(b, r) + u * dot(b, u) + f * dot(b, f); vec2 xy = vec2(dot(b, r), dot(b, u)); xy = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * xy; vec3 back = normalize(rx * xy.x + ry * xy.y + c * dot(b, f)); col += deepSky(back) * keep; }
  float off = acos(clamp(dot(d, c), -1.0, 1.0)); col += vec3(1.0, 0.55, 0.25) * 0.05 * exp(-off * 5.5); return col;
}

/* ---- giants on the sky ---- */
vec3 bandsOf(vec3 n, float s) {
  float w = fbm(n * vec3(3.0, 9.0, 3.0) + s, 6) - 0.5; float curl = fbm(n * vec3(9.0, 22.0, 9.0) + w * 5.0 + s, 7) - 0.5; float lat = n.y + w * 0.055 + curl * 0.030;
  float a = noise(vec3(lat * 9.0 + s, 1.5, 2.5)), b = noise(vec3(lat * 23.0 + s, 7.5, 3.5)), c = noise(vec3(lat * 52.0, 3.5, s)); float k = clamp(a * 0.6 + b * 0.32 + c * 0.16 + curl * 0.35, 0.0, 1.0);
  vec3 col = mix(ballB, ballA, smoothstep(0.22, 0.52, k)); col = mix(col, ballC, smoothstep(0.50, 0.78, k)); return col * (0.9 + 0.35 * curl);
}
vec3 spot(vec3 n, vec3 col, float s) { vec3 at = normalize(vec3(-0.25, -0.38, 1.0)); vec3 e = normalize(cross(vec3(0, 1, 0), at)), u = cross(at, e); vec2 q = vec2(dot(n - at, e), dot(n - at, u)) / vec2(0.21, 0.115); float r = length(q); if (dot(n, at) < 0.0) return col; float turn = atan(q.y, q.x) + r * 5.0; float sw = fbm(vec3(cos(turn) * r * 2.0, sin(turn) * r * 2.0, s), 5); return mix(mix(col, ballC, smoothstep(1.55, 1.05, r) * 0.55), mix(ballD, ballC, 0.22 + 0.55 * smoothstep(0.42, 0.7, sw)) * (0.7 + 0.5 * sw), smoothstep(1.08, 0.70, r)); }
vec4 earthAt(vec3 n) { vec3 q = n * 1.55 + seed; float w = fbm(q * 1.4 + 5.0, 6); float h = fbm(q + (w - 0.5) * 0.9, 9); float land_ = smoothstep(0.505, 0.518, h); float lat = abs(n.y);
  vec3 sea = mix(ballA * 0.42, ballA, smoothstep(0.36, 0.51, h)); float dry = smoothstep(0.40, 0.60, fbm(n * 3.1 + 11.0, 6) + (0.22 - abs(lat - 0.36)) * 0.5); vec3 g = mix(ballB, ballD, dry); g = mix(g, ballD * 0.62, smoothstep(0.56, 0.66, h)); g *= 0.72 + 0.56 * fbm(n * 22.0, 6);
  vec3 c = mix(sea, g, land_); c = mix(c, ballC, smoothstep(0.90, 0.95, lat + (h - 0.5) * 0.35)); return vec4(c, h * land_); }
float earthClouds(vec3 n) { vec3 q = n.yzx * 2.1 + vec3(3.7, 11.3, 27.9) + seed * 0.37; vec3 w = vec3(fbm(q, 5), fbm(q + 5.0, 5), fbm(q + 9.0, 5)) - 0.5; float a = fbm(q * vec3(1.8, 1.0, 1.0) + w * 2.4, 9); return smoothstep(0.49, 0.74, a); }
vec3 giantSky(vec3 d, vec3 col, vec3 lightDir) {
  vec3 c = toward(radians(giantAt.x), radians(giantAt.y)); float R = sin(radians(giantAt.z)); float b = dot(d, c), h = b * b - 1.0 + R * R; float px = 0.0016;
  float s = acos(clamp(b, -1.0, 1.0)) - asin(R);
  if (b > 0.0) {
    vec3 n = normalize(d * (b - sqrt(max(h, 0.0))) - c); vec3 e = normalize(cross(vec3(0.16, 1, 0.1), -c)), u = cross(-c, e); vec3 m = vec3(dot(n, e), dot(n, u), dot(n, -c)); float day = smoothstep(-0.06, 0.34, dot(n, lightDir)); float rim = 1.0 - max(0.0, dot(n, -d)); vec3 g;
    if (giant == 1) { vec4 k = earthAt(m); float cl = earthClouds(m); vec3 hv = normalize(lightDir - d); g = mix(k.rgb, vec3(0.93), cl * 0.94) * day * 1.15; g += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, hv), 0.0), 60.0) * (1.0 - step(0.001, k.a)) * (1.0 - cl) * 0.5; g += vec3(0.30, 0.55, 1.0) * pow(rim, 2.6) * day * 1.1; }
    else { g = spot(m, bandsOf(m, seed), seed) * day * 0.92; g *= 1.0 - 0.45 * pow(rim, 3.0); }
    col = mix(col, g * giantAt.w, smoothstep(px, -px, s));
    if (giant == 1) col += vec3(0.28, 0.52, 1.0) * exp(-max(s, 0.0) * 95.0) * step(0.0, s) * 0.35 * smoothstep(-0.4, 0.4, dot(normalize(d - c * b), lightDir));
  }
  return col;
}
vec4 ringSky(vec3 d) {
  vec3 n = normalize(vec3(0.24, 0.90, 0.36)), c = vec3(-0.65, -1.25, -1.5); float t = dot(c, n) / dot(d, n); if (t <= 0.0) return vec4(0.0); float r = length(d * t - c); float x = (r - 2.1) / 5.4; if (x < 0.0 || x > 1.0) return vec4(0.0);
  float a = noise(vec3(r * 5.0, 1.0, 2.0)) * 0.45 + noise(vec3(r * 17.0, 3.0, 2.0)) * 0.3 + noise(vec3(r * 61.0, 5.0, 2.0)) * 0.2 + noise(vec3(r * 170.0, 5.0, 8.0)) * 0.12; a = smoothstep(0.18, 0.74, a) * smoothstep(0.0, 0.10, x) * smoothstep(1.0, 0.94, x);
  a *= 1.0 - 0.93 * smoothstep(0.022, 0.012, abs(x - 0.63)); a *= 1.0 - 0.75 * smoothstep(0.006, 0.003, abs(x - 0.86)); return vec4(mix(ballB, ballC, noise(vec3(r * 3.0, 9.0, 1.0))) * (0.55 + 0.6 * noise(vec3(r * 40.0, 2.0, 1.0))), a * 0.92);
}

/* ---- clouds with depth ---- */
float dense(vec3 p, bool full) {
  float alt = length(p) - RE, h = (alt - cloud.y) / cloud.z; if (h < 0.0 || h > 1.0) return 0.0; vec3 q = vec3(p.x, alt, p.z) / cloud.w + seed; float large = fbm(q * 0.36 + 7.0, 3);
  float shape = fbm(q, 4); float w = worley(q * 1.7) * 0.625 + worley(q * 3.5) * 0.25 + worley(q * 7.3) * 0.125; shape = shape * 0.62 + w * 0.42; float cov = mix(0.80, 0.33, cloud.x); float prof = smoothstep(0.0, 0.10, h) * smoothstep(1.0, 0.35, h);
  float d = shape * (0.72 + 0.56 * large) * prof - cov * mix(1.0, 0.8, prof); if (d <= 0.0) return 0.0; if (full) { float w2 = worley(q * 15.0) * 0.6 + worley(q * 31.0) * 0.4; d -= w2 * 0.085 * (1.0 - clamp(d * 4.0, 0.0, 1.0)); } return clamp(d * 5.5, 0.0, 1.0) * cloudDense;
}
#if aurora
// Curtains of light: thin folded sheets, seen through a hundred kilometres of height.
vec4 clouds(vec3 rd) {
  if (rd.y < 0.01) return vec4(0.0); vec3 col = vec3(0.0);
  for (int i = 0; i < 160; i++) { float k = (float(i) + rnd(ivec3(gl_FragCoord.xy, i))) / 160.0; float alt = 1.0 + k * 1.9; float t = alt / (rd.y + 0.10); vec2 p = rd.xz * t + vec2(seed * 0.31, 2.6); vec2 w = vec2(fbm(vec3(p * 0.34, 2.0), 4), fbm(vec3(p * 0.34, 9.0), 4)) - 0.5; vec2 q = p * vec2(0.62, 0.40) + w * 3.4; float n = fbm(vec3(q, 5.0), 3) + 0.05 * noise(vec3(q * 9.0, 1.0)); float line = exp(-pow((n - 0.5) * 15.0, 2.0)); float where_ = smoothstep(0.24, 0.52, fbm(vec3(p * 0.21 + 3.0, 8.0), 3)); float fold = 0.45 + 0.9 * noise(vec3(p * 7.0 + w * 9.0, 4.0));
    vec3 c = mix(vec3(0.10, 1.0, 0.46), vec3(0.34, 0.24, 0.95), smoothstep(0.22, 0.85, k)); c = mix(vec3(0.75, 0.25, 0.55), c, smoothstep(0.0, 0.05, k)); col += c * line * where_ * fold * exp(-k * 3.0) * smoothstep(0.0, 0.03, k) / 160.0; }
  col *= 9.0 * smoothstep(0.01, 0.20, rd.y); float a = clamp(max(col.r, max(col.g, col.b)) * 1.15, 0.0, 0.92); return vec4(col * 0.42, a);
}
#else
vec4 clouds(vec3 rd) {
  if (cloud.x <= 0.0 || rd.y < 0.012) return vec4(0.0); vec3 ro = vec3(0.0, RE + 60.0, 0.0), l = sunDir(); if (l.y < 0.04) l = normalize(vec3(l.x, 0.06, l.z)); float t0 = hit(ro, rd, RE + cloud.y).y, t1 = hit(ro, rd, RE + cloud.y + cloud.z).y; t1 = min(t1, t0 + cloud.z * 9.0); int N = 90; float st = (t1 - t0) / float(N); float t = t0 + st * rnd(ivec3(gl_FragCoord.xy, 3)); 
  float mu = dot(rd, l); float ph = mix(0.0796 * (1.0 - 0.64) / pow(1.0 + 0.64 - 1.6 * mu, 1.5) , 0.0796 * (1.0 - 0.06) / pow(1.06 + 0.5 * mu, 1.5), 0.45) * 6.0; vec3 sl = sunlight() * 1.55 + 0.0, up = air(vec3(0.05, 1.0, 0.0)), low = air(normalize(vec3(rd.x, 0.03, rd.z)));
  vec3 col = vec3(0.0); float tr = 1.0; float far = 0.0, w = 0.0;
  for (int i = 0; i < N; i++) { vec3 p = ro + rd * t; float d = dense(p, true); if (d > 0.001) { float od = 0.0; float ls = cloud.z * 0.055; vec3 q = p; for (int j = 0; j < 7; j++) { q += l * ls; od += dense(q, j < 3) * ls; ls *= 1.55; } float sig = 0.012;
        float beer = exp(-od * sig) * 0.75 + exp(-od * sig * 0.22) * 0.32; float powder = 1.0 - 0.72 * exp(-d * st * sig * 6.0); float h = clamp((length(p) - RE - cloud.y) / cloud.z, 0.0, 1.0); vec3 s = (sl * beer * ph * powder + mix(low * 0.22 + up * 0.62, up * 1.35, h) * 0.70) * cloudTint; float a = 1.0 - exp(-d * st * sig); col += tr * a * s; far += t * a * tr; w += a * tr; tr *= 1.0 - a; if (tr < 0.01) break; } t += st; }
  float al = 1.0 - tr; if (w > 0.0) { float haze = 1.0 - exp(-far / w * 0.0000185 * (1.0 + fog * 6000.0)); col = mix(col, low * al, clamp(haze, 0.0, 1.0)); } al *= smoothstep(0.012, 0.055, rd.y); return vec4(col * (al / max(1.0 - tr, 1e-4)), al);
}
#endif
float cirri(vec3 rd) { if (cirrus <= 0.0 || rd.y < 0.01) return 0.0; vec2 q = rd.xz / (rd.y + 0.10); vec3 p = vec3(q * vec2(0.55, 1.5), 3.0) + fbm(vec3(q * 0.7, 1.0), 4) * 1.6; float a = fbm(p, 8); float b = fbm(vec3(q * vec2(2.2, 9.0), 5.0) + a * 3.0, 6); return cirrus * smoothstep(0.46, 0.80, a * 0.72 + b * 0.32) * smoothstep(0.01, 0.16, rd.y); }

/* ---- land ---- */
vec2 leaves(vec2 p, out float id) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); float best = 9.0; id = 0.0; float hgt = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 r = rnd3(ivec3(i + ivec2(x, y), 5)); vec2 q = vec2(x, y) + 0.15 + 0.7 * r.xy - f; float w = 0.42 + 0.34 * r.z; float e = dot(q, q) / (w * w); float h = (0.65 + 0.55 * r.z) * sqrt(max(0.0, 1.0 - e)); if (h > hgt) { hgt = h; id = r.x * 0.5 + r.y * 0.5; } } return vec2(hgt, 0.0); }
float crater(vec2 p, int k) { ivec2 i = ivec2(floor(p)); vec2 f = fract(p); float h = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 r = rnd3(ivec3(i + ivec2(x, y), 40 + k)); if (r.z < 0.35) continue; vec2 q = vec2(x, y) + 0.25 + 0.5 * r.xy - f; float R = 0.14 + 0.30 * r.z * r.z; float e = length(q) / R; h += R * (e < 1.0 ? (e * e * 0.55 - 0.42) : 0.13 * exp(-(e - 1.0) * 3.6)); } return h; }
float ground(vec2 p, int oct) {
  float away = length(p); float rise = smoothstep(relief.z, relief.z * 5.5, away); 
  if (land == 2) { vec2 q = p / 520.0 * relief.y; q += (vec2(noised(q * 0.5).x, noised(q * 0.5 + 9.0).x) - 0.5) * 1.8; float h = 0.0, a = 1.0; for (int i = 0; i < 4; i++) { float n = noised(q * vec2(0.8, 1.25)).x; float r = 1.0 - abs(n * 2.0 - 1.0); h += a * pow(r, 1.35); a *= 0.34; q = mat2(0.86, 0.5, -0.5, 0.86) * q * 2.1 + 5.0; } return (h - 0.4) * relief.x * (0.10 + 0.90 * rise) + noised(p * 0.02).x * 3.0; }
  if (land == 3) { float h = 0.0; vec2 q = p / 900.0; h += crater(q, 0) * 230.0 + crater(q * 2.7 + 3.0, 1) * 85.0 + crater(q * 7.9 + 8.0, 2) * 30.0; if (oct > 7) h += crater(q * 26.0 + 1.0, 3) * 9.0 + crater(q * 79.0, 4) * 2.7; vec2 m = p * relief.y / 2600.0; float a = 1.0, s = 0.0; vec2 d = vec2(0.0); for (int i = 0; i < oct; i++) { vec3 n = noised(m); d += n.yz; s += a * n.x / (1.0 + dot(d, d)); a *= 0.5; m = mat2(1.6, -1.2, 1.2, 1.6) * m; } return h * (0.35 + 0.65 * rise) + s * relief.x * rise + noised(p * 0.03).x * 1.2; }
  if (land == 5) { vec3 q = vec3(p / 5200.0, 1.0); float w = fbm(q * 0.8 + 3.0, 4); float h = fbm(q * vec3(1.0, 2.1, 1.0) + w * 1.6, 7); float b = 1.0 - abs(2.0 * fbm(q * vec3(2.4, 5.0, 1.0) + w * 2.0, 6) - 1.0); return (h * 0.75 + b * 0.3) * relief.x - relief.x * 0.9; }
  vec2 q = p * relief.y / 2400.0 + seed; float a = 1.0, s = 0.0; vec2 d = vec2(0.0); for (int i = 0; i < oct; i++) { vec3 n = noised(q); d += n.yz; float v_ = n.x; if (relief.w > 0.5) v_ = mix(v_, 1.0 - abs(2.0 * n.x - 1.0), relief.w - 0.5); s += a * v_ / (1.0 + dot(d, d) * relief.w); a *= 0.5; q = mat2(1.6, -1.2, 1.2, 1.6) * q; }
  return s * relief.x * rise * (0.55 + 0.7 * smoothstep(relief.z * 3.0, relief.z * 16.0, away)) + (noised(p * 0.004 + 3.0).x - 0.5) * 16.0 * smoothstep(40.0, 400.0, away) + noised(p * 0.02).x * 1.2;
}
float wood(vec2 p) { return trees <= 0.0 ? 0.0 : step(0.5, noised(floor(p / 11.0) * 0.023 + 4.0).x * 0.62 + noised(floor(p / 11.0) * 0.11).x * 0.38 - 0.14 + trees * 0.30 - 0.5 * smoothstep(2700.0, 2100.0, length(p) + 300.0 * (noised(p * 0.0045 + 21.0).x - 0.5))); }
float height(vec2 p, int oct) { float h = ground(p, oct); float w = wood(p); if (w > 0.0) { float id; vec2 q = p + (vec2(noised(p * 0.42).x, noised(p * 0.42 + 7.0).x) - 0.5) * 4.6; h += (leaves(q / 11.0, id).x * 11.5 + 3.2 * noised(p * 0.75).x) * w * step(h, relief.x * treeline); } return h; }
vec3 leafOf(float id) { return id < 0.40 ? mix(leafA, leafB, id / 0.40) : mix(leafB, leafC, (id - 0.40) / 0.60); }
vec3 skyFor(vec3 rd) { vec3 c = air(rd) * (1.0 - night) + night * (tint * mix(vec3(0.030, 0.045, 0.075), vec3(0.006, 0.010, 0.024), pow(clamp(rd.y, 0.0, 1.0), 0.45)) + air(rd)); return c; }

vec4 base(vec3 d) {
  vec3 l = sunDir(); vec3 col;
  if (deep == 3) return vec4(blackhole(d), 1.0);
  if (deep > 0) return vec4(deepSky(d), 1.0);
  col = skyFor(d); float under = 0.0; vec3 up = vec3(d.x, max(d.y, 0.0), d.z);
  float dayl = clamp(dot(col, vec3(0.33)) * exposure * 3.0, 0.0, 1.0);
  if (stars > 0.0) col += (starfield(normalize(up + vec3(0.0, 1e-4, 0.0)), 0.42) + milkyway(normalize(up + vec3(0.0, 1e-4, 0.0)), milky)) * stars * smoothstep(-0.01, 0.20, d.y) * (1.0 - dayl);
  if (giant > 0) col = giantSky(d, col, l) + (betaM.x > 2e-7 ? air(d) * 0.35 : vec3(0.0));
  if (ring > 0.0) { vec4 r = ringSky(d); col = mix(col, r.rgb * 0.85, r.a * ring * smoothstep(-0.02, 0.12, d.y)); }
  float off = acos(clamp(dot(d, l), -1.0, 1.0)); vec3 sc = through(vec3(0.0, RE + 60.0, 0.0), l) * tint;
  float disc = smoothstep(sun.w * 1.12, sun.w * 0.88, off); if (night > 0.5) { vec3 e = normalize(cross(vec3(0, 1, 0), l)), u = cross(l, e); vec2 q = vec2(dot(d, e), dot(d, u)) / sun.w; float z = sqrt(max(0.0, 1.0 - dot(q, q))); vec3 n = vec3(q, z); float mare = fbm(n * 1.9 + 3.0, 7); col = mix(col, vec3(0.95, 0.94, 0.90) * (0.34 + 0.9 * smoothstep(0.32, 0.66, mare)) * 1.1, disc * step(0.001, sun.w)); col += vec3(0.6, 0.7, 0.95) * (0.10 * exp(-off * 9.0) + 0.30 * exp(-off * 38.0)); }
  else if (sun.w > 0.0) { col += sc * (disc * 9.0 + 0.9 * exp(-max(0.0, off - sun.w) * 60.0) + 0.10 * exp(-off * 9.0)) * min(1.0, sun.z / 12.0); }
  if (cirrus > 0.0) { float c = cirri(d); vec3 lit = sunlight() * (0.55 + 0.9 * pow(max(dot(d, l), 0.0), 6.0)) + skyFor(vec3(0, 1, 0)) * 0.9; col = mix(col, lit * cloudTint, c * 0.8); }
  // Land
  vec3 ro = vec3(0.0, land == 5 ? 900.0 : 38.0, 0.0); if (land > 0 && land != 4) { ro.y += max(0.0, height(vec2(0.0), 6)); }
  if (land == 4 && d.y < -0.0004) {
    float t = -ro.y * 0.55 / d.y; vec2 p = d.xz * t; float fade = exp(-t * 0.0011); vec2 g = vec2(0.0); float a = 0.30, f = 0.05; vec2 q = p; for (int i = 0; i < 7; i++) { vec3 n = noised(q * f + float(i) * 7.3); float cut = exp(-t * f * 0.012); g += n.yz * a * cut * 0.17; a *= 0.80; f *= 1.92; q = mat2(0.8, 0.6, -0.6, 0.8) * q; }
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); vec3 r = reflect(d, n); r.y = abs(r.y) + 0.004; float fr = 0.02 + 0.98 * pow(1.0 - max(dot(-d, n), 0.0), 5.0); fr = min(fr, 0.75); vec4 cl = vec4(0.0); if (cloud.x > 0.0) { float c = smoothstep(1.0 - cloud.x * 0.9, 1.05, fbm(vec3(r.xz / (r.y + 0.12) * 1.3, 2.0), 4) + 0.12); cl = vec4(sunlight() * 0.8 + skyFor(vec3(0, 1, 0)), c * 0.35); } vec3 sk = mix(skyFor(normalize(r)), cl.rgb, cl.a);
    vec3 deepc = soil * (0.35 + 0.65 * sunlight() * 0.35) * 0.55 + soil2 * 0.10 * max(0.0, g.x + g.y + 0.4) * sunlight() * 0.4; col = mix(deepc, sk, fr); float sp = max(dot(normalize(r), l), 0.0); float rough = 0.0009 + 0.010 * (1.0 - fade); col += sunlight() * 5.0 * exp((sp - 1.0) / rough) * 0.35; 
    col = mix(col, skyFor(normalize(vec3(d.x, 0.004, d.z))), 1.0 - exp(-t * fog * 0.55)); return vec4(col, 0.0);
  }
  if (land > 0 && land != 4 && d.y < 0.42) {
    float t = 2.0, was = 0.0; bool got = false; float far = land == 5 ? 90000.0 : 30000.0; float gap = 0.0;
    for (int i = 0; i < 700; i++) { vec3 p = ro + d * t; float h = p.y - height(p.xz, t < 1500.0 ? 9 : 7); if (h < 0.0005 * t) { got = true; break; } was = t; t += max(0.18, h * 0.32) + t * 0.0009; if (t > far || p.y > relief.x * 2.4 + 400.0) break; }
    if (got) { for (int i = 0; i < 7; i++) { float m = 0.5 * (was + t); vec3 p = ro + d * m; if (p.y < height(p.xz, 9)) t = m; else was = m; }
      vec3 p = ro + d * t; float e = max(0.06, t * 0.0011); vec3 n = normalize(vec3(height(p.xz - vec2(e, 0), 11) - height(p.xz + vec2(e, 0), 11), 2.0 * e, height(p.xz - vec2(0, e), 11) - height(p.xz + vec2(0, e), 11)));
      float sh = 1.0; if (l.y > 0.0) { float s = 4.0 + t * 0.004; for (int i = 0; i < 70; i++) { vec3 q = p + n * 0.5 + l * s; float h = q.y - height(q.xz, 6); sh = min(sh, 14.0 * h / s); if (sh < 0.0 || q.y > relief.x * 2.0) break; s += clamp(h * 0.6, 3.0 + t * 0.003, 400.0); } sh = smoothstep(0.0, 1.0, clamp(sh, 0.0, 1.0)); }
      float gh = ground(p.xz, 7); float slope = n.y; float var_ = fbm(vec3(p.xz * 0.006, 1.0), 6), fine = fbm(vec3(p.xz * 0.9, 1.0), 5); fine = mix(0.5, fine, exp(-t * 0.004)); vec3 k = mix(soil, soil2, smoothstep(0.34, 0.66, var_)); k *= 0.62 + 0.76 * fine; if (land == 1 && trees > 0.0) { float tuft = fbm(vec3(p.xz * vec2(0.10, 0.045), 3.0), 6), dry = smoothstep(0.42, 0.68, fbm(vec3(p.xz * 0.013 + 5.0, 2.0), 6)); k *= 0.80 + 0.42 * smoothstep(0.25, 0.75, tuft); k = mix(k, k * vec3(1.35, 1.10, 0.80), dry * 0.6); k *= 0.80 + 0.35 * smoothstep(8.0, 420.0, t); }
      if (land == 1 || land == 6) { float flat_ = smoothstep(0.62, 0.86, slope + (var_ - 0.5) * 0.25); vec3 rk = rock * (0.55 + 0.9 * fbm(p * vec3(0.012, 0.05, 0.012), 7)); k = mix(rk, k, flat_); float sn = smoothstep(relief.x * snowline - 40.0, relief.x * snowline + 90.0, gh + (var_ - 0.5) * relief.x * 0.35) * smoothstep(0.40, 0.68, slope); k = mix(k, top * (0.9 + 0.2 * fine), sn); }
      if (land == 2) { float rip = sin(p.x * 1.1 + p.z * 0.45 + fbm(vec3(p.xz * 0.05, 1.0), 4) * 16.0) * exp(-t * 0.012); n = normalize(n + vec3(0.13, 0.0, 0.05) * rip); }
      if (land == 5) { k = mix(soil, soil2, smoothstep(0.3, 0.75, (p.y + relief.x * 0.9) / relief.x)); k = mix(k, top, 0.45 * smoothstep(0.6, 0.95, (p.y + relief.x * 0.9) / relief.x)); n = normalize(n + vec3(0.0, 0.8, 0.0)); }
      float w = wood(p.xz) * step(gh, relief.x * treeline); float ao = 1.0; if (w > 0.35 && p.y - gh > 0.15) { float id; float h = leaves(p.xz / 11.0, id).x; k = leafOf(clamp(id + (fbm(vec3(p.xz * 0.7, p.y), 3) - 0.5) * 0.25, 0.0, 1.0)) * (0.55 + 0.75 * fbm(p * 0.9, 4)); ao = smoothstep(0.05, 0.85, h) * 0.85 + 0.15; n = normalize(n + (vec3(fbm(p * 0.8, 3), fbm(p * 0.8 + 9.0, 3), fbm(p * 0.8 + 4.0, 3)) - 0.5) * 1.1); }
      vec3 sl = sunlight(), amb = skyFor(vec3(0.05, 1.0, 0.1)) * 0.9 + skyFor(normalize(vec3(n.x, 0.12, n.z))) * 0.35; float dif = max(dot(n, l), 0.0) * sh; if (land == 5) dif = 0.35 * dif + 0.35; if (land == 3 && giant == 1) amb = vec3(0.012, 0.016, 0.026) * 1.2; float bounce = max(0.0, dot(n, normalize(vec3(-l.x, 0.15, -l.z)))) * 0.10; float dust = mix(1.0, 1.0 - 0.55 * cloud.x, step(0.01, cloud.x)); vec3 c = k * (sl * (dif * 1.35 * dust + bounce) + amb * ao * (0.55 + 0.45 * n.y)); if (land == 6) c += sl * pow(max(dot(reflect(d, n), l), 0.0), 26.0) * 0.55 * sh + vec3(0.05, 0.16, 0.22) * amb * 1.4 * (1.0 - n.y); if (night > 0.5) c += k * tint * vec3(0.016, 0.022, 0.034);
      float haze = 1.0 - exp(-t * fog * exp(-max(0.0, p.y) * 0.00035)); vec3 fogc = skyFor(normalize(vec3(d.x, 0.022, d.z))); col = mix(c, fogc, clamp(haze, 0.0, 1.0)); return vec4(col, 0.0); }
    else if (d.y < 0.0) { return vec4(skyFor(normalize(vec3(d.x, 0.004, d.z))), 0.0); }
  }
  return vec4(col, d.y > -0.001 ? 1.0 : 0.0);
}
vec3 curve(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
vec3 film(vec3 c) {
  c = max(c, 0.0) * exposure; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); vec3 each = curve(c); vec3 whole = c * (curve(vec3(l)).x / max(l, 1e-5)); whole = mix(whole, vec3(curve(vec3(l)).x), smoothstep(0.75, 1.6, max(whole.r, max(whole.g, whole.b))) * 0.6);
  c = mix(each, clamp(whole, 0.0, 1.0), 0.55) * 0.93; return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec4 ballAt(vec3 n) {
  if (ball == 1) { vec4 e = earthAt(n); return vec4(e.rgb, smoothstep(0.50, 0.78, e.a)); }
  if (ball == 2) { vec3 q = n * 2.0 + seed; float w = fbm(q * 1.3, 6); float h = fbm(q + (w - 0.5) * 1.3, 10); vec3 c = mix(ballA, ballB, smoothstep(0.40, 0.60, h)); c = mix(c, ballC, smoothstep(0.52, 0.72, fbm(q * 1.7 + 12.0, 9)) * 0.75); float r = 0.0; for (int k = 0; k < 4; k++) { float f = 3.0 * pow(2.1, float(k)); vec3 p = n * f; ivec3 i = ivec3(floor(p)); for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 s = rnd3(i + ivec3(x, y, z) + 70 * k); if (s.z < 0.62) continue; vec3 a = normalize(vec3(i + ivec3(x, y, z)) + s); float R = (0.12 + 0.26 * s.z * s.x) / f; float e2 = acos(min(1.0, dot(a, n))) / R; r += R * f * 0.45 * (e2 < 1.0 ? e2 * e2 * 0.8 - 0.6 : 0.2 * exp(-(e2 - 1.0) * 4.0)) * trees; } } h = h + r * 0.55; c *= 0.70 + 0.62 * fbm(n * 26.0, 6); c *= 1.0 + clamp(r, -0.5, 0.4) * 0.7; c = mix(c, ballC * 1.05, smoothstep(0.965, 0.99, abs(n.y) + (w - 0.5) * 0.10) * snowline); return vec4(c, clamp(h, 0.0, 1.0)); }
  if (ball == 3) { vec3 c = bandsOf(n, seed); if (snowline > 0.5) c = spot(n, c, seed); return vec4(c, 0.5); }
  vec3 q = n * 1.9 + seed; vec3 w = vec3(fbm(q, 6), fbm(q + 4.0, 6), fbm(q + 8.0, 6)) - 0.5; float a = fbm(q * 1.3 + w * 3.0, 9), b = 1.0 - abs(2.0 * fbm(q * 2.4 + w * 2.6, 8) - 1.0); vec3 c = mix(ballA, ballB, smoothstep(0.34, 0.64, a)); c = mix(c, ballC, pow(b, 5.0) * 0.85); return vec4(c * (0.55 + 0.9 * a), a);
}
void main() {
  vec2 uv = (origin + gl_FragCoord.xy + jitter) / size; float az = (uv.x - 0.5) * 2.0 * PI, el = (uv.y - 0.5) * PI; vec3 d = toward(az, el), n = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
#if LAYER == 0
  vec4 c = base(d); o = vec4(film(c.rgb), c.a);
#elif LAYER == 1
  vec4 c = clouds(d); o = vec4(c.a > 0.001 ? film(c.rgb / c.a) : vec3(0.5), c.a);
#elif LAYER == 2
  vec4 c = ballAt(n); vec3 k = clamp(c.rgb, 0.0, 1.0); o = vec4(mix(k * 12.92, 1.055 * pow(k, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, k)), 1.0);
#else
  o = vec4(ballAt(n).a, ball == 1 ? earthClouds(n) : 0.0, 0.0, 1.0);
#endif
}
