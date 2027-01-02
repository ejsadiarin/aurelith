import * as THREE from 'three';
import { daylight, ROYAL_COLOR, ROYAL_FLOOR, ROYAL_PARS } from './royal';
import { WAYS_COLOR, WAYS_PARS, waysUniforms } from './ways';

/**
 * Highbell's stone (#239): the models are plain and light, the joints are drawn
 * here, as sharp as the picture allows and gone before they would shimmer.
 * Vertex alpha says what a face is (assets-src/blender/world/highbell.py):
 * 1 cut stone in courses, 0.75 laid slabs, 0.5 the court's round floor with its
 * star, 0.25 roof tiles, 0 plain paint. Object space, so pieces stay whole.
 */
const PARS = /* glsl */ `
varying vec3 vMaP;
varying vec3 vMaN;
varying float vMaA;
varying float vMaOwn;
float maRough;
uniform vec2 maBlock;
uniform float maCalm;
uniform vec3 maSlab;
uniform float maFlood;
vec3 maTilt;
float maHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float maNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(maHash(i), maHash(i + vec2(1.0, 0.0)), f.x), mix(maHash(i + vec2(0.0, 1.0)), maHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float maFbm(vec2 p) { return maNoise(p) * 0.55 + maNoise(p * 2.1 + 7.3) * 0.28 + maNoise(p * 4.4 - 3.1) * 0.17; }
/** Coverage of a line of half width h at distance d; thinner than a pixel it fades instead of flickering. */
float maLine(float d, float h, float px) { return (1.0 - smoothstep(h - px * 0.5, h + px, abs(d))) * min(1.0, h * 2.4 / px); }
/** Running courses: u along, v across; returns the joint, writes the block's own number. */
float maCourses(vec2 q, vec2 size, float joint, float px, out vec2 id) {
  float row = floor(q.y / size.y);
  float slip = maHash(vec2(row, 3.7));
  float u = q.x / size.x + slip;
  id = vec2(floor(u), row);
  // Every other block is split or joined to its neighbour: no two courses alike.
  float cut = 0.32 + 0.36 * maHash(id + 11.0);
  float inU = fract(u);
  float du = min(inU, 1.0 - inU) * size.x;
  if (maHash(id + 5.0) > 0.62) { du = min(du, abs(inU - cut) * size.x); id.x += step(cut, inU) * 0.5; }
  float inV = fract(q.y / size.y);
  float dv = min(inV, 1.0 - inV) * size.y;
  return max(maLine(du, joint, px), maLine(dv, joint, px));
}
/** Cells in uneven pairs: x its own number, y the way to the nearer edge in cells, negative towards the lower one. */
vec2 maPairs(float x, float salt) {
  float pair = floor(x * 0.5);
  float cut = 0.37 + 0.26 * maHash(vec2(pair, salt));
  float at = x * 0.5 - pair;
  float right = step(cut, at);
  float from = right * cut, to = mix(cut, 1.0, right);
  float low = at - from, high = to - at;
  return vec2(pair * 2.0 + right, (low < high ? -low : high) * 2.0);
}
/** Fires along a castle's foot and on its battlements: pools of light that thin out upward, brightest round the gate (+z). */
float maFires(vec3 p, vec3 n) {
  float a = atan(p.x, p.z);
  float pools = 0.4 + 0.6 * pow(0.5 + 0.5 * cos(a * 17.0), 2.0);
  float foot = exp(-max(p.y, 0.0) / 11.0) * pools;
  float crown = 0.42 * exp(-abs(p.y - 27.0) / 7.0) * (0.5 + 0.5 * cos(a * 11.0 + 1.0));
  float gate = p.z > 0.0 ? 1.1 * exp(-(p.x * p.x + 0.6 * (p.y - 7.0) * (p.y - 7.0)) / 170.0) : 0.0;
  return (foot + crown + gate) * (0.62 - 0.38 * n.y);
}
/** A few slabs have lost a corner: e the way to the nearer edges in metres, rough a chance along the break. */
float maBroken(vec2 id, vec2 e, float rough, float px) {
  float pick = maHash(id * 1.7 + sign(e) * 0.31 + 4.1);
  float size = step(0.86, pick) * (0.07 + 0.9 * (pick - 0.86)) * (0.55 + 0.9 * rough);
  return (1.0 - smoothstep(-px, px, abs(e.x) + abs(e.y) * 1.4 - size)) * step(0.001, size) * min(1.0, 0.12 / px);
}
`;

