/**
 * The brushes of the icon sheet (#151): every picture is painted with light, on a ground that is nearly black.
 * `p` runs from −1 to 1, y up; the lens of the skill bar cuts everything past length(p) = 1. `c` is the picture so far, open-ended:
 * the finishing pass rolls it off, so a colour pushed past 1 burns to white. An element is three colours:
 * D its shadow, M its light, H its heart. Nothing has an outline: a shape stands out because it is lit.
 */
export const LIB = /* glsl */ `
#define PI 3.14159265
#define HERE (gl_FragCoord.xy / HALF - 1.0)
uniform sampler2D sKatana, sSword, sAxe, sSpear, sShield, self;
/** The key light, from above left. */
const vec2 KEY = vec2(-0.5145, 0.8575);
const vec3 WHITE = vec3(1.0);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { return vec2(hash(p + 3.7), hash(p * 1.31 + 11.9)); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * mat2(1.6, 1.2, -1.2, 1.6) + 7.1; a *= 0.5; } return s; }
/** Noise round a circle, without a seam: n turns of it, and the same drawn out into rays. */
float spin(float a, float n, float seed) { return noise(vec2(cos(a), sin(a)) * n + seed * 3.7 + 30.0); }
/** Threads: bright where noise turns over. */
float veins(vec2 p) { float s = 0.0, a = 0.55; for (int i = 0; i < 4; i++) { s += a * pow(1.0 - abs(2.0 * noise(p) - 1.0), 3.0); p = p * mat2(1.6, 1.2, -1.2, 1.6) + 3.3; a *= 0.55; } return s; }
float rays(float a, float n, float r) { return veins(vec2(cos(a), sin(a)) * n + r * vec2(0.5, 0.35) + 30.0); }
vec2 warp(vec2 p, float n, float much) { return p + much * (vec2(fbm(p * n + 1.7), fbm(p * n + 9.2)) - 0.48) * 2.0; }
/** The net of light on the floor of shallow water. */
float caustic(vec2 p) { p = p * 6.2831 - 250.0; vec2 i = p; float s = 1.0; for (int n = 0; n < 5; n++) { float t = 2.3 * (1.0 - 3.5 / float(n + 1)); i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); s += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005))); } s = 1.17 - pow(s / 5.0, 1.4); return min(pow(abs(s), 8.0), 1.6); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec2 polar(float a, float r) { return r * vec2(cos(a), sin(a)); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
/** Distance along and across a line from a to b: x 0…1, y signed. */
vec2 along(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; float l = length(d); d /= l; return vec2(dot(p - a, d) / l, dot(p - a, vec2(-d.y, d.x))); }
float hexa(vec2 p, float r) { p = abs(p); return max(dot(p, vec2(0.8660254, 0.5)), p.y) - r; }
float cone(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return mix(ra, rb, t) - length(p - a - d * t); }
float rect(vec2 p, vec2 at, vec2 h) { vec2 q = abs(p - at) - h; return -max(q.x, q.y); }
float in_(float d) { return smoothstep(-0.006, 0.006, d); }
float grey(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
/** Of any field v > 0 inside: xy the way in, z the true distance to its edge. A field that jumps has none there. */
vec3 edge(float v) { vec2 g = vec2(dFdx(v), dFdy(v)) * HALF; float l = length(g); return vec3(g / max(l, 1e-3), v < 0.0 && l > 30.0 ? -3.0 : v / clamp(l, 0.35, 8.0)); }

// ---- the ground ----

/** Dark smoke, lit from behind the subject. */
vec3 ground(vec2 p, vec3 deep, vec3 lit, vec2 at) {
  float d = length(p - at); vec2 q = warp(p * 1.1 + at * 2.0 + 4.0, 1.3, 0.5); float smoke = fbm(q * 1.5);
  vec3 c = deep * 0.8 + lit * exp(-d * d * 1.7) * (0.2 + 0.8 * smoothstep(0.3, 0.72, smoke));
  c += lit * 0.22 * smoothstep(0.52, 0.78, fbm(q * 2.6 + 9.0)) * smoothstep(1.4, 0.2, d);
  return c;
}
/** A circle of an astrolabe, hair-thin: gone in the skill bar, there in the menus. */
vec3 rune(vec3 c, vec2 q, float r, vec3 M, float much) {
  float d = length(q), a = atan(q.y, q.x) / (2.0 * PI), w = 0.0075;
  #define HAIR(x) smoothstep(w, w * 0.25, abs(x))
  float open = smoothstep(0.32, 0.4, noise(vec2(a * 9.0 + 20.0, r * 7.0)));
  float m = HAIR(d - r) * open + 0.7 * HAIR(d - r * 0.93) + 0.5 * HAIR(d - r * 0.74) * smoothstep(0.55, 0.5, fract(a * 2.0 + 0.13));
  float n = 72.0, tick = abs(fract(a * n) - 0.5) / n * 2.0 * PI * d; float big = step(fract(floor(a * n) / 6.0 + 0.01), 0.1);
  m += smoothstep(0.009, 0.003, tick) * step(r * (big > 0.5 ? 0.85 : 0.895), d) * step(d, r * 0.93) * (0.4 + 0.6 * big);
  for (int i = 0; i < 4; i++) { vec2 k = abs(q - polar(float(i) * PI / 2.0 + 0.6, r)); m += smoothstep(0.034, 0.026, k.x + k.y); }
  return c + M * m * much;
}
/** Dust in the air: near ones large and soft, far ones sharp. */
vec3 motes(vec3 c, vec2 p, vec3 M, float seed) {
  for (int l = 0; l < 3; l++) { float n = 3.0 + 2.6 * float(l); vec2 q = p * n + seed * 3.1 + float(l) * 5.3, i = floor(q); vec2 h = hash2(i); vec2 f = fract(q) - 0.2 - 0.6 * h; float r = (l == 0 ? 0.13 : 0.085) * (0.4 + h.x); float d = length(f) / r;
    c += step(l == 0 ? 0.8 : 0.86, hash(i + 1.3)) * (l == 0 ? M * 0.3 * smoothstep(1.0, 0.5, d) : (M * 0.9 * exp(-d * 1.3) + smoothstep(0.7, 0.2, d) * (0.4 + 0.6 * M))); }
  return c;
}
/** A star of light: hot point, long thin rays. */
vec3 flare(vec3 c, vec2 p, vec2 at, float r, vec3 M) {
  vec2 q = p - at; float d = length(q) / r; vec2 s = abs(q) / r;
  float ray = exp(-s.y * 38.0 - s.x * 3.4) + exp(-s.x * 38.0 - s.y * 3.4) + 0.4 * (exp(-abs(s.x - s.y) * 34.0 - d * 6.0));
  return c + M * (0.55 * exp(-d * 3.6) + ray * 1.1) + (0.8 * ray * exp(-d * 2.0) + 1.3 * exp(-d * d * 60.0));
}

// ---- light ----

/** What a sweep leaves: a white edge, threads of light fraying away behind it. d: how far in from the sharp edge, w: how wide here, k: 0 where it began … 1 where it is. */
vec3 sweep(vec3 c, float k, float d, float w, vec3 D, vec3 M, vec3 H, float seed) {
  if (k <= 0.0 || k >= 1.0) return c;
  float s = d / max(w, 0.004), on = smoothstep(-0.007, 0.004, d), grow = smoothstep(0.0, 0.4, k);
  float strand = noise(vec2(d * 34.0 + seed * 7.0, k * 4.0 + seed)), fine = noise(vec2(d * 95.0 + seed, k * 7.0 + seed * 3.0)), tear = fbm(vec2(d * 11.0 + seed, k * 4.5 + seed));
  float fall = pow(clamp(1.0 - s, 0.0, 1.0), 1.15), whole = smoothstep(s - 0.25, s + 0.3, tear + 0.32) * on;
  float body = fall * whole * (0.25 + 0.95 * strand + 0.45 * fine * fine);
  c *= 1.0 - 0.8 * on * smoothstep(1.0, 0.6, s) * whole;
  c += D * 1.1 * whole * smoothstep(1.0, 0.8, s) + M * body * 1.35 * (0.45 + 0.55 * grow);
  float core = on * exp(-max(d, 0.0) / (0.018 + 0.16 * w)) * smoothstep(0.0, 0.3, k) * smoothstep(0.0, 0.03, w);
  c += H * core * 1.5 + H * 0.4 * smoothstep(0.62, 0.95, strand) * fall * on;
  return c + M * 0.42 * (1.0 - on) * exp(min(d, 0.0) * 13.0) * smoothstep(0.0, 0.12, w);
}
/** A sweep along a circle, sharp outside: from a0, over span (negative: clockwise). */
vec3 arc(vec3 c, vec2 q, float R, float a0, float span, float w, vec3 D, vec3 M, vec3 H, float seed) {
  float a = span > 0.0 ? mod(atan(q.y, q.x) - a0, 2.0 * PI) : mod(a0 - atan(q.y, q.x), 2.0 * PI), k = a / abs(span);
  return k > 1.0 ? c : sweep(c, k, R - length(q), w * pow(sin(PI * pow(k, 1.25)), 0.75), D, M, H, seed);
}
/** A straight stroke, sharp at both ends, with the light in its middle. head > 0: a comet, heavy toward b. */
vec3 lance(vec3 c, vec2 p, vec2 a, vec2 b, float w, float head, vec3 D, vec3 M, vec3 H, float seed) {
  vec2 t = along(p, a, b); if (t.x <= 0.0 || t.x >= 1.0) return c;
  float e = head > 0.0 ? pow(t.x, 0.9) * smoothstep(1.0, 0.86, t.x) : pow(sin(PI * t.x), 0.8), y = abs(t.y) / max(w * e, 0.002);
  float strand = noise(vec2(t.y / w * 5.0 + seed * 9.0, t.x * 5.0 + seed)), body = smoothstep(1.0, 0.2, y) * (0.45 + 0.8 * strand);
  c *= 1.0 - 0.7 * smoothstep(1.1, 0.5, y);
  c += D * smoothstep(1.0, 0.7, y) + M * body * 1.2 + H * 1.6 * smoothstep(0.62, 0.12, y);
  return c + M * 0.34 * e * exp(-max(abs(t.y) - w * e, 0.0) * 11.0) * step(1.0, y);
}
/** A line of light at distance d. */
vec3 wire(vec3 c, float d, float w, vec3 M, vec3 H) { d = abs(d); return c * (1.0 - 0.5 * smoothstep(w * 2.5, w, d)) + H * 1.35 * smoothstep(w, w * 0.3, d) + M * (0.8 * exp(-d / (w * 1.4)) + 0.2 * exp(-d / (w * 6.0 + 0.03))); }
/** A ring on the ground or in the air; q already flattened by squash. Its light runs round it. */
vec3 hoop(vec3 c, vec2 q, float r, float w, float squash, vec3 M, vec3 H, float seed) {
  float l = length(q), d = (l - r) / (length(vec2(q.x, q.y * squash)) / max(l, 1e-3)), a = atan(q.y, q.x);
  float run = 0.35 + 0.9 * smoothstep(0.3, 0.8, spin(a, 1.3, seed));
  return wire(c, d, w * (0.6 + 0.5 * run), M * run, H * run);
}
/** How lightning wanders. */
float jag(float x, float seed) { float s = 0.0, a = 1.0, f = 1.0; for (int i = 0; i < 3; i++) { float u = x * f + seed * 17.0, j = floor(u); s += a * (mix(hash(vec2(j, seed)), hash(vec2(j + 1.0, seed)), u - j) - 0.5); a *= 0.42; f *= 2.7; } return s; }
/** A bolt from a to b: a line that breaks, w thick at a, amp how far it strays. */
vec3 spirit(vec3 c, vec2 p, float v, float R, vec3 D, vec3 M, vec3 H);
/* An arrow from its nock a to its point b, s its size. */
vec3 arrow(vec3 c, vec2 p, vec2 a, vec2 b, float s, vec3 D, vec3 M, vec3 H) {
  vec2 d = normalize(b - a); float L = length(b - a), x = dot(p - b, d), y = abs(dot(p - b, vec2(-d.y, d.x)));
  float shaft = min(0.024 * s - y, min(-x - 0.12 * s, x + L)), head = min(-x * 0.42 - y, x + 0.27 * s + 0.35 * y);
  float vane = min(min(0.095 * s - y, x + L + 0.1 * s - y * 0.9), 0.24 * s - (x + L) - y * 1.1);
  c = spirit(c, p, vane, 0.05, D, M, H); c = spirit(c, p, shaft, 0.03, D * 1.6, H * 0.8, H); return spirit(c, p, head, 0.06, D, mix(M, vec3(0.8, 0.9, 1.0), 0.6), vec3(1.0)); }
vec3 zap(vec3 c, vec2 p, vec2 a, vec2 b, float amp, float w, vec3 M, vec3 H, float seed) {
  vec2 t = along(p, a, b), last = vec2(0.0); float l = length(b - a), d = 9.0, at = 0.0; t.x *= l;
  for (int i = 1; i <= 30; i++) { float x = float(i) / 30.0; vec2 o = vec2(x * l, amp * pow(max(0.0, sin(PI * min(x, 0.999))), 0.6) * jag(x * 3.4 * l, seed)); float e = seg(t, last, o) + 0.4 * w * x; if (e < d) { d = e; at = x; } last = o; }
  c *= 1.0 - 0.6 * exp(-d / (w * 2.5));
  return c + H * 1.8 * smoothstep(w, w * 0.4, d) + M * (1.2 * exp(-d / (w * 1.1)) + 0.36 * exp(-d / (0.05 + w)));
}
/** A beam of one width from a to b, open at b: burning core, threads streaming down it. */
vec3 ray(vec3 c, vec2 p, vec2 a, vec2 b, float w, vec3 D, vec3 M, vec3 H, float seed) {
  vec2 t = along(p, a, b); float l = length(b - a), x = t.x * l; if (x < -w) return c; if (x > l + 0.01) return c;
  float round_ = x < 0.0 ? length(vec2(x, t.y)) : abs(t.y), y = round_ / (w * (1.0 + 0.1 * (noise(vec2(x * 5.0 - seed, sign(t.y))) - 0.5)));
  float strand = noise(vec2(t.y / w * 6.0 + seed * 9.0, x * 2.2 + seed)), wisp = noise(vec2(t.y / w * 13.0 + seed, x * 5.0));
  c *= 1.0 - 0.85 * smoothstep(1.15, 0.8, y); c += D * smoothstep(1.05, 0.9, y) + M * smoothstep(1.0, 0.35, y) * (0.55 + 0.6 * strand + 0.4 * wisp * wisp) + H * 1.5 * smoothstep(0.62, 0.2, y + 0.25 * (strand - 0.5)) + M * 0.9 * smoothstep(0.1, 0.0, abs(y - 0.93)) * (0.4 + wisp);
  return c + M * 0.45 * exp(-max(round_ - w, 0.0) * 9.0) * step(1.0, y);
}
/** A magic circle in full light: rings, a six-pointed star, letters. */
vec3 seal(vec3 c, vec2 q, float r, vec3 M, vec3 H, float much) {
  float d = length(q) / r, a = atan(q.y, q.x) / (2.0 * PI), w = 0.013 / r, m = 0.0; if (d > 1.6) return c;
  float s = min(abs(d - 1.0), min(abs(d - 0.79) + 0.004, abs(d - 0.4) + 0.004));
  for (int i = 0; i < 6; i++) { float b = float(i) * PI / 3.0; s = min(s, seg(q / r, polar(b, 0.79), polar(b + 2.0 * PI / 3.0, 0.79)) + 0.004); }
  vec2 g = vec2(a * 22.0, (d - 0.895) / 0.13), i = floor(g); vec2 u = vec2(fract(g.x) - 0.5, g.y); float h = hash(vec2(i.x, 3.0));
  float letter = abs(d - 0.895) < 0.066 ? min(min(abs(u.x - 0.12 * (h - 0.5)) + 0.1 * step(0.7, h), abs(u.y - 0.4 * (fract(h * 7.0) - 0.5)) * 1.2), abs(abs(u.x) - 0.26 * fract(h * 13.0)) + 0.06) : 9.0;
  m = 1.2 * smoothstep(w, w * 0.3, s) + 0.45 * exp(-s / (w * 1.8)) + 0.8 * smoothstep(0.12, 0.04, letter) * step(abs(u.x), 0.38);
  return c + (M * m + H * 0.7 * smoothstep(w, w * 0.2, s)) * much + M * 0.13 * much * smoothstep(1.02, 0.98, d);
}
/** A thing made of light, v > 0 inside, R how thick: a burning rim, threads within. */
vec3 spirit(vec3 c, vec2 p, float v, float R, vec3 D, vec3 M, vec3 H) {
  vec3 e = edge(v); float k = in_(e.z), t = clamp(e.z / R, 0.0, 1.0), lit = dot(-e.xy, KEY), fl = veins(p * 4.0 + 3.0);
  vec3 b = mix(M * 0.95, D * 1.1, smoothstep(0.0, 0.9, t)) + M * 0.55 * fl * t + M * 0.6 * smoothstep(-0.3, 0.9, lit) * (1.0 - t) + H * 1.3 * smoothstep(0.026, 0.008, e.z) * (0.45 + 0.55 * smoothstep(-0.5, 0.6, lit));
  return mix(c * (1.0 - 0.4 * exp(min(e.z, 0.0) * 20.0)) + M * 0.45 * exp(min(e.z, 0.0) * 13.0), b, k);
}
/** Polished metal in M, for a shape v > 0 as round as R. */
vec3 metal(vec3 c, float v, float R, vec3 D, vec3 M, vec3 H) {
  vec3 e = edge(v); float t = clamp(e.z / R, 0.0, 1.0); vec2 n = -e.xy * (1.0 - t); float s = dot(n, KEY);
  vec3 b = mix(D * 0.8, M, smoothstep(-0.7, 0.1, s)); b = mix(b, D * 0.5, 0.7 * smoothstep(0.14, 0.0, abs(s + 0.08))); b += H * 1.1 * smoothstep(0.16, 0.0, abs(s - 0.5)) + M * 0.7 * smoothstep(0.75, 1.0, -s);
  return mix(c * (1.0 - 0.6 * exp(min(e.z, 0.0) * 18.0)), b, in_(e.z));
}
/** Fire by how hot it is: 0 smoke … 1 white. */
vec3 heat(float t) { t = clamp(t, 0.0, 1.5); return vec3(1.2 * smoothstep(0.02, 0.5, t), 1.05 * pow(smoothstep(0.08, 1.0, t), 1.45), 0.95 * pow(smoothstep(0.55, 1.35, t), 1.5)); }
/** A body of flame, root at the origin, tip near y = h. */
float blaze(vec2 q, float w, float h, float seed) {
  float y = q.y / h, x = q.x / w, up = smoothstep(-0.05, 0.9, y);
  x += (fbm(vec2(x * 0.5 + seed * 3.1, y * 2.0 - seed)) - 0.47) * 2.6 * up;
  float lick = veins(vec2(x * 1.1 + seed * 5.0, y * 1.7 - seed * 2.0)), n = fbm(vec2(x * 1.7 + seed, y * 3.2 - seed * 1.7));
  float wide = y < 0.0 ? sqrt(max(0.0, 1.0 - y * y * 30.0)) : pow(max(0.0, 1.0 - y), 0.8) * (1.0 + 0.8 * y);
  return (wide - abs(x)) * 1.05 - 0.45 * up + (n - 0.5) * 1.7 * smoothstep(0.0, 0.35, y) + (lick - 0.45) * 0.55 * up;
}
vec3 fire(vec3 c, float t) { return c * (1.0 - 0.9 * smoothstep(0.0, 0.25, t)) + heat(t) * smoothstep(0.0, 0.12, t); }

// ---- matter ----

/** Water in a shape v > 0, as round as R: deep in the middle, clear at the rim, a net of light in it, a hard spark on it. */
vec3 wet(vec3 c, vec2 p, float v, float R, vec3 D, vec3 M, vec3 H) {
  vec3 e = edge(v); float k = in_(e.z), t = clamp(e.z / R, 0.0, 1.0), z = sqrt(max(0.0, 1.0 - (1.0 - t) * (1.0 - t)));
  vec2 n = -e.xy * (1.0 - t) + (vec2(fbm(p * 5.0 + 3.0), fbm(p * 5.0 + 8.0)) - 0.48) * 1.5 * z;
  vec3 N = normalize(vec3(n, 0.35 + z)); vec3 col = mix(M * 0.62, D * 0.9, z * 0.85) + c * 0.35;
  col += M * (0.9 * caustic(p * 0.42 + n * 0.12 + 0.31) + 0.25 * veins(p * 3.0 + n)) * (0.35 + 0.65 * z);
  col += M * 0.95 * pow(max(dot(N.xy, -KEY), 0.0), 2.0) + H * 1.7 * pow(max(dot(N, normalize(vec3(KEY * 0.85, 0.7))), 0.0), 46.0);
  col = mix(col, H * 1.1, 0.75 * smoothstep(0.024, 0.008, e.z) * (0.35 + 0.65 * smoothstep(-0.4, 0.6, dot(-e.xy, KEY))));
  return mix(c, col, k) + M * 0.25 * (1.0 - k) * exp(min(e.z, 0.0) * 16.0);
}
/** Foam and spray, thrown about a line at distance d (0 … w). */
vec3 foam(vec3 c, vec2 p, float d, float w, vec3 M) {
  float near = smoothstep(1.0, 0.0, abs(d) / max(w, 1e-3)); if (near <= 0.0) return c;
  float froth = fbm(warp(p * 6.0, 1.3, 0.4) * 1.8), body = smoothstep(0.62, 0.86, froth * 0.75 + near * 0.62), b = 0.0, sh = 0.0;
  for (int l = 0; l < 3; l++) { float n = 13.0 + 9.0 * float(l); vec2 q = p * n + float(l) * 3.7, i = floor(q); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 j = i + vec2(x, y), h = hash2(j); float r = (0.1 + 0.45 * h.x * h.x) * smoothstep(0.05, 0.7, near - 0.35 * h.y); vec2 f = q - j - h; float m = r - length(f); if (m > 0.0) { b = max(b, smoothstep(0.0, 0.12, m)); sh = max(sh, 0.6 + 0.6 * dot(f, KEY) / max(r, 0.01)); } } }
  vec3 t = mix(M * 0.8, vec3(1.08), smoothstep(0.3, 0.75, froth + 0.35 * near)); c = mix(c, t, body * 0.85);
  return mix(c, mix(M * 0.9, vec3(1.12), clamp(sh, 0.0, 1.0)), b * 0.9);
}
/** A drop: round below, drawn out above (r its radius, l its tail). */
float drop(vec2 q, float r, float l) { return q.y < 0.0 ? r - length(q) : q.y > l ? -length(q - vec2(0.0, l)) : r * pow(1.0 - q.y / l, 1.6) * sqrt(1.0 + 0.6 * q.y / l) - abs(q.x); }
/** A crystal from base along a direction: three facets and a cut tip, light caught inside it. */
vec3 shard(vec3 c, vec2 p, vec2 base, float a, float w, float h, vec3 D, vec3 M, vec3 H) {
  vec2 q = rot(a) * (p - base); float y = q.y / h; if (y < -0.12 || y > 1.15 || abs(q.x) > w * 1.6) return c;
  float seed = a * 7.0 + h * 3.0 + base.x * 5.0, tip = 0.7 + 0.08 * sin(seed), wide = w * (y < tip ? mix(0.62, 1.0, smoothstep(-0.1, tip, y)) : max(0.0, 1.0 - (y - tip) / (1.0 - tip)));
  float v = min(wide - abs(q.x), min((1.0 - y) * h, q.y + 0.03)), s = q.x / max(wide, 0.01), k = in_(v);
  float ra = -0.3 + 0.12 * sin(seed * 2.0), rb = 0.42 + 0.1 * sin(seed * 3.0), top = step(tip - 0.1 * s, y);
  float f = s < ra ? 0.86 : s < rb ? 0.42 : 0.16; f = mix(f, s < ra ? 0.5 : s < rb ? 1.0 : 0.3, top);
  float inner = veins(vec2(s * 1.5 + seed, y * 2.6 + s * 0.8)), crack = smoothstep(0.62, 0.9, noise(vec2(s * 5.0 + y * 9.0 + seed, y * 3.0 - s * 4.0)));
  vec3 t = mix(D, M, f) * (0.55 + 0.75 * y) + M * 0.4 * inner * (0.4 + f) + H * 0.35 * crack * f + c * 0.3;
  t += M * 0.7 * exp(-max(q.y, 0.0) * 5.0) + H * smoothstep(0.75, 1.0, f) * 0.35;
  float line = min(abs(s - ra), abs(s - rb)) * wide; t += H * 0.9 * smoothstep(0.012, 0.003, line) * smoothstep(0.0, 0.5, y) + H * 0.6 * smoothstep(0.012, 0.003, abs(y - tip + 0.1 * s) * h);
  t = mix(t, H * 1.25, smoothstep(0.02, 0.006, v) * (s < 0.0 ? 0.95 : 0.45));
  return mix(c * (1.0 - 0.6 * exp(min(v, 0.0) * 18.0)), t, k);
}
const vec3 R1 = vec3(0.09, 0.075, 0.075), R2 = vec3(0.42, 0.35, 0.29), R3 = vec3(1.0, 0.88, 0.7);
/** Stone in a shape v > 0: broken faces lit from above, the element's light on whatever looks down, fire in the cracks if any. */
vec3 rock(vec3 c, vec2 p, float v, float n, float seed, vec3 under, vec3 lava) {
  v += 0.028 * (fbm(p * 7.0 + seed) - 0.5); vec3 e = edge(v); float k = in_(e.z); vec2 q = (p + 0.16 * (vec2(noise(p * 4.0 + seed), noise(p * 4.0 + seed + 9.0)) - 0.5) + 0.05 * vec2(noise(p * 13.0), noise(p * 13.0 + 5.0))) * n + seed * 3.7, i = floor(q), id = i; float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 j = i + vec2(x, y); float d = length(q - j - 0.15 - 0.7 * hash2(j + seed)); if (d < d1) { d2 = d1; d1 = d; id = j; } else d2 = min(d2, d); }
  vec2 b = vec2(fbm(p * 13.0 + seed) - fbm(p * 13.0 + seed + vec2(0.25, 0.0)), fbm(p * 13.0 + seed) - fbm(p * 13.0 + seed + vec2(0.0, 0.25)));
  vec3 N = normalize(vec3((hash2(id + seed * 2.0) - 0.5) * 1.7 - e.xy * 1.3 * smoothstep(0.1, 0.0, e.z) + b * 2.2, 0.75));
  float lit = max(0.0, dot(N, normalize(vec3(KEY * 1.1, 0.55)))), grit = fbm(p * 22.0 + seed);
  vec3 t = mix(R1, R2, smoothstep(0.0, 0.55, lit)); t = mix(t, R3, smoothstep(0.55, 1.0, lit) * 0.85); t *= 0.65 + 0.7 * grit;
  t += under * 0.5 * max(0.0, dot(N, normalize(vec3(0.35, -0.9, 0.1))));
  float crack = d2 - d1, split = smoothstep(0.42, 0.6, noise(p * n * 0.8 + seed * 5.0)); crack = mix(9.0, crack, max(split, step(0.01, lava.x) * 0.999)); t *= 0.4 + 0.6 * smoothstep(0.0, 0.09, crack); t += lava * (0.25 + 1.0 * smoothstep(0.35, 0.65, noise(p * 3.0 + seed * 2.0))) * (1.6 * smoothstep(0.06, 0.0, crack) + 0.4 * exp(-crack * 9.0));
  t = mix(t, R3 * 1.1, 0.75 * smoothstep(0.022, 0.006, e.z) * smoothstep(0.2, 0.9, dot(-e.xy, KEY)));
  return mix(c * (1.0 - 0.5 * exp(min(e.z, 0.0) * 14.0)), t, k);
}
float block(vec2 p, vec2 at, vec2 h, float a) { vec2 q = rot(a) * (p - at); return min(rect(q, vec2(0.0), h), (h.x + h.y) * 0.88 - abs(q.x) - abs(q.y)); }
/** A ball of turning power. */
vec3 globe(vec3 c, vec2 p, float r, float turn, vec3 D, vec3 M, vec3 H, float seed) {
  float d = length(p) / r; c += M * 0.5 * exp(-max(d - 1.0, 0.0) * r * 7.0) * step(1.0, d); if (d > 1.02) return c;
  float z = sqrt(max(0.0, 1.0 - d * d)); vec2 q = rot(turn * (1.0 - d) * 2.4) * p / r / (0.55 + 0.45 * z);
  float flow = veins(warp(q * 1.5 + seed, 1.5, 0.35)), a = atan(q.y, q.x), arms = spin(a + d * 3.0 * turn, 2.4, seed);
  vec3 t = D * (0.5 + 0.7 * z) + M * (1.25 * flow * (0.4 + z) + 0.5 * smoothstep(0.45, 0.8, arms)) + H * 0.9 * pow(flow, 3.0);
  t += M * 1.3 * pow(1.0 - z, 2.6) + H * 0.9 * smoothstep(0.93, 0.99, d) * smoothstep(-0.7, 0.8, dot(p / r, KEY)) + H * 1.7 * exp(-d * d * 11.0);
  return mix(c, t, smoothstep(1.02, 0.99, d));
}
/** Someone in a long coat, wind from the left: small head, streaming hair, a narrow waist, coat tails, long legs. About 1 tall. */
float person(vec2 q) {
  float t = clamp((0.05 - q.y) / 0.42, 0.0, 1.0);
  float v = 0.062 - length((q - vec2(-0.005, 0.41)) * vec2(1.12, 0.92));
  v = max(v, cone(q, vec2(0.02, 0.44), vec2(0.17, 0.33), 0.056, 0.026)); v = max(v, cone(q, vec2(0.15, 0.345), vec2(0.34, 0.3 + 0.02 * sin(q.x * 30.0)), 0.03, 0.003)); v = max(v, cone(q, vec2(0.05, 0.36), vec2(0.27, 0.17), 0.036, 0.003)); v = max(v, cone(q, vec2(-0.03, 0.46), vec2(-0.07, 0.37), 0.02, 0.004));
  v = max(v, cone(q, vec2(0.0, 0.36), vec2(0.0, 0.26), 0.024, 0.03)); v = max(v, cone(q, vec2(-0.075, 0.245), vec2(0.075, 0.245), 0.036, 0.036));
  v = max(v, cone(q, vec2(0.0, 0.225), vec2(0.0, 0.06), 0.086, 0.05)); v = max(v, cone(q, vec2(0.0, 0.06), vec2(0.01, -0.04), 0.052, 0.072));
  v = max(v, cone(q, vec2(-0.095, 0.24), vec2(-0.135, 0.07), 0.034, 0.024)); v = max(v, cone(q, vec2(-0.135, 0.07), vec2(-0.1, -0.08), 0.024, 0.014)); v = max(v, cone(q, vec2(0.095, 0.24), vec2(0.14, 0.08), 0.034, 0.024)); v = max(v, cone(q, vec2(0.14, 0.08), vec2(0.155, -0.07), 0.024, 0.013));
  v = max(v, cone(q, vec2(-0.03, -0.04), vec2(-0.085, -0.27), 0.052, 0.034)); v = max(v, cone(q, vec2(-0.085, -0.27), vec2(-0.12, -0.52), 0.034, 0.014)); v = max(v, cone(q, vec2(0.04, -0.04), vec2(0.07, -0.27), 0.052, 0.034)); v = max(v, cone(q, vec2(0.07, -0.27), vec2(0.09, -0.5), 0.034, 0.014));
  float tail = min(min(0.055 + 0.34 * pow(t, 1.25) - q.x, q.x + 0.045 + 0.02 * t - 0.16 * pow(t, 1.6)), min(0.07 - q.y, q.y + 0.35 - 0.1 * sin(q.x * 19.0) - 0.12 * q.x));
  return max(v, max(tail, cone(q, vec2(-0.05, 0.03), vec2(-0.13, -0.24), 0.03, 0.004)));
}
/** A figure against the light: dark, its edges burning. */
vec3 shade(vec3 c, float v, vec3 body, vec3 M, vec3 H) { vec3 e = edge(v); float d = e.z; vec3 t = body + M * 0.3 * exp(-d * 22.0) + H * 1.2 * smoothstep(0.02, 0.005, d) * (0.4 + 0.6 * smoothstep(-0.3, 0.8, dot(-e.xy, KEY))); return mix(c + M * 0.4 * exp(min(d, 0.0) * 14.0), t, in_(d)); }
/** Hexagon cells over a plane: distance to the nearest edge, and the cell's number. */
float cells(vec2 q, out float n) { q = q.yx; vec2 s = vec2(1.0, 1.7320508); vec2 a1 = mod(q, s) - s * 0.5, a2 = mod(q - s * 0.5, s) - s * 0.5; vec2 g = dot(a1, a1) < dot(a2, a2) ? a1 : a2; n = hash(floor((q - g) * 3.0 + 0.5)); return 0.5 - max(abs(g.x), dot(abs(g), vec2(0.5, 0.8660254))); }
/** Hexagons of hard light: glass panes, burning seams, some panes awake. v > 0 inside the wall, thin toward its rim. */
vec3 hive(vec3 c, vec2 q, float v, vec3 D, vec3 M, vec3 H) {
  float n, e = cells(q, n), k = in_(v); if (v < -0.2) return c;
  vec3 t = c * 0.45 + D * 0.7 + M * (0.16 + 0.75 * step(0.7, n) * smoothstep(0.0, 0.5, e) + 0.35 * exp(-e * 9.0)) + H * 0.5 * step(0.88, n);
  t += H * 1.25 * smoothstep(0.05, 0.015, e) + M * 0.55 * smoothstep(0.0, 1.0, 1.0 - v * 5.0) + H * 1.1 * smoothstep(0.03, 0.01, v);
  return mix(c + M * 0.3 * exp(min(v, 0.0) * 12.0), t, k);
}

// ---- the weapons of the game, rendered (icons/things.ts): q.y runs up the weapon ----

vec3 lay(vec3 c, sampler2D s, vec2 uv, vec3 M) {
  if (min(uv.x, uv.y) < 0.0 || max(uv.x, uv.y) > 1.0) return c;
  vec4 o = texture(s, uv); float halo = textureLod(s, uv, 5.2).a; vec3 t = o.rgb; float g = grey(t) / max(o.a, 0.05);
  t = t * (0.52 + 0.76 * g); t += M * 0.12 * o.a * smoothstep(0.9, 0.35, halo); c = c * (1.0 - 0.7 * halo) + M * 0.16 * halo * (1.0 - o.a);
  return c * (1.0 - o.a) + t;
}
vec3 katanaOn(vec3 c, vec2 q, vec3 M) { return lay(c, sKatana, 0.5 + (q * 0.52 + vec2(0.02, 0.0)) / 1.3, M); }
vec3 swordOn(vec3 c, vec2 q, vec3 M) { return lay(c, sSword, 0.5 + (q * 0.52 + vec2(0.0, -0.04)) / 1.3, M); }
vec3 axeOn(vec3 c, vec2 q, vec3 M) { return lay(c, sAxe, 0.5 + (q * 0.5 + vec2(-0.03, 0.27)) / 1.8, M); }
vec3 spearOn(vec3 c, vec2 q, vec3 M) { return lay(c, sSpear, 0.5 + (q * 0.5 + vec2(0.0, 0.62)) / 2.4, M); }
/** The shield, seen a little from its side. */
vec3 shieldOn(vec3 c, vec2 q, vec3 M) { return lay(c, sShield, 0.5 + q * 0.5, M); }
/** A thing's own picture: more bite, and its light about it. tint: that light; run: 1 when its lower left end fades out of the picture. */
vec4 shown(vec2 p, vec3 tint, float run) {
  vec2 uv = 0.5 + 0.5 * p; vec4 o = texture(self, uv); float g = grey(o.rgb) / max(o.a, 0.05);
  o.rgb *= (0.66 + 0.72 * g) * 1.12; float l = grey(o.rgb); o.rgb = max(mix(vec3(l), o.rgb, 1.12), 0.0);
  float halo = 0.5 * textureLod(self, uv, 4.0).a + 0.5 * textureLod(self, uv, 5.6).a, edgeFade = smoothstep(1.0, 0.8, max(abs(p.x), abs(p.y)));
  float rest = (1.0 - o.a) * halo * edgeFade; o = vec4(o.rgb + tint * 0.34 * rest, o.a + 0.5 * rest);
  return o * mix(1.0, smoothstep(-1.86, -1.25, p.x + p.y), run);
}
`;
