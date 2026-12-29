import * as THREE from 'three';
import { MOOD_GLSL } from './light';
import { SWASH_GLSL } from './swash';

/**
 * Stone and old metal as they are up close (#153): beds, cracks, pits, lichen,
 * drifted sand, the dark weed-green belt the sea leaves, and on the ring's
 * plates chips, streaks, verdigris and barnacles. World space, so pieces that
 * meet share one skin. Vertex colour is the broad paint; its alpha says how
 * much of a surface is metal. The light itself stays the world's (`light.ts`).
 */
const PARS = /* glsl */ `
varying vec3 vWe;
varying vec3 vWeN;
varying float vWeA;
float weWet;
vec3 weLean;
float weMetal;
float weHash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float weNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(weHash(i), weHash(i + vec3(1, 0, 0)), f.x), mix(weHash(i + vec3(0, 1, 0)), weHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(weHash(i + vec3(0, 0, 1)), weHash(i + vec3(1, 0, 1)), f.x), mix(weHash(i + vec3(0, 1, 1)), weHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float weFbm(vec3 p) { return weNoise(p) * 0.53 + weNoise(p * 2.07 + 3.1) * 0.27 + weNoise(p * 4.3 - 5.2) * 0.2; }
/** Cracks: the seams between broken blocks, open here and shut there. */
/** The two nearest cell hearts to p (their distances squared), and whose cell it is. Not all_: a third cheaper, now and then wrong at an edge. */
vec2 weCells(vec3 p, out vec3 who, bool all_) {
  vec3 i = floor(p), f = fract(p);
  who = vec3(0.0);
  float a = 9.0, b = 9.0;
  // The eight cells round the nearest corner first: after them hardly any other can still hold one of the two nearest.
  vec3 lean = mix(vec3(-1.0), vec3(1.0), step(0.5, f));
  for (int n = 0; n < 8; n++) {
    vec3 g = lean * vec3(n & 1, (n >> 1) & 1, n >> 2);
    vec3 o = g + vec3(weHash(i + g), weHash(i + g + 7.1), weHash(i + g + 13.7)) - f;
    float d = dot(o, o);
    if (d < a) { b = a; a = d; who = i + g; } else if (d < b) b = d;
  }
  if (all_) for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z);
    vec3 gap = max(max(g - f, f - g - 1.0), 0.0);
    if (dot(gap, gap) >= b || all(greaterThanEqual(g * lean, vec3(0.0)))) continue;
    vec3 o = g + vec3(weHash(i + g), weHash(i + g + 7.1), weHash(i + g + 13.7)) - f;
    float d = dot(o, o);
    if (d < a) { b = a; a = d; who = i + g; } else if (d < b) b = d;
  }
  return vec2(a, b);
}
float weCrack(vec3 p, float w, bool all_) {
  p += (vec3(weNoise(p * 1.7), weNoise(p * 1.7 + 11.0), weNoise(p * 1.7 + 23.0)) - 0.5) * 0.45;
  float open_ = smoothstep(0.42, 0.62, weNoise(p * 0.8 + 31.0));
  if (open_ <= 0.0) return 0.0;
  vec3 who;
  vec2 near = weCells(p, who, all_);
  return (1.0 - smoothstep(0.0, w, sqrt(near.y) - sqrt(near.x))) * open_;
}
/** Hewn faces (#240): the plane this point lies on (xyz: how it leans, world space) and how near its edge is (0…1). */
vec4 weHewn(vec3 p, float edge, bool all_) {
  p += (vec3(weNoise(p * 0.9), weNoise(p * 0.9 + 11.0), weNoise(p * 0.9 + 23.0)) - 0.5) * 0.5;
  vec3 who;
  vec2 near = weCells(p, who, all_);
  return vec4(vec3(weHash(who + 3.3), weHash(who + 5.9), weHash(who + 9.1)) - 0.5, 1.0 - smoothstep(0.0, edge, sqrt(near.y) - sqrt(near.x)));
}
/** Turn a height, in metres, into a bent normal (view space). */
vec3 weBump(vec3 n, vec3 view, float h) {
  vec3 dx = dFdx(view), dy = dFdy(view);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
`;

