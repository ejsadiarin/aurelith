import { TOWN } from '../town';
import { SCAR_GLSL, scarUniforms } from './Scars';
import * as THREE from 'three';
import { COURT, COURT_COLOR, COURT_GLOW, COURT_PARS } from '../court';
import { PAL } from '../palette';
import { MOOD, mood } from '../anime/moods';
import { MOOD_GLSL } from '../anime/light';
import { RAIN_REACH_GLSL, RAIN_RINGS_GLSL, rainUniforms } from '../anime/rainRings';
import { SWASH_GLSL } from '../anime/swash';
import { GROUND_PAINT_GLSL, groundPaint, plainPaint } from '../anime/ground';
import { LAYER_COUNT, createProceduralLayers, type WorldField } from './TerrainTextures';
import { GROUND_COLOR, GROUND_PARS, GROUND_ROUGHNESS, groundUniforms } from './GroundStates';

/**
 * Painterly splat material for Terrain v2 (#18).
 *
 * The meadow palette that used to be baked per face on the CPU now runs per
 * pixel: macro noise picks grass tones; a world-space mask adds the trodden
 * paths, lake beds and shores; slope, height and the valley ring add cliff
 * rock (triplanar); a dynamic damage field adds fresh earth, ash and the ember
 * rim of craters and cuts; a layout paint field adds authored floors (the
 * Training Grounds flagstones). Each layer's texture only modulates
 * luminance (plus a little chroma) around its palette colour, so photo
 * textures read as painted. A light posterise, saturation lift and warm
 * highlight finish keep the golden-hour look; `facets` blends toward
 * flat-shaded normals for the low-poly charm.
 */

export interface TerrainFields {
  mask: WorldField;
  damage: WorldField;
  paint: WorldField;
}

export interface TerrainMaterialOptions {
  /** Half extent of the valley's rock ring (0 = no ring, e.g. the arena). */
  ringHalf: number;
  /** Height where bare rock starts to take over. */
  rockHeight: number;
  grid?: { x: number; z: number; half: number; y: number };
  /** The mask is a window round the eye (centre x, z, fade from, to); `paint` then holds the coarse mask of all of it. */
  window?: THREE.Vector4;
}

/** Metres per texture repeat per layer. */
const LAYER_SCALE = [3.2, 3.6, 2.4, 6.5, 3.0, 2.6];

