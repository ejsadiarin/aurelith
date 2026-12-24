import { clamp } from '../noise';

/**
 * The clock of the shore (#153), shared by the sea, the sand it wets and the
 * bodies that float on it. A wave crest reaches the waterline as its count
 * turns over; the water then runs up the beach, foam first, and drains, leaving
 * the sand dark behind it. Needs `MOOD_GLSL` before it (M_TIME).
 *
 * The TypeScript below says the same thing; the hash is made of whole numbers so
 * that both agree to the millimetre.
 */
export const SEA_PERIOD = 8.5;
export const SEA_LENGTH = 21;

export const SWASH_GLSL = /* glsl */ `
#ifndef SWASH_BLOCK
#define SWASH_BLOCK
#define SEA_PERIOD ${SEA_PERIOD.toFixed(1)}
#define SEA_LENGTH ${SEA_LENGTH.toFixed(1)}
/** Of whole numbers only. */
float shHash(vec2 p) {
  uvec2 q = uvec2(ivec2(p + 0.5 * sign(p)));
  uint h = q.x * 374761393u + q.y * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
float shNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Which wave stands at this place in line, and how far it has come. */
float seaCount(float x) { return M_TIME / SEA_PERIOD + 1.1 * shNoise(vec2(x * 0.017, 3.0)) + 0.35 * shNoise(vec2(x * 0.06, 9.0)); }
float swashReach(float k, float x) { return 0.17 + 0.22 * shHash(vec2(k, 5.0)) + 0.1 * (shNoise(vec2(x * 0.16, k * 3.0)) - 0.5) + 0.045 * (shNoise(vec2(x * 0.7, k * 5.0)) - 0.5); }
/** x: height the water stands at on the beach; y: height the sand is wet to; z: 0…1 how fresh that is. */
vec3 swashAt(float x) {
  float c = seaCount(x), k = floor(c), s = c - k;
  float top = swashReach(k, x);
  float level = top * smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(0.34, 0.98, s));
  float before = swashReach(k - 1.0, x);
  // The last wave's mark dries down to this one's: no seam where two counts meet.
  float wet = max(top * smoothstep(0.0, 0.3, s), mix(before, top, s));
  return vec3(level, max(wet, 0.1), mix(0.55 - 0.4 * s, 1.0 - 0.45 * s, smoothstep(0.18, 0.3, s)));
}
/** The wave nearest to a place \`off\` metres out: which one (x), metres behind its crest, negative before it (y), how high it stands there, 0…1 (z). */
vec3 seaCrest(float x, float off) {
  float c = off / SEA_LENGTH + seaCount(x), k = floor(c + 0.5);
  float along = smoothstep(0.18, 0.68, shNoise(vec2(x * 0.026 + k * 7.0, k)));
  float grow = smoothstep(120.0, 24.0, off) * smoothstep(-2.0, 12.0, off);
  return vec3(k, (c - k) * SEA_LENGTH, grow * (0.42 + 0.58 * along) * (0.6 + 0.4 * shHash(vec2(k, 3.0))));
}
/** A steep face before the crest, a long back behind it. */
float crestShape(float behind) { return behind > 0.0 ? 1.0 / (1.0 + behind * behind * 0.14 + behind * 0.12) : exp(behind * 0.62) * (1.0 - 0.28 * smoothstep(0.0, -3.0, behind)); }
/** How far a crest leans over and falls, 0…1: nothing out at sea, everything where the bed comes up. */
float seaBreak(float off, float tall) { return smoothstep(34.0, 20.0, off) * smoothstep(3.0, 12.0, off) * smoothstep(0.3, 0.72, tall); }
/** Height of the swell \`off\` metres out from the waterline. */
float seaWave(float x, float off) {
  vec3 w = seaCrest(x, off);
  return (0.07 + 0.78 * w.z) * (crestShape(w.y) - 0.24) * smoothstep(-2.0, 9.0, off);
}
/** The surface itself: swell out at sea, run-up on the beach. */
float seaHeight(float x, float off) { return seaWave(x, off) + swashAt(x).x * smoothstep(13.0, 2.0, off); }
#endif
`;

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number): number {
  let h = (Math.imul(Math.round(x), 374761393) + Math.imul(Math.round(y), 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 65535) / 65535;
}

function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const low = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const high = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return low + (high - low) * v;
}

/** `seaHeight` of the shader, at time `t` (`MOOD[26]`): what floats, floats on this. */
export function seaHeight(x: number, off: number, t: number): number {
  const count = t / SEA_PERIOD + 1.1 * noise(x * 0.017, 3) + 0.35 * noise(x * 0.06, 9);
  const c = off / SEA_LENGTH + count;
  const k = Math.floor(c + 0.5);
  const behind = (c - k) * SEA_LENGTH;
  const along = smooth(0.18, 0.68, noise(x * 0.026 + k * 7, k));
  const tall = smooth(120, 24, off) * smooth(-2, 12, off) * (0.42 + 0.58 * along) * (0.6 + 0.4 * hash(k, 3));
  const shape = behind > 0 ? 1 / (1 + behind * behind * 0.14 + behind * 0.12) : Math.exp(behind * 0.62) * (1 - 0.28 * smooth(0, -3, behind));
  let y = (0.07 + 0.78 * tall) * (shape - 0.24) * smooth(-2, 9, off);
  if (off < 13) {
    const n = Math.floor(count);
    const s = count - n;
    const top = 0.17 + 0.22 * hash(n, 5) + 0.1 * (noise(x * 0.16, n * 3) - 0.5) + 0.045 * (noise(x * 0.7, n * 5) - 0.5);
    y += top * smooth(0, 0.3, s) * (1 - smooth(0.34, 0.98, s)) * smooth(13, 2, off);
  }
  return y;
}