const ROCK = /* glsl */ `
  {
    vec3 p = vWe;
    float far_ = length(vViewPosition);
    float near_ = exp(-far_ * 0.028), mid_ = exp(-far_ * 0.007);
    vec3 wn = normalize(vWeN);
    float up = wn.y;
    float broad = weFbm(p * 0.23);
    // Fine beds inside the thick ones, crossed here and there by a slanting set.
    float by = p.y + 0.5 * weNoise(p * 0.35) + 0.12 * weNoise(p * 1.7);
    float fineBeds = weNoise(vec3(p.x * 0.12, by * 5.2, p.z * 0.12)) * 0.6 + weNoise(vec3(p.x * 0.3, by * 13.0 + p.x * 0.6, p.z * 0.3)) * 0.4;
    float wall = 1.0 - smoothstep(0.55, 0.9, up);
    float crack = far_ < 120.0 ? weCrack(p * vec3(0.5, 0.2, 0.5), 0.045, true) * mid_ : 0.0;
    float grit = weNoise(p * 24.0);
    float pits = smoothstep(0.7, 0.82, weNoise(p * 5.5 + 2.0)) * smoothstep(0.45, 0.65, broad);
    vec3 c = diffuseColor.rgb;
    c *= mix(1.0, 0.72 + 0.56 * fineBeds, wall * (0.35 + 0.65 * mid_));
    c *= 0.86 + 0.28 * broad;
    c = mix(c, c * vec3(1.12, 0.92, 0.78), smoothstep(0.5, 0.75, weFbm(p * 0.6 + 20.0)) * 0.6);
    // Rain has drawn dark streaks down the walls.
    float streak = weNoise(vec3(p.x * 1.6, p.y * 0.09, p.z * 1.6));
    c *= 1.0 - 0.34 * smoothstep(0.55, 0.85, streak) * wall;
    c *= 1.0 - 0.62 * crack;
    c *= 1.0 - 0.4 * pits * near_;
    c *= 1.0 + (grit - 0.5) * 0.24 * near_;
    // Sand lies on every ledge; lichen where it is old and dry.
    float dust = smoothstep(0.62, 0.9, up + (weNoise(p * 1.3) - 0.5) * 0.5) * smoothstep(-0.2, 1.0, p.y);
    c = mix(c, vec3(0.7, 0.56, 0.38) * (0.88 + 0.24 * weNoise(p * 9.0)), dust * 0.72);
    float lich = smoothstep(0.66, 0.74, weFbm(p * 1.5 + 40.0)) * smoothstep(1.6, 3.5, p.y);
    c = mix(c, mix(vec3(0.52, 0.54, 0.4), vec3(0.72, 0.5, 0.16), step(0.6, weNoise(p * 0.7))), lich * 0.5 * mid_);
    WE_SEA
    weMetal = 0.0;
    diffuseColor.rgb = max(c, 0.0);
    weHeight = (fineBeds * 0.055 * wall + broad * 0.1 - crack * 0.06 - pits * 0.025) * mid_ + (grit * 0.004 + weNoise(p * 9.0) * 0.014) * near_;
  }`;

