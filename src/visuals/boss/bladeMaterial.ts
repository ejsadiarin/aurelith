import * as THREE from 'three';
import { withPeek } from '../peek';
import type { BossUniforms } from './BossBody';
import { BOSS_GLSL } from './glsl';

export interface BladeUniforms extends BossUniforms {
  /** The light that runs up the blade before it cuts, 0–2. */
  uFury: { value: number };
  /** How far the ink has run over the mask: 0 as it comes, 1 at the end. */
  uInk: { value: number };
}

const PARS = /* glsl */ `
varying vec3 vRest;
varying vec2 vWhat;
uniform float uTime;
uniform float uFury;
uniform float uInk;
uniform float uDissolve;
uniform float uFlash;
float wdHeight;
float wdMetal;
float wdRough;
vec3 wdGlow;
${BOSS_GLSL}
float blBurn() { return clamp(wdNoise(vRest * 9.0) * 0.55 + wdNoise(vRest * 31.0) * 0.3 + 0.3 * (1.0 - clamp(vRest.y / 2.0, 0.0, 1.0)), 0.02, 0.98); }
/** One stroke of a wide brush down the paper: wet above, dry and streaked below. */
float blInk(vec2 uv) {
  float u = uv.x, v = uv.y;
  vec3 p = vec3(u, v * 1.3, 0.0);
  float c = 0.012 * sin(v * 5.0) + 0.02 * (v - 0.4);
  float wid = 0.072 * (0.55 + 0.75 * exp(-pow((v - 0.12) / 0.14, 2.0)) + 0.25 * v) * smoothstep(0.035, 0.075, v) * (1.0 - 0.75 * smoothstep(0.72, 0.93, v));
  wid *= 1.0 + 0.55 * uInk * v;
  float e = abs(u - c) + 0.02 * (wdFbm(p * 22.0) - 0.5);
  float w = max(fwidth(u), 0.003);
  float ink = 1.0 - smoothstep(wid - w, wid + w, e);
  float lo = 1.0 - 1.35 * smoothstep(0.25, 0.9, v) * (1.0 - 0.8 * uInk);
  float dry = smoothstep(lo - 0.05, lo + 0.1, wdNoise(vec3((u - c) * 170.0, v * 5.0, 1.0)) * 1.7 - 0.85 + 0.7 * (wdFbm(p * vec3(40.0, 8.0, 1.0)) - 0.5));
  ink *= (1.0 - dry * 0.95) * step(v, 0.93);
  // Tears of it, further with every wound.
  float col = floor(u * 34.0);
  float run = wdHash(vec3(col, 3.0, 1.0));
  float thread = 1.0 - smoothstep(0.15, 0.32, abs(fract(u * 34.0) - 0.5));
  ink = max(ink, thread * step(0.55, run) * step(abs(u), 0.3) * step(v, 0.3 + run * uInk * 0.75) * step(0.2, v) * step(0.02, uInk));
  vec2 cell = floor(uv * vec2(12.0, 16.0));
  vec2 dot_ = fract(uv * vec2(12.0, 16.0)) - 0.5;
  ink = max(ink, step(0.965, wdHash(vec3(cell, 5.0))) * (1.0 - smoothstep(0.05, 0.09, length(dot_ + 0.5 * vec2(wdHash(vec3(cell, 1.0)) - 0.5, wdHash(vec3(cell, 2.0)) - 0.5)))));
  return clamp(ink, 0.0, 1.0);
}
`;

