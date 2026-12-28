import * as THREE from 'three';
import { WAKE_CELL, WAKE_SIZE } from '../Wake';

/**
 * #238: one wind for everything low on the ground. Long waves of air roll over the land the same way for blades,
 * flowers and bushes, so a field moves as one; `airAt` = lean (x, z) and how strongly it blows there, 0–1.
 * Needs `gNoise` (`GROUND_PAINT_GLSL`).
 */
export const AIR_GLSL = /* glsl */ `
vec3 airAt(vec2 at, float time) {
  vec2 way = vec2(0.87, 0.49);
  // Stretched across the wind: fronts, not blots.
  vec2 q = vec2(dot(at, way), dot(at, vec2(-way.y, way.x)));
  float wave = 0.68 * gNoise(vec2(q.x * 0.062 - time * 0.24, q.y * 0.026)) + 0.32 * gNoise(vec2(q.x * 0.15 - time * 0.52, q.y * 0.07 + 9.0));
  float k = smoothstep(-0.62, 0.7, wave);
  return vec3(way * (0.06 + 0.5 * k), k);
}
`;

const texture = new THREE.DataTexture(new Uint8Array(WAKE_SIZE * WAKE_SIZE * 2).fill(128), WAKE_SIZE, WAKE_SIZE, THREE.RGFormat, THREE.UnsignedByteType);
texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
texture.magFilter = texture.minFilter = THREE.LinearFilter;
texture.unpackAlignment = 1;
texture.needsUpdate = true;
export const wakeUniforms = { uWake: { value: texture } };

/** `wakeAt(xz, hero xz)`: how bodies have parted what grows there, −1…1 per axis (`Wake`). */
export const WAKE_GLSL = /* glsl */ `
uniform sampler2D uWake;
vec2 wakeAt(vec2 at, vec2 hero) {
  vec2 off = abs(at - hero);
  if (max(off.x, off.y) > ${((WAKE_SIZE / 2 - 2) * WAKE_CELL).toFixed(1)}) return vec2(0.0);
  vec2 v = (texture(uWake, at / ${(WAKE_SIZE * WAKE_CELL).toFixed(1)}).rg * 255.0 - 128.0) / 127.0;
  return v;
}
`;