const RING = /* glsl */ `
  {
    vec3 p = vWe;
    float far_ = length(vViewPosition);
    float near_ = exp(-far_ * 0.03), mid_ = exp(-far_ * 0.008);
    float up = normalize(vWeN).y;
    float broad = weFbm(p * 0.5);
    weMetal = vWeA;
    vec3 c = diffuseColor.rgb;
    // Plates: crazed glaze, chips down to the dark frame, runs of rust below them.
    float chip = smoothstep(0.66, 0.69, weFbm(p * vec3(2.6, 3.4, 2.6) + 7.0) * 0.8 + 0.2 * weNoise(p * 13.0) + 0.1 * smoothstep(0.45, 0.7, weNoise(p * 0.45)));
    float craze = 0.0;
    float run_ = weNoise(vec3(p.x * 2.4, p.y * 0.16, p.z * 2.4)) * smoothstep(0.42, 0.62, weNoise(vec3(p.x, p.y * 0.3, p.z) * 0.7 + 3.0));
    vec3 plate = c * mix(vec3(0.62, 0.55, 0.44), vec3(1.08, 1.03, 0.95), smoothstep(0.25, 0.7, broad)) * (0.9 + 0.2 * weNoise(p * vec3(5.0, 1.2, 5.0)));
    plate = mix(plate, vec3(0.36, 0.17, 0.075), smoothstep(0.36, 0.7, run_) * 0.8);
    plate *= 1.0 - 0.5 * craze;
    plate = mix(plate, vec3(0.075, 0.062, 0.055) * (0.7 + 0.8 * weNoise(p * 14.0)), chip);
    // Metal: gold gone brown in the hollows, verdigris where water stood.
    vec3 metal = c * (0.62 + 0.7 * weNoise(p * 3.0));
    metal = mix(metal, vec3(0.13, 0.42, 0.35), smoothstep(0.52, 0.7, weFbm(p * 1.8 + 13.0)) * 0.72);
    c = mix(plate, metal, vWeA);
    weMetal = vWeA * (1.0 - smoothstep(0.52, 0.7, weFbm(p * 1.8 + 13.0)) * 0.8);
    c = mix(c, vec3(0.7, 0.56, 0.38) * (0.88 + 0.24 * weNoise(p * 9.0)), smoothstep(0.7, 0.95, up + (weNoise(p * 1.6) - 0.5) * 0.6) * 0.55);
    // Barnacles and weed in the belt the tide reaches.
    float belt = smoothstep(2.6, 0.9, p.y + (weNoise(p * 0.8) - 0.5) * 1.6);
    vec3 bi = floor(p * 7.0);
    float barn = step(0.62, weHash(bi)) * smoothstep(0.46, 0.3, length(fract(p * 7.0) - 0.5 - (vec3(weHash(bi + 1.0), weHash(bi + 2.0), weHash(bi + 3.0)) - 0.5) * 0.3));
    c = mix(c, vec3(0.62, 0.58, 0.5) * (0.6 + 0.6 * weHash(bi + 5.0)), barn * belt * mid_);
    WE_SEA
    weMetal *= 1.0 - belt * 0.7;
    diffuseColor.rgb = max(c, 0.0);
    weHeight = (barn * belt * 0.05 - chip * 0.03 * (1.0 - vWeA) - craze * 0.01) * mid_ + weNoise(p * 16.0) * 0.004 * near_;
  }`;

/** Dark, glossy and green as high as the waves throw it. */
const SEA_BELT = /* glsl */ `
    float reach_ = 0.75 + 0.6 * weNoise(vec3(p.x * 0.5, 0.0, p.z * 0.5)) + swashAt(p.x).x;
    weWet = smoothstep(reach_ + 0.25, reach_ - 0.25, p.y);
    c *= mix(vec3(1.0), vec3(0.42, 0.42, 0.44), weWet);
    float weed = smoothstep(reach_ - 0.45, reach_ - 1.0, p.y) * smoothstep(0.35, 0.65, weFbm(p * 1.4 + 60.0) + 0.12 * up);
    c = mix(c, mix(vec3(0.03, 0.085, 0.028), vec3(0.1, 0.2, 0.05), weNoise(p * 7.0)), weed * 0.85);
`;

/** The Hollow Court's stone (#152): no beds in what was carved, no lichen, no sand: soot, ash and long black streaks. */
const BASALT = ROCK.replace('0.72 + 0.56 * fineBeds', '0.9 + 0.2 * fineBeds')
  .replace('c * vec3(1.12, 0.92, 0.78)', 'c * vec3(1.1, 0.97, 0.92)')
  .replace('0.34 * smoothstep(0.55, 0.85, streak)', '0.55 * smoothstep(0.45, 0.8, streak)')
  .replace('vec3(0.7, 0.56, 0.38) * (0.88', 'vec3(0.2, 0.185, 0.18) * (0.88')
  .replace('lich * 0.5 * mid_', 'lich * 0.0')
  .replace('fineBeds * 0.055', 'fineBeds * 0.02');

