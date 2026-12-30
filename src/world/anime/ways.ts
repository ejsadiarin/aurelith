import * as THREE from 'three';
import { AXIS, KINGDOM, SQUARES } from '../kingdom/plan';

/**
 * The floor of Caldrath (#274), drawn over the slabs of `masonry('ways')` from the plan alone, so that street, square
 * and finished stretch agree wherever they overlap: the great streets in long slabs with carved stones down their
 * middle, bands of smooth stone that swing from a street into its square, a ring road of large polished slabs with
 * brass let into it, broken flags in the bends, slabs laid in rings round fountains; cobbles everywhere else.
 *
 * Metres from the castle: `mw.x` toward the gate, `mw.y` beside that line. `maGloss` is what `AirPass` mirrors by.
 */
export const WAYS_PARS = /* glsl */ `
#define MA_SQUARES ${SQUARES.length}
uniform vec4 maCity;
uniform vec4 maSquare[MA_SQUARES];
float maGloss = 0.0;
/** The nearer of two borders, rounded where they meet. */
float maMeet(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
/** Slabs in uneven rows: xy the way to the nearer edges in metres, zw their number. */
vec4 maLaid(vec2 q, vec2 size, float salt) {
  vec2 row = maPairs(q.y / size.y, 5.3 + salt);
  vec2 col = maPairs(q.x / size.x + maHash(vec2(row.x, 3.7 + salt)) * 2.0, row.x + salt);
  return vec4(vec2(col.y, row.y) * size, col.x, row.x + salt * 31.0);
}
/** Laid in rings round a point. */
vec4 maRound(vec2 q, vec2 size, float salt) {
  float r = length(q);
  vec2 ring = maPairs(r / size.y, 5.3 + salt);
  float n = 2.0 * max(3.0, floor(3.14159265 * (ring.x + 0.5) * size.y / size.x));
  vec2 cell = maPairs(mod((atan(q.y, q.x) / 6.2831853 + 0.5) * n + maHash(vec2(ring.x, 3.0)) * 2.0, n), ring.x);
  return vec4(cell.y * 6.2831853 * r / n, ring.y * size.y, cell.x, ring.x + salt * 31.0);
}
/** Broken flags: x the way to the nearest joint in metres, yz their number. */
vec3 maFlags(vec2 q, float size) {
  q /= size;
  vec2 i = floor(q), f = fract(q), to, own;
  float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = vec2(float(x), float(y));
    vec2 d = c + 0.14 + 0.72 * vec2(maHash(i + c + 0.7), maHash(i + c + 9.1)) - f;
    float l = dot(d, d);
    if (l < best) { best = l; to = d; own = c; }
  }
  float edge = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 c = own + vec2(float(x), float(y));
    vec2 d = c + 0.14 + 0.72 * vec2(maHash(i + c + 0.7), maHash(i + c + 9.1)) - f;
    vec2 a = d - to;
    if (dot(a, a) > 1e-4) edge = min(edge, dot(0.5 * (d + to), normalize(a)));
  }
  return vec3(edge * size, i + own);
}
`;

