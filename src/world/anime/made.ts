import * as THREE from 'three';
import { HOME } from '../village/home';
import { GUST_GLSL, gustUniforms } from './gust';

/**
 * Two things made objects do in the healing world (#128):
 *
 * - what hangs swings: a geometry's `aHang` (height of its hook, 0–1 give)
 *   turns its vertices about the hook with the wind and the blows near it;
 * - what stands takes marks: soot with embers in it where it was struck,
 *   which cools and fades.
 */
const MARKS = 10;
/** Seconds until a mark is gone. */
export const MARK_LIFE = 14;

const markUniforms = {
  /** xyz · radius. */
  uMark: { value: Array.from({ length: MARKS }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  /** When (s) and how hot (0 a dent of dust, 1 fire). */
  uMarkAt: { value: Array.from({ length: MARKS }, () => new THREE.Vector2(-100, 0)) },
  uMarkNow: gustUniforms.uGustNow,
};
let next = 0;

/** A blow on a standing thing leaves its mark. */
export function mark(x: number, y: number, z: number, radius: number, heat: number): void {
  markUniforms.uMark.value[next].set(x, y, z, radius);
  markUniforms.uMarkAt.value[next].set(gustUniforms.uGustNow.value, heat);
  next = (next + 1) % MARKS;
}

/** Marks younger than their life (tests, debug). */
export function marksShowing(): number {
  return markUniforms.uMarkAt.value.filter((m) => gustUniforms.uGustNow.value - m.x < MARK_LIFE).length;
}

export function clearMarks(): void {
  for (const m of markUniforms.uMarkAt.value) m.x = -100;
}

function patch<T extends THREE.Material>(material: T, key: string, edit: (shader: THREE.WebGLProgramParametersWithUniforms) => void): T {
  const before = material.onBeforeCompile;
  const old = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    edit(shader);
  };
  material.customProgramCacheKey = () => `${old}|${key}`;
  return material;
}

export function withMarks<T extends THREE.Material>(material: T): T {
  return patch(material, 'marks-1', (shader) => {
    Object.assign(shader.uniforms, markUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMarkP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_INSTANCING
    vMarkP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vMarkP = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vMarkP;
uniform vec4 uMark[${MARKS}];
uniform vec2 uMarkAt[${MARKS}];
uniform float uMarkNow;
float mkHash(vec3 p) { p = fract(p * vec3(123.34, 456.21, 327.1)); p += dot(p, p.yzx + 45.32); return fract((p.x + p.y) * p.z); }
float mkNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(mkHash(i), mkHash(i + vec3(1, 0, 0)), f.x), mix(mkHash(i + vec3(0, 1, 0)), mkHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(mkHash(i + vec3(0, 0, 1)), mkHash(i + vec3(1, 0, 1)), f.x), mix(mkHash(i + vec3(0, 1, 1)), mkHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 mkGlow = vec3(0.0);
  for (int i = 0; i < ${MARKS}; i++) {
    float age = uMarkNow - uMarkAt[i].x;
    if (age < 0.0 || age > ${MARK_LIFE.toFixed(1)}) continue;
    float d = distance(vMarkP, uMark[i].xyz) / uMark[i].w;
    if (d > 1.4) continue;
    float n = mkNoise(vMarkP * 4.5) * 0.65 + mkNoise(vMarkP * 11.0) * 0.35;
    float left = 1.0 - smoothstep(${(MARK_LIFE * 0.45).toFixed(1)}, ${MARK_LIFE.toFixed(1)}, age);
    float k = smoothstep(1.0, 0.35, d + (n - 0.5) * 0.9) * left;
    float hot = uMarkAt[i].y;
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.62, 0.58, 0.66), vec3(0.17, 0.13, 0.17), hot), k * 0.92);
    // Embers creep along the rim and die first.
    float rim = smoothstep(0.12, 0.45, k) * smoothstep(0.95, 0.5, k);
    mkGlow += vec3(2.6, 0.75, 0.14) * rim * smoothstep(0.45, 0.72, n) * hot * exp(-age * 0.7) * 1.6;
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += mkGlow;');
  });
}

/** #236: the room of the house in Lastlight: its floor and its ceiling (y); far below the world while it does not stand. */
export const roomUniforms = { uRoom: { value: new THREE.Vector2(-1e5, -1e5) } };
/** 1 between its walls (to their middle), under its ceiling. */
export const ROOM_GLSL = /* glsl */ `
uniform vec2 uRoom;
float roomIn(vec3 p) {
  vec2 d = p.xz - vec2(${HOME.x.toFixed(3)}, ${HOME.z.toFixed(3)});
  vec2 a = abs(vec2(d.x * ${Math.cos(HOME.yaw).toFixed(5)} - d.y * ${Math.sin(HOME.yaw).toFixed(5)}, d.x * ${Math.sin(HOME.yaw).toFixed(5)} + d.y * ${Math.cos(HOME.yaw).toFixed(5)}));
  return step(a.x, ${(HOME.halfX - HOME.wall / 2).toFixed(3)}) * step(a.y, ${(HOME.halfZ - HOME.wall / 2).toFixed(3)}) * step(uRoom.x, p.y) * step(p.y, uRoom.y);
}
`;

/** Indoors nothing is wet. Over `withMarks`: it reads its `vMarkP`. */
export function withRoom<T extends THREE.Material>(material: T): T {
  material.defines = { ...material.defines, ANIME_REACH: 'rmDry' };
  return patch(material, 'room-1', (shader) => {
    Object.assign(shader.uniforms, roomUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ROOM_GLSL}`)
      .replace('#include <normal_fragment_maps>', `float rmDry = 1.0 - roomIn(vMarkP);
#include <normal_fragment_maps>`);
  });
}

/** For geometries with `aHang`; others stand still. */
export function withSwing<T extends THREE.Material>(material: T): T {
  return patch(material, 'swing-1', (shader) => {
    Object.assign(shader.uniforms, gustUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aHang;\n${GUST_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (aHang.y > 0.0) {
    #ifdef USE_INSTANCING
      mat4 hangM = instanceMatrix;
    #else
      mat4 hangM = modelMatrix;
    #endif
    vec3 hangAt = hangM[3].xyz;
    float hp = hangAt.x * 1.7 + hangAt.z * 2.3 + aHang.z;
    vec2 lean = vec2(sin(uGustNow * 1.25 + hp), cos(uGustNow * 0.93 + hp * 1.4)) * 0.05 + vec2(0.035, 0.02) * sin(uGustNow * 0.37 + hangAt.x * 0.2);
    lean += gustAt(hangAt.xz) * 0.75;
    // Into the object's own turn.
    lean = vec2(dot(hangM[0].xz, lean), dot(hangM[2].xz, lean)) / length(hangM[0].xyz);
    float below = aHang.x - transformed.y;
    // A pendulum: out along the lean, and up as it goes.
    vec2 off = lean * below * aHang.y;
    transformed.xz += off;
    transformed.y += dot(off, off) / max(below, 0.05) * 0.5;
  }`);
  });
}

/** Mark what hangs of a geometry: `of` gives (height of the hook, give 0–1, own beat) or null for what stands. */
export function hang(g: THREE.BufferGeometry, of: (x: number, y: number, z: number) => [number, number, number] | null): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const h = of(p.getX(i), p.getY(i), p.getZ(i));
    if (h) a.set(h, i * 3);
  }
  g.setAttribute('aHang', new THREE.BufferAttribute(a, 3));
  return g;
}
