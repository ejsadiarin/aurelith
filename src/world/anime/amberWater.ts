import * as THREE from 'three';
import { LAMPS, MOOD } from './moods';
import { MOOD_GLSL } from './light';
import { overlayUniforms, OVERLAY_GLSL } from './WaterPass';

/**
 * Amberfall's water in the air (#299), drawn over the finished frame: white strands that tear and join on their way down, and the mist at their foot that takes the sun.
 */
export const fallClock = { value: 0 };
const shared = (): Record<string, THREE.IUniform> => ({ ...overlayUniforms, uMood: { value: MOOD }, uLamp: { value: LAMPS }, uClock: fallClock });

const NOISE = /* glsl */ `
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/** Falling water. uv: x across 0…1, y metres fallen. */
export function strands(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'amber-water',
    uniforms: shared(),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vP;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${MOOD_GLSL}
      ${OVERLAY_GLSL}
      ${NOISE}
      uniform float uClock;
      varying vec2 vUv;
      varying vec3 vP;
      void main() {
        float gap = overlayGap();
        if (gap < 0.0) discard;
        float across = (vUv.x - 0.5) * 2.0;
        float down = vUv.y;
        // It runs faster the farther it has fallen: its pattern is drawn out.
        float run = sqrt(down + 0.6) * 3.1 - uClock * 2.3;
        float x = vP.x + 0.22 * (n2(vec2(vP.x * 0.9, run * 0.35)) - 0.5);
        float strand = n2(vec2(x * 4.6, run * 0.9 + 7.0));
        float body = n2(vec2(x * 1.3, run * 0.55)) * 0.42 + strand * 0.34 + n2(vec2(x * 13.0, run * 2.1 + 3.0)) * 0.16 + n2(vec2(x * 21.0, run * 5.5)) * 0.08;
        float rim = 1.0 - smoothstep(0.35, 1.0, abs(across) + (strand - 0.5) * 0.5);
        float torn = smoothstep(0.26, 0.56, body + rim * 0.22 - 0.1 + 0.12 * exp(-down * 0.8));
        float white = smoothstep(0.36, 0.66, body);
        vec3 ray = vP - cameraPosition;
        float toward = pow(max(dot(normalize(ray), M_SUN_DIR), 0.0), 2.0);
        vec3 col = mix(vec3(0.34, 0.52, 0.55), vec3(1.0), white) * (M_SHADE * 1.9 + M_SUN * (0.34 + 0.4 * toward));
        vec4 air = moodHaze(ray, cameraPosition.y);
        col = mix(col, air.rgb, air.a * 0.5);
        gl_FragColor = vec4(col, torn * smoothstep(0.0, 0.25, rim) * (0.5 + 0.5 * white) * smoothstep(0.0, 0.3, gap));
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** Mist: puffs (`aPuff` x, y, z, size) that rise, drift toward −z and begin again. */
export function mist(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'amber-mist',
    uniforms: shared(),
    vertexShader: /* glsl */ `
      attribute vec4 aPuff;
      uniform float uClock;
      varying vec2 vQ;
      varying vec3 vP;
      varying float vAge;
      void main() {
        vQ = position.xy;
        float own = fract(aPuff.x * 7.3 + aPuff.z);
        float t = fract(uClock * (0.035 + 0.03 * own) + own);
        vec3 c = aPuff.xyz + vec3(0.0, t * 2.4, -t * 3.2);
        vP = c;
        vAge = sin(t * 3.1416);
        vec4 v = viewMatrix * vec4(c, 1.0);
        v.xy += position.xy * aPuff.w * (0.7 + 0.6 * t);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      ${MOOD_GLSL}
      ${OVERLAY_GLSL}
      ${NOISE}
      uniform float uClock;
      varying vec2 vQ;
      varying vec3 vP;
      varying float vAge;
      void main() {
        float gap = overlayGap();
        if (gap < 0.0) discard;
        vec2 q = vQ * 1.6 + vP.xz * 0.37;
        float n = n2(q + uClock * 0.11) * 0.6 + n2(q * 2.3 - uClock * 0.17) * 0.4;
        float a = smoothstep(1.0, 0.1, length(vQ) + 0.9 * (n - 0.5));
        a *= a * vAge * 0.15 * (0.3 + 1.4 * n) * smoothstep(0.0, 2.6, gap);
        vec3 ray = vP - cameraPosition;
        float toward = pow(max(dot(normalize(ray), M_SUN_DIR), 0.0), 2.0);
        vec3 col = mix(M_SHADE * 2.4 + vec3(0.1, 0.14, 0.15), M_SUN * 1.05, 0.24 + 0.5 * toward);
        vec4 air = moodHaze(ray, cameraPosition.y);
        gl_FragColor = vec4(mix(col, air.rgb, air.a * 0.5), a);
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
}