const BODY = /* glsl */ `
  {
    vec3 p = vRest;
    float far_ = length(vViewPosition);
    float near_ = exp(-far_ * 0.22), mid_ = exp(-far_ * 0.06);
    float kind = vWhat.x, edge = vWhat.y;
    vec3 c = diffuseColor.rgb;
    wdMetal = 0.0; wdRough = 0.85; wdHeight = 0.0; wdGlow = vec3(0.0);
    float broad = wdFbm(p * 6.0);
    if (kind < 0.32) {
      // Cloth. Its hems are eaten away, not cut.
      bool wrap_ = kind > 0.16 && kind < 0.24;
      float fine = kind < 0.08 ? 620.0 : 480.0;
      float weave = sin((p.x + p.z) * fine) * sin(p.y * fine);
      if (kind > 0.08 && kind < 0.16) weave = sin((p.x + p.y * 0.6 + p.z) * 700.0);
      if (edge > 0.02 && !wrap_) {
        float rag = wdNoise(vec3(p.x * 34.0, p.y * 7.0, p.z * 34.0)) * 0.62 + wdNoise(p * 85.0) * 0.38;
        float keep = rag + 0.32 - pow(edge, 1.8) * 0.98;
        if (keep < 0.0) discard;
        c *= 0.62 + 0.38 * smoothstep(0.0, 0.16, keep);
      }
      c *= 0.7 + 0.6 * broad;
      c *= 1.0 + 0.16 * weave * near_;
      float wet = 1.0 - smoothstep(0.1, 0.42, p.y + 0.12 * (broad - 0.5));
      c *= 1.0 - 0.45 * wet;
      wdRough = mix(0.92, 0.74, wet);
      wdHeight = weave * 0.0002 * near_ + wdNoise(p * vec3(40.0, 9.0, 40.0)) * 0.0035 * mid_;
      // Bamboo leaves dyed into the robe, a shade lighter.
      if (kind < 0.08 && edge > 0.001) {
        vec2 q = vec2(atan(p.x, p.z) * 2.4, p.y * 6.0);
        q += vec2(q.y * 0.55, 0.0);
        vec2 i = floor(q);
        vec2 f = fract(q) - 0.5;
        float a = (wdHash(vec3(i, 2.0)) - 0.5) * 1.4;
        f = mat2(cos(a), -sin(a), sin(a), cos(a)) * f;
        float leaf = 1.0 - smoothstep(0.0, 0.02, abs(f.x) - 0.085 * max(0.0, 1.0 - pow(f.y / 0.46, 2.0)) * (1.0 - f.y * 0.8));
        leaf *= smoothstep(0.004, 0.014, abs(f.x)) * step(0.42, wdHash(vec3(i, 9.0)));
        c = mix(c, vec3(0.09, 0.125, 0.17) * (0.7 + 0.6 * broad), leaf * 0.75);
      }
    } else if (kind < 0.4) {
      vec2 uv = vec2(p.x / (0.087 * 1.85), (1.843 - p.y) / 0.245);
      float fibre = wdFbm(p * vec3(180.0, 60.0, 180.0));
      c *= 0.86 + 0.22 * fibre;
      float fold = min(abs(uv.y - 0.5 - 0.02 * uv.x), abs(uv.x - 0.2 + 0.06 * uv.y) * 0.6);
      wdHeight = -0.0011 * exp(-fold / 0.012) + 0.0007 * fibre * near_ + 0.003 * wdNoise(p * 22.0);
      c *= 1.0 - 0.22 * exp(-fold / 0.01) - 0.28 * smoothstep(0.84, 1.05, uv.y + 0.1 * broad);
      float ink = blInk(uv);
      c = mix(c, vec3(0.006, 0.006, 0.009), ink);
      wdRough = mix(0.8, 0.34, ink);
      // Paper holds the light: the one pale thing on it.
      wdGlow = c * 0.16;
    } else if (kind < 0.48) {
      // Sedge: stalks laid from the crown outward.
      vec2 r = vec2(p.x, p.z - 0.008);
      float a = atan(r.x, r.y);
      float d = length(r);
      float stalk = wdNoise(vec3(cos(a) * 95.0, sin(a) * 95.0, d * 9.0)) * 0.6 + wdNoise(vec3(cos(a) * 240.0, sin(a) * 240.0, d * 16.0)) * 0.4;
      if (edge > 0.02 && stalk + 0.42 - edge * 0.9 < 0.0) discard;
      c *= 0.42 + 1.05 * stalk;
      wdRough = 0.7;
      wdHeight = stalk * 0.004 * mid_;
    } else if (kind < 0.56) {
      c *= 0.7 + 0.55 * wdNoise(p * vec3(300.0, 90.0, 300.0));
      wdRough = 0.86;
    } else if (kind < 0.64) {
      float grain = wdNoise(p * 190.0);
      c *= 0.7 + 0.6 * broad;
      wdRough = 0.5 + 0.18 * grain;
      wdHeight = grain * 0.0006 * near_;
    } else if (kind < 0.72) {
      // Steel: a bright hardened edge behind a line of mist, the flat polished dark.
      float along = p.z;
      float mist = 0.1 * (wdNoise(vec3(along * 42.0, 0.0, 1.0)) - 0.5) + 0.05 * sin(along * 95.0);
      float hard = smoothstep(0.45, 0.62, edge + mist);
      c = mix(vec3(0.3, 0.34, 0.4), vec3(0.82, 0.87, 0.92), hard);
      c *= 0.86 + 0.2 * wdNoise(vec3(p.x * 900.0, p.y * 900.0, along * 26.0));
      wdMetal = 0.9;
      wdRough = mix(0.2, 0.34, hard);
      float run = fract(uTime * 1.9);
      float glint = exp(-pow((along - mix(-0.1, 1.9, run)) / 0.12, 2.0));
      wdGlow = vec3(0.55, 0.8, 1.0) * (hard * uFury * 0.7 + glint * min(1.0, uFury) * 1.6) + vec3(0.1, 0.14, 0.18) * (0.25 + 0.75 * hard);
    } else if (kind < 0.8) {
      c *= 1.0 + 0.4 * smoothstep(0.7, 0.9, wdNoise(p * vec3(300.0, 300.0, 20.0))) * near_;
      wdRough = 0.16;
    } else if (kind < 0.88) {
      c *= 0.6 + 0.7 * wdFbm(p * 60.0);
      wdMetal = 0.85;
      wdRough = 0.42;
    } else {
      wdRough = 0.36;
      wdHeight = wdNoise(p * vec3(260.0, 20.0, 260.0)) * 0.001 * near_;
    }
    diffuseColor.rgb = max(c, 0.0);
    if (uDissolve > 0.0) {
      // It goes to ink: wet at the rim, then nothing.
      float ahead = blBurn() - uDissolve;
      diffuseColor.rgb *= smoothstep(0.0, 0.3, ahead);
      wdGlow *= smoothstep(0.0, 0.3, ahead);
      wdRough = mix(0.12, wdRough, smoothstep(0.0, 0.2, ahead));
    }
  }`;

