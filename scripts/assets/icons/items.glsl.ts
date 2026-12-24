/** Weapons, worn things and food (#151), in the hand of the art icons but on clear ground: the slot behind them shows their rarity. */
export const ITEM_LIB = /* glsl */ `
const vec3 ST0 = vec3(0.17, 0.2, 0.27), ST1 = vec3(0.5, 0.57, 0.67), ST2 = vec3(0.93, 0.97, 1.0);
const vec3 GO0 = vec3(0.34, 0.19, 0.08), GO1 = vec3(0.8, 0.55, 0.22), GO2 = vec3(1.0, 0.88, 0.56);
const vec3 WO0 = vec3(0.24, 0.12, 0.07), WO1 = vec3(0.5, 0.29, 0.15), WO2 = vec3(0.74, 0.48, 0.26);
const vec3 RE0 = vec3(0.35, 0.04, 0.08), RE1 = vec3(0.8, 0.16, 0.18), RE2 = vec3(1.0, 0.46, 0.36);
const vec3 BL0 = vec3(0.05, 0.12, 0.26), BL1 = vec3(0.12, 0.33, 0.6), BL2 = vec3(0.5, 0.86, 1.0);
/** Lay a shape (d > 0 inside): a thin line, body, light side where m > 0, a thin shine where h > 0. Steel and gold mirror a sky, a dark horizon and one flash. */
void put(inout vec4 o, float d, vec3 dark, vec3 mid, vec3 light, float m, float h) {
  vec3 e = edge(d); float lit = dot(-e.xy, KEY), k = in_(e.z);
  bool steel = mid == ST1 || mid == ST2, metal = steel || mid == GO1;
  float w = mix(0.026, 0.01, smoothstep(-0.5, 0.7, lit));
  o = mix(o, vec4(dark * 0.3, 1.0), smoothstep(-w - 0.008, -w + 0.004, e.z));
  float side = band(m, 0.0); vec3 b = mix(mid, light, side);
  if (metal) {
    float s = dot(HERE, vec2(0.55, 0.835)) + 0.12 * side, r = noise(vec2(s * 4.2 + 1.3, side * 3.0 + 2.0));
    vec3 far = mix(dark * 1.25, light, smoothstep(0.28, 0.7, r)); b = mix(mix(dark, b, 0.72 + 0.28 * side), far, 0.42);
    b = mix(b, light * vec3(1.05, 0.92, 0.8), 0.25 * smoothstep(0.1, 0.0, abs(s + 0.45)));
    b += light * 0.75 * exp(-pow((s - 0.42) / 0.05, 2.0)) * (0.45 + 0.55 * side) + light * 0.25 * exp(-pow((s - 0.3) / 0.02, 2.0));
  } else {
    b = mix(mix(dark, b, 0.55), b, smoothstep(0.0, 0.11, e.z + 0.05 * lit)); b *= 0.9 + 0.22 * fbm(HERE * 8.0);
  }
  b *= 1.0 - 0.4 * smoothstep(0.04, 0.0, e.z) * smoothstep(0.0, 0.8, -lit);
  b = mix(b, mix(light, vec3(1.0), 0.5) * 1.1, (metal ? 0.9 : 0.6) * smoothstep(0.03, 0.01, e.z) * smoothstep(0.1, 0.8, lit));
  b = mix(b, vec3(1.1), band(h, 0.0) * 0.8);
  o.rgb = mix(o.rgb, b, k);
}
float cap(vec2 p, vec2 a, vec2 b, float r) { return r - seg(p, a, b); }
/** Taper from ra at a to rb at b. */
float cone(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return mix(ra, rb, t) - length(p - a - d * t); }
float rect(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; return -max(q.x, q.y); }
/** Out of the picture's corner: +y runs up along the weapon. */
vec2 lean(vec2 p, float a) { return rot(-a) * p; }
/** The cross of a sword: two arms that thin out and dip toward the blade. */
float guard(vec2 q, float y, float w, float r) { q.x = abs(q.x); return max(cone(q, vec2(0.0, y), vec2(w, y + 0.24 * w), r, r * 0.35), r * 1.25 - length((q - vec2(0.0, y)) * vec2(0.8, 1.0))); }
/** A straight blade from y = a to y = b. */
float blade(vec2 q, float a, float b, float w) { float t = (q.y - a) / (b - a); return min(min(w * smoothstep(1.02, 0.86, t) - abs(q.x), q.y - a), b - q.y); }
`;

