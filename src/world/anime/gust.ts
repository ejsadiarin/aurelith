import * as THREE from 'three';

/**
 * Blows bend what grows (#128): the last few blasts as rings of air. Every
 * tree, bush and blade near one leans away from it, swings back and settles.
 */
const COUNT = 6;
/** Seconds until a gust has died down. */
const LIFE = 2.6;

export const gustUniforms = {
  /** xz · reach (m) · when (s, the wind's clock). */
  uGust: { value: Array.from({ length: COUNT }, () => new THREE.Vector4(0, 0, 0, -100)) },
  uGustK: { value: new Array<number>(COUNT).fill(0) },
  uGustNow: { value: 0 },
};

let next = 0;

/** Air thrown out from a point; `power` 0–1. */
export function gust(x: number, z: number, reach: number, power: number): void {
  const now = gustUniforms.uGustNow.value;
  // Blows of one slash follow each other closely: they share a ring.
  const last = gustUniforms.uGust.value[(next + COUNT - 1) % COUNT];
  if (now - last.w < 0.08 && Math.hypot(last.x - x, last.y - z) < reach * 0.4) return;
  gustUniforms.uGust.value[next].set(x, z, reach, now);
  gustUniforms.uGustK.value[next] = Math.min(1, power);
  next = (next + 1) % COUNT;
}

/** `gustAt(xz)`: lean away from the blows, about −1…1 per axis. */
export const GUST_GLSL = /* glsl */ `
uniform vec4 uGust[${COUNT}];
uniform float uGustK[${COUNT}];
uniform float uGustNow;
vec2 gustAt(vec2 at) {
  vec2 sum = vec2(0.0);
  for (int i = 0; i < ${COUNT}; i++) {
    float age = uGustNow - uGust[i].w;
    if (age < 0.0 || age > ${LIFE.toFixed(1)} || uGust[i].z <= 0.0) continue;
    vec2 d = at - uGust[i].xy;
    float l = length(d);
    // It arrives as a wave.
    float t = age - l * 0.022;
    if (t < 0.0 || l > uGust[i].z) continue;
    float k = 1.0 - l / uGust[i].z;
    sum += d / max(l, 0.3) * k * uGustK[i] * exp(-t * 2.3) * cos(t * 8.5 - 1.1) * smoothstep(0.0, 0.09, t);
  }
  return sum;
}
`;
