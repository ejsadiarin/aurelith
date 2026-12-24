/**
 * The clock of the shore (#153), shared by the sea and by the sand it wets.
 * A wave crest reaches the waterline as its count turns over; the water then
 * runs up the beach, foam first, and drains, leaving the sand dark behind it.
 * Needs `MOOD_GLSL` before it (M_TIME).
 */
export const SWASH_GLSL = /* glsl */ `
#ifndef SWASH_BLOCK
#define SWASH_BLOCK
#define SEA_PERIOD 8.5
#define SEA_LENGTH 21.0
float shHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float shNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Which wave stands at this place in line, and how far it has come. */
float seaCount(float x) { return M_TIME / SEA_PERIOD + 1.1 * shNoise(vec2(x * 0.017, 3.0)) + 0.35 * shNoise(vec2(x * 0.06, 9.0)); }
float swashReach(float k, float x) { return 0.15 + 0.2 * shHash(vec2(k, 5.0)) + 0.09 * (shNoise(vec2(x * 0.16, k * 3.0)) - 0.5) + 0.035 * (shNoise(vec2(x * 0.7, k * 5.0)) - 0.5); }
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
/** Height of the swell \`off\` metres out from the waterline. */
float seaWave(float x, float off) {
  float c = off / SEA_LENGTH + seaCount(x), k = floor(c), f = c - k;
  float shape = max(exp(-f * 6.0), exp(-(1.0 - f) * 17.0));
  float along = 0.5 + 0.5 * smoothstep(0.2, 0.7, shNoise(vec2(x * 0.026 + k * 7.0, k)));
  float grow = smoothstep(130.0, 20.0, off) * smoothstep(-1.0, 13.0, off);
  return (0.07 + 0.62 * grow * along * (0.6 + 0.4 * shHash(vec2(k, 3.0)))) * (shape - 0.18) * smoothstep(-2.0, 8.0, off);
}
/** The surface itself: swell out at sea, run-up on the beach. */
float seaHeight(float x, float off) { return seaWave(x, off) + swashAt(x).x * smoothstep(12.0, 2.0, off); }
#endif
`;
