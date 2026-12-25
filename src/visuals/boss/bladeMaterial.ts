import * as THREE from 'three';
import { withPeek } from '../peek';
import type { BossUniforms } from './BossBody';
import { BOSS_GLSL } from './glsl';

export interface BladeUniforms extends BossUniforms {
  /** The light that runs up the blade before it cuts, 0–2. */
  uFury: { value: number };
  /** How far the ink has run over the mask: 0 as it comes, 1 at the end. */
  uInk: { value: number };
  uSheet: { value: THREE.Texture | null };
  uSheetNormal: { value: THREE.Texture | null };
  uSheetOrm: { value: THREE.Texture | null };
}

/** The baked sheet: colour, normals, and shade, roughness, metal. */
export interface BladeSheet {
  color: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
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
/** Ink that runs down the paper, further with every phase; the stroke itself is on the sheet. */
float blTears(vec2 uv) {
  float col = floor(uv.x * 34.0);
  float run = wdHash(vec3(col, 3.0, 1.0));
  float thread = 1.0 - smoothstep(0.15, 0.32, abs(fract(uv.x * 34.0) - 0.5));
  return thread * step(0.55, run) * step(abs(uv.x), 0.3) * step(uv.y, 0.3 + run * uInk * 0.75) * step(0.2, uv.y) * step(0.02, uInk);
}
uniform sampler2D uSheet;
uniform sampler2D uSheetNormal;
uniform sampler2D uSheetOrm;
varying vec2 vSheet;
/** The sheet's own axes on this surface, from its slopes. */
vec3 blNormal(vec3 n, vec3 view, vec2 uv, vec3 t, float side) {
  vec3 q0 = dFdx(view), q1 = dFdy(view);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * s0.x + q0p * s1.x;
  vec3 B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B));
  float k = det == 0.0 ? 0.0 : inversesqrt(det);
  // The sheet lies upside down (glTF), so its second axis is turned back.
  return normalize(T * (t.x * k * side) - B * (t.y * k * side) + n * t.z);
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
    if (kind > 0.96) {
      // The figure of the picture, as it was baked.
      c = texture2D(uSheet, vSheet).rgb;
      vec3 orm = texture2D(uSheetOrm, vSheet).rgb;
      c *= mix(0.45, 1.0, orm.r);
      wdRough = orm.g;
      wdMetal = orm.b;
      if (uInk > 0.02 && p.y > 1.58 && p.y < 1.85 && p.z > 0.05 && abs(p.x) < 0.09) c = mix(c, vec3(0.006, 0.006, 0.009), blTears(vec2(p.x / 0.161, (1.833 - p.y) / 0.245)));
      float wet = 1.0 - smoothstep(0.1, 0.42, p.y + 0.12 * (broad - 0.5));
      c *= 1.0 - 0.35 * wet;
      wdRough = mix(wdRough, 0.6, wet * 0.6);
    } else if (kind < 0.32) {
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec2 vWhat;\nvarying vec2 vSheet;\nattribute vec2 uv1;\nuniform mat4 uRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = (uRest * vec4(position, 1.0)).xyz;\n  vWhat = uv;\n  vSheet = uv1;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${BODY}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(wdRough, 0.06, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(wdMetal, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  if (vWhat.x > 0.96) normal = blNormal(normal, -vViewPosition, vSheet, texture2D(uSheetNormal, vSheet).xyz * 2.0 - 1.0, faceDirection);\n  else normal = wdBump(normal, -vViewPosition, wdHeight);')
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
  material.customProgramCacheKey = () => 'aurelith-blade-2';
  return withPeek(material);
}

export function bladeUniforms(sheet: BladeSheet): BladeUniforms {
  for (const t of [sheet.color, sheet.normal, sheet.orm]) {
    t.flipY = false;
    t.anisotropy = 8;
    t.colorSpace = t === sheet.color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
  }
  return { uSheet: { value: sheet.color }, uSheetNormal: { value: sheet.normal }, uSheetOrm: { value: sheet.orm }, uTime: { value: 0 }, uFury: { value: 0 }, uInk: { value: 0 }, uDissolve: { value: 0 }, uFlash: { value: 0 }, uRest: { value: new THREE.Matrix4() } };
}
