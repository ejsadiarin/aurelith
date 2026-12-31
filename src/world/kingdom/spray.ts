import * as THREE from 'three';
import { MOOD_GLSL } from '../anime/light';
import { LAMPS, MOOD, mood } from '../anime/moods';
import { OVERLAY_GLSL, overlayUniforms } from '../anime/WaterPass';
import { mulberry32 } from '../noise';
import type { Stand } from './plan';

/** Where the curtains of a great fountain strike (caldrath_way.py `fountain`): radius, height, puffs of mist, drops. */
const FEET = [
  [3.75, 0.95, 16, 46],
  [2.35, 4.5, 8, 16],
  [1.3, 7.35, 5, 8],
] as const;

/**
 * Mist and leaping drops at the feet of Caldrath's great fountains (#274). One draw for all of them, in `waterScene`:
 * soft where it meets stone, white by day, by night lit by the water's own turquoise. Everything moves in the shader.
 */
export function fountainSpray(city: readonly Stand[]): THREE.Mesh | null {
  const at: number[] = [];
  const how: number[] = [];
  const rnd = mulberry32(274);
  for (const { name, x, y, z, size } of city) {
    if (name !== 'cd-fountain-great') continue;
    for (const [r, h, puffs, drops] of FEET) {
      for (let i = 0; i < puffs + drops; i++) {
        const a = ((i + rnd() * 0.8) / (i < puffs ? puffs : drops)) * Math.PI * 2;
        at.push(x + Math.cos(a) * r * size, y + h * size, z + Math.sin(a) * r * size, a);
        // Its own moment, its size, how high it leaps, 1 = a drop.
        how.push(rnd(), i < puffs ? (0.75 + rnd() * 0.6) * size : 0.018 + rnd() * 0.02, 0.5 + rnd() * 0.6, i < puffs ? 0 : 1);
      }
    }
  }
  if (at.length === 0) return null;
  const quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('aHow', new THREE.InstancedBufferAttribute(new Float32Array(how), 4));
  g.instanceCount = at.length / 4;
  const box = new THREE.Box3();
  for (let i = 0; i < at.length; i += 4) box.expandByPoint(new THREE.Vector3(at[i], at[i + 1], at[i + 2]));
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  g.boundingSphere.radius += 2;
  const lit = { value: 0 };
  const material = new THREE.ShaderMaterial({
    name: 'fountain-spray',
    uniforms: { uMood: { value: MOOD }, uLamp: { value: LAMPS }, ...overlayUniforms, uLit: lit },
    vertexShader: /* glsl */ `
      ${MOOD_GLSL}
      attribute vec4 aAt;
      attribute vec4 aHow;
      varying vec2 vAt;
      varying vec2 vAge;
      varying float vDrop;
      varying float vFar;
      void main() {
        float drop = aHow.w;
        float age = fract(aHow.x + M_TIME * mix(0.23, 1.15, drop) * (0.8 + 0.4 * aHow.z));
        vec2 out_ = vec2(cos(aAt.w), sin(aAt.w));
        vec3 p = aAt.xyz;
        float s = aHow.y;
        if (drop > 0.5) {
          // Up and out in an arc, back into the basin.
          p.xz += out_ * age * 0.75 * aHow.z;
          p.y += aHow.z * 3.4 * age * (1.0 - age) - 0.05;
        } else {
          p.xz += out_ * age * 0.55;
          p.y += 0.12 + age * 0.75 * aHow.z;
          s *= 0.6 + 0.6 * age;
        }
        vec4 v = viewMatrix * vec4(p, 1.0);
        v.xy += position.xy * s * mix(vec2(1.0, 0.72), vec2(1.0, 1.5), drop);
        vAt = position.xy;
        vAge = vec2(age, aHow.x);
        vDrop = drop;
        vFar = -v.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      ${MOOD_GLSL}
      ${OVERLAY_GLSL}
      uniform float uLit;
      varying vec2 vAt;
      varying vec2 vAge;
      varying float vDrop;
      varying float vFar;
      float sHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float sNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float gap = overlayGap();
        if (gap < 0.0) discard;
        float r = length(vAt);
        float a;
        if (vDrop > 0.5) a = smoothstep(1.0, 0.4, r) * 0.8 * smoothstep(45.0, 18.0, vFar);
        else {
          float n = sNoise(vAt * 1.6 + vAge.y * 37.0 + vec2(0.0, -vAge.x * 1.5)) * 0.65 + sNoise(vAt * 3.7 - vAge.y * 19.0) * 0.35;
          a = smoothstep(1.0, 0.1, r) * smoothstep(0.22, 0.75, n) * sin(vAge.x * 3.14159) * 0.42;
          a *= min(1.0, gap / 0.5) * smoothstep(0.6, 2.5, vFar);
        }
        if (a < 0.004) discard;
        vec3 day = mix(M_SHADE, M_SUN, 0.65) * 0.95;
        vec3 night = mix(vec3(0.05, 0.22, 0.27), vec3(0.2, 0.48, 0.52), vDrop);
        gl_FragColor = vec4(mix(day, night, uLit), a * mix(1.0, 0.8, uLit));
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'fountain-spray';
  mesh.renderOrder = 4;
  mesh.onBeforeRender = () => void (lit.value = Math.min(1, mood.shares[2] * 0.35 + mood.shares[3]));
  return mesh;
}