export const WAYS_COLOR = /* glsl */ `
      // Counted from the castle: two thousand metres from the world's middle the grain would break into stripes.
      vec2 q = vMaP.xz - maCity.xy;
      float px = max(length(fwidth(q)), 0.0004);
      float near = 1.0 - smoothstep(0.25, 0.9, px);
      vec2 mw = vec2(dot(q, maCity.zw), dot(q, vec2(-maCity.w, maCity.z)));
      float chip = maNoise(q * 3.4 + 31.0);
      float wear = maFbm(q * 0.33 + 5.0);
      // The four great streets: how far along, how far beside the middle.
      bool front = abs(mw.x) > abs(mw.y);
      vec2 way = front ? mw : vec2(mw.y, -mw.x);
      float along = abs(way.x);
      float street = along > 61.0 && along < 432.0 ? abs(way.y) - 5.4 : 50.0;
      // The square one stands in, if any.
      vec4 sq = vec4(0.0);
      for (int i = 0; i < MA_SQUARES; i++) if (distance(mw, maSquare[i].xy) < maSquare[i].z) sq = maSquare[i];
      vec2 m = mw - sq.xy;
      float r = length(m);
      float ring = 50.0, court = 50.0, rim = 50.0;
      if (sq.z > 0.0) {
        ring = abs(r - sq.z * 0.625) - sq.z * 0.066;
        // Round the fountains, or round what stands in the middle.
        court = sq.w > 0.5 ? length(vec2(m.x, abs(m.y) - 14.0)) - 8.5 : r - sq.z * 0.42;
        rim = abs(r - sq.z + 0.9) - 0.24;
      }
      float road = maMeet(street, ring, 9.0);
      if (sq.w > 0.5) road = maMeet(road, r - 6.6, 5.0);
      // Bands of smooth stone on every border.
      float edge = court > -0.23 ? min(abs(road) - 0.23, abs(court) - 0.23) : abs(court) - 0.23;
      edge = min(edge, rim);
      float sill = sq.z > 0.0 && road < 0.0 && court > 0.0 && ring < 0.0 ? abs(ring - street) - 0.2 : 9.0;
      edge = min(edge, sill);
      vec4 slab;
      float seam;
      vec2 id;
      float gloss, spread, dome = 1.0, brass = 0.0;
      vec3 stone;
      float open = 0.008 + 0.013 * chip;
      if (edge < 0.0) {
        // Kerb stones, a metre and a half each, along whichever way the border runs.
        float run = court < 0.4 && sq.w > 0.5 ? atan(abs(m.y) - 14.0, m.x) * 8.5 : sq.z > 0.0 && ring < street + 1.0 ? atan(m.y, m.x) * r : sq.z > 0.0 && court < 0.4 ? atan(m.y, m.x) * r : way.x;
        float cell = run / 1.45;
        id = vec2(floor(cell), 7.0);
        float e = min(fract(cell), 1.0 - fract(cell)) * 1.45;
        seam = max(maLine(e, open * 0.8, px), maLine(edge, 0.02, px));
        dome = smoothstep(0.0, 0.07, min(-edge, e));
        stone = vec3(1.12, 1.12, 1.13);
        spread = 0.1;
        gloss = 0.62;
        brass = maLine(sill + 0.05, 0.022, px);
      } else {
        bool rings = court < 0.0;
        bool polished = !rings && road < 0.0 && ring < street;
        if (road > 0.0 && !rings && sq.z > 0.0 && r < sq.z * 0.625) {
          // In the bends lies another bond: broken flags.
          vec3 flag = maFlags(q + (chip - 0.5) * 0.05, 1.18);
          id = flag.yz;
          seam = maLine(flag.x, open * 1.7, px);
          dome = smoothstep(0.0, 0.13, flag.x);
          stone = vec3(0.86, 0.87, 0.91);
          spread = 0.34;
          gloss = 0.42;
        } else {
          vec2 size;
          if (rings) { size = vec2(1.25, 0.86); slab = maRound(vec2(m.x, sq.w > 0.5 ? abs(m.y) - 14.0 : m.y), size, sq.x); stone = vec3(0.98, 0.98, 1.0); spread = 0.26; gloss = 0.56; }
          else if (polished) { size = vec2(2.3, 1.85); slab = maRound(m, size, 2.0); stone = vec3(0.93, 0.95, 1.0); spread = 0.2; gloss = 0.95; }
          else if (road < 0.0) { size = vec2(0.86, 1.16); slab = maLaid(way.yx + (chip - 0.5) * 0.03, size.yx, 1.0); size = size.yx; stone = vec3(0.92, 0.94, 0.99); spread = 0.3; gloss = 0.6; }
          else { size = maSlab.xy; slab = maLaid(q + (chip - 0.5) * 0.03, size, 0.0); stone = vec3(1.0, 0.97, 0.92); spread = 0.36; gloss = 0.3; }
          id = slab.zw;
          seam = max(maLine(slab.x, open, px), maLine(slab.y, open, px));
          seam = max(seam, 0.7 * maBroken(id, slab.xy, chip, px));
          vec2 e = abs(slab.xy);
          dome = polished ? 1.0 : smoothstep(0.0, 0.11, min(e.x, e.y));
          maTilt = vec3(sign(slab.x) * (1.0 - smoothstep(0.0, 0.12, e.x)), 0.0, sign(slab.y) * (1.0 - smoothstep(0.0, 0.12, e.y))) * -0.14 * near * (polished ? 0.2 : 1.0);
          // Down the middle of a street, every few metres, a carved stone: a scale of the dragon in a frame.
          if (!rings && !polished && road < 0.0 && abs(way.y) < 0.62 && (sq.w < 0.5 || r > 7.0)) {
            vec2 c = vec2((fract(way.x / 3.48) - 0.5) * 3.48, way.y);
            vec2 a = abs(c) - vec2(0.36, 0.5);
            float box_ = max(a.x, a.y);
            if (box_ < 0.0) {
              seam = maLine(box_, 0.025, px);
              float cut = max(maLine(box_ + 0.08, 0.016, px), max(maLine(length(vec2(c.y, c.x - 0.12)) - 0.31, 0.017, px) * step(length(vec2(c.y, c.x + 0.12)), 0.33), maLine(length(vec2(c.y, c.x + 0.12)) - 0.31, 0.017, px) * step(length(vec2(c.y, c.x - 0.12)), 0.33)));
              cut = max(cut, 1.0 - smoothstep(0.05, 0.05 + px, length(c)));
              seam = max(seam, cut * 0.85);
              stone = vec3(1.06, 1.05, 1.04);
              id = vec2(floor(way.x / 3.48), 77.0);
              dome = smoothstep(0.0, 0.05, -box_);
              maTilt = vec3(0.0);
            }
          }
          if (polished) {
            // Brass let into the ring road: a thin line inside each border, circles and curls between them.
            brass = maLine(ring + 0.62, 0.03, px);
            float turn = atan(m.y, m.x) / 6.2831853 * floor(sq.z * 0.42);
            float part = floor(turn);
            float mid = sq.z * 0.625;
            vec2 c = vec2((fract(turn) - 0.5) * 6.2831853 * mid / floor(sq.z * 0.42), r - mid);
            float kind = maHash(vec2(part, sq.x));
            float d = length(c);
            float around = atan(c.y, c.x);
            brass = max(brass, maLine(d - 1.55, 0.03, px) * smoothstep(-0.6, -0.4, sin(around + kind * 40.0)));
            brass = max(brass, maLine(d - 1.3, 0.019, px) * smoothstep(0.1, 0.3, sin(around + 2.0 + kind * 17.0)));
            // A curl leaves the circle to either side.
            vec2 k = vec2(abs(c.x) - 2.16, c.y * sign(c.x) - 0.42);
            brass = max(brass, maLine(length(k) - 0.74, 0.025, px) * smoothstep(-0.1, 0.2, k.y + 0.3 * k.x));
            // Scratches and dull patches of many feet.
            gloss *= 0.62 + 0.55 * smoothstep(0.3, 0.62, wear);
            maC *= 1.0 - 0.09 * maLine(fract(maNoise(q * 0.7) * 5.0 + dot(q, vec2(0.4, 0.23))) - 0.5, 0.006, px) * near;
          }
        }
      }
      float a = maHash(id + 2.3), b = maHash(id + 6.1);
      // Cooler than the town's walls; let-in brass and marble keep their colour.
      if (vMaA > 0.72) maC *= vec3(0.93, 1.0, 1.13);
      else gloss = 0.8;
      maC *= stone * (1.0 + spread * (a - 0.5) * near);
      maC = mix(maC, maC * vec3(0.88, 0.94, 1.06), step(0.7, b) * 0.6 * near);
      maC = mix(maC, maC * vec3(1.07, 0.95, 0.8), step(b, 0.2) * 0.75 * near);
      // Edges worn round, their dust paler; the joint dark and here and there green.
      maC *= 1.0 - 0.2 * (1.0 - dome) * near;
      maC = mix(maC, vec3(0.2, 0.24, 0.1), seam * near * smoothstep(0.52, 0.74, maNoise(q * 0.45 + 3.0)) * (gloss > 0.7 ? 0.1 : 0.65));
      maTilt += vec3(a - 0.5, 0.0, b - 0.5) * 0.06 * near * (gloss > 0.7 ? 0.25 : 1.0);
      maC *= 1.0 + (maNoise(q * 38.0) - 0.5) * 0.14 * exp(-maFar * 0.08);
      maC *= 0.84 + 0.32 * wear;
      maC *= 1.0 - 0.52 * seam;
      maC = mix(maC, vec3(0.95, 0.66, 0.22) * (0.75 + 0.5 * wear), brass * 0.92);
      maRough = mix(0.74, 0.5, brass);
      maGloss = clamp(gloss * (0.75 + 0.5 * a * near) * (1.0 - 0.8 * seam) + 0.3 * brass, 0.0, 1.0);
`;

export function waysUniforms(): Record<string, THREE.IUniform> {
  const { x, z } = KINGDOM.capital;
  const squares = SQUARES.map(({ id, at, r }) => {
    const [dx, dz] = [at[0] - x, at[1] - z];
    // The academy and the stadium have floors of their own.
    return new THREE.Vector4(dx * AXIS.x + dz * AXIS.z, -dx * AXIS.z + dz * AXIS.x, id === 'school' || id === 'lists' ? 0 : r, id === 'market' ? 1 : 0);
  });
  return { maCity: { value: new THREE.Vector4(x, z, AXIS.x, AXIS.z) }, maSquare: { value: squares } };
}