const COLOR = /* glsl */ `
  maRough = 0.88;
  maTilt = vec3(0.0);
  {
    vec3 maN = normalize(vMaN);
    float maFar = length(vViewPosition);
    vec3 maC = diffuseColor.rgb;
    // A little to one side of the even: a face at 45 degrees does not change its mind from pixel to pixel.
    vec2 maWall = abs(maN.x) > abs(maN.z) * 1.04 ? vec2(vMaP.z, vMaP.y) : vec2(vMaP.x, vMaP.y);
#ifdef MA_HALL
${ROYAL_COLOR}
#endif
    if (vMaA > 0.88) {
      bool lying = abs(maN.y) > 0.7;
      vec2 q = lying ? vMaP.xz : maWall;
      float px = max(length(fwidth(q)), 0.0004);
      vec2 id;
      // Edges are knocked about: the joint wanders and opens at chipped corners.
      vec2 worn = (vec2(maNoise(q * 5.0), maNoise(q * 5.0 + 17.0)) - 0.5) * 0.05;
      float chip = smoothstep(0.62, 0.8, maNoise(q * 1.9 + 31.0));
      float seam = maCourses(q + worn, maBlock, 0.013 + 0.03 * chip, px, id);
      vec2 id2;
      float bevel = maCourses(q + worn, maBlock, 0.075, px, id2) * (1.0 - seam);
      float a = maHash(id + 1.3), b = maHash(id + 8.1);
      maC *= mix(1.0, mix(0.76 + 0.38 * a, 0.9 + 0.17 * a, maCalm), 1.0 / (1.0 + px * 1.6));
      maC = mix(maC, maC * vec3(1.05, 0.95, 0.82), step(0.72, b) * mix(0.55, 0.3, maCalm));
      float weather = maFbm(q * 0.16 + 3.0);
      maC *= mix(0.78 + 0.4 * weather, 0.93 + 0.18 * weather, maCalm);
      maC *= 1.0 + (maFbm(q * 2.6) - 0.5) * mix(0.24, 0.12, maCalm);
      float grain = maNoise(q * 26.0) * 0.6 + maNoise(q * 61.0) * 0.4;
      maC *= 1.0 + (grain - 0.5) * 0.2 * exp(-maFar * 0.05);
      // Single blocks have gone grey or ochre.
      maC = mix(maC, maC * vec3(0.78, 0.82, 0.9), step(maHash(id + 21.0), 0.16) * mix(0.8, 0.22, maCalm));
      maC *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), maCalm);
      // Lighter towards the crown: where one building stands before another, the edge shows.
      maC *= mix(1.0, 0.92 + 0.15 * smoothstep(-1.0, 22.0, vMaP.y), maCalm);
      maC *= 1.0 - mix(0.13, 0.05, maCalm) * bevel;
      // Rain runs down from every ledge.
      if (!lying) maC = mix(maC, maC * vec3(0.72, 0.76, 0.82), smoothstep(0.52, 0.78, maNoise(vec2(q.x * 1.1, q.y * 0.07))) * mix(0.62, 0.2, maCalm));
      // Moss creeps out of the joints where it is damp, more on what lies flat.
      float damp = maFbm(q * 0.3 + 40.0) + (lying ? 0.12 : 0.0);
      // The castle is kept clean: moss only at the foot of a wall (its own y = 0 is the ground) and on ledges.
      // Indoors (the hall's large slabs) there is none.
      damp += maCalm * (0.44 * (1.0 - smoothstep(-0.5, 2.4, vMaP.y)) - 0.24);
      damp -= step(1.5, maSlab.x);
      maC = mix(maC, mix(vec3(0.1, 0.16, 0.05), vec3(0.24, 0.3, 0.1), grain), smoothstep(0.58, 0.76, damp + 0.16 * (seam + bevel) + 0.1 * (grain - 0.5)) * mix(0.62, 0.42, maCalm));
      maC *= 1.0 - mix(0.42, 0.24, maCalm) * seam;
      maTilt = vec3(a - 0.5, 0.0, b - 0.5) * mix(0.11, 0.045, maCalm) + vec3(grain - 0.5) * 0.1 * exp(-maFar * 0.08);
#ifdef MA_WAYS
    } else if (vMaA > 0.62) {
${WAYS_COLOR}
#endif
    } else if (vMaA > 0.62) {
      // One chance decides where a joint wanders and opens.
      vec2 q = vMaP.xz;
      float px = max(length(fwidth(q)), 0.0004);
      float chip = maNoise(q * 3.4 + 31.0);
      vec2 SLAB = maSlab.xy;
      q += (chip - 0.5) * 0.03;
      float open = 0.007 + 0.011 * chip;
      vec2 row = maPairs(q.y / SLAB.y, 5.3);
      vec2 col = maPairs(q.x / SLAB.x + maHash(vec2(row.x, 3.7)) * 2.0, row.x);
      vec2 id = vec2(col.x, row.x);
      vec2 e = vec2(col.y, row.y) * SLAB;
      float seam = max(maLine(e.x, open, px), maLine(e.y, open, px));
      seam = max(seam, 0.7 * maBroken(id, e, chip, px));
      float a = maHash(id + 2.3), b = maHash(id + 6.1);
      // Far off the single slabs sink into one floor before they could flicker.
      float near = 1.0 - smoothstep(0.25, 0.9, px);
      maC *= 0.98 + maSlab.z * (a - 0.5) * near;
      maC = mix(maC, maC * vec3(0.92, 0.96, 1.04), step(0.72, b) * 0.5 * near);
      // A town's road: some stones ochre, all of them domed by wheels and feet, sand and moss in the joints.
      if (maSlab.z > 0.2) {
        maC = mix(maC, maC * vec3(1.06, 0.93, 0.76), step(b, 0.24) * near);
        vec2 dome = abs(e) / (SLAB * 0.5);
        maC *= 1.0 - 0.2 * smoothstep(0.5, 0.0, min(dome.x, dome.y)) * near;
        maC = mix(maC, vec3(0.2, 0.24, 0.1), seam * near * smoothstep(0.5, 0.72, maNoise(q * 0.45 + 3.0)) * 0.75);
        maTilt = vec3(sign(e.x) * smoothstep(0.35, 0.0, dome.x), 0.0, sign(e.y) * smoothstep(0.35, 0.0, dome.y)) * -0.16 * near + vec3(a - 0.5, 0.0, b - 0.5) * 0.07 * near;
        maC *= 1.0 + (maNoise(q * 38.0) - 0.5) * 0.16 * exp(-maFar * 0.08);
      }
      maC *= 0.86 + 0.28 * (maNoise(q * 0.6 + 9.0) * 0.65 + maNoise(q * 1.7 + 14.0) * 0.35);
      maC *= 1.0 - 0.46 * seam;
      maRough = 0.72;
#ifdef MA_HALL
${ROYAL_FLOOR}
#endif
    } else if (vMaA > 0.38) {
      vec2 q = vMaP.xz;
      float r = length(q);
      float px = max(length(fwidth(q)), 0.0004);
      float ang = atan(q.y, q.x) / 6.2831853 + 0.5;
      const float W = 1.35;
      float chip = maNoise(q * 3.4 + 31.0);
      float open = 0.009 + 0.012 * chip;
      // Rings of uneven depth, slabs of uneven length; the joint wanders a little.
      vec2 ring = maPairs((r + (chip - 0.5) * 0.03) / W, 5.3);
      float n = 2.0 * max(3.0, floor(3.14159265 * (ring.x + 0.5) * W / 1.8));
      vec2 cell = maPairs(mod(ang * n + maHash(vec2(ring.x, 3.0)) * 2.0, n), ring.x);
      vec2 id = vec2(ring.x, cell.x);
      vec2 e = vec2(cell.y * 6.2831853 * r / n, ring.y * W);
      float seam = max(maLine(e.x, open, px), maLine(e.y, open, px));
      seam = max(seam, 0.7 * maBroken(id, e, chip, px));
      float a = maHash(id + 0.7), b = maHash(id + 9.3);
      // Far off the single slabs sink into one floor before they could flicker.
      float near = 1.0 - smoothstep(0.3, 1.1, px);
      maC *= 0.95 + 0.2 * (a - 0.5) * near;
      maC = mix(maC, maC * vec3(1.05, 0.97, 0.87), step(0.72, b) * 0.5 * near);
      maC = mix(maC, maC * vec3(0.9, 0.95, 1.05), step(b, 0.2) * 0.5 * near);
      maC *= 0.84 + 0.3 * maFbm(q * 0.45);
      maC *= 1.0 + (maNoise(q * 3.0) * 0.7 + maNoise(q * 6.3 + 7.3) * 0.3 - 0.5) * 0.12;
      maC *= 1.0 - 0.5 * seam;
      // Inlay: two rings, four roads to the sides, the eight-pointed star.
      vec3 blue = vec3(0.032, 0.036, 0.27) * (0.8 + 0.5 * maFbm(q * 0.9 + 4.0));
      vec3 gold = vec3(0.5, 0.33, 0.085) * (0.8 + 0.4 * maNoise(q * 2.0));
      float inBlue = max(smoothstep(px, -px, abs(r - 16.2) - 0.75), smoothstep(px, -px, abs(r - 41.4) - 0.4));
      float inGold = max(maLine(abs(r - 16.2) - 0.86, 0.11, px), maLine(abs(r - 41.4) - 0.5, 0.09, px));
      float side = min(abs(q.x), abs(q.y));
      float road = step(17.0, r) * step(r, 41.0);
      inBlue = max(inBlue, road * smoothstep(px, -px, side - 0.5));
      inGold = max(inGold, road * maLine(side - 0.6, 0.1, px));
      float bead = fract(ang * 32.0) - 0.5;
      inGold = max(inGold, smoothstep(px, -px, abs(bead) * 6.2831853 * 16.2 / 32.0 + abs(r - 16.2) - 0.42));
      float sec = ang * 8.0;
      float ray = floor(sec + 0.5);
      float off = (sec - ray) * 0.7853982;
      bool big = mod(ray, 2.0) < 0.5;
      float len = big ? 14.2 : 9.6;
      float along = cos(off) * r, across = sin(off) * r;
      float half_ = (big ? 2.5 : 1.9) * (1.0 - along / len);
      half_ = min(half_, along * 0.42);
      float inRay = smoothstep(px, -px, abs(across) - half_);
      blue *= 1.0 + 0.5 * step(0.0, across) * inRay;
      inBlue = max(inBlue, inRay);
      inGold = max(inGold, maLine(abs(across) - half_, 0.11, px) * step(along, len));
      inGold = max(inGold, maLine(r - 2.1, 0.12, px));
      maC = mix(maC, blue * (1.0 - 0.3 * seam), clamp(inBlue, 0.0, 1.0) * 0.94);
      maC = mix(maC, gold, clamp(inGold, 0.0, 1.0) * 0.9);
      maRough = mix(0.74, 0.5, clamp(inBlue + inGold, 0.0, 1.0));
    } else if (vMaA > 0.12) {
      vec2 q = vec2(maWall.x, vMaP.y);
      float px = max(length(fwidth(q)), 0.0004);
      vec2 id;
      float seam = maCourses(q, vec2(0.72, 0.5), 0.016, px, id);
      float a = maHash(id + 4.3);
      if (maSlab.z > 0.2) maC *= mix(vec3(0.82, 0.86, 0.94), vec3(1.16, 1.08, 1.0), vMaOwn);
      maC *= mix(1.0, 0.66 + 0.7 * a, 1.0 / (1.0 + px * 1.2));
      maC = mix(maC, maC * vec3(1.5, 1.15, 1.0), step(0.8, maHash(id + 2.0)) * 0.35);
      float lip = fract(q.y / 0.5);
      maC *= 1.0 + 0.22 * (1.0 - smoothstep(0.0, 0.3, lip)) * exp(-maFar * 0.02);
      maC *= 1.0 - 0.45 * seam;
      maRough = 0.42;
    } else {
      if (vMaA > 0.036 && vMaA < 0.052) {
        // Clipped green (0.044, caldrath_way.py): leaf over leaf, each turned its own way, dark gaps between them; far off only its mottle.
        vec2 q = (abs(maN.y) > 0.62 ? vMaP.xz : maWall + vec2(maWall.x > 0.0 ? 0.0 : 0.37, 0.0)) * 13.0;
        float px = max(length(fwidth(q)), 0.0004), near = 1.0 - smoothstep(0.35, 1.3, px);
        float best = 9.0;
        vec3 leaf_ = vec3(0.0);
        if (near > 0.0) {
          vec2 cell = floor(q);
          for (int i = 0; i < 9; i++) {
            vec2 c = cell + vec2(float(i % 3) - 1.0, float(i / 3) - 1.0);
            float h1 = maHash(c + 0.7), h2 = maHash(c + 9.1);
            vec2 d = q - c - 0.15 - 0.7 * vec2(h1, h2);
            float turn = h1 * 6.2831853;
            d = vec2(cos(turn) * d.x + sin(turn) * d.y, cos(turn) * d.y - sin(turn) * d.x);
            // A pointed leaf; the later ones lie on top.
            float m = length(d * vec2(1.0, 1.9)) + 0.25 * abs(d.x) - 0.3 * h2;
            if (m < best) { best = m; leaf_ = vec3(h1, h2, d.y); }
          }
        }
        float gap = smoothstep(0.34, 0.62, best);
        float clump = maNoise(q * 0.16 + 5.0) * 0.6 + maNoise(q * 0.47) * 0.4;
        vec3 fine = maC * (0.72 + 0.75 * leaf_.y * leaf_.y + 0.22 * step(0.0, leaf_.z)) * mix(vec3(1.0), vec3(1.25, 1.06, 0.7), step(0.8, leaf_.x));
        maC = mix(maC * 0.86, mix(fine, maC * 0.24, gap), near) * (0.68 + 0.64 * clump);
        maTilt = vec3(leaf_.x - 0.5, leaf_.y - 0.5, fract(leaf_.x * 7.3) - 0.5) * 0.9 * near;
      } else
      // Carved stone that has stood in the weather for ages (0.1, caldrath_statues.py): pitted, streaked, lichen on what lies open to the sky, grime at the foot, fine cracks.
      if (vMaA > 0.085) {
        vec2 q = maWall + vec2(vMaP.z, vMaP.x) * 0.31;
        float up = maN.y, px = max(length(fwidth(q)), 0.0004), near = 1.0 - smoothstep(0.03, 0.12, px);
        float broad = maFbm(q * 0.55 + 2.0), fine = maFbm(q * 3.1 + 11.0), grain = maNoise(q * 24.0) * 0.6 + maNoise(q * 57.0) * 0.4;
        maC *= 0.8 + 0.36 * broad;
        maC *= 1.0 + (fine - 0.5) * 0.3;
        // Rain has washed pale tracks and left dark ones between them.
        float track = maNoise(vec2(maWall.x * 3.4, maWall.y * 0.22 + 7.0));
        maC *= mix(vec3(1.0), vec3(0.56, 0.56, 0.58), smoothstep(0.52, 0.82, track) * (0.75 - 0.6 * max(up, 0.0)));
        maC = mix(maC, maC * vec3(1.16, 1.13, 1.06), smoothstep(0.4, 0.15, track) * 0.6);
        // Pits, and edges rubbed bright.
        maC *= 1.0 - 0.42 * near * smoothstep(0.66, 0.82, maNoise(q * 9.0 + 3.0)) * smoothstep(0.42, 0.66, fine);
        float bend = clamp(length(fwidth(maN)) / px * 0.035, 0.0, 1.0);
        maC *= 1.0 + 0.2 * bend * near;
        // A crack or two.
        float vein = abs(maNoise(q * 1.15 + 23.0 + 0.25 * fine) - 0.5);
        maC *= 1.0 - 0.6 * near * (1.0 - smoothstep(0.004, 0.012 + px, vein)) * smoothstep(0.5, 0.64, maNoise(q * 0.6 + 51.0));
        // Lichen: ochre and grey-green rosettes where the sky falls on it.
        float grow = smoothstep(0.57, 0.68, maFbm(q * 1.7 + 31.0) + 0.17 * up - 0.03);
        maC = mix(maC, mix(vec3(0.42, 0.4, 0.17), vec3(0.4, 0.45, 0.34), step(0.5, maNoise(q * 0.8 + 9.0))) * (0.7 + 0.6 * grain), grow * 0.62);
        // Damp and moss from below.
        float low = 1.0 - smoothstep(0.2, 3.4, vMaP.y + 1.5 * (broad - 0.5));
        maC = mix(maC, maC * vec3(0.55, 0.6, 0.46), low * 0.65);
        maTilt = vec3(grain - 0.5, fine - 0.5, maNoise(q * 31.0 + 5.0) - 0.5) * 0.34 * near;
        maRough = 0.95;
      } else
      // Bark (0.075, caldrath_trees.py): plates torn apart lengthwise, moss toward the ground and on what lies.
      if (vMaA > 0.068) {
        float ang = atan(maN.z, maN.x) * 0.55;
        vec2 q = vec2(ang * 5.0 + 0.5 * maNoise(vMaP.xy * 1.3), vMaP.y * 1.15 + maNoise(vMaP.xz * 2.0));
        float near = exp(-maFar * 0.035);
        float rift = abs(maNoise(q * vec2(2.4, 1.0)) - 0.5) * 2.0, split = abs(maNoise(q * vec2(5.3, 2.1) + 13.0) - 0.5) * 2.0;
        float deep = (1.0 - smoothstep(0.0, 0.3, rift)) * 0.75 + (1.0 - smoothstep(0.0, 0.22, split)) * 0.4;
        maC *= (0.72 + 0.6 * maNoise(q * vec2(1.1, 0.4) + 5.0)) * (1.0 - 0.58 * min(deep, 1.0) * near) * (0.9 + 0.2 * maNoise(q * 9.0));
        float moss = smoothstep(0.5, 0.72, maFbm(vMaP.xz * 1.6 + vMaP.y * 0.7) + 0.2 * exp(-max(vMaP.y, 0.0) * 1.1) + 0.12 * maN.y - 0.06);
        maC = mix(maC, vec3(0.15, 0.2, 0.06) * (0.7 + 0.6 * split), moss * 0.6);
        maTilt = vec3(rift - 0.5, 0.0, split - 0.5) * 0.7 * near;
        maRough = 0.96;
      } else
      // Plaster (0.06): cream, ochre, soft rose or grey-blue, a house at a time, brushed on by hand and washed by rain.
      if (vMaA > 0.03) {
        float pick = vMaOwn * 5.0;
        vec3 coat = pick < 1.4 ? vec3(1.0) : pick < 2.5 ? vec3(1.02, 0.86, 0.6) : pick < 3.4 ? vec3(1.02, 0.8, 0.72) : pick < 4.2 ? vec3(0.84, 0.92, 0.98) : vec3(0.95, 0.96, 0.8);
        maC *= coat * (0.9 + 0.16 * maFbm(maWall * vec2(0.7, 1.9))) * mix(vec3(1.0), vec3(0.86, 0.84, 0.8), smoothstep(0.55, 0.8, maNoise(vec2(maWall.x * 1.7, maWall.y * 0.16 + 5.0))) * 0.6);
      }
#ifndef MA_ROOM
      // Sawn wood (1/255, 2/255, 3/255: grain along x, z, upright), painted or not: grain, splits, paint rubbed off at the edges of years.
      if (vMaA > 0.002 && vMaA < 0.0135) {
        float along = floor(vMaA * 255.0 + 0.5), near = exp(-maFar * 0.09);
        vec2 q = along < 1.5 ? vec2(vMaP.x, vMaP.y + vMaP.z) : along < 2.5 ? vec2(vMaP.z, vMaP.y + vMaP.x) : vec2(vMaP.y, vMaP.x + vMaP.z);
        float bow = maNoise(q * vec2(0.8, 2.3)) * 0.09;
        // Paint is dull, and gone where it was touched or the rain ran: the wood shows.
        if (!(maC.r > maC.g * 1.3 && maC.g > maC.b * 1.2)) {
          maC = mix(vec3(dot(maC, vec3(0.35, 0.5, 0.15))), maC, 0.8);
          maC = mix(maC, vec3(0.2, 0.12, 0.066), 0.85 * smoothstep(0.75, 0.8, maFbm(q * vec2(1.6, 7.0) + 60.0) + 0.12 * (maNoise(q * vec2(9.0, 70.0)) - 0.5)));
        }
        float broad = maNoise(vec2(q.x * 0.6, (q.y + bow) * 24.0)), fine = maNoise(vec2(q.x * 4.0, (q.y + bow) * 130.0));
        float split = smoothstep(0.8, 0.9, maNoise(vec2(q.x * 0.9 + 3.0, (q.y + bow) * 30.0 + 7.0)));
        maC *= (0.72 + 0.5 * broad) * (1.0 + (fine - 0.5) * 0.4 * near) * (1.0 - 0.55 * split * near);
        maC = mix(maC, maC * vec3(0.62, 0.58, 0.55), 0.6 * smoothstep(0.5, 0.75, maFbm(q * 2.1 + 20.0)));
        maTilt = vec3(broad - 0.5, 0.0, fine - 0.5) * 0.35 * near;
        maRough = 0.7;
      } else if (vMaA > 0.0135 && vMaA < 0.018) {
        // Forged iron, lead, brass: beaten, a little rust where the rain stays.
        vec2 q = maWall + vMaP.zx * 0.4;
        float beat = maFbm(q * 27.0), rust = smoothstep(0.52, 0.72, maFbm(q * 5.0 + 9.0)) * step(max(maC.r, maC.g), 0.16);
        vec3 maC0 = maC;
        maC *= 0.7 + 0.7 * beat;
        maC = mix(maC, vec3(0.16, 0.075, 0.04) * (0.7 + 0.6 * beat), rust * 0.45);
        maTilt = vec3(beat - 0.5, maNoise(q * 31.0) - 0.5, maNoise(q * 27.0 + 5.0) - 0.5) * 0.5 * exp(-maFar * 0.08);
        maRough = mix(0.34, 0.75, rust);
        // Polished steel: drawn out lengthwise, and it has the sky in it, the street below, and the line where they meet.
        float bright = smoothstep(0.2, 0.36, min(maC0.r, maC0.b)) * smoothstep(0.08, 0.0, maC0.r - maC0.b);
        if (bright > 0.0) {
          vec3 seen = reflect(-normalize(vViewPosition), normalize(vNormal)), sky = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float up = dot(seen, sky), lines = maNoise(vec2(dot(maWall, vec2(1.0, 0.05)) * 300.0, vMaP.y * 5.0));
          vec3 glass = mix(vec3(0.42, 0.4, 0.4), vec3(0.98, 1.06, 1.16), smoothstep(-0.12, 0.3, up + 0.1 * (beat - 0.5)));
          maC = mix(maC, maC0 * glass * (0.92 + 0.16 * lines * exp(-maFar * 0.1)), bright);
          maTilt *= 1.0 - 0.8 * bright;
          maRough = mix(maRough, 0.26, bright);
        }
      }
#endif
      maC *= 0.93 + 0.14 * maFbm(maWall * 1.3 + vMaP.y);
#ifdef MA_WAYS
      // Kerbs, gutters and what is let into the floor: hewn stone and old brass, not paint.
      vec2 k = vMaP.xz + vMaP.y;
      float hue = max(maC.r, max(maC.g, maC.b)), dull = min(maC.r, min(maC.g, maC.b)) / max(hue, 0.01);
      float grain = (maNoise(k * vec2(7.0, 19.0)) - 0.5) * 0.2 + (maNoise(k * 41.0) - 0.5) * 0.14;
      float tread = smoothstep(0.3, 0.72, maNoise(k * 1.6 + 44.0));
      vec3 hewn = mix(vec3(dot(maC, vec3(0.3, 0.55, 0.15))), maC, 0.6) * vec3(0.94, 0.99, 1.08) * (0.86 + 0.28 * maFbm(k * 0.9)) * (1.0 + grain * exp(-maFar * 0.08));
      vec3 old = mix(vec3(0.27, 0.18, 0.085), vec3(0.72, 0.5, 0.2), tread) * (1.0 + 0.6 * grain);
      maC = mix(old, hewn, smoothstep(0.34, 0.5, dull));
      maRough = mix(0.45, 0.8, smoothstep(0.34, 0.5, dull));
#endif
    }
    // Paint brighter than white is a light of its own (light.ts): no pale stone may get there by its grain, or single ones glow at night.
    diffuseColor.rgb = min(maC, max(vec3(0.96), diffuseColor.rgb));
  }`;

