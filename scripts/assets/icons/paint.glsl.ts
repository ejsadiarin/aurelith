/**
 * The art icons (#151), painted in code: each is a picture of its own effect,
 * drawn as an animator would: flat tones in bands, a dark line round the
 * shape, a hot core. `p` runs from −1 to 1, y up. Every element keeps its own
 * ground, colours and texture, so it is known before the shape is.
 */
export const LIB = /* glsl */ `
#define PI 3.14159265
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float band(float v, float at) { return smoothstep(at - 0.012, at + 0.012, v); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
/** Distance along and across a line from a to b: x 0…1, y signed. */
vec2 along(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; float l = length(d); d /= l; return vec2(dot(p - a, d) / l, dot(p - a, vec2(-d.y, d.x))); }
float hexa(vec2 p, float r) { p = abs(p); return max(dot(p, vec2(0.8660254, 0.5)), p.y) - r; }

/** Where this pixel is on the tile, for grain and brushwork that no subject moves. */
#define HERE (gl_FragCoord.xy / HALF - 1.0)
/** The key light, from above left. */
const vec2 KEY = vec2(-0.5145, 0.8575);
/** Of any field v > 0 inside: xy the way in, z the true distance to its edge. A field that jumps (where an angle wraps) has none there. */
vec3 edge(float v) { vec2 g = vec2(dFdx(v), dFdy(v)) * HALF; float l = length(g); return vec3(g / max(l, 1e-3), v < 0.0 && l > 30.0 ? -3.0 : v / clamp(l, 0.35, 8.0)); }
float in_(float d) { return smoothstep(-0.007, 0.007, d); }
float most(vec3 c) { return max(c.r, max(c.g, c.b)); }
float grey(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

/** Ground of an icon: near black at the rim, a little light behind the subject, smoke and faint shafts in it. */
vec3 ground(vec2 p, vec3 deep, vec3 lit, vec2 at) {
  float d = length(p - at), smoke = fbm(p * 1.6 + at * 3.0 + 4.0);
  deep = mix(vec3(grey(deep)), deep, 0.85) * 0.95; lit = mix(vec3(grey(lit)), lit, 0.92) * 0.85;
  vec3 c = mix(deep, lit, exp(-d * d * 1.5) * (0.45 + 0.9 * smoothstep(0.25, 0.72, smoke)));
  c += lit * 0.16 * smoothstep(0.5, 0.7, smoke) * smoothstep(1.5, 0.3, d);
  float a = atan(p.y - at.y, p.x - at.x);
  c += lit * 0.2 * smoothstep(0.5, 0.85, noise(vec2(a * 6.0, 3.0))) * smoothstep(0.15, 0.6, d) * smoothstep(1.5, 0.6, d);
  return c;
}
/** A thin line round a shape, in its own tint: thick on the shaded side, gone on the lit one. Things that glow light the ground, the rest shade it. */
vec3 ink(vec3 c, vec3 line, float v) {
  vec3 e = edge(v); float lit = dot(-e.xy, KEY);
  c *= 1.0 - 0.5 * smoothstep(-0.15, 0.0, e.z);
  float w = mix(0.024, 0.006, smoothstep(-0.5, 0.7, lit));
  return mix(c, line * 0.75, 0.9 * smoothstep(-w - 0.008, -w + 0.004, e.z));
}
/** The light that catches a shape's edge, and a little of it coming back from below. */
vec3 rim(vec3 c, float v, vec3 light, float much) {
  vec3 e = edge(v); float lit = dot(-e.xy, KEY), k = in_(e.z);
  c = mix(c, light * 1.15, k * much * smoothstep(0.036, 0.012, e.z) * smoothstep(0.15, 0.85, lit));
  return c + light * 0.16 * much * k * smoothstep(0.07, 0.0, e.z) * smoothstep(0.3, 0.9, -lit);
}
/** Paint a shape: a soft turn from t1 to t2, one hard cel edge to t3 at depth s, then a melt into t4, hot where it is bright. */
vec3 skin(vec3 c, float v, vec3 line, vec3 t1, vec3 t2, vec3 t3, vec3 t4, float s, float far) {
  vec3 e = edge(v); float lit = dot(-e.xy, KEY), k = in_(e.z), glow = smoothstep(0.8, 0.95, most(t2));
  bool dark = grey(line) > grey(t3);
  c = dark ? c + line * 0.35 * exp(min(e.z, 0.0) * 14.0) : ink(c, line, v);
  c += (1.0 - k) * t2 * 0.3 * glow * exp(min(e.z, 0.0) * 11.0);
  float brush = fbm(HERE * vec2(5.0, 7.0) + 11.0) - 0.48;
  float q = v + brush * s * 0.7;
  vec3 b = mix(t1 * 0.72, mix(t1, t2, 0.55), smoothstep(-0.3 * s, s, q + 0.25 * s * lit));
  b = mix(b, mix(t2, t3, 0.6), smoothstep(-0.05, 0.05, (q - s) / s));
  b = mix(b, t3, smoothstep(s, mix(s, far, 0.6), q));
  b = mix(b, t4 * (1.0 + 0.3 * glow), smoothstep(mix(s, far, 0.45), far * 1.15, q));
  b *= 1.0 + 0.22 * brush;
  c = mix(c, b, k);
  return rim(c, v, dark ? line : mix(t3, t4, 0.75), dark ? 1.0 : 0.85);
}
/** Lay a shape on the picture: v > 0 inside, 0…1 toward its heart. */
vec3 lay(vec3 c, float v, vec3 line, vec3 t1, vec3 t2, vec3 t3, vec3 t4) { return skin(c, v, line, t1, t2, t3, t4, 0.3, 0.8); }
/** One tongue of flame, root at the origin, tip at y = h. */
float flame(vec2 p, float w, float h, float seed) {
  float y = p.y / h;
  float sway = (fbm(vec2(y * 1.7 - seed, seed * 3.1)) - 0.47) * 1.1 * smoothstep(0.0, 1.0, y);
  float lick = (noise(vec2(seed * 5.0 + 0.9 * p.x / w, y * 3.6 - seed)) - 0.5) * 0.34 * smoothstep(0.1, 0.6, y);
  float x = (p.x - sway * w) / w;
  float wide = y < 0.0 ? sqrt(max(0.0, 1.0 - y * y * 22.0)) : pow(max(0.0, 1.0 - y), 0.85) * (1.0 + 0.55 * sin(min(y, 1.0) * PI));
  return wide <= 0.0 ? -1.0 : min((wide - abs(x + lick)) / max(0.35, wide), 1.15 - y);
}
/** A long crystal from the origin along +y. Returns inside amount; side in s. */
float shard(vec2 p, float w, float h, out float s) {
  s = p.x;
  float y = p.y / h;
  float wide = y < 0.72 ? mix(0.55, 1.0, smoothstep(-0.1, 0.72, y)) : 1.0 - (y - 0.72) / 0.28;
  return min(min(wide * w - abs(p.x), (1.0 - y) * h), y * h + 0.02);
}
/** Sparks: small four-point glints. */
float glint(vec2 p, vec2 at, float r) { p = abs(p - at) / r; return smoothstep(1.0, 0.0, pow(p.x, 0.5) + pow(p.y, 0.5)) + 0.12 * smoothstep(0.7, 0.0, length(p)); }
/** Embers and motes, no two of a size: a hot point in a soft one. */
float dots(vec2 p, float n, float keep, float r) { vec2 i = floor(p * n), f = fract(p * n) - 0.5; float h = hash(i); f += 0.5 * (vec2(h, fract(h * 17.0)) - 0.5); r *= 0.35 + 0.85 * fract(h * 41.0); float d = length(f) / r; return step(keep, h) * (smoothstep(0.75, 0.4, d) + 0.3 * smoothstep(1.8, 0.4, d)); }

const vec3 F0 = vec3(0.23, 0.03, 0.04), F1 = vec3(0.78, 0.11, 0.06), F2 = vec3(1.0, 0.43, 0.05), F3 = vec3(1.0, 0.8, 0.22), F4 = vec3(1.0, 0.98, 0.8);
const vec3 W0 = vec3(0.01, 0.09, 0.17), W1 = vec3(0.03, 0.3, 0.58), W2 = vec3(0.1, 0.58, 0.9), W3 = vec3(0.47, 0.87, 1.0), W4 = vec3(0.96, 1.0, 1.0);
const vec3 I0 = vec3(0.06, 0.15, 0.26), I1 = vec3(0.27, 0.53, 0.76), I2 = vec3(0.6, 0.86, 0.98), I3 = vec3(0.83, 0.96, 1.0);
const vec3 S0 = vec3(0.13, 0.05, 0.3), S1 = vec3(0.52, 0.32, 0.98), S2 = vec3(0.96, 0.7, 0.2), S3 = vec3(1.0, 0.9, 0.48), S4 = vec3(1.0, 1.0, 0.92);
const vec3 G0 = vec3(0.01, 0.2, 0.2), G1 = vec3(0.08, 0.6, 0.52), G2 = vec3(0.3, 0.86, 0.7), G3 = vec3(0.7, 1.0, 0.88);
const vec3 L0 = vec3(0.3, 0.17, 0.05), L1 = vec3(0.86, 0.56, 0.17), L2 = vec3(1.0, 0.82, 0.43), L3 = vec3(1.0, 0.95, 0.72);
const vec3 V0 = vec3(0.09, 0.01, 0.2), V1 = vec3(0.4, 0.09, 0.78), V2 = vec3(0.68, 0.27, 1.0), V3 = vec3(0.92, 0.68, 1.0);
const vec3 WHITE = vec3(1.0);
`;

