import * as THREE from 'three';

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
float maRough;
uniform vec2 maBlock;
uniform float maCalm;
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
`;

const COLOR = /* glsl */ `
  maRough = 0.88;
  maTilt = vec3(0.0);
  {
    vec3 maN = normalize(vMaN);
    float maFar = length(vViewPosition);
    vec3 maC = diffuseColor.rgb;
    vec2 maWall = abs(maN.x) > abs(maN.z) ? vec2(vMaP.z, vMaP.y) : vec2(vMaP.x, vMaP.y);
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
      damp += maCalm * (0.33 * (1.0 - smoothstep(-0.5, 2.4, vMaP.y)) - 0.24);
      maC = mix(maC, mix(vec3(0.1, 0.16, 0.05), vec3(0.24, 0.3, 0.1), grain), smoothstep(0.58, 0.76, damp + 0.16 * (seam + bevel) + 0.1 * (grain - 0.5)) * mix(0.62, 0.42, maCalm));
      maC *= 1.0 - mix(0.42, 0.24, maCalm) * seam;
      maTilt = vec3(a - 0.5, 0.0, b - 0.5) * mix(0.11, 0.045, maCalm) + vec3(grain - 0.5) * 0.1 * exp(-maFar * 0.08);
    } else if (vMaA > 0.62) {
      vec2 q = vMaP.xz;
      float px = max(length(fwidth(q)), 0.0004);
      vec2 id;
      float seam = maCourses(q, vec2(2.1, 1.24), 0.018, px, id);
      float a = maHash(id + 2.3), b = maHash(id + 6.1);
      maC *= 0.86 + 0.24 * a;
      maC = mix(maC, maC * vec3(0.9, 0.95, 1.06), step(0.66, b) * 0.5);
      maC *= 0.86 + 0.28 * maFbm(q * 0.6 + 9.0);
      maC *= 1.0 - 0.5 * seam;
      maRough = 0.72;
    } else if (vMaA > 0.38) {
      vec2 q = vMaP.xz;
      float r = length(q);
      float px = max(length(fwidth(q)), 0.0004);
      float ang = atan(q.y, q.x) / 6.2831853 + 0.5;
      const float W = 2.55;
      float ring = floor(r / W);
      float n = max(6.0, floor(6.2831853 * (ring + 0.5) * W / 3.6));
      float u = ang * n + maHash(vec2(ring, 3.0));
      vec2 id = vec2(ring, mod(floor(u), n));
      float eR = min(fract(r / W), 1.0 - fract(r / W)) * W;
      float eA = min(fract(u), 1.0 - fract(u)) * 6.2831853 * r / n;
      float seam = max(maLine(eR, 0.03, px), maLine(eA, 0.03, px));
      float a = maHash(id + 0.7), b = maHash(id + 9.3);
      maC *= 0.8 + 0.3 * a;
      maC = mix(maC, maC * vec3(1.06, 0.96, 0.84), step(0.7, b) * 0.6);
      maC = mix(maC, maC * vec3(0.86, 0.94, 1.08), step(b, 0.2) * 0.6);
      maC *= 0.84 + 0.3 * maFbm(q * 0.45);
      maC *= 1.0 + (maFbm(q * 3.0) - 0.5) * 0.14;
      maC *= 1.0 - 0.55 * seam;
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
      maC *= mix(1.0, 0.66 + 0.7 * a, 1.0 / (1.0 + px * 1.2));
      maC = mix(maC, maC * vec3(1.5, 1.15, 1.0), step(0.8, maHash(id + 2.0)) * 0.35);
      float lip = fract(q.y / 0.5);
      maC *= 1.0 + 0.22 * (1.0 - smoothstep(0.0, 0.3, lip)) * exp(-maFar * 0.02);
      maC *= 1.0 - 0.45 * seam;
      maRough = 0.42;
    } else {
      maC *= 0.93 + 0.14 * maFbm(maWall * 1.3 + vMaP.y);
    }
    diffuseColor.rgb = maC;
  }`;

/**
 * `coast`: the weathered stone of the ruin, the arch and the causeway, small blocks and moss.
 * `castle`: large pale planes with few, faint joints; bands and shadow edges do the drawing.
 */
const KINDS = {
  coast: { block: new THREE.Vector2(1.55, 0.66), calm: 0 },
  castle: { block: new THREE.Vector2(3.1, 1.3), calm: 1 },
} as const;

/** Both kinds share one program: they differ in two uniforms. */
export function masonry(kind: keyof typeof KINDS): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  material.name = `masonry-${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.maBlock = { value: KINDS[kind].block };
    shader.uniforms.maCalm = { value: KINDS[kind].calm };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMaP;\nvarying vec3 vMaN;\nvarying float vMaA;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMaP = position;\n  vMaN = normal;\n  vMaA = color.a;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = maRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + maTilt);');
  };
  material.customProgramCacheKey = () => 'aurelith-masonry-3';
  return material;
}