/**
 * `coast`: the weathered stone of the ruin, the arch and the causeway, small blocks and moss.
 * `castle`: large pale planes with few, faint joints; bands and shadow edges do the drawing.
 */
const KINDS = {
  coast: { block: new THREE.Vector2(1.55, 0.66), calm: 0, slab: new THREE.Vector3(1.26, 0.75, 0.17) },
  castle: { block: new THREE.Vector2(3.1, 1.3), calm: 1, slab: new THREE.Vector3(1.26, 0.75, 0.17) },
  /** Caldrath's houses (#265): blocks a man can lift, worn but kept. */
  town: { block: new THREE.Vector2(0.98, 0.44), calm: 0.72, slab: new THREE.Vector3(0.6, 0.42, 0.34) },
  /** The royal hall (#265): the castle's stone indoors; its light lies in the colours, and `emissive` lets it out. */
  /** Caldrath's streets and squares: the town's cobbles with the pattern of `ways.ts` over them. A program of its own. */
  ways: { block: new THREE.Vector2(0.98, 0.44), calm: 0.72, slab: new THREE.Vector3(0.6, 0.42, 0.34) },
  hall: { block: new THREE.Vector2(2.4, 1.04), calm: 1, slab: new THREE.Vector3(1.9, 1.3, 0.17) },
} as const;