export const ICONS: Record<string, string> = {
  // A burning star, head down, its fire streaming up behind it.
  starfall: /* glsl */ `
    vec3 c = ground(p, vec3(0.16, 0.03, 0.1), vec3(0.75, 0.2, 0.08), vec2(-0.3, -0.35));
    vec2 q = rot(-0.72) * (p - vec2(-0.32, -0.38));
    float v = max(flame(q, 0.42, 1.65, 2.3), max(flame(q - vec2(0.2, 0.05), 0.2, 1.1, 5.2), flame(q + vec2(0.22, -0.02), 0.2, 1.2, 8.4)));
    v = max(v, 1.0 - length(q) / 0.44);
    c = lay(c, v, F0, F1, F2, F3, F4);
    vec2 s = rot(0.3) * (p - vec2(-0.32, -0.38));
    float a = atan(s.x, s.y), r = length(s);
    float star = 0.17 + 0.24 * pow(abs(cos(a * 2.5)), 3.2);
    c = mix(c, vec3(1.0, 0.55, 0.05), smoothstep(0.05, 0.0, r - star));
    c = mix(c, WHITE, smoothstep(0.012, -0.012, r - star + 0.035));
    c = mix(c, F3, dots(p + 3.0, 5.0, 0.72, 0.16) * step(v, -0.1));`,
  // Flames running over the ground.
  wildfire: /* glsl */ `
    vec3 c = ground(p, vec3(0.17, 0.02, 0.05), vec3(0.7, 0.16, 0.05), vec2(0.0, -0.4));
    vec2 q = p - vec2(0.0, -0.72); q.x -= 0.12 * q.y;
    float back = max(flame(q - vec2(-0.62, 0.0), 0.26, 0.95, 3.7), flame(q - vec2(0.62, 0.0), 0.26, 1.05, 6.1));
    c = lay(c, back, F0, vec3(0.6, 0.06, 0.05), F1, F2, F3);
    float v = max(flame(q, 0.44, 1.62, 1.4), max(flame(q - vec2(-0.36, 0.0), 0.27, 1.05, 9.2), flame(q - vec2(0.38, 0.0), 0.27, 1.15, 4.4)));
    c = lay(c, v, F0, F1, F2, F3, F4);
    float g = -0.68 - p.y + 0.06 * noise(vec2(p.x * 7.0, 1.0));
    c = ink(c, F0, g); c = mix(c, vec3(0.32, 0.05, 0.04), band(g, 0.02));
    c = mix(c, F3, dots(p + 1.7, 5.0, 0.76, 0.15) * step(v, -0.1) * step(-0.2, p.y));`,
  // The sun between two palms, poured out as one beam.
  cannon: /* glsl */ `
    vec3 c = ground(p, vec3(0.25, 0.07, 0.02), vec3(0.85, 0.36, 0.05), vec2(-0.45, -0.45));
    vec2 t = along(p, vec2(-0.5, -0.5), vec2(1.0, 1.0));
    float edge = 0.33 + 0.05 * sin(t.x * 17.0) + 0.09 * (noise(vec2(t.x * 9.0, t.y * 3.0)) - 0.5);
    float v = t.x > 0.0 ? 1.0 - abs(t.y) / edge : -1.0;
    c = lay(c, v, F0, F2, vec3(1.0, 0.65, 0.12), F3, WHITE);
    for (int i = 0; i < 2; i++) { vec2 r = vec2((t.x - 0.5 - 0.23 * float(i)) * 3.4, t.y); float o = abs(length(r * vec2(2.3, 1.0)) - 0.5 + 0.07 * float(i)); c = ink(c, F0, -o); c = ink(c, F4, -o); }
    c = lay(c, v - 0.3, F3, F3, F3, WHITE, WHITE) * step(0.3, v) + c * step(v, 0.3);
    vec2 s = p - vec2(-0.45, -0.45); float r = length(s), a = atan(s.y, s.x);
    float rays = 0.4 + 0.13 * pow(abs(cos(a * 6.0)), 3.0);
    c = lay(c, 1.0 - r / rays, F0, F1, F2, F3, F4);`,
  // A mote of starfire with its trail.
  bolt: /* glsl */ `
    vec3 c = ground(p, vec3(0.03, 0.07, 0.2), vec3(0.16, 0.44, 0.75), vec2(0.25, 0.25));
    vec2 t = along(p, vec2(-1.0, -1.0), vec2(0.3, 0.3));
    for (int i = -1; i <= 1; i++) { float k = float(i); float v = 1.0 - abs(t.y - k * 0.3) / (0.13 * smoothstep(0.1 + 0.25 * abs(k), 1.0, t.x) + 1e-3); c = mix(c, i == 0 ? W3 : W2, band(v, 0.0) * step(t.x, 1.0) * step(0.0, t.x)); if (i == 0) c = mix(c, WHITE, band(v, 0.5) * step(t.x, 1.0)); }
    vec2 s = abs(rot(0.0) * (p - vec2(0.27, 0.27)));
    float star = 0.86 - pow(pow(s.x, 0.62) + pow(s.y, 0.62), 1.0);
    vec2 u = abs(rot(PI / 4.0) * (p - vec2(0.27, 0.27))); star = max(star, 0.62 - pow(u.x, 0.62) - pow(u.y, 0.62));
    c = ink(c, vec3(0.03, 0.1, 0.3), star); c = mix(c, W2, band(star, 0.0)); c = mix(c, W3, band(star, 0.09)); c = mix(c, WHITE, band(star, 0.2));
    c += W3 * 0.4 * exp(-6.0 * length(p - vec2(0.27)));`,
  // A magic circle seen aslant, a violet ray shot through it.
  zoltraak: /* glsl */ `
    vec3 c = ground(p, vec3(0.08, 0.03, 0.18), vec3(0.42, 0.24, 0.72), vec2(-0.1, -0.1));
    vec2 q = rot(PI / 4.0) * (p + vec2(0.16)); vec2 e = q * vec2(1.0, 2.1); e = vec2(q.x, q.y * 2.05);
    vec2 t = along(p, vec2(-0.16), vec2(1.1, 1.1));
    float r = length(e), a = atan(e.y, e.x);
    float ring = min(min(abs(r - 0.86) - 0.035, abs(r - 0.6) - 0.022), abs(r - 0.3) - 0.02);
    float rune = max(abs(r - 0.73) - 0.07, -0.045 + 0.09 * step(0.48, noise(vec2(floor(a * 7.0) * 3.1, floor(r * 26.0)))));
    float tri = 9.0; for (int i = 0; i < 6; i++) { float b = float(i) * PI / 3.0; float b2 = b + 2.0 * PI / 3.0; tri = min(tri, seg(e, 0.58 * vec2(cos(b), sin(b)), 0.58 * vec2(cos(b2), sin(b2))) - 0.014); }
    float m = min(min(ring, tri), max(rune, -1.0));
    c = mix(c, V0, smoothstep(0.05, 0.02, m)); c = mix(c, V3, smoothstep(0.012, -0.004, m)); 
    float v = t.x > 0.0 ? 1.0 - abs(t.y) / (0.2 + 0.05 * sin(t.x * 21.0) * t.x) : (1.0 - length(p + 0.16) / 0.2);
    c = lay(c, v, V0, V1, V2, V3, WHITE);
    vec2 u = along(p, vec2(-0.16), vec2(-1.1)); float w = u.x > 0.0 ? 1.0 - abs(u.y) / (0.09 * (1.0 - u.x)) : -1.0; c = mix(c, V2, band(w, 0.0)); c = mix(c, WHITE, band(w, 0.45));`,
  // A sphere of turning wind.
  rasengan: /* glsl */ `
    vec3 c = ground(p, vec3(0.01, 0.1, 0.2), vec3(0.1, 0.5, 0.7), vec2(0.0));
    float r = length(p), a = atan(p.y, p.x);
    float out_ = sin(a * 3.0 + 7.0 * log(r + 0.05)); 
    c = mix(c, vec3(0.16, 0.6, 0.78), band(out_, 0.55) * smoothstep(1.15, 0.7, r));
    float v = 1.0 - r / 0.7;
    c = ink(c, W0, v); c = mix(c, W2, band(v, 0.0));
    if (v > 0.0) {
      float swirl = sin(a * 2.0 - 9.0 * pow(r, 0.7) + 0.8 * noise(p * 4.0));
      float fine = sin(a * 5.0 - 17.0 * pow(r, 0.6));
      c = mix(W1, W2, band(swirl, -0.35)); c = mix(c, W3, band(swirl, 0.25)); c = mix(c, W4, band(swirl, 0.72));
      c = mix(c, W4, 0.6 * band(fine, 0.86));
      c = mix(c, W1, band(r, 0.63) * 0.7);
      c = mix(c, WHITE, smoothstep(0.24, 0.13, r)); c += W3 * 0.5 * exp(-7.0 * r);
    }`,
  // A column of wind, wide at the top.
  cyclone: /* glsl */ `
    vec3 c = ground(p, vec3(0.01, 0.12, 0.15), vec3(0.12, 0.52, 0.48), vec2(0.0, 0.1));
    for (int i = 0; i < 8; i++) {
      float k = float(i) / 7.0; float y = -0.8 + 1.5 * k; float w = 0.12 + 0.74 * pow(k, 1.25); float x = 0.13 * sin(k * 5.0 + 0.6);
      vec2 q = (p - vec2(x, y)) * rot(-0.13); vec2 e = vec2(q.x / w, q.y / (0.07 + 0.15 * w));
      float r = length(e), a = atan(e.y, e.x);
      float open = smoothstep(-0.2, 0.9, sin(a - 0.5 - float(i) * 0.9) * -1.0 + 0.9);
      float thick = 0.34 * open * (0.7 + 0.3 * sin(a * 3.0 + float(i)));
      float v = thick - abs(r - 0.8);
      float fill = 1.0 - r; c = mix(c, mix(G0, G1, 0.45), 0.75 * band(fill, 0.1));
      c = ink(c, G0, v); c = mix(c, e.y > 0.0 ? G1 : G2, band(v, 0.0)); c = mix(c, e.y > 0.0 ? G2 : G3, band(v, 0.12)); c = mix(c, WHITE, band(v, 0.24) * step(e.y, 0.0));
    }
    c = mix(c, G3, dots(p + 5.0, 4.5, 0.78, 0.12));`,
  // Lightning.
  thunder: /* glsl */ `
    vec3 c = ground(p, vec3(0.07, 0.03, 0.2), vec3(0.36, 0.22, 0.75), vec2(0.0, 0.1));
    float cl = fbm(p * 2.4 + 3.0) - 0.62 + 0.62 * smoothstep(0.35, 1.0, p.y); c = mix(c, vec3(0.1, 0.06, 0.26), band(cl, 0.05)); c = mix(c, vec3(0.24, 0.16, 0.48), band(cl, 0.2));
    vec2 a[7]; a[0] = vec2(0.28, 1.05); a[1] = vec2(-0.32, 0.12); a[2] = vec2(0.06, 0.16); a[3] = vec2(-0.3, -1.0); a[4] = vec2(0.5, 0.28); a[5] = vec2(0.12, 0.3); a[6] = vec2(0.74, 1.05);
    float d = 1e9; float s = 1.0;
    for (int i = 0, j = 6; i < 7; j = i, i++) { vec2 e = a[j] - a[i], w = p - a[i]; vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0); d = min(d, dot(b, b)); bvec3 q = bvec3(p.y >= a[i].y, p.y < a[j].y, e.x * w.y > e.y * w.x); if (all(q) || all(not(q))) s = -s; }
    float v = -s * sqrt(d);
    float br = 9.0; br = min(br, seg(p, vec2(-0.12, 0.13), vec2(-0.55, -0.12))); br = min(br, seg(p, vec2(-0.55, -0.12), vec2(-0.5, -0.4))); br = min(br, seg(p, vec2(-0.5, -0.4), vec2(-0.82, -0.72))); br = min(br, seg(p, vec2(0.2, -0.1), vec2(0.6, -0.3))); br = min(br, seg(p, vec2(0.6, -0.3), vec2(0.5, -0.52))); br = min(br, seg(p, vec2(0.5, -0.52), vec2(0.8, -0.85)));
    c += S1 * 0.9 * exp(-7.0 * max(0.0, -v)); c = mix(c, S1, band(0.055 - br, 0.0)); c = mix(c, S4, band(0.026 - br, 0.0));
    c = ink(c, S0, v); c = mix(c, S2, band(v, 0.0)); c = mix(c, S3, band(v, 0.045)); c = mix(c, S4, band(v, 0.1));`,
  // Ice bursting outward in a ring.
  nova: /* glsl */ `
    vec3 c = ground(p, vec3(0.03, 0.12, 0.3), vec3(0.3, 0.62, 0.9), vec2(0.0));
    for (int l = 0; l < 2; l++) for (int i = 0; i < 8; i++) {
      float a = (float(i) + (l == 0 ? 0.5 : 0.0)) * PI / 4.0 + 0.12; vec2 d = vec2(-sin(a), cos(a));
      c = iceOn(c, p, 0.1 * d, a, l == 0 ? 0.11 : 0.14, (l == 0 ? 0.72 : i % 2 == 0 ? 1.0 : 0.82) - 0.1); if (l == 0 && i == 7) c *= vec3(0.62, 0.72, 0.8);
    }
    float r = length(p); c = skin(c, 0.22 - r, I0, I1, I2, I3, WHITE, 0.05, 0.11); c += I2 * 0.35 * exp(-5.0 * r);
    c = mix(c, WHITE, dots(p + 2.0, 5.0, 0.74, 0.12) * 0.9);`,
  // A great wave, curling over.
  riptide: /* glsl */ `
    vec3 c = ground(p, vec3(0.03, 0.2, 0.42), vec3(0.55, 0.85, 1.0), vec2(0.5, 0.35));
    vec2 o = vec2(0.3, 0.02); vec2 q = p - o; float r = length(q);
    // A back that rises from the left, and a lip that curls over an open hollow.
    float back = 0.12 + 0.6 * smoothstep(-1.25, 0.12, p.x) - p.y;
    float round_ = 0.74 - r;
    float body = p.x < o.x ? min(back + 0.1, max(round_, -0.1 + o.x - p.x - 0.55 * max(0.0, p.y))) : round_ * step(-0.12, q.y);
    vec2 h = q - vec2(0.03, -0.03); float hollow = min(0.47 - length(h * vec2(1.0, 1.0)), 9.0);
    if (h.x > 0.0) hollow = max(hollow, min(0.47 - abs(h.y + 0.2) , 0.3 - h.y));
    float ang = atan(q.y, q.x);
    float v = min(body, -hollow); if (q.x > 0.0 && ang < 0.35) v = -1.0;
    float sea = -0.42 + 0.05 * sin(p.x * 6.0) - p.y; v = max(v, sea);
    c = ink(c, W0, v); c = mix(c, W1, band(v, 0.0));
    float flow = sin(13.0 * r + 1.6 * noise(p * 2.5) - 2.2 * p.x); c = mix(c, mix(W1 * 0.95, W2, smoothstep(-0.9, 0.7, flow)), band(v, 0.0)); c = mix(c, W2 * 1.05, 0.8 * band(v, 0.0) * band(flow, 0.1)); c = mix(c, W3, band(v, 0.015) * smoothstep(0.55, 0.9, flow)); c = mix(c, W4, 0.5 * band(v, 0.02) * smoothstep(0.78, 0.9, noise(vec2(r * 24.0, ang * 2.0 + p.x)))); c = rim(c, v, W4, 0.8);
    for (int l = 0; l < 3; l++) for (int i = 0; i < 13; i++) { float k = float(i) / 12.0; float b = mix(2.5, 0.12, k); float s = 0.075 + 0.055 * k + 0.03 * sin(float(i) * 3.7); vec2 f = o + (0.66 - 0.1 * k + 0.05 * sin(float(i) * 2.3)) * vec2(cos(b), sin(b)); if (i == 12) f += vec2(-0.02, -0.12); if (i == 11) f += vec2(0.03, -0.03); float m = s - length(p - f); c = l == 0 ? ink(c, W1, m) : l == 1 ? mix(c, mix(W2, W3, smoothstep(0.0, 0.1, m)), band(m, 0.0)) : mix(c, WHITE * 1.1, smoothstep(-0.03, 0.04, s - 0.03 - length(p - f - vec2(-0.02, 0.035)))); }
    c = mix(c, WHITE, dots(p + 1.3, 5.5, 0.68, 0.16) * step(0.15, p.y) * step(v, -0.12) * step(0.8, r));
    float foam = -0.7 + 0.07 * sin(p.x * 9.0) + 0.05 * sin(p.x * 17.0) - p.y; c = skin(c, foam, W1, W2, W3, WHITE, WHITE, 0.04, 0.12);`,
  // One breath drawn as a ring of water.
  breath: /* glsl */ `
    vec3 c = ground(p, vec3(0.01, 0.12, 0.28), vec3(0.1, 0.45, 0.68), vec2(0.0));
    float r = length(p), a = atan(p.y, p.x);
    for (int i = 0; i < 2; i++) {
      float k = mod(a + PI * float(i) + 0.9, 2.0 * PI) / (2.0 * PI);
      float path = 0.3 + 0.52 * k; path -= 0.0; float w = 0.25 * pow(sin(PI * clamp(k * 1.12, 0.0, 1.0)), 0.7);
      float v = k < 0.9 ? (w - abs(r - path)) : -1.0; float t = (r - path) / max(w, 1e-3);
      c = ink(c, W0, v); float wet = noise(vec2(k * 9.0 + float(i) * 5.0, t * 5.0)) - 0.5, on = band(v, 0.0); c = mix(c, mix(W1 * 0.75, W2, smoothstep(-0.9, 0.25, t + 0.5 * wet)), on); c = mix(c, mix(W2, W3, smoothstep(0.25, 0.6, t)), on * band(t + 0.35 * wet, 0.3)); c = mix(c, W4 * 1.1, on * smoothstep(0.6, 0.95, t + 0.3 * wet)); c = rim(c, v, W4, 0.7);
    }
    for (int i = 0; i < 5; i++) { float b = float(i) * 1.32 + 0.5; vec2 q = p - (0.88 + 0.05 * sin(b * 7.0)) * vec2(cos(b), sin(b)); float s = 0.06 + 0.03 * sin(b * 5.0); c = mix(c, W3, band(s - length(q), 0.0)); c = mix(c, WHITE, band(s * 0.45 - length(q - vec2(-0.015, 0.02)), 0.0)); }
    c = mix(c, WHITE, smoothstep(0.17, 0.12, r)); c += W3 * 0.45 * exp(-8.0 * r);`,
  // A rock torn from the ground.
  boulder: /* glsl */ `
    vec3 c = ground(p, vec3(0.15, 0.09, 0.05), vec3(0.72, 0.5, 0.26), vec2(0.1, 0.15));
    vec2 t = along(p, vec2(-1.1, -1.0), vec2(0.1, 0.1)); for (int i = -2; i <= 2; i++) { float k = float(i); c = mix(c, vec3(0.93, 0.76, 0.48), 0.7 * band(0.03 * t.x - abs(t.y - k * 0.24), 0.0) * step(t.x, 0.75 - 0.08 * abs(k)) * step(0.15, t.x)); }
    vec2 q = rot(0.3) * (p - vec2(0.12, 0.12)); float r = 1e9;
    for (int i = 0; i < 9; i++) { float b = float(i) * 0.698 + 0.3 * hash(vec2(float(i), 3.0)); r = min(r, 0.6 + 0.09 * hash(vec2(float(i), 9.0)) - dot(q, vec2(cos(b), sin(b)))); }
    c = ink(c, vec3(0.12, 0.07, 0.05), r);
    if (r > 0.0) {
      float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0); for (int i = 0; i < 11; i++) { float h = float(i); vec2 s = 0.62 * (vec2(hash(vec2(h, 1.3)), hash(vec2(h, 5.7))) * 2.0 - 1.0); float d = length(q - s); if (d < d1) { d2 = d1; d1 = d; id = s; } else d2 = min(d2, d); }
      float lit = dot(normalize(vec3(rot(-0.3) * id * 1.3, 0.55)), normalize(vec3(-0.45, 0.75, 0.55)));
      vec3 t0 = vec3(0.35, 0.23, 0.15), t1 = vec3(0.58, 0.41, 0.26), t2 = vec3(0.82, 0.64, 0.43), t3 = vec3(0.98, 0.87, 0.66);
      vec3 s = lit < 0.15 ? t0 : lit < 0.5 ? t1 : lit < 0.8 ? t2 : t3; s *= 0.93 + 0.14 * step(0.5, noise(q * 12.0)); c = mix(vec3(0.2, 0.12, 0.08), s, smoothstep(0.012, 0.035, d2 - d1)); }
    for (int i = 0; i < 6; i++) { float h = float(i); vec2 at = vec2(-0.72 + 0.27 * h - 0.12 * step(3.0, h), -0.82 + 0.2 * hash(vec2(h, 2.0)) + (h < 2.0 ? 0.3 * h : 0.0)); vec2 e = rot(h * 1.3) * (p - at); float m = 0.07 + 0.05 * hash(vec2(h, 8.0)) - max(abs(e.x) + 0.4 * abs(e.y), abs(e.y)); c = ink(c, vec3(0.12, 0.07, 0.05), m); c = mix(c, e.y > 0.0 ? vec3(0.82, 0.64, 0.43) : vec3(0.5, 0.35, 0.22), band(m, 0.0)); }`,
  // A sphere of woven hexagons.
  ward: /* glsl */ `
    vec3 c = ground(p, vec3(0.05, 0.12, 0.22), vec3(0.3, 0.55, 0.62), vec2(0.0));
    float h = hexa(p, 0.8); c = ink(c, L0 * 0.6, -h); c = mix(c, L1, band(-h, 0.0)); c = mix(c, L3, band(-h, 0.035) * step(p.x * 0.4, p.y)); 
    if (h < -0.09) {
      float r = length(p); vec2 q = p * (1.0 + 0.35 * r * r) * 3.1; vec2 s = vec2(1.0, 1.7320508); vec2 a1 = mod(q.yx, s) - s * 0.5, a2 = mod(q.yx - s * 0.5, s) - s * 0.5; vec2 g = dot(a1, a1) < dot(a2, a2) ? a1 : a2; vec2 id = q.yx - g;
      float e = 0.5 - max(abs(g.x), dot(abs(g), vec2(0.5, 0.8660254))); float n = hash(floor(id * 3.0 + 0.5));
      vec3 cell = mix(vec3(0.07, 0.42, 0.6), vec3(0.2, 0.72, 0.85), n); cell = mix(cell, vec3(0.75, 1.0, 1.0), step(0.75, n) * 0.75); cell = mix(cell, WHITE, 0.45 * smoothstep(0.75, 0.0, length(p - vec2(-0.25, 0.32))));
      c = mix(vec3(0.95, 0.99, 0.92), cell, smoothstep(0.035, 0.07, e)); c = mix(vec3(0.03, 0.16, 0.28), c, band(-h, 0.115)); }`,
  // A pane of hexagons that throws a shot back.
  mirror: /* glsl */ `
    vec3 c = ground(p, vec3(0.1, 0.05, 0.22), vec3(0.45, 0.42, 0.8), vec2(0.2, 0.0));
    vec2 q = vec2((p.x - 0.12) * 1.55 + p.y * 0.22, p.y); float n = 0.0;
    for (int i = 0; i < 7; i++) { float b = (float(i) - 0.5) * PI / 3.0; vec2 at = i == 0 ? vec2(0.0) : 0.56 * vec2(cos(b), sin(b)); float h = -hexa(q - at, 0.265); vec2 g = q - at;
      c = ink(c, vec3(0.13, 0.05, 0.3), h); c = mix(c, vec3(0.62, 0.78, 1.0), band(h, 0.0)); vec3 f = mix(vec3(0.33, 0.36, 0.86), vec3(0.6, 0.86, 1.0), smoothstep(-0.3, 0.3, g.x + g.y)); f = mix(f, WHITE, band(0.05 - abs(g.x + g.y * 0.8 - 0.06), 0.0) * 0.85); c = mix(c, f, band(h, 0.045)); }
    vec2 hit = vec2(0.02, 0.0); float a1 = seg(p, vec2(-1.1, 0.75), hit), a2 = seg(p, hit, vec2(-1.1, -0.75));
    c = mix(c, vec3(0.3, 0.03, 0.12), band(0.1 - a1, 0.0)); c = mix(c, vec3(1.0, 0.36, 0.42), band(0.065 - a1, 0.0)); c = mix(c, vec3(0.3, 0.2, 0.02), band(0.13 - a2, 0.0)); c = mix(c, S3, band(0.095 - a2, 0.0)); c = mix(c, WHITE, band(0.045 - a2, 0.0));
    float g = glint(p, hit, 0.95); c = mix(c, WHITE, smoothstep(0.05, 0.3, g)); c = mix(c, WHITE, smoothstep(0.17, 0.12, length(p - hit)));`,
  // First light that mends: a bloom of gold-green petals.
  mend: /* glsl */ `
    vec3 c = ground(p, vec3(0.03, 0.2, 0.12), vec3(0.5, 0.78, 0.36), vec2(0.0, -0.05));
    float r = length(p), a = atan(p.y, p.x);
    for (int l = 0; l < 2; l++) for (int i = 0; i < 4; i++) { float b = float(i) * PI / 2.0 + (l == 0 ? PI / 4.0 : 0.0); vec2 q = rot(b) * p; float h = l == 0 ? 0.78 : 0.94; float y = q.y / h; float w = (l == 0 ? 0.24 : 0.29) * pow(max(0.0, sin(PI * clamp(pow(max(y, 0.0), 0.75), 0.0, 1.0))), 0.8); float v = y > 0.0 && y < 1.0 ? w - abs(q.x) : -1.0;
      c = ink(c, vec3(0.03, 0.2, 0.1), v); c = mix(c, l == 0 ? vec3(0.2, 0.62, 0.3) : vec3(0.55, 0.88, 0.36), band(v, 0.0)); c = mix(c, l == 0 ? vec3(0.4, 0.8, 0.36) : vec3(0.88, 1.0, 0.56), band(v, 0.0) * step(0.0, q.x)); c = mix(c, vec3(1.0, 1.0, 0.86), band(v - 0.02, 0.0) * step(abs(q.x), 0.022 * (1.2 - y))); }
    c = mix(c, L0, band(0.3 - r, 0.0)); c = mix(c, L2, band(0.255 - r, 0.0)); vec2 q = abs(p); float plus = min(max(q.x, q.y), 1.0); float pl = max(min(0.07 - q.x, 0.19 - q.y), min(0.19 - q.x, 0.07 - q.y)); c = mix(c, WHITE, band(pl, 0.0));
    c = mix(c, vec3(1.0, 1.0, 0.8), dots(p + 4.1, 4.5, 0.76, 0.12) * step(0.4, r));`,
  // Red and blue falling into one.
  purple: /* glsl */ `
    float r = length(p), a = atan(p.y, p.x);
    vec3 c = ground(p, vec3(0.05, 0.0, 0.12), vec3(0.38, 0.1, 0.66), vec2(0.0));
    for (int i = 0; i < 2; i++) { float k = mod(a + PI * float(i) - 0.5, 2.0 * PI) / (2.0 * PI); float path = 0.4 + 0.46 * k; float w = 0.15 * k + 0.03; float v = w - abs(r - path); vec3 d = i == 0 ? vec3(0.05, 0.35, 1.0) : vec3(1.0, 0.1, 0.2), l = i == 0 ? vec3(0.5, 0.85, 1.0) : vec3(1.0, 0.62, 0.55); c = mix(c, d * 0.35, band(v, -0.05) * step(0.04, k)); c = mix(c, d, band(v, 0.0) * step(0.04, k)); c = mix(c, l, band(v, 0.05) * step(0.04, k)); c = mix(c, WHITE, band(v, 0.12) * step(0.04, k)); }
    float edge = 0.52 + 0.035 * sin(a * 9.0) + 0.03 * sin(a * 5.0 + 1.0); float v = 1.0 - r / edge;
    c = ink(c, V0, v); c = mix(c, V1, band(v, 0.0)); float s = sin(a * 2.0 + 6.0 * r + 1.5 * noise(p * 5.0)); c = mix(c, V2, band(v, 0.0) * band(s, 0.1)); c = mix(c, V3, band(v, 0.06) * band(s, 0.72)); c = mix(c, V3, band(v, 0.52)); c = mix(c, WHITE, band(v, 0.64)); c += V2 * 0.5 * exp(-5.0 * r);
    vec2 u = rot(0.5) * p; c = mix(c, WHITE, band(0.028 * (1.0 - abs(u.x)) - abs(u.y), 0.0));`,
  // Gone from here, there already.
  step: /* glsl */ `
    vec3 c = ground(p, vec3(0.03, 0.06, 0.2), vec3(0.2, 0.45, 0.8), vec2(0.4, 0.0));
    for (int i = 0; i < 6; i++) { float y = -0.62 + 0.25 * float(i); float l = 0.9 - 0.5 * hash(vec2(float(i), 2.0)); float w = 0.03 * (1.0 - (p.x + 1.0) / 1.6) * 0.0 + 0.026 * smoothstep(-1.0, 0.3, p.x); c = mix(c, W2, band(w - abs(p.y - y), 0.0) * step(p.x, 0.2) * step(-l, p.x)); }
    for (int i = 0; i < 3; i++) { float k = float(i); vec2 q = p - vec2(-0.5 + 0.43 * k, 0.0); float s = 0.4 + 0.17 * k; q /= s * 1.35; float v = min(0.32 - abs(q.x + abs(q.y) * 0.75 - 0.22), 0.78 - abs(q.y)); c = i == 0 ? skin(c, v, W0, W0, W1 * 0.8, W1, W1, 0.1, 0.3) : i == 1 ? skin(c, v, W0, W1, W1, W2, W2, 0.1, 0.4) : skin(c, v, W0, W2, W3, W3, WHITE, 0.09, 0.2); }`,
};
