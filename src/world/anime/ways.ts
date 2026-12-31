import * as THREE from 'three';
import { AXIS, KINGDOM, SQUARES } from '../kingdom/plan';

/**
 * The floor of Caldrath (#274), drawn over the slabs of `masonry('ways')` from the plan alone, so that street, square
 * and finished stretch agree wherever they overlap: the great streets in long slabs with carved stones down their
 * middle, bands of smooth stone that swing from a street into its square, a ring road of large polished slabs with
 * brass let into it, broken flags in the bends, slabs laid in rings round fountains; cobbles everywhere else.
 *
 * A stone is a body, not an outline (after the owner's night reference): its shoulders are worn round and catch the light on one
 * side, its joint breaks off, opens and closes, its face keeps the marks of the chisel, pits, a crack now and then.
 *
 * Metres from the castle: `mw.x` toward the gate, `mw.y` beside that line. `maGloss` is what `AirPass` mirrors by.
 */
export const WAYS_PARS = /* glsl */ `
#define MA_SQUARES ${SQUARES.length}
uniform vec4 maCity;
uniform vec4 maSquare[MA_SQUARES];
float maGloss = 0.0;
/** What brass gives back of any light there is: by night it would be lost in the stone. */
float maGlint = 0.0;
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
/** Dust that never lines up: maHash repeats itself every few metres when it is asked this finely. */
float maDust(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 x = fract(vec4(i.x, i.x + 1.0, i.x, i.x + 1.0) * 0.1031), y = fract(vec4(i.y, i.y, i.y + 1.0, i.y + 1.0) * 0.1031);
  vec4 d = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33);
  vec4 h = fract((x + y + 2.0 * d) * (x + d));
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
/** Noise with its slope: x the value, yz how it rises. */
vec3 maSlope(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = maHash(i), b = maHash(i + vec2(1.0, 0.0)), c = maHash(i + vec2(0.0, 1.0)), d = maHash(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
/** How far a stone's shoulder has turned over towards an edge \`e\` metres away: 1 at the joint. */
float maWorn(float e, float open, float wide) { return 1.0 - smoothstep(open, open + wide, abs(e)); }
/** Broken flags: x the way to the nearest joint in metres, yz their number; \`lean\` looks to that joint. */
vec3 maFlags(vec2 q, float size, out vec2 lean) {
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
    if (dot(a, a) > 1e-4) {
      vec2 n = normalize(a);
      float l = dot(0.5 * (d + to), n);
      if (l < edge) { edge = l; lean = n; }
    }
  }
  return vec3(edge * size, i + own);
}
`;