function lin(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

const PALETTE = {
  uGrassLight: PAL.grassLight,
  uGrassGold: PAL.grassGold,
  uGrassMid: PAL.grassMid,
  uGrassDeep: PAL.grassDeep,
  uGrassTeal: PAL.grassTeal,
  uPathEdge: PAL.pathEdge,
  uBed: PAL.pondBed,
  uBedSand: PAL.pondSand,
  uCliff: PAL.cliff,
  uCliffLight: PAL.cliffLight,
  uCliffWarm: 0xb7a28b,
  uStoneShadow: PAL.stoneShadow,
  uMoss: PAL.moss,
  uMossDeep: PAL.mossDeep,
  uSoil: PAL.soil,
  uHaze: PAL.mountainHaze,
  uPathGold: 0xc89f5f,
  uPathLight: 0xe3c080,
  uAsh: 0x332c25,
  uBurnt: 0x5b442e,
  uEmber: 0xa86b36,
  uFresh: 0x8a6a48,
} as const;

const NOISE_GLSL = /* glsl */ `
float tHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float tNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = tHash(i);
  float b = tHash(i + vec2(1.0, 0.0));
  float c = tHash(i + vec2(0.0, 1.0));
  float d = tHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/** Even over whole numbers, where tHash shows its weave. */
float tGrain(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tFbm2(vec2 p) { return (tNoise(p) * 0.6667 + tNoise(p * 2.03 + 7.1) * 0.3333); }
/** Laid stone: distance to the nearest joint, a number for the stone, and the way to that joint. */
vec4 tSlabs(vec2 p) {
  vec2 n = floor(p), f = fract(p), mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + 0.18 + 0.64 * vec2(tHash(n + g), tHash(n + g + 37.0)) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  vec2 way = vec2(0.0);
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 r = g + 0.18 + 0.64 * vec2(tHash(n + g), tHash(n + g + 37.0)) - f;
    if (dot(mr - r, mr - r) > 1e-5) {
      vec2 w = normalize(r - mr);
      float d = dot(0.5 * (mr + r), w);
      if (d < md) { md = d; way = w; }
    }
  }
  return vec4(md, tHash(n + mg + 11.0), way);
}
float tFbm3(vec2 p) { return (tNoise(p) * 0.5714 + tNoise(p * 2.03 + 7.1) * 0.2857 + tNoise(p * 4.11 - 3.7) * 0.1429); }
`;

export class TerrainMaterial {
  readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private layerAlbedo: THREE.DataArrayTexture | THREE.Texture;
  private layerNormal: THREE.DataArrayTexture | THREE.Texture;
  private readonly procedural: { albedo: THREE.DataArrayTexture; normal: THREE.DataArrayTexture };
  /** Shared (loaded once for every terrain) layers are not ours to dispose. */
  private layersOwned = false;

  constructor(fields: TerrainFields, options: TerrainMaterialOptions) {
    this.procedural = createProceduralLayers();
    this.layerAlbedo = this.procedural.albedo;
    this.layerNormal = this.procedural.normal;
    const grid = options.grid;
    this.uniforms = {
      uCloudTime: { value: 0 },
      uGrid: { value: grid ? new THREE.Vector4(grid.x, grid.z, grid.half, grid.y) : new THREE.Vector4() },
      uLayers: { value: this.layerAlbedo },
      uLayerNormals: { value: this.layerNormal },
      uLayerScale: { value: LAYER_SCALE.slice() },
      uLayerMean: { value: new Array<number>(LAYER_COUNT).fill(0.5) },
      uChroma: { value: 0 },
      uDetail: { value: 0.72 },
      uNormalStrength: { value: 0.8 },
      uFacet: { value: 0.0 },
      uMask: { value: fields.mask.texture },
      uMaskT: { value: fields.mask.transform },
      uDamage: { value: fields.damage.texture },
      uDamageT: { value: fields.damage.transform },
      uWindow: { value: options.window ?? new THREE.Vector4(0, 0, 0, 0) },
      uPaint: { value: fields.paint.texture },
      uPaintT: { value: fields.paint.transform },
      uRing: { value: new THREE.Vector3(options.ringHalf || 1, options.ringHalf > 0 ? 1 : 0, options.rockHeight) },
      uSunDir: { value: mood.sunDir },
      uCourt: { value: new THREE.Vector4(COURT.x, COURT.z, options.ringHalf > 0 ? COURT.floor : 0, 0.35) },
    };
    for (const [name, hex] of Object.entries(PALETTE)) this.uniforms[name] = { value: lin(hex) };
    const paint = options.ringHalf > 0 ? groundPaint() : plainPaint('halo-fields');
    this.uniforms.uTurf = { value: paint.turf };
    this.uniforms.uBare = { value: paint.bare };
    this.uniforms.uRockC = { value: paint.rock };
    this.uniforms.uTurfT = { value: paint.transform };

    const material = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, dithering: true });
    material.defines = { ...material.defines, ANIME_POOL: 'tPool', ANIME_REACH: 'tReach' };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uMood: { value: MOOD } }, rainUniforms, this.uniforms, groundUniforms, scarUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vTWorld;\nvarying vec3 vTNormal;\n${SCAR_GLSL}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
  vTWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vTNormal = normalize(mat3(modelMatrix) * objectNormal);
  float tDown = scarAt(vTWorld.xz).x;
  transformed.y -= tDown;
  vTWorld.y -= tDown;`,
        );
      const palette = Object.keys(PALETTE)
        .map((name) => `uniform vec3 ${name};`)
        .join('\n');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
precision highp sampler2DArray;
varying vec3 vTWorld;
varying vec3 vTNormal;
uniform float uCloudTime;
uniform vec4 uGrid;
uniform sampler2DArray uLayers;
uniform sampler2DArray uLayerNormals;
uniform float uLayerScale[${LAYER_COUNT}];
uniform float uLayerMean[${LAYER_COUNT}];
uniform float uChroma;
uniform float uDetail;
uniform float uNormalStrength;
uniform float uFacet;
uniform sampler2D uMask;
uniform vec4 uMaskT;
uniform sampler2D uDamage;
uniform vec4 uDamageT;
uniform vec4 uWindow;
uniform sampler2D uPaint;
uniform vec4 uPaintT;
uniform vec3 uRing;
uniform vec3 uSunDir;
${palette}
${NOISE_GLSL}
${GROUND_PAINT_GLSL}
${MOOD_GLSL}
${SWASH_GLSL}
float tWet;
float tFilm;
float tPool;
float tReach;
${RAIN_RINGS_GLSL}
${RAIN_REACH_GLSL}
uniform sampler2D uBare;
uniform sampler2D uRockC;
float tSoft;
${GROUND_PARS}
${COURT_PARS}
${SCAR_GLSL}
float tDetailFade;
vec3 tPerturb;
/** Lastlight's great circle (#233): courses of slabs, the broken Halo inlaid in brass. rgb and how much. */
vec4 tCircle(vec2 p, float dist, float fine, out vec3 bend) {
  float r = length(p);
  bend = vec3(0.0);
  if (r > ${(TOWN.plaza + 1).toFixed(1)}) return vec4(0.0);
  float a = atan(p.x, -p.y);
  float course = floor(r / 1.42);
  float n = max(6.0, floor(6.2832 * (course + 0.5)));
  float turn = tHash(vec2(course, 3.0));
  float at = fract(a / 6.2832 + turn) * n;
  float stone = floor(at);
  float inR = fract(r / 1.42) * 1.42;
  float inA = fract(at) / n * 6.2832 * r;
  float wide = 6.2832 * r / n;
  float edgeR = min(inR, 1.42 - inR), edgeA = min(inA, wide - inA);
  float edge = min(edgeR, edgeA);
  float id = tHash(vec2(course, stone) + 5.0);
  float joint = smoothstep(0.018, 0.05, edge + (fine - 0.5) * 0.02);
  vec3 c = mix(vec3(0.36, 0.35, 0.37), vec3(0.64, 0.56, 0.45), 0.2 + 0.7 * id) * (0.86 + 0.28 * fine);
  c *= 0.93 + 0.14 * smoothstep(0.14, 0.05, edge);
  // Rays of darker stone between the two bands.
  float ray = fract(a / 6.2832 * 16.0 + 0.5) - 0.5;
  float gone = step(0.42, a) * step(a, 1.36);
  float rayW = abs(ray) / 16.0 * 6.2832 * r;
  float ta = smoothstep(6.6, 11.2, r);
  c = mix(c, vec3(0.2, 0.22, 0.29) * (0.85 + 0.3 * fine), smoothstep(0.05, 0.0, rayW - mix(0.62, 0.08, ta)) * step(6.6, r) * step(r, 11.2) * (1.0 - gone) * 0.85);
  // Brass, worn bright; the piece that is missing from the sky is missing here.
  float brass = max(smoothstep(0.17, 0.13, abs(r - 6.3)), smoothstep(0.12, 0.08, abs(r - 11.5))) * (1.0 - gone);
  c = mix(c, vec3(0.72, 0.47, 0.17) * (0.75 + 0.5 * fine), brass * 0.92);
  c = mix(vec3(0.13, 0.13, 0.09), c, max(joint, brass));
  vec2 out_ = p / max(r, 0.01);
  vec2 side = vec2(-out_.y, out_.x);
  float soft = smoothstep(0.12, 0.03, edge) * joint * exp(-dist * 0.04);
  vec2 b = edgeR < edgeA ? out_ * (inR < 0.71 ? -1.0 : 1.0) : side * (inA < wide * 0.5 ? -1.0 : 1.0);
  bend = vec3(b.x, 0.0, b.y) * soft * 0.9;
  return vec4(c, smoothstep(${TOWN.plaza.toFixed(1)}, ${(TOWN.plaza - 0.35).toFixed(2)}, r + (fine - 0.5) * 0.7));
}
vec3 tLayer(vec3 base, int layer, vec2 xz, float weight) {
  if (weight < 0.004) return base;
  vec4 s = texture(uLayers, vec3(xz / uLayerScale[layer], float(layer)));
  float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  float d = mix(1.0, clamp(l / uLayerMean[layer], 0.35, 1.8), uDetail * tDetailFade * tSoft);
  vec3 tint = mix(vec3(1.0), s.rgb / max(l, 0.04), uChroma * tDetailFade);
  vec3 n = texture(uLayerNormals, vec3(xz / uLayerScale[layer], float(layer))).xyz * 2.0 - 1.0;
  tPerturb += vec3(n.x, 0.0, n.y) * weight * tSoft;
  return base * d * tint;
}
vec3 tRock(vec3 base, vec3 w, vec3 nrm) {
  vec3 b = abs(nrm);
  b = pow(b, vec3(4.0));
  b /= (b.x + b.y + b.z);
  float sc = uLayerScale[3];
  float lx = dot(texture(uLayers, vec3(w.zy / sc, 3.0)).rgb, vec3(0.299, 0.587, 0.114));
  float ly = dot(texture(uLayers, vec3(w.xz / sc, 3.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lz = dot(texture(uLayers, vec3(w.xy / sc, 3.0)).rgb, vec3(0.299, 0.587, 0.114));
  float l = lx * b.x + ly * b.y + lz * b.z;
  return base * mix(1.0, clamp(l / uLayerMean[3], 0.35, 1.8), uDetail * tDetailFade * 1.2);
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  vec3 tW = vTWorld;
  vec2 xz = tW.xz;
  vec3 tN = normalize(vTNormal);
  vec3 tFlat = normalize(cross(dFdx(tW), dFdy(tW)));
  if (tFlat.y < 0.0) tFlat = -tFlat;
  vec3 gN = normalize(mix(tN, tFlat, uFacet));
  // An open wound: its walls catch the light, whatever the mesh can show.
  vec4 tScar = scarAt(xz);
  if (tScar.g > 0.003 || abs(tScar.x) > 0.003) {
    float se = 0.22;
    vec2 sg = vec2(scarAt(xz + vec2(se, 0.0)).x - scarAt(xz - vec2(se, 0.0)).x, scarAt(xz + vec2(0.0, se)).x - scarAt(xz - vec2(0.0, se)).x) / (2.0 * se);
    gN = normalize(gN + vec3(sg.x, 0.0, sg.y) * 0.9);
  }
  float ny = tScar.g > 0.003 ? max(gN.y, 0.93) : gN.y;
  float sunDot = dot(gN, uSunDir);
  float tDist = length(cameraPosition - tW);
  tDetailFade = 1.0 - smoothstep(60.0, 220.0, tDist);
  tPerturb = vec3(0.0);

  float patchN = tFbm3(xz * 0.033 + vec2(2.1, -8.4));
  float hollow = tFbm3(xz * 0.047 + vec2(-5.4, 3.2));
  float fineN = tFbm2(xz * 0.15 + vec2(1.7, -4.6));
  float grain = tNoise(xz * 0.47);
  float clover = tFbm2(xz * 0.086 + vec2(-3.1, 6.2));

  // Turf: the land's own colour in broad warm and cool drifts; the photo only roughens it.
  vec4 turf = turfAt(xz);
  float snow = turf.a;
  tSoft = 0.34;
  vec3 col = tLayer(turf.rgb, 0, xz, 1.0 - snow);
  vec2 landAt = landUv(xz);
  vec4 bare4 = texture(uBare, landAt);
  vec3 bareC = bare4.rgb;
  vec3 rockC = texture(uRockC, landAt).rgb;
  // Snow: soft drifts, blue in the hollows.
  col = mix(col, turf.rgb * (0.97 + 0.05 * patchN) * mix(vec3(0.86, 0.92, 1.0), vec3(1.0), smoothstep(0.25, 0.6, hollow)), snow);

  // #233: past the last blades the meadow keeps their look: tufts, seed-gold drifts, gusts running over it.
  float meadow = smoothstep(46.0, 82.0, tDist) * smoothstep(0.3, 0.8, bare4.a) * (1.0 - snow) * smoothstep(0.62, 0.78, ny) * uRing.y;
  if (meadow > 0.01) {
    float fine_ = exp(-tDist * 0.0065);
    float tufts = gNoise(xz * 1.25) * 0.55 * fine_ * fine_ + gNoise(xz * vec2(0.42, 0.5)) * 0.5 * fine_ + gNoise(xz * 0.13 + 19.0) * 0.45;
    // #240: single tufts with a dark foot and a pale crown, crisp until they are smaller than a pixel. Drawn long they smear.
    vec2 tp = xz * vec2(2.3, 2.7) + 0.6 * vec2(gNoise(xz * 0.8), gNoise(xz * 0.8 + 9.0));
    float grain_ = gNoise(tp) * 0.6 + gNoise(tp * 2.3 + 7.0) * 0.4;
    float soft_ = 0.05 + tDist * 0.0011;
    float dabs = smoothstep(0.08 - soft_, 0.2 + soft_, grain_) - 0.9 * smoothstep(0.1 - soft_, 0.24 + soft_, -grain_);
    // Light and dark by the metre and by the field: hollows blue-green, crowns of the ground in the sun.
    float field_ = gNoise(xz * 0.21 + 3.0) * 0.5 + gNoise(xz * 0.052 + 31.0) * 0.6;
    tufts = tufts * 0.6 + dabs * 0.62 * fine_ + field_ * 0.8;
    vec3 blades_ = col * (1.04 + 0.42 * tufts) * mix(vec3(0.86, 0.96, 0.98), vec3(1.16, 1.07, 0.76), smoothstep(-0.35, 0.5, tufts));
    vec2 inGreen = (xz - vec2(-20.0, 455.0)) / vec2(215.0, 185.0);
    float seedy = smoothstep(1.0, 0.86, length(inGreen)) * smoothstep(0.08, 0.42, gNoise(xz * vec2(0.017, 0.028) + 5.0) + 0.3 * gNoise(xz * 0.09 + 2.0));
    blades_ = mix(blades_, vec3(0.52, 0.37, 0.12) * (1.0 + 0.4 * tufts), seedy * 0.62);
    blades_ *= 1.0 + 0.16 * smoothstep(0.35, 0.8, gNoise(vec2(xz.x * 0.05 - uCloudTime * 0.42, xz.y * 0.13 - uCloudTime * 0.12)));
    vec2 fi = floor(xz * 1.5);
    float fleck = step(0.93, tGrain(fi)) * smoothstep(0.1, 0.5, gNoise(xz * 0.07 + 40.0) + 0.3) * smoothstep(0.42, 0.2, length(fract(xz * 1.5) - 0.5)) * exp(-tDist * 0.009);
    blades_ = mix(blades_, mix(vec3(0.82, 0.82, 0.76), vec3(0.8, 0.6, 0.16), step(0.6, tGrain(fi + 9.0))), fleck * 0.8);
    float bloom_ = driftAt(xz);
    vec2 bi = floor(xz * 1.1);
    blades_ = mix(blades_, vec3(0.42, 0.28, 0.82) * (0.8 + 0.4 * tGrain(bi + 3.0)), bloom_ * step(0.62, tGrain(bi + 21.0)) * smoothstep(0.34, 0.16, length(fract(xz * 1.1) - 0.5 - 0.34 * (vec2(tGrain(bi + 5.0), tGrain(bi + 11.0)) - 0.5))) * 0.85);
    col = mix(col, blades_, meadow);
  }

  // #240: under the blades it is dim: a pale floor between them looks like carpet.
  float under_ = (1.0 - smoothstep(30.0, 70.0, tDist)) * smoothstep(0.3, 0.8, bare4.a) * (1.0 - snow) * uRing.y * smoothstep(0.62, 0.8, ny);
  col *= mix(vec3(1.0), vec3(0.46, 0.52, 0.86), under_);

  // #280: between Caldrath's stones the turf is a floor one looks at from close by: tufts with a dark foot and a pale crown,
  // moss, clover in patches, trodden earth, fallen petals; nowhere one flat green.
  float town_ = (1.0 - smoothstep(434.0, 446.0, length(xz - vec2(-1900.0, 470.0)))) * (1.0 - smoothstep(38.0, 78.0, tDist)) * (1.0 - snow);
  if (town_ > 0.01) {
    vec2 cp = xz - vec2(-1900.0, 470.0);
    float nigh_ = 1.0 - smoothstep(9.0, 26.0, tDist);
    float tuft_ = tNoise(cp * 5.3 + 3.0) * 0.55 + tNoise(cp * vec2(13.0, 15.0)) * 0.3 * nigh_ + tNoise(cp * 31.0) * 0.22 * nigh_;
    float mottle_ = tFbm2(cp * 0.31 + 12.0);
    vec3 lawn_ = turf.rgb * mix(vec3(0.5, 0.56, 0.62), vec3(1.2, 1.12, 0.66), smoothstep(0.22, 0.78, tuft_)) * (0.8 + 0.42 * mottle_);
    lawn_ = mix(lawn_, turf.rgb * vec3(0.62, 0.86, 0.7), smoothstep(0.56, 0.7, tFbm2(cp * 0.9 + 40.0)) * 0.7);
    float worn_ = smoothstep(0.6, 0.76, tFbm2(cp * 0.42 + 71.0) + 0.16 * (tuft_ - 0.5));
    lawn_ = mix(lawn_, mix(vec3(0.24, 0.17, 0.1), vec3(0.42, 0.32, 0.19), tuft_), worn_ * 0.75);
    vec2 li = floor(cp * 3.1);
    float leaf_ = step(0.955, tHash(li + 5.0)) * smoothstep(0.24, 0.17, length((fract(cp * 3.1) - 0.5 - 0.3 * (vec2(tHash(li + 2.0), tHash(li + 7.0)) - 0.5)) * vec2(1.0, 1.7))) * (1.0 - smoothstep(12.0, 30.0, tDist));
    lawn_ = mix(lawn_, mix(vec3(0.8, 0.5, 0.52), vec3(0.6, 0.46, 0.14), step(0.5, tHash(li + 11.0))), leaf_ * 0.85);
    vec2 td = vec2(tNoise((cp + vec2(0.05, 0.0)) * 5.3 + 3.0), tNoise((cp + vec2(0.0, 0.05)) * 5.3 + 3.0)) - tNoise(cp * 5.3 + 3.0);
    tPerturb += -vec3(td.x, 0.0, td.y) * 3.2 * nigh_ * town_;
    col = mix(col, lawn_, town_);
  }

  // Paths, beds and shores from the authored mask.
  vec4 tMask = texture(uMask, (xz - uMaskT.xy) * uMaskT.zw);
  vec4 tPaint = texture(uPaint, (xz - uPaintT.xy) * uPaintT.zw);
  if (uWindow.w > 0.0) {
    tMask = mix(tMask, tPaint, smoothstep(uWindow.z, uWindow.w, distance(xz, uWindow.xy)));
    tPaint = vec4(0.0);
  }
  float broken = 0.64 + 0.36 * smoothstep(0.34, 0.78, tNoise(xz * 0.72 + vec2(2.4, -1.1)));
  // A ragged rim, not a soft one (#232).
  float ragged = tNoise(xz * 1.9 + 5.0) * 0.6 + tNoise(xz * 5.3) * 0.4;
  float pathW = smoothstep(0.27, 0.52, tMask.r + (ragged - 0.5) * 0.66) * (0.8 + 0.2 * broken);
  // #240: beside the road short trodden turf, yellow in the sun, no dark floor.
  float verge_ = smoothstep(0.02, 0.16, tMask.r) * (1.0 - pathW) * under_;
  col = mix(col, turf.rgb * vec3(1.42, 1.26, 0.74) * (0.84 + 0.32 * fineN), verge_ * 0.95);
  if (pathW > 0.004) {
    tSoft = 0.6;
    vec3 pc = bareC * (0.88 + 0.24 * fineN);
    // #239: trodden dirt: damp dark patches, pale dust between them, and small stones pressed into it.
    float damp_ = smoothstep(0.42, 0.68, tFbm3(xz * 0.34 + 13.0) + (fineN - 0.5) * 0.3);
    pc *= mix(vec3(1.05, 1.04, 1.02), vec3(0.72, 0.66, 0.62), damp_ * 0.75);
    // #240: trodden pale in the middle, darker and crumbling toward the rim; long scuffs, and grass creeping in from both sides.
    float mid_ = smoothstep(0.5, 0.95, tMask.r);
    pc *= mix(vec3(0.92, 0.89, 0.84), vec3(1.06, 1.05, 1.04), mid_);
    float scuff = tFbm3(xz * vec2(0.9, 0.9) + vec2(tNoise(xz * 0.3), tNoise(xz * 0.3 + 9.0)) * 3.0);
    pc *= 0.86 + 0.3 * smoothstep(0.3, 0.72, scuff);
    pc = mix(pc, pc * vec3(0.7, 0.64, 0.6), smoothstep(0.6, 0.78, tNoise(xz * 2.6 + 31.0)) * 0.55);
    float creep = smoothstep(0.5, 0.66, tNoise(xz * 1.15 + 17.0) * 0.6 + tNoise(xz * 3.7) * 0.4 + (0.74 - tMask.r) * 0.95) * uRing.y * (1.0 - 0.9 * mid_);
    pc = mix(pc, turf.rgb * vec3(1.42, 1.24, 0.72) * (0.8 + 0.4 * fineN), creep * 0.85);
    // Darkened earth turns orange if it keeps all its colour.
    pc = mix(vec3(dot(pc, vec3(0.36, 0.44, 0.2))), pc, 0.42 + 0.14 * mid_);
    float nearby = exp(-tDist * 0.02);
    if (nearby > 0.08 && uRing.y > 0.5) {
      vec4 peb = tSlabs(xz * 9.5);
      float stone_ = smoothstep(0.84, 0.9, peb.y + 0.3 * (tNoise(xz * 0.8) - 0.5)) * smoothstep(0.12, 0.24, peb.x) * nearby;
      float under = smoothstep(0.84, 0.9, peb.y + 0.3 * (tNoise(xz * 0.8) - 0.5)) * smoothstep(0.02, 0.1, peb.x) * (1.0 - stone_) * nearby;
      pc *= 1.0 - 0.1 * under;
      pc = mix(pc, mix(pc * 1.12, vec3(0.5, 0.47, 0.43), 0.4) * (0.82 + 0.3 * fract(peb.y * 37.0)), stone_ * 0.7);
      tPerturb += vec3(peb.z, 0.0, peb.w) * smoothstep(0.3, 0.12, peb.x) * stone_ * 0.7 * pathW;
    }
    col = mix(col, tLayer(pc, 2, xz, pathW), pathW);
    // The old road of the valley: worn slabs, sunk and grown over in places.
    float laid = uRing.y * max(smoothstep(135.0, 105.0, length(xz)), smoothstep(100.0, 74.0, distance(xz, vec2(${TOWN.x.toFixed(1)}, ${TOWN.z.toFixed(1)})))) * smoothstep(0.62, 0.8, tMask.r + (ragged - 0.5) * 0.3) * smoothstep(0.24, 0.34, tNoise(xz * 0.21 + 3.0) + 0.25 * tMask.r) * smoothstep(0.8, 0.9, ny);
    if (laid > 0.01) {
      vec4 slab = tSlabs(xz * vec2(0.98, 1.12));
      float joint = smoothstep(0.03, 0.075, slab.x + (ragged - 0.5) * 0.035);
      vec3 stoneC = mix(vec3(0.33, 0.33, 0.36), vec3(0.66, 0.58, 0.47), 0.25 + 0.6 * slab.y) * (0.84 + 0.3 * fineN);
      stoneC = tLayer(stoneC, 3, xz * 1.7 + slab.y * 9.0, laid * joint);
      stoneC *= 0.93 + 0.16 * smoothstep(0.17, 0.08, slab.x);
      stoneC = mix(stoneC, turf.rgb * 0.75, smoothstep(0.62, 0.8, tFbm3(xz * 0.8 + 21.0)) * 0.55);
      vec3 seamC = mix(bareC * 0.34, turf.rgb * 0.42, smoothstep(0.35, 0.65, fineN));
      col = mix(col, mix(seamC, stoneC, joint), laid);
      tPerturb += vec3(slab.z, 0.0, slab.w) * smoothstep(0.15, 0.04, slab.x) * joint * laid * 1.1 * exp(-tDist * 0.03);
    }
  }
  if (uRing.y > 0.5) {
    vec3 bend;
    vec4 circle = tCircle(xz - vec2(${TOWN.x.toFixed(1)}, ${TOWN.z.toFixed(1)}), tDist, fineN * 0.6 + ragged * 0.4, bend);
    if (circle.a > 0.004) {
      col = mix(col, tLayer(circle.rgb, 3, xz * 1.4, circle.a), circle.a);
      tPerturb += bend * circle.a;
    }
  }
  if (tMask.g > 0.004) {
    vec3 bc = bareC * (0.6 + 0.35 * fineN);
    col = mix(col, tLayer(bc, 4, xz, tMask.g), tMask.g);
  }
  if (tMask.b > 0.004) {
    vec3 sc = mix(bareC, vec3(dot(bareC, vec3(0.34))) * 1.12, 0.25) * (0.9 + fineN * 0.2);
    col = mix(col, tLayer(sc, 4, xz, tMask.b * 0.73), tMask.b * 0.73);
  }

  // Sand (#153): where no blade grows and it isn't snow. Wind ripples, grain, damp hollows, and the sea's wet line.
  tWet = 0.0;
  tFilm = 0.0;
  tPool = 0.0;
  tReach = 1.0;
  float sandW = smoothstep(0.3, 0.04, bare4.a) * smoothstep(0.75, 0.5, snow) * smoothstep(16.0, 9.0, tW.y);
  if (sandW > 0.01) {
    float near_ = exp(-tDist * 0.03);
    float drift = tFbm3(xz * 0.055 + 3.0);
    // Near a whole-number corner, so the fine grain keeps its precision far from the origin.
    vec2 fz = mod(xz, 97.0);
    vec2 wind = xz + vec2(tNoise(xz * 0.24), tNoise(xz * 0.24 + 40.0)) * 3.4 + vec2(tNoise(xz * 0.9 + 7.0), tNoise(xz * 0.9 + 21.0)) * 0.62;
    // Ripples across the wind, fading in patches; under water they run with the waves.
    float rp = (wind.y * 0.94 + wind.x * 0.34) * 10.5;
    float patch_ = smoothstep(0.42, 0.7, tFbm2(xz * 0.13 + 11.0)) * (1.0 - smoothstep(0.3, 0.8, tNoise(xz * 0.55 + 3.0)) * 0.6);
    float ripple = sin(rp) * 0.5 + 0.5;
    float slopeR = cos(rp) * patch_ * exp(-tDist * 0.055);
    // Old footfalls and wind scour: soft dimples.
    float dimple = tNoise(xz * 1.35 + 4.0) * 0.6 + tNoise(xz * 3.1) * 0.4;
    vec3 sand = mix(vec3(0.55, 0.405, 0.255), vec3(0.76, 0.615, 0.43), smoothstep(0.25, 0.75, drift + (dimple - 0.5) * 0.25));
    sand *= 0.9 + 0.13 * mix(0.5, ripple, patch_ * exp(-tDist * 0.05)) + 0.12 * (dimple - 0.5);
    // Grain: dark and bright specks, close to the eye.
    vec2 gi = floor(fz * 95.0);
    float speck = tGrain(gi);
    sand *= 1.0 + near_ * near_ * ((speck - 0.5) * 0.2 + step(0.988, speck) * 0.42 - step(speck, 0.02) * 0.3);
    // Shell litter in drifts along the tide marks.
    float tide = smoothstep(0.12, 0.0, abs(tW.y - 0.52 - 0.12 * tNoise(xz * 0.2))) + 0.35 * smoothstep(0.62, 0.8, drift);
    vec2 si = floor(fz * 6.5);
    vec2 sf = fract(fz * 6.5) - 0.5 - (vec2(tHash(si + 3.0), tHash(si + 8.0)) - 0.5) * 0.6;
    float bit = step(0.86, tHash(si + 1.7)) * smoothstep(0.17, 0.12, length(sf * vec2(1.0, 1.0 + tHash(si) * 1.4)));
    sand = mix(sand, mix(vec3(0.93, 0.87, 0.78), vec3(0.8, 0.55, 0.45), tHash(si + 5.0)), bit * tide * exp(-tDist * 0.04));
    // Wet to where the last wave came, a film of water where it has just left.
    vec3 sw = swashAt(xz.x);
    float over = sw.y + 0.05 * (dimple - 0.5) - tW.y;
    tWet = smoothstep(-0.05, 0.03, over) * sandW;
    tFilm = smoothstep(0.0, 0.06, over) * sw.z * smoothstep(-0.3, -0.02, tW.y) * sandW;
    float damp_ = smoothstep(0.95, 0.35, tW.y) * 0.4 * sandW;
    sand *= mix(vec3(1.0), vec3(0.45, 0.41, 0.385), max(tWet, damp_));
    col = mix(col, sand, sandW);
    vec2 dg = vec2(tNoise(xz * 1.35 + vec2(4.12, 4.0)), tNoise(xz * 1.35 + vec2(4.0, 4.12))) - tNoise(xz * 1.35 + 4.0);
    tPerturb += (vec3(0.34, 0.0, 0.94) * slopeR * 0.42 - vec3(dg.x, 0.0, dg.y) * 2.6 * exp(-tDist * 0.05)) * sandW * (1.0 - tFilm * 0.9);
  }

  // Cliff rock: the valley ring, high ground and steep faces.
  float e = max(abs(xz.x), abs(xz.y)) / uRing.x;
  // The rampart ring is rock where it rises; its passes stay meadow.
  float ringW = uRing.y * smoothstep(0.735, 0.88, e) * (1.0 - smoothstep(1.16, 1.42, e)) * smoothstep(3.0, 6.5, tW.y);
  // Gentle ground low on it keeps its meadow.
  ringW *= 1.0 - smoothstep(0.8, 0.92, ny) * (1.0 - smoothstep(12.0, 20.0, tW.y));
  // Beyond the ring rolling hills stay green; only the far wall turns to rock.
  float rockStart = uRing.z + uRing.y * (smoothstep(1.1, 1.5, e) * 10.0 + smoothstep(1.5, 2.6, e) * 45.0);
  float rockW = clamp(max(max(ringW * 0.96, smoothstep(rockStart, rockStart + 9.0, tW.y) * 0.86), smoothstep(0.76, 0.58, ny) * 0.85), 0.0, 1.0);
  // Caldrath's castle hill (HILL_FOOT in kingdom/plan.ts) is kept green, with a little rock showing.
  rockW *= mix(0.12 + 0.5 * smoothstep(0.56, 0.72, patchN), 1.0, smoothstep(106.0, 114.0, length(xz - vec2(-1900.0, 470.0))));
  if (rockW > 0.01) {
    vec3 rc = rockC * mix(0.8, 1.06, smoothstep(0.45, 0.9, ny + sunDot * 0.2));
    rc = mix(rc, rc * vec3(0.72, 0.72, 0.9), smoothstep(0.48, 0.82, hollow) * 0.4);
    float strata = 0.5 + 0.5 * sin(tW.y * 1.15 + tFbm2(xz * 0.12) * 5.0);
    // Layers one can see are no pattern; on a far mountainside they were fine even stripes.
    rc *= 1.0 + 0.16 * (strata - 0.5) * (1.0 - smoothstep(70.0, 240.0, tDist));
    float low = 1.0 - smoothstep(11.0, 14.0, tW.y);
    rc = mix(rc, turf.rgb, smoothstep(0.48, 0.78, patchN + ny * 0.2) * 0.6 * max(low, snow));
    rc = tRock(rc, tW, gN);
    // High ground wears snow where it is flat enough.
    rc = mix(rc, vec3(0.93, 0.96, 1.0), smoothstep(105.0, 165.0, tW.y + patchN * 40.0) * smoothstep(0.45, 0.72, ny) * 0.9);
    col = mix(col, rc, rockW);
  }

  // Authored floors (Training Grounds flagstones, sandstone).
  // Paint sits on real stone: the rock layer breaks up the flat colour.
  if (tPaint.a > 0.004) {
    vec3 stone = tLayer(tPaint.rgb, 3, xz * 1.35, tPaint.a);
    stone = mix(stone, vec3(dot(stone, vec3(0.299, 0.587, 0.114))) * vec3(1.06, 0.98, 0.86), 0.35);
    stone *= 0.84 + 0.3 * tFbm3(xz * 0.21 + 4.0);
    stone = mix(stone, uSoil * 0.8, smoothstep(0.6, 0.86, tFbm3(xz * 0.4 - 7.0)) * 0.3);
    col = mix(col, stone, tPaint.a);
  }

${COURT_COLOR}
  // Damage: exposed earth, ash and the ember rim.
  vec4 tDmg = texture(uDamage, (xz - uDamageT.xy) * uDamageT.zw);
  if (tScar.g > 0.003) {
    float rim = tScar.g * (1.0 - tScar.g) * 4.0;
    tDmg = max(tDmg, vec4(tScar.a * (1.0 - snow * 0.7), tScar.g, rim * exp(-tScar.z * 1.1), 0.0));
  }
  if (tDmg.g > 0.004) {
    vec3 ec = mix(mix(uFresh, uSoil, smoothstep(0.3, 0.8, fineN)), vec3(0.075, 0.06, 0.055), tCourtDead * 0.85);
    col = mix(col, tLayer(ec, 5, xz, tDmg.g), tDmg.g * 0.9);
  }
  col = mix(col, mix(uAsh, uBurnt, 0.32), tDmg.r * 0.72);
  // Life comes back along the closing edge.
  if (tScar.z > 2.2 && tScar.g > 0.003) {
    float seam = tScar.g * (1.0 - tScar.g) * 4.0;
    col = mix(col, turf.rgb * 1.5 + vec3(0.12, 0.14, 0.04), seam * 0.6 * (1.0 - tCourtDead));
  }
  col += uEmber * tDmg.b * vec3(0.18, 0.12, 0.08);

  // Painterly finish: crest warmth, a light posterise, a touch more colour.
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(lum), col, 1.04), 0.0);
${GROUND_COLOR}
  if (M_WET > 0.01 && uRing.y > 0.5) {
    // Under a roof it stays dry, with a ragged edge.
    tReach = rainReach(tW + vec3(tNoise(xz * 1.7) - 0.5, 0.0, tNoise(xz * 1.7 + 31.0) - 0.5) * 0.5);
    // #139: rain stands in the hollows of roads and paving, first in the deepest; drops ring in it.
    float trodden = max(pathW, step(length(xz - vec2(${TOWN.x.toFixed(1)}, ${TOWN.z.toFixed(1)})), ${TOWN.plaza.toFixed(1)})) * smoothstep(0.955, 0.985, ny) * (1.0 - snow);
    if (trodden > 0.01 && tDist < 90.0) {
      float deep_ = tNoise(xz * 0.42 + 61.0) * 0.62 + tNoise(xz * 1.3 + 17.0) * 0.28 + ragged * 0.1;
      tPool = smoothstep(0.86 - 0.34 * M_WET, 0.93 - 0.34 * M_WET, deep_) * trodden * tReach;
      col *= mix(1.0, 0.72, tPool);
      tPerturb *= 1.0 - 0.94 * tPool;
      if (M_RAIN > 0.01 && tPool > 0.02 && tDist < 26.0) {
        vec2 ring_ = rainRings(xz) * M_RAIN * tPool * smoothstep(26.0, 12.0, tDist);
        tPerturb += vec3(ring_.x, 0.0, ring_.y) * 0.5;
      }
    }
  }
  diffuseColor.rgb = col;
  vec3 tSplatN = normalize(mix(gN, vec3(0.0, 1.0, 0.0), tPool * 0.9) + tPerturb * uNormalStrength * tDetailFade);

  {
    float cloudBig = sin(tW.x * 0.045 + uCloudTime * 0.055) * cos(tW.z * 0.039 - uCloudTime * 0.043);
    float cloudFine = sin((tW.x + tW.z) * 0.087 + uCloudTime * 0.072);
    float cloudField = smoothstep(0.2, 0.82, 0.5 + cloudBig * 0.28 + cloudFine * 0.16);
    diffuseColor.rgb *= 1.0 - cloudField * 0.14;
  }
  if (uGrid.z > 0.0) {
    // Training Grounds floor: faint 1 m lines and bold 5 m lines.
    vec2 rel = tW.xz - uGrid.xy;
    float inside = 1.0 - smoothstep(uGrid.z - 0.6, uGrid.z, max(abs(rel.x), abs(rel.y)));
    inside *= 1.0 - smoothstep(uGrid.w + 0.9, uGrid.w + 2.2, tW.y);
    vec2 w1 = max(fwidth(rel), vec2(1e-4));
    vec2 g1 = abs(fract(rel + 0.5) - 0.5) / w1;
    float line1 = 1.0 - min(min(g1.x, g1.y), 1.0);
    vec2 r5 = rel * 0.2;
    vec2 w5 = max(fwidth(r5), vec2(1e-4)) * 1.8;
    vec2 g5 = abs(fract(r5 + 0.5) - 0.5) / w5;
    float line5 = 1.0 - min(min(g5.x, g5.y), 1.0);
    float fade = 1.0 - smoothstep(30.0, 70.0, tDist);
    float gridLine = max(line1 * 0.14 * fade, line5 * 0.38) * inside;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.74), gridLine);
  }`,
        )
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${GROUND_ROUGHNESS}`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  totalEmissiveRadiance += gGlow;
${COURT_GLOW}
  if (tFilm > 0.01) {
    // The sky lies on the wet sand.
    vec3 fd = normalize(vTWorld - cameraPosition);
    float fr = 0.1 + 0.9 * pow(1.0 - max(-fd.y, 0.0), 2.6);
    totalEmissiveRadiance += mix(M_HORIZON, M_SKY, smoothstep(0.0, 0.5, -fd.y)) * fr * tFilm;
  }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  normal = normalize((viewMatrix * vec4(tSplatN, 0.0)).xyz);`,
        );
    };
    material.customProgramCacheKey = () => 'aurelith-terrain-splat-v11';
    this.material = material;
  }

  update(elapsed: number): void {
    this.uniforms.uCloudTime.value = elapsed;
  }

  /** How bright the Hollow Court's grooves burn (#152). */
  set courtLight(value: number) {
    (this.uniforms.uCourt.value as THREE.Vector4).w = value;
  }

  /** 0 = smooth, 1 = fully faceted low-poly shading. */
  set facets(value: number) {
    this.uniforms.uFacet.value = value;
  }

  get facets(): number {
    return this.uniforms.uFacet.value as number;
  }

  /**
   * Swap in loaded layer textures (CC0 photo sets). `means` are each layer's
   * average luminance so detail modulates around 1; `chroma` lets a little of
   * the photo's own colour through.
   */
  setLayers(albedo: THREE.Texture, normal: THREE.Texture, means: number[], chroma = 0.3, owned = false): void {
    this.layersOwned = owned;
    this.layerAlbedo = albedo;
    this.layerNormal = normal;
    this.uniforms.uLayers.value = albedo;
    this.uniforms.uLayerNormals.value = normal;
    this.uniforms.uLayerMean.value = means.slice(0, LAYER_COUNT);
    this.uniforms.uChroma.value = chroma;
  }

  get layersSource(): 'procedural' | 'loaded' {
    return this.layerAlbedo === this.procedural.albedo ? 'procedural' : 'loaded';
  }

  dispose(): void {
    this.procedural.albedo.dispose();
    this.procedural.normal.dispose();
    if (this.layersOwned && this.layerAlbedo !== this.procedural.albedo) this.layerAlbedo.dispose();
    if (this.layersOwned && this.layerNormal !== this.procedural.normal) this.layerNormal.dispose();
    this.material.dispose();
  }
}