/** Seconds, for what hangs in the wind; `updateAir` keeps it. */
export const breeze = { value: 0 };

/** All kinds but `ways` and `hall` share one program: they differ in their uniforms. */
/** `flood`: a castle lit from its foot by fires, as strong as `emissive` says; its own middle is x = z = 0, its floor y = 0. */
export function masonry(kind: keyof typeof KINDS, flood = false): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  material.name = `masonry-${kind}`;
  const ways = kind === 'ways';
  const hall = kind === 'hall';
  if (ways) material.defines = { ...material.defines, MA_WAYS: '' };
  if (hall) material.defines = { ...material.defines, MA_HALL: '' };
  if (hall) material.emissive.setRGB(0.6, 0.53, 0.45);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.maBlock = { value: KINDS[kind].block };
    shader.uniforms.maCalm = { value: KINDS[kind].calm };
    shader.uniforms.maSlab = { value: KINDS[kind].slab };
    shader.uniforms.maBreeze = breeze;
    shader.uniforms.maFlood = { value: flood ? 1 : 0 };
    if (hall) shader.uniforms.maDay = daylight;
    if (ways) Object.assign(shader.uniforms, waysUniforms());
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float maBreeze;\nvarying vec3 vMaP;\nvarying vec3 vMaN;\nvarying float vMaA;\nvarying float vMaOwn;\n#ifdef MA_HALL\nvarying vec3 vMaV;\nvarying vec3 vMaW;\n#endif')
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef MA_HALL\n  vMaV = (vec4(-mvPosition.xyz, 0.0) * viewMatrix).xyz;\n  vMaW = (vec4(normalize(transformedNormal), 0.0) * viewMatrix).xyz;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMaP = position;\n  vMaN = normal;\n  vMaA = color.a;\n  vMaOwn = 0.0;\n  // Banners (a trace of alpha, caldrath_castle.py): waves run down the cloth, each hangs in a wind of its own.\n  if (color.a > 0.018 && color.a < 0.028) {\n    float w = dot(position.xz, vec2(0.23, 0.31));\n    transformed += normal * (0.11 * sin(position.y * 0.8 + w + maBreeze * 1.5) + 0.03 * sin(position.y * 1.7 - w * 1.7 + maBreeze * 2.9)) * (0.6 + 0.4 * sin(maBreeze * 0.37 + w * 2.0));\n  }\n#ifdef USE_INSTANCING\n  vMaOwn = fract(sin(dot(floor(instanceMatrix[3].xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453);\n  // Laid slabs count from the world, turned pieces too: they run on from bay to bay and from a street into its square.\n  if (abs(vMaA - 0.75) < 0.1) vMaP.xz = (instanceMatrix * vec4(position, 1.0)).xz;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}${ways ? WAYS_PARS : ''}${hall ? ROYAL_PARS : ''}`)
      // How much the floor mirrors, for `AirPass`: 1 is dull.
      .replace('#include <opaque_fragment>', ways || hall ? '#include <opaque_fragment>\n  gl_FragColor.a = 1.0 - 0.8 * maGloss;' : '#include <opaque_fragment>')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = maRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb * mix(1.0, maFires(vMaP, vMaN), maFlood);' + (ways ? '\n  totalEmissiveRadiance += vec3(0.13, 0.08, 0.034) * maGlint;' : '') + (hall ? '\n  totalEmissiveRadiance += maShine;' : ''))
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n  normal = normalize(normal + ${ways ? '(viewMatrix * vec4(maTilt, 0.0)).xyz' : 'maTilt'});`);
  };
  material.customProgramCacheKey = () => `aurelith-masonry-21${ways ? '-ways' : hall ? '-hall' : ''}`;
  return material;
}
