import * as THREE from 'three';
import { mood } from '../anime/moods';

/**
 * The water of Caldrath's great fountains (#274), from `cd-…-water` in caldrath_way.py: curtains that fall as closed
 * cloths and the pools under them, one material. Clear water by day; by night it glows turquoise from within.
 * The vertex colour is no colour: r how far down (a pool: from the curtain's foot to the rim), g the way in tens of metres, b 1 = pool,
 * a the broad folds in one turn, by 64.
 */
export function fallingWater(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0, transparent: true });
  material.name = 'falling-water';
  const lit = { value: 0 };
  material.onBeforeRender = () => void (lit.value = Math.min(1, mood.shares[2] * 0.35 + mood.shares[3]));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = lit;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFwP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFwP = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
varying vec3 vFwP;
uniform float uLit;
vec3 fwGlow;
float fwHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/** Noise that closes round the fountain: x counts n cells for one turn. */
float fwNoise(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, n), b = mod(i.x + 1.0, n);
  return mix(mix(fwHash(vec2(a, i.y)), fwHash(vec2(b, i.y)), f.x), mix(fwHash(vec2(a, i.y + 1.0)), fwHash(vec2(b, i.y + 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
  {
    float turn = atan(vFwP.z, vFwP.x) / 6.2831853 + 0.5;
    float far_ = length(vViewPosition);
    float fine = exp(-far_ * 0.022);
    if (vColor.b < 0.5) {
      float down = vColor.r, y = down * vColor.g * 10.0;
      float wide = floor(vColor.a * 64.0 + 0.5);
      // Water gathers speed: the threads are drawn out the further they fall.
      float fall = sqrt(y + 0.35) * 2.6;
      float broad = fwNoise(vec2(turn * wide, fall * 0.55 - M_TIME * 1.35), wide);
      float thread = fwNoise(vec2(turn * wide * 4.0, fall * 1.1 - M_TIME * 2.7), wide * 4.0);
      float hair = fwNoise(vec2(turn * wide * 11.0, fall * 1.9 - M_TIME * 4.3), wide * 11.0);
      float v = broad * 0.46 + thread * 0.36 + hair * 0.18 * fine + 0.09 * (1.0 - fine);
      // Torn cloth, not stripes: holes with ragged edges show the dark behind, thick water lies in patches over the rest.
      float soft = 0.025 + 0.1 * (1.0 - fine);
      float hole = smoothstep(0.4 + soft, 0.4 - soft, v);
      float white = smoothstep(0.56 - soft, 0.56 + soft, v);
      // It breaks white over the lip and leaps in uneven tongues where it strikes.
      float left = (1.0 - down) * vColor.g * 10.0;
      float tongue = 0.1 + 0.95 * thread * thread + 0.3 * hair;
      float foam = smoothstep(tongue + 0.05, tongue - 0.1, left) * (0.55 + 0.45 * hair) + 0.6 * smoothstep(0.2 + 0.16 * thread, 0.0, y);
      foam = clamp(foam, 0.0, 1.0);
      float k = clamp(max(white * 0.7, foam) - hole * 0.3 * (1.0 - foam), 0.0, 1.0);
      diffuseColor.rgb = mix(mix(vec3(0.24, 0.6, 0.7), vec3(0.09, 0.2, 0.22), uLit), mix(vec3(0.88, 0.97, 1.0), vec3(0.3, 0.62, 0.62), uLit), k);
      diffuseColor.a = mix(0.8 + 0.18 * k - 0.16 * hole, 0.97, uLit);
      // Lit from within in three plain tones, a little brighter towards the foot.
      fwGlow = mix(mix(vec3(0.026, 0.135, 0.15), vec3(0.055, 0.2, 0.21), white), vec3(0.008, 0.052, 0.068), hole * (1.0 - foam)) * (0.82 + 0.36 * down);
      fwGlow += vec3(0.16, 0.27, 0.27) * foam;
    } else {
      // Rings run out from where the curtain strikes, and foam lies there.
      float out_ = vColor.r * vColor.g * 10.0;
      float n = fwNoise(vec2(turn * 26.0, out_ * 1.6 - M_TIME * 0.9), 26.0);
      float m = fwNoise(vec2(turn * 61.0, out_ * 4.2 - M_TIME * 1.7), 61.0);
      float ripple = sin(out_ * 13.0 - M_TIME * 5.2 + n * 5.0) * exp(-out_ * 1.5);
      float foam = smoothstep(0.55, 0.0, out_ - 0.35 * m) * (0.55 + 0.45 * n);
      float crest = smoothstep(0.6, 0.78, n * 0.55 + m * 0.45 + ripple * 0.18);
      diffuseColor.rgb = mix(vec3(0.1, 0.42, 0.52), vec3(0.88, 0.98, 1.0), clamp(foam + crest * 0.45, 0.0, 1.0));
      diffuseColor.a = 0.88;
      fwGlow = mix(vec3(0.0, 0.06, 0.085), vec3(0.1, 0.33, 0.35), clamp(foam + crest * 0.5, 0.0, 1.0)) * (0.55 + 0.75 * exp(-out_ * 1.4));
    }
  }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += fwGlow * uLit;');
  };
  material.customProgramCacheKey = () => 'aurelith-falling-water-4';
  return material;
}