export const ITEMS: Record<string, string> = {
  katana: /* glsl */ `vec2 q = lean(p, 0.72); q.x += 0.16 * q.y * q.y - 0.05;
    put(o, blade(q, -0.42, 1.12, 0.085), ST0, ST1, ST2, q.x - 0.0, -1.0); put(o, blade(q - vec2(0.0), -0.42, 1.0, 0.0), ST0, ST1, ST2, 0.0, -1.0);
    put(o, cap(q, vec2(0.0, -1.05), vec2(0.0, -0.5), 0.085), vec3(0.2, 0.05, 0.1), vec3(0.36, 0.1, 0.2), vec3(0.95, 0.8, 0.6), 0.04 - abs(abs(q.x) - 0.075 + 0.09 * abs(fract(q.y * 5.0) - 0.5) * 2.0), -1.0);
    put(o, 0.085 - abs(q.y + 0.44) * 1.6 - 0.25 * max(0.0, abs(q.x) - 0.12), GO0, GO1, GO2, q.y + 0.44, -1.0); o = abs(q.x) > 0.24 && abs(q.y + 0.44) < 0.12 && q.y > -0.6 ? vec4(o.rgb, o.a) : o;`,
  longsword: /* glsl */ `vec2 q = lean(p, 0.72);
    put(o, blade(q, -0.4, 1.15, 0.13), ST0, ST1, ST2, q.x, 0.012 - abs(q.x)); 
    put(o, cone(q, vec2(0.0, -0.95), vec2(0.0, -0.4), 0.045, 0.062), WO0, WO1, WO2, sin(q.y * 38.0 + q.x * 12.0), -1.0);
    put(o, guard(q, -0.4, 0.37, 0.075), GO0, GO1, GO2, q.y + 0.37, -1.0); put(o, 0.09 - length((q - vec2(0.0, -0.98)) * vec2(1.0, 0.8)), GO0, GO1, GO2, q.y + 1.0 - q.x, -1.0); put(o, 0.07 - length(q - vec2(0.0, -0.38)), BL0, BL1, BL2, q.y + 0.37 - q.x, -1.0);`,
  twinblades: /* glsl */ `for (int i = 0; i < 2; i++) { vec2 q = lean(vec2(i == 0 ? -p.x : p.x, p.y), 0.72);
    put(o, blade(q, -0.4, 1.12, 0.1), ST0, ST1, ST2, i == 0 ? -q.x : q.x, 0.01 - abs(q.x)); put(o, cap(q, vec2(0.0, -0.92), vec2(0.0, -0.4), 0.06), WO0, WO1, WO2, sin(q.y * 38.0), -1.0);
    put(o, guard(q, -0.4, 0.29, 0.065), GO0, GO1, GO2, q.y + 0.37, -1.0); put(o, 0.09 - length(q - vec2(0.0, -0.98)), GO0, GO1, GO2, q.y + 0.98, -1.0); }`,
  greataxe: /* glsl */ `vec2 q = lean(p, 0.72);
    put(o, cap(q, vec2(0.0, -1.1), vec2(0.0, 0.95), 0.06), WO0, WO1, WO2, -q.x, -1.0);
    for (int i = 0; i < 2; i++) { float s = i == 0 ? 1.0 : -1.0; vec2 h = vec2(q.x * s, q.y - 0.5); float ax = min(min(0.62 - length(h - vec2(0.05, 0.0)), h.x - 0.02), min(length(h - vec2(0.12, 0.62)) - 0.4, length(h - vec2(0.12, -0.62)) - 0.4)); put(o, ax, ST0, ST1, ST2, length(h - vec2(0.05, 0.0)) - 0.5, -1.0); }
    put(o, rect(q, vec2(0.0, 0.5), vec2(0.1, 0.2)), GO0, GO1, GO2, -q.x, -1.0); put(o, blade(q, 0.68, 1.1, 0.06), ST0, ST1, ST2, q.x, -1.0);`,
  spear: /* glsl */ `vec2 q = lean(p, 0.72);
    put(o, cap(q, vec2(0.0, -1.25), vec2(0.0, 0.42), 0.05), WO0, WO1, WO2, -q.x, -1.0);
    float t = (q.y - 0.36) / 0.9; float w = 0.2 * pow(max(0.0, sin(PI * clamp(pow(max(t, 0.0), 0.6), 0.0, 1.0))), 0.8); put(o, t > 0.0 && t < 1.0 ? w - abs(q.x) : -1.0, ST0, ST1, ST2, q.x, 0.012 - abs(q.x));
    put(o, rect(q, vec2(0.0, 0.34), vec2(0.085, 0.09)), GO0, GO1, GO2, -q.x, -1.0); put(o, cone(q, vec2(0.06, 0.25), vec2(0.27, -0.2), 0.07, 0.012), RE0, RE1, RE2, q.y - 0.1, -1.0); put(o, cone(q, vec2(-0.03, 0.25), vec2(0.06, -0.3), 0.07, 0.012), RE0, RE1, RE2, q.x, -1.0);`,
  staff: /* glsl */ `vec2 q = lean(p, 0.72);
    put(o, cap(q, vec2(0.0, -1.2), vec2(0.0, 0.3), 0.055), WO0, WO1, WO2, -q.x, -1.0); put(o, rect(q, vec2(0.0, -0.1), vec2(0.08, 0.05)), GO0, GO1, GO2, -q.x, -1.0);
    vec2 h = q - vec2(0.0, 0.66); float a = atan(h.x, h.y); put(o, 0.055 + 0.02 * cos(a * 6.0) - abs(length(h) - 0.36), GO0, GO1, GO2, -h.x + h.y, -1.0);
    float s; float g = shard(h * vec2(1.0, 1.0) + vec2(0.0, 0.26), 0.15, 0.54, s); put(o, g, BL0, BL1, BL2, h.x, 0.02 - abs(h.x + 0.05)); put(o, cone(q, vec2(0.0, 0.26), vec2(0.0, 0.42), 0.1, 0.05), GO0, GO1, GO2, -q.x, -1.0);`,
  wand: /* glsl */ `vec2 q = lean(p, 0.72);
    put(o, cone(q, vec2(0.0, -0.95), vec2(0.0, 0.5), 0.085, 0.045), WO0, WO1, WO2, sin(q.y * 16.0 + q.x * 14.0) - 0.2, -1.0); put(o, rect(q, vec2(0.0, -0.5), vec2(0.1, 0.05)), GO0, GO1, GO2, -q.x, -1.0); put(o, rect(q, vec2(0.0, 0.42), vec2(0.08, 0.05)), GO0, GO1, GO2, -q.x, -1.0);
    vec2 h = abs(p - vec2(0.45, 0.5)); float st = 0.62 - pow(h.x, 0.62) - pow(h.y, 0.62); put(o, st, vec3(0.5, 0.2, 0.7), vec3(0.95, 0.66, 1.0), vec3(1.0), st - 0.14, -1.0); vec2 k = abs(p - vec2(0.82, 0.12)); put(o, 0.3 - pow(k.x, 0.62) - pow(k.y, 0.62), GO0, GO2, vec3(1.0), 0.0, -1.0); k = abs(p - vec2(0.0, 0.78)); put(o, 0.33 - pow(k.x, 0.62) - pow(k.y, 0.62), GO0, GO2, vec3(1.0), 0.0, -1.0);`,
  runehands: /* glsl */ `float r = length(p), a = atan(p.y, p.x); put(o, 0.05 - abs(r - 0.86), V0, V2, V3, p.y - p.x, -1.0); put(o, 0.03 - abs(r - 0.68), V0, V2, V3, p.y - p.x, -1.0);
    for (int i = 0; i < 6; i++) { float b = float(i) * PI / 3.0; vec2 k = rot(b) * p - vec2(0.0, 0.77); put(o, 0.055 - abs(k.x) - abs(k.y), V0, V3, vec3(1.0), 0.0, -1.0); }
    vec2 h = p - vec2(0.0, -0.08); vec3 K0 = vec3(0.4, 0.2, 0.12), K1 = vec3(0.93, 0.7, 0.54), K2 = vec3(1.0, 0.88, 0.74);
    for (int i = 0; i < 4; i++) { float k = float(i) - 1.5; put(o, cap(h, vec2(k * 0.115, 0.0), vec2(k * 0.15, 0.42 - 0.07 * abs(k - 0.0)), 0.058), K0, K1, K2, -h.x + k * 0.13, -1.0); } put(o, cap(h, vec2(-0.12, -0.16), vec2(-0.38, 0.08), 0.062), K0, K1, K2, h.y + 0.05, -1.0); put(o, 0.24 - length(h * vec2(1.0, 0.92) - vec2(0.0, -0.06)), K0, K1, K2, -h.x + h.y, -1.0);
    put(o, rect(h, vec2(0.0, -0.36), vec2(0.19, 0.11)), BL0, vec3(0.3, 0.2, 0.55), vec3(0.5, 0.36, 0.8), -h.x, -1.0); put(o, 0.03 - abs(length(h - vec2(0.0, -0.05)) - 0.12), V0, V2, WHITE, 1.0, -1.0);`,
  bow: /* glsl */ `vec2 q = lean(p, 0.72); q.x += 0.18; float s = seg(q, vec2(-0.02, -0.98), vec2(-0.02, 0.98)); put(o, 0.014 - s, ST0, ST2, ST2, 0.0, -1.0);
    float x = 0.46 * (1.0 - q.y * q.y) - 0.09 * smoothstep(0.7, 1.0, abs(q.y)) + 0.0; put(o, min(0.075 * (1.15 - 0.6 * abs(q.y)) - 0.8 * abs(q.x - x) / sqrt(1.0 + 0.8 * q.y * q.y), 1.02 - abs(q.y)), WO0, WO1, WO2, x - q.x, -1.0); put(o, rect(q, vec2(0.46, 0.0), vec2(0.075, 0.15)), GO0, GO1, GO2, -q.x + 0.46, -1.0);
    put(o, cap(q, vec2(-0.3, 0.0), vec2(1.0, 0.0), 0.026), WO0, WO2, WO2, 0.0, -1.0); vec2 h = q - vec2(0.92, 0.0); put(o, min(0.13 - abs(h.y) - 0.42 * h.x, h.x), ST0, ST1, ST2, h.y, -1.0); vec2 f = q - vec2(-0.24, 0.0); put(o, min(0.1 - abs(f.y), 0.13 - abs(f.x + abs(f.y) * 0.8)), RE0, RE1, RE2, f.y, -1.0);`,
  offhand: /* glsl */ `vec2 q = p - vec2(0.0, 0.06); float w = 0.72 * (q.y > 0.0 ? 1.0 : sqrt(max(0.0, 1.0 - pow(-q.y / 0.95, 1.7)))); float d = min(min(w - abs(q.x), 0.72 - q.y - 0.12 * abs(q.x)), q.y + 0.93); put(o, d, GO0, GO1, GO2, q.y - q.x, -1.0); if (d > 0.1) put(o, d - 0.1, BL0, BL1, vec3(0.2, 0.5, 0.78), -q.x, -1.0);
    float a = atan(q.y - 0.06, q.x), r = length(q - vec2(0.0, 0.06)); put(o, 0.2 + 0.12 * pow(abs(cos(a * 4.0)), 2.0) - r, GO0, GO1, GO2, q.y - q.x, 0.11 - r);`,
  robe: /* glsl */ `vec2 q = p; vec2 m = vec2(abs(q.x), q.y); put(o, cone(m, vec2(0.3, 0.52), vec2(0.78, -0.1), 0.17, 0.2), vec3(0.2, 0.06, 0.22), vec3(0.45, 0.16, 0.44), vec3(0.66, 0.28, 0.58), -q.x, -1.0); put(o, min(0.045 - abs(dot(m - vec2(0.76, -0.08), normalize(vec2(0.48, -0.62)))- 0.06), 0.2 - length(m - vec2(0.8, -0.12))), GO0, GO1, GO2, q.y, -1.0);
    float w = 0.34 + 0.34 * smoothstep(0.1, -0.95, q.y) + 0.1 * smoothstep(0.1, 0.5, q.y) - 0.07 * exp(-pow((q.y + 0.02) / 0.2, 2.0)); float d = min(min(w - m.x, 0.74 - q.y - 0.25 * m.x), q.y + 0.92); put(o, d, vec3(0.2, 0.06, 0.22), vec3(0.5, 0.18, 0.48), vec3(0.72, 0.32, 0.62), sin(q.x * 16.0 + 1.0) * step(q.y, -0.05) - 0.3 * step(-0.05, q.y) - q.x * 0.6, -1.0);
    put(o, min(d - 0.0, min(0.05 - abs(m.x - 0.09 * (1.0 + max(0.0, -q.y))), 0.7 - q.y)), GO0, GO1, GO2, -q.x, -1.0); put(o, min(d, -0.8 - q.y + 0.03), GO0, GO1, GO2, 0.0, -1.0); put(o, min(d, 0.07 - abs(q.y + 0.02)), WO0, WO1, WO2, q.y, -1.0); put(o, 0.1 - length(q - vec2(0.0, -0.02)), GO0, GO1, GO2, q.y - q.x, -1.0); put(o, min(0.15 - length((q - vec2(0.0, 0.72)) * vec2(0.62, 1.4)), 1.0), vec3(0.2, 0.06, 0.22), vec3(0.24, 0.08, 0.26), vec3(0.24, 0.08, 0.26), 0.0, -1.0);`,
  circlet: /* glsl */ `vec2 e = (p - vec2(0.0, -0.18)) * vec2(1.0, 2.1); put(o, 0.07 - abs(length(e) - 0.76) * 0.62, GO0, GO0 * 1.3, GO1, p.y, -1.0); vec2 m = vec2(abs(p.x), p.y); float base = -0.18 - 0.36 * sqrt(max(0.0, 1.0 - p.x * p.x / 0.6)); float top = 0.02 + 0.24 * smoothstep(0.24, 0.0, abs(m.x - 0.44)) + 0.52 * smoothstep(0.24, 0.0, m.x) - 0.2 * m.x; top += base + 0.26; float d = min(min(top - p.y, p.y - base), 0.77 - m.x); put(o, d, GO0, GO1, GO2, p.y - base - 0.1 + p.x * 0.1, -1.0);
    vec2 g = p - vec2(0.0, -0.3); put(o, 0.14 - abs(g.x) * 1.2 - abs(g.y) * 0.75, BL0, BL1, BL2, g.y - g.x, -1.0); g = m - vec2(0.45, -0.24); put(o, 0.07 - length(g), RE0, RE1, RE2, g.y - g.x, -1.0);`,
  charm: /* glsl */ `put(o, min(0.035 - abs(length((p - vec2(0.0, 0.5)) * vec2(1.0, 0.95)) - 0.52), p.y - 0.12), GO0, GO1, GO2, sin(atan(p.y - 0.5, p.x) * 22.0), -1.0); vec2 q = p - vec2(0.0, -0.3); float a = atan(q.x, q.y), r = length(q); put(o, 0.34 + 0.24 * pow(abs(cos(a * 4.0)), 1.6) - r, GO0, GO1, GO2, sin(a * 8.0 + 0.8), -1.0); put(o, 0.29 - r, vec3(0.5, 0.12, 0.02), vec3(1.0, 0.5, 0.1), vec3(1.0, 0.85, 0.35), q.y - q.x + 0.05, 0.07 - length(q - vec2(-0.1, 0.11)));`,
  draught: /* glsl */ `vec2 q = lean(p, 0.18) + vec2(0.0, 0.12); float d = max(0.62 - length(q - vec2(0.0, -0.18)), min(0.17 - abs(q.x), 0.72 - abs(q.y - 0.1))); put(o, d, vec3(0.2, 0.42, 0.55), vec3(0.62, 0.85, 0.95), vec3(0.85, 0.97, 1.0), -q.x - 0.2, -1.0); float l = min(d - 0.075, 0.03 + 0.03 * sin(q.x * 9.0) - q.y); if (l > -0.02) { o.rgb = mix(o.rgb, vec3(0.93, 0.35, 0.05), band(l, 0.0)); o.rgb = mix(o.rgb, vec3(1.0, 0.68, 0.14), band(l, 0.0) * band(-q.x - 0.4 * q.y - 0.02, 0.0)); o.rgb = mix(o.rgb, vec3(1.0, 0.95, 0.6), band(l, 0.0) * band(0.05 - length(q - vec2(0.2, -0.3)), 0.0)); o.rgb = mix(o.rgb, vec3(1.0, 0.95, 0.6), band(l, 0.0) * band(0.035 - length(q - vec2(0.05, -0.14)), 0.0)); }
    o.rgb = mix(o.rgb, WHITE, band(0.045 - seg(q, vec2(-0.4, -0.05), vec2(-0.44, -0.3)), 0.0)); put(o, rect(q, vec2(0.0, 0.6), vec2(0.24, 0.06)), GO0, GO1, GO2, q.y - 0.6, -1.0); put(o, rect(q, vec2(0.0, 0.82), vec2(0.14, 0.13)), WO0, WO1, WO2, -q.x, -1.0);`,
  fish: /* glsl */ `vec2 q = lean(p, -0.35); put(o, min(0.06 - (q.x + 0.45) * 0.72 - abs(q.y), min(q.x + 0.98 - 0.45 * max(0.0, 0.3 - abs(q.y)), -0.38 - q.x)), BL0, vec3(0.2, 0.45, 0.65), vec3(0.42, 0.7, 0.85), q.y, -1.0); float d = 0.4 - length(q * vec2(0.52, 1.0) - vec2(0.09, 0.0)); put(o, cone(q, vec2(0.05, 0.3), vec2(-0.2, 0.62), 0.14, 0.03), BL0, vec3(0.2, 0.45, 0.65), vec3(0.42, 0.7, 0.85), 0.0, -1.0); put(o, d, BL0, vec3(0.86, 0.93, 0.95), vec3(0.32, 0.62, 0.82), q.y - 0.04 + 0.03 * sin(q.x * 14.0), 0.02 - abs(length((q - vec2(0.0, 0.42)) * vec2(0.6, 1.0)) - 0.2)); if (d > 0.03 && q.x < 0.38) { vec2 g = fract(vec2(q.x * 7.0 + 0.5 * floor(mod(q.y * 7.0, 2.0)), q.y * 7.0)) - 0.5; o.rgb *= 1.0 - 0.16 * band(0.08 - abs(length(g - vec2(-0.4, 0.0)) - 0.5), 0.0); } o.rgb = mix(o.rgb, BL0, band(0.02 - abs(length(q - vec2(0.1, 0.0)) - 0.4), 0.0) * step(0.3, q.x) * step(0.0, d)); put(o, 0.09 - length(q - vec2(0.62, 0.08)), BL0, WHITE, WHITE, 0.0, -1.0); o.rgb = mix(o.rgb, vec3(0.05, 0.07, 0.15), band(0.055 - length(q - vec2(0.635, 0.08)), 0.0)); put(o, cone(q, vec2(0.3, -0.06), vec2(0.05, -0.24), 0.08, 0.02), BL0, vec3(0.42, 0.7, 0.85), vec3(0.42, 0.7, 0.85), 0.0, -1.0);`,
  meat: /* glsl */ `vec2 q = lean(p, 0.75); vec3 B0 = vec3(0.45, 0.32, 0.22), B1 = vec3(0.92, 0.85, 0.7), B2 = vec3(1.0, 0.97, 0.88); put(o, max(cap(q, vec2(0.0, -0.85), vec2(0.0, -0.2), 0.09), max(0.13 - length(q - vec2(0.11, -0.95)), 0.13 - length(q - vec2(-0.11, -0.95)))), B0, B1, B2, -q.x, -1.0);
    float d = 0.56 - length(q * vec2(1.12, 0.9) - vec2(0.0, 0.2)) - 0.1 * smoothstep(0.1, -0.5, q.y); put(o, d, vec3(0.38, 0.12, 0.06), vec3(0.72, 0.28, 0.13), vec3(0.9, 0.46, 0.2), -q.x + q.y * 0.4 - 0.12 + 0.05 * sin(q.y * 11.0), 0.035 - seg(q, vec2(-0.34, 0.3), vec2(-0.2, 0.56))); vec2 c = q - vec2(0.12, 0.42); if (d > -0.05) { put(o, min(d + 0.02, 0.3 - length(c * vec2(1.0, 1.25))), vec3(0.4, 0.12, 0.1), vec3(0.95, 0.56, 0.45), vec3(1.0, 0.72, 0.6), c.y - c.x, 0.055 - length(c)); }`,
  apple: /* glsl */ `vec2 q = p - vec2(0.0, -0.1); vec2 m = vec2(abs(q.x), q.y); float d = 0.5 - length((m - vec2(0.2, 0.0)) * vec2(1.0, 0.86)); d = min(d, length(q - vec2(0.0, 0.82)) - 0.32); put(o, d, RE0, vec3(0.86, 0.12, 0.13), vec3(1.0, 0.36, 0.26), 0.33 - length(q - vec2(-0.16, 0.12)), 0.03 - seg(q, vec2(-0.42, 0.12), vec2(-0.34, 0.28))); put(o, cap(q, vec2(0.0, 0.42), vec2(0.1, 0.86), 0.045), WO0, WO1, WO2, -q.x, -1.0); vec2 l = rot(-0.65) * (q - vec2(0.33, 0.78)); put(o, 0.26 - length(vec2(l.x * 0.85, abs(l.y) + 0.13)), vec3(0.05, 0.25, 0.08), vec3(0.3, 0.66, 0.2), vec3(0.6, 0.88, 0.36), l.y, -1.0);`,
};