/** One material for the whole figure: `UV.x` says what a place is made of (`KIND` in blade.py), `UV.y` how near a torn or a sharp edge. */
export function bladeMaterial(uniforms: BladeUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, dithering: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec2 vWhat;\nuniform mat4 uRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = (uRest * vec4(position, 1.0)).xyz;\n  vWhat = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${BODY}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(wdRough, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(wdMetal, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = wdBump(normal, -vViewPosition, wdHeight);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  if (uDissolve > 0.0 && blBurn() < uDissolve) discard;
  {
    // A cold rim, so dark cloth stands out from a dark wood.
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.5);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float open_ = clamp(dot(normal, up) * 0.5 + 0.5, 0.0, 1.0);
    totalEmissiveRadiance += vec3(0.42, 0.6, 0.72) * rim * open_ * 0.2;
    totalEmissiveRadiance += diffuseColor.rgb * vec3(0.3, 0.36, 0.42) * open_;
    totalEmissiveRadiance += wdGlow + vec3(0.75, 0.85, 0.95) * uFlash * (0.06 + 0.5 * rim);
  }`,
      );
  };
  material.customProgramCacheKey = () => 'aurelith-blade-1';
  return withPeek(material);
}

export function bladeUniforms(): BladeUniforms {
  return { uTime: { value: 0 }, uFury: { value: 0 }, uInk: { value: 0 }, uDissolve: { value: 0 }, uFlash: { value: 0 }, uRest: { value: new THREE.Matrix4() } };
}