/** The Bell Coast's pale rock (#240): grass on its ledges instead of sand, grey lichen, bluish in its cracks. */
const COAST = ROCK.replace('0.045, true)', '0.045, false)')
  .replace('c * vec3(1.12, 0.92, 0.78)', 'c * vec3(1.05, 0.98, 0.9)')
  .replace('0.72 + 0.56 * fineBeds', '0.93 + 0.14 * fineBeds')
  .replace('fineBeds * 0.055', 'fineBeds * 0.012')
  .replace('0.34 * smoothstep(0.55, 0.85, streak)', '0.2 * smoothstep(0.55, 0.85, streak)')
  .replace('0.62 * crack', '0.24 * crack')
  .replace('vec3(0.7, 0.56, 0.38) * (0.88 + 0.24 * weNoise(p * 9.0)), dust * 0.72', 'mix(vec3(0.1, 0.2, 0.045), vec3(0.24, 0.36, 0.09), weNoise(p * 2.2)) * (0.8 + 0.4 * weNoise(p * 9.0)), smoothstep(0.4, 0.75, dust + (weFbm(p * 0.35 + 5.0) - 0.5) * 0.9) * smoothstep(2.0, 5.0, p.y) * 0.92')
  .replace('mix(vec3(0.52, 0.54, 0.4), vec3(0.72, 0.5, 0.16), step(0.6, weNoise(p * 0.7)))', 'mix(vec3(0.42, 0.47, 0.36), vec3(0.6, 0.56, 0.42), step(0.6, weNoise(p * 0.7)))')
  // Slabs as big as a door, smaller chips on them, and grain: each keeps its edge until it is thinner than a pixel.
  .replace('vec3 c = diffuseColor.rgb;', `vec3 c = diffuseColor.rgb;
    float slabs_ = exp(-far_ * 0.0035), chips_ = exp(-far_ * 0.016);
    vec4 big = weHewn(p * vec3(0.42, 0.13, 0.42), 0.05 + far_ * 0.0007, true);
    vec4 small = chips_ > 0.05 ? weHewn(p * vec3(1.7, 0.6, 1.7) + 40.0, 0.07 + far_ * 0.002, false) : vec4(0.0);
    weLean = big.xyz * 0.72 * slabs_ + small.xyz * 0.55 * chips_;
    c *= 1.0 + (big.x + big.y) * 0.22 * slabs_ + (small.x + small.z) * 0.2 * chips_;
    float lip = weNoise(p * 0.7 + 3.0);
    // Only here and there is an edge open or worn pale: drawn all round, they make a net.
    c *= 1.0 + big.w * slabs_ * (0.16 * smoothstep(0.52, 0.7, lip) - 0.4 * smoothstep(0.4, 0.24, lip)) + small.w * chips_ * 0.1 * smoothstep(0.5, 0.7, lip);
    c *= 0.84 + 0.32 * mix(0.5, weFbm(p * vec3(3.2, 1.6, 3.2)), chips_);`)
  .replace('grit * 0.004 + weNoise(p * 9.0) * 0.014', 'grit * 0.006 + weNoise(p * 9.0) * 0.03 + weNoise(p * 3.1) * 0.05');

export function weathered(kind: 'rock' | 'ring' | 'basalt' | 'coast'): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'ring' ? 0.6 : 0.95, metalness: 0, dithering: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWe;\nvarying vec3 vWeN;\nvarying float vWeA;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    mat4 weM = modelMatrix;
    #ifdef USE_INSTANCING
      weM = modelMatrix * instanceMatrix;
    #endif
    vWe = (weM * vec4(transformed, 1.0)).xyz;
    vWeN = mat3(weM) * objectNormal;
    vWeA = 0.0;
    #ifdef USE_COLOR_ALPHA
      vWeA = color.a;
    #endif
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MOOD_GLSL}\n${SWASH_GLSL}\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n  float weHeight = 0.0; weLean = vec3(0.0);${{ rock: ROCK, ring: RING, basalt: BASALT, coast: COAST }[kind].replace('WE_SEA', SEA_BELT)}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.32, max(weWet, weMetal * 0.8));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = max(metalnessFactor, weMetal * 0.9);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + (viewMatrix * vec4(weLean, 0.0)).xyz);\n  normal = weBump(normal, -vViewPosition, weHeight);');
  };
  material.customProgramCacheKey = () => `aurelith-weathered-4-${kind}`;
  return material;
}

/** Sea grass and coral: lit, swaying with the swell; `sway` metres at one metre of height. */
export function seaLife(sway: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MOOD_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    vec3 slAt = vec3(0.0);
    #ifdef USE_INSTANCING
      slAt = instanceMatrix[3].xyz;
    #endif
    float slH = max(transformed.y, 0.0);
    float slT = M_TIME * 0.74 + slAt.x * 0.21 + slAt.z * 0.3;
    transformed.xz += vec2(sin(slT + position.x * 2.0) + 0.4 * sin(slT * 2.3 + position.z * 4.0), 0.6 * cos(slT * 0.8 + position.x * 3.0)) * slH * slH * ${sway.toFixed(3)};
  }`);
  };
  material.customProgramCacheKey = () => `aurelith-sea-life-${sway}`;
  return material;
}
