/** Noise and relief both bosses' surfaces are made with. */
export const BOSS_GLSL = /* glsl */ `
float wdHash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float wdNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wdHash(i), wdHash(i + vec3(1, 0, 0)), f.x), mix(wdHash(i + vec3(0, 1, 0)), wdHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wdHash(i + vec3(0, 0, 1)), wdHash(i + vec3(1, 0, 1)), f.x), mix(wdHash(i + vec3(0, 1, 1)), wdHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wdFbm(vec3 p) { return wdNoise(p) * 0.53 + wdNoise(p * 2.07 + 3.1) * 0.27 + wdNoise(p * 4.3 - 5.2) * 0.2; }
vec3 wdBump(vec3 n, vec3 view, float h) {
  vec3 dx = dFdx(view), dy = dFdy(view);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 b = abs(det) * n - g;
  float l = dot(b, b);
  return l > 1e-14 ? b * inversesqrt(l) : n;
}
`;