export const WAYS_COLOR = /* glsl */ `
      // Counted from the castle: two thousand metres from the world's middle the grain would break into stripes.
      vec2 q = vMaP.xz - maCity.xy;
      float px = max(length(fwidth(q)), 0.0004);
      float near = 1.0 - smoothstep(0.07, 0.34, px);
      // What is finer than a hand is only there close by.
      float close_ = 1.0 - smoothstep(0.012, 0.05, px);
      vec2 mw = vec2(dot(q, maCity.zw), dot(q, vec2(-maCity.w, maCity.z)));
      vec3 rag = maSlope(q * 7.0 + 31.0);
      float chip = rag.x;
      float wear = maFbm(q * 0.33 + 5.0);
      // Joints wander, close up and break open again.
      vec2 wobble = (vec2(chip, maNoise(q * 6.1 + 57.0)) - 0.5) * 0.019;
      float gape = maNoise(q * 1.7 + 71.0);
      float open = 0.0025 + 0.006 * smoothstep(0.3, 0.85, gape) + 0.008 * smoothstep(0.7, 0.95, chip);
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
      // Where the stone's shoulder falls away, and how steeply, in the frame of the bond.
      vec2 fall = vec2(0.0);
      vec2 east = vec2(1.0, 0.0);
      float gloss, spread, brass = 0.0, cut = 0.0, rough = 1.0;
      vec3 stone;
      if (edge < 0.0) {
        // Kerb stones, a metre and a half each, along whichever way the border runs.
        bool bowl = court < 0.4 && sq.w > 0.5;
        float turn = bowl ? atan(abs(m.y) - 14.0, m.x) * 8.5 : atan(m.y, m.x) * r;
        float run = bowl || (sq.z > 0.0 && (ring < street + 1.0 || court < 0.4)) ? turn : way.x;
        float cell = run / 1.45;
        id = vec2(floor(cell), 7.0);
        float e = min(fract(cell), 1.0 - fract(cell)) * 1.45 + wobble.x * 0.4;
        seam = max(maLine(e, open * 0.6, px), maLine(edge, 0.016, px));
        // The band stands up out of the floor: its shoulder follows the border.
        vec2 out_ = vec2(dFdx(edge), dFdy(edge));
        vec2 qx = dFdx(q), qy = dFdy(q);
        float det = qx.x * qy.y - qx.y * qy.x;
        out_ = abs(det) > 1e-9 ? vec2(out_.x * qy.y - out_.y * qx.y, out_.y * qx.x - out_.x * qy.x) / det : vec2(0.0);
        fall = clamp(out_, -1.0, 1.0) * maWorn(edge, 0.0, 0.1) * 1.7;
        stone = vec3(1.1, 1.1, 1.12);
        spread = 0.1;
        gloss = 0.42;
        rough = 0.6;
        brass = maLine(sill + 0.05, 0.014, px);
      } else {
        bool rings = court < 0.0;
        bool polished = !rings && road < 0.0 && ring < street;
        if (road > 0.0 && !rings && sq.z > 0.0 && r < sq.z * 0.625) {
          // In the bends lies another bond: broken flags.
          vec2 lean;
          vec3 flag = maFlags(q + wobble * 1.5, 1.18, lean);
          id = flag.yz;
          seam = maLine(flag.x, open * 1.5, px);
          fall = lean * maWorn(flag.x, open * 1.5, 0.06);
          stone = vec3(0.86, 0.88, 0.92);
          spread = 0.2;
          gloss = 0.26;
        } else {
          vec2 size;
          if (rings) {
            vec2 c = vec2(m.x, sq.w > 0.5 ? abs(m.y) - 14.0 : m.y);
            size = vec2(1.35, 0.78);
            slab = maRound(c + wobble, size, sq.x);
            // Round: east runs along the ring, from the point's own middle.
            vec2 o = c / max(length(c), 0.01);
            if (sq.w > 0.5) o.y *= sign(m.y);
            east = vec2(-o.y, o.x) * (sq.w > 0.5 ? sign(m.y) : 1.0);
            fall = vec2(0.0);
            east = maCity.zw * east.x + vec2(-maCity.w, maCity.z) * east.y;
            stone = vec3(0.96, 0.97, 1.0); spread = 0.16; gloss = 0.4;
          } else if (polished) {
            size = vec2(3.9, 2.1);
            slab = maRound(m + wobble * 0.25, size, 2.0);
            vec2 o = m / max(r, 0.01);
            east = maCity.zw * -o.y + vec2(-maCity.w, maCity.z) * o.x;
            stone = vec3(0.86, 0.89, 0.96); spread = 0.3; gloss = 0.95; rough = 0.22;
          } else if (road < 0.0) {
            // Long joints run with the street and lead the eye up to the castle.
            size = vec2(1.3, 0.66);
            slab = maLaid(way + wobble, size, 1.0);
            vec2 a = front ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
            east = maCity.zw * a.x + vec2(-maCity.w, maCity.z) * a.y;
            stone = vec3(0.9, 0.93, 0.98); spread = 0.18; gloss = 0.36;
          } else {
            size = maSlab.xy;
            slab = maLaid(q + wobble * 0.8, size, 0.0);
            stone = vec3(0.94, 0.94, 0.94); spread = 0.24; gloss = 0.16;
          }
          id = slab.zw;
          float wide = polished ? 0.022 : 0.045;
          float o_ = polished ? 0.008 : open;
          // A long joint closes to a hair every few stones: it must not run like a rail.
          float shut = polished ? 1.0 : 0.22 + 0.78 * smoothstep(0.34, 0.6, maNoise(vec2((road < 0.0 ? way.x : q.x) * 0.55, floor(slab.w + 0.5 * sign(slab.y)) * 3.7)));
          seam = max(maLine(slab.x, o_ * (0.7 + 0.6 * maHash(id + 0.4)), px), maLine(slab.y, o_ * shut, px) * (0.45 + 0.55 * shut));
          if (!polished) seam = max(seam, 0.8 * maBroken(id, slab.xy, chip, px));
          vec2 worn = vec2(maWorn(slab.x, o_, wide), maWorn(slab.y, o_, wide)) * sign(slab.xy);
          if (rings || polished) worn.y = maWorn(slab.y, o_, wide) * sign(slab.y);
          fall = worn * (polished ? 0.5 : 1.0);
          // Down the middle of a street, now and then, a carved stone: a scale of the dragon in a frame.
          if (!rings && !polished && road < 0.0 && (sq.w < 0.5 || r > 7.0)) {
            if (abs(way.y) < 0.62) {
              float step_ = 6.96;
              vec2 c = vec2((fract(way.x / step_) - 0.5) * step_, way.y);
              vec2 a = abs(c) - vec2(0.36, 0.5);
              float box_ = max(a.x, a.y);
              if (box_ >= 0.0 && box_ < 0.19) {
                // Four stones cut for it frame it: it is laid, not stuck on.
                bool ends = a.x > a.y;
                seam = max(maLine(box_ - 0.19, 0.008, px), max(maLine(box_, 0.007, px), maLine((a.x - a.y) * 0.7071, 0.006, px)));
                id = vec2(floor(way.x / step_) * 4.0 + (ends ? 0.0 : 1.0) + (ends ? step(0.0, c.x) : step(0.0, c.y)) * 2.0, 78.0);
                fall = (ends ? vec2(sign(c.x), 0.0) : vec2(0.0, sign(c.y))) * maWorn(box_ - 0.19, 0.008, 0.035);
                stone = vec3(0.95, 0.97, 1.0);
                rough = 0.5;
              }
              if (box_ < 0.0) {
                seam = maLine(box_, 0.009, px);
                cut = max(maLine(box_ + 0.08, 0.009, px), max(maLine(length(vec2(c.y, c.x - 0.12)) - 0.31, 0.01, px) * step(length(vec2(c.y, c.x + 0.12)), 0.33), maLine(length(vec2(c.y, c.x + 0.12)) - 0.31, 0.01, px) * step(length(vec2(c.y, c.x - 0.12)), 0.33)));
                cut = max(cut, 1.0 - smoothstep(0.045, 0.045 + px, length(c)));
                stone = vec3(1.0, 1.0, 1.02);
                id = vec2(floor(way.x / step_), 77.0);
                fall = a.x > a.y ? vec2(sign(c.x) * maWorn(a.x, 0.014, 0.04), 0.0) : vec2(0.0, sign(c.y) * maWorn(a.y, 0.014, 0.04));
                rough = 0.4;
              }
            }
            // A mason's mark on a few: two small sunk squares side by side.
            if (id.y < 77.0 && abs(way.y) > 1.3 && maHash(id + 40.7) > 0.94) {
              vec2 half_ = size * 0.5 - abs(slab.xy);
              vec2 c = vec2(abs(half_.x - 0.02) - 0.1, half_.y - 0.04);
              float b2 = max(abs(c.x), abs(c.y));
              cut = max(cut, max(maLine(b2 - 0.072, 0.008, px), 0.6 * maLine(b2 - 0.03, 0.007, px)));
            }
          }
          if (polished) {
            // A second fine groove runs beside many joints for a way, and ends.
            float beside = maLine(abs(slab.y) - 0.085, 0.007, px) * step(0.085, abs(slab.x)) * smoothstep(0.2, 0.36, maNoise(vec2(slab.z * 3.1 + slab.x * 0.55, slab.w)));
            beside = max(beside, maLine(abs(slab.x) - 0.085, 0.007, px) * step(0.085, abs(slab.y)) * smoothstep(0.3, 0.46, maNoise(vec2(slab.w * 3.7 + slab.y * 0.7, slab.z))));
            cut = max(cut, beside);
            // Let into the ring road: circles and curls, partly fine engraving, partly brass; feet have worn it thin.
            float many = floor(sq.z * 0.3);
            float turn = atan(m.y, m.x) / 6.2831853 * many;
            float part = floor(turn);
            float mid = sq.z * 0.625;
            vec2 c = vec2((fract(turn) - 0.5) * 6.2831853 * mid / many, r - mid);
            float kind = maHash(vec2(part, sq.x));
            float d = length(c);
            float around = atan(c.y, c.x);
            float arc = maLine(d - 1.62, 0.024, px) * smoothstep(-0.55, -0.45, sin(around + kind * 40.0));
            cut = max(cut, maLine(d - 1.94, 0.008, px) * smoothstep(-0.2, 0.0, sin(around + 1.2 + kind * 40.0)));
            cut = max(cut, maLine(d - 1.3, 0.008, px) * smoothstep(0.0, 0.2, sin(around + 2.0 + kind * 17.0)));
            // A curl leaves the circle to either side.
            vec2 k = vec2(abs(c.x) - 2.3, c.y * sign(c.x) - 0.42);
            float curl = smoothstep(-0.1, 0.2, k.y + 0.3 * k.x);
            arc = max(arc, maLine(length(k) - 0.7, 0.018, px) * curl);
            cut = max(cut, maLine(length(k) - 0.9, 0.007, px) * curl);
            float line_ = maLine(ring + 0.62, 0.02, px);
            cut = max(cut, maLine(ring + 0.78, 0.007, px));
            brass = max(arc, line_) * smoothstep(0.12, 0.34, maNoise(q * 0.8 + 90.0));
            cut = max(cut, max(arc, line_) * 0.5);
            // Dull patches of many feet, and their scratches.
            gloss *= 0.5 + 0.7 * smoothstep(0.3, 0.62, wear);
            float lane = maNoise(q * 0.7) * 5.0 + dot(q, vec2(0.4, 0.23));
            maC *= 1.0 + 0.1 * maLine(fract(lane) - 0.5, 0.005, px) * close_ * smoothstep(0.4, 0.7, maNoise(q * 1.3 + 12.0));
          }
        }
      }
      float a = maHash(id + 2.3), b = maHash(id + 6.1), c3 = maHash(id + 13.7);
      bool laid = vMaA > 0.72;
      // The face: every stone was dressed in a direction of its own, some smooth, some hacked; pits, a crack now and then.
      float dress = c3 * 6.2831853;
      vec2 grain = mat2(cos(dress), -sin(dress), sin(dress), cos(dress)) * q;
      vec3 stroke = maSlope(grain * vec2(6.0, 21.0) + id);
      vec3 lump = maSlope(q * 3.1 + id * 0.37);
      float hacked = (0.25 + 0.75 * a) * rough;
      vec2 tool = stroke.yz * vec2(6.0, 21.0) * 0.0042 * hacked;
      tool = vec2(cos(dress) * tool.x + sin(dress) * tool.y, -sin(dress) * tool.x + cos(dress) * tool.y);
      float grit = maDust(q * 47.0);
      float pits = smoothstep(0.74, 1.0, maDust(q * 19.0 + 8.0) * 0.8 + grit * 0.2) * hacked * close_;
      float crack = 0.0;
      if (b > 0.86 && edge >= 0.0 && rough > 0.3) crack = maLine(grain.y - floor(grain.y) - 0.5 + (maNoise(grain * vec2(2.3, 0.4)) - 0.5) * 0.36 + (chip - 0.5) * 0.05, 0.0035, px) * close_;
      // What a fountain throws over its rim keeps the stones round it wet.
      float wet = sq.w > 0.5 && sq.z > 0.0 ? smoothstep(10.6, 8.4, length(vec2(m.x, abs(m.y) - 14.0))) * smoothstep(0.34, 0.56, maNoise(q * 0.8 + 63.0) + 0.12 * lump.x) : 0.0;
      // In the world's directions from here on.
      vec2 slope = edge < 0.0 || east == vec2(1.0, 0.0) ? fall : east * fall.x + vec2(-east.y, east.x) * fall.y;
      vec2 lie = slope * 0.62 * near - (tool * close_ + lump.yz * 0.05 * rough * near + rag.yz * 0.02 * rough * close_);
      lie += (vec2(a, b) - 0.5) * 0.055 * near * (gloss > 0.7 ? 0.3 : 1.0);
      maTilt = laid ? vec3(lie.x, 0.0, lie.y) : vec3(0.0);
      // Cooler than the town's walls; let-in brass and marble keep their colour.
      if (laid) maC = mix(vec3(dot(maC, vec3(0.3, 0.55, 0.15))), maC, 0.55) * vec3(0.91, 0.985, 1.12);
      else {
        // What is let into the floor: the crest's marble, and brass that has aged like the rest.
        bool metal = maC.b < 0.45 * maC.r;
        brass = metal ? 1.0 : 0.0;
        if (!metal) maC *= vec3(0.86, 0.87, 0.9);
        gloss = 0.8; seam *= 0.6; cut = 0.0; crack = 0.0; pits = 0.0; slope = vec2(0.0); }
      maC *= stone * (1.0 + spread * (a - 0.5) * near);
      maC = mix(maC, maC * vec3(0.87, 0.94, 1.05), step(0.7, b) * 0.5 * near);
      maC = mix(maC, maC * vec3(1.05, 0.96, 0.85), step(b, 0.16) * 0.6 * near);
      // Low light of the sky lies on one shoulder and leaves the other dark, by night too, when no sun shows the form.
      float side = dot(slope, vec2(-0.78, 0.62));
      maC *= 1.0 + (0.46 * max(side, 0.0) - 0.36 * max(-side, 0.0)) * near;
      // Chisel, grit and pits in the colour as well, so that shade does not wipe them out.
      maC *= 1.0 + ((stroke.x - 0.5) * 0.2 * hacked + (grit - 0.5) * 0.13 * rough) * close_;
      maC *= 1.0 + (lump.x - 0.5) * 0.16 * near * rough;
      if (rough < 0.3) {
        // A polished slab: brushed one way for years, a few long scratches.
        float brush = maNoise(grain * vec2(0.9, 13.0) + id) * 0.6 + maNoise(grain * vec2(2.2, 37.0) - id) * 0.4;
        maC *= 1.0 + (brush - 0.5) * 0.08 * near;
        float lane = grain.y * 1.7 + (maNoise(grain * vec2(0.5, 0.2)) - 0.5) * 0.8;
        maC *= 1.0 + 0.16 * maLine((fract(lane) - 0.5) / 1.7, 0.0035, px) * close_ * step(0.6, maNoise(vec2(grain.x * 0.8, floor(lane) * 5.3)));
      }
      // The raised band throws a soft shadow on what lies beside it.
      if (edge > 0.0) maC *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.13, edge)) * near;
      maC *= 1.0 - 0.55 * pits;
      // Trodden pale in the middle, dirt washed towards the edges, stains.
      maC *= mix(0.94, 0.82, smoothstep(0.2, 0.5, rough)) + mix(0.12, 0.36, smoothstep(0.2, 0.5, rough)) * wear;
      float stain = smoothstep(0.56, 0.78, maNoise(q * 0.9 + 21.0) * 0.6 + maNoise(q * 2.7 + 4.0) * 0.4);
      maC = mix(maC, maC * vec3(0.76, 0.77, 0.8), stain * 0.6 * smoothstep(0.1, 0.6, rough));
      // The joint: earth, dark where it gapes, here and there green.
      // Far off a joint is a soft tone before it could break into dots.
      seam *= mix(0.3, 1.0, near);
      cut *= mix(0.3, 1.0, near);
      float deep = seam * (0.42 + 0.2 * smoothstep(0.2, 0.7, gape));
      maC *= 1.0 - deep;
      maC = mix(maC, vec3(0.17, 0.17, 0.11), seam * near * smoothstep(0.6, 0.85, maNoise(q * 0.45 + 3.0)) * (gloss > 0.6 ? 0.1 : 0.55));
      maC *= 1.0 - 0.38 * cut - 0.45 * crack;
      maC *= 1.0 - 0.34 * wet;
      gloss = mix(gloss, 1.0, wet);
      // Old brass: brown where nobody treads, bright where feet polish it, notched across.
      float polishd = smoothstep(0.35, 0.7, maNoise(q * 1.9 + 44.0));
      float notch = 0.8 + 0.2 * step(0.5, fract(dot(q, vec2(9.0, 7.0))));
      maC = mix(maC, mix(vec3(0.23, 0.15, 0.07), vec3(0.74, 0.5, 0.19), polishd) * mix(1.0, notch, close_), brass * 0.85);
      maGlint = brass * (0.4 + 0.6 * polishd) * near;
      maRough = mix(mix(0.8, 0.62, gloss) + 0.1 * (stroke.x - 0.5), 0.42, brass);
      maGloss = clamp(gloss * (0.75 + 0.5 * a * near) * (0.72 + 0.56 * lump.x) * (1.0 - 0.85 * seam) * (1.0 - 0.6 * length(slope)) * (1.0 - 0.5 * cut) * (1.0 - 0.4 * stain) + 0.25 * brass, 0.0, 1.0);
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
