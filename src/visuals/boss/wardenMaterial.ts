import * as THREE from 'three';
import { withPeek } from '../peek';

/** Uniforms a Warden shares over all its surfaces. */
export interface WardenUniforms {
  [name: string]: THREE.IUniform;
  uTime: { value: number };
  /** How hard the sun in it burns: 0 cold, 1 as it fights, 2 in its last phase. */
  uFury: { value: number };
  uDissolve: { value: number };
  uFlash: { value: number };
  /** Quantized mesh space → the rest pose in metres. */
  uRest: { value: THREE.Matrix4 };
}

const PARS = /* glsl */ `
varying vec3 vRest;
varying vec2 vWhat;
uniform float uTime;
uniform float uFury;
uniform float uDissolve;
uniform float uFlash;
float wdHeight;
float wdMetal;
float wdRough;
vec3 wdGlow;
float wdHash(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float wdNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wdHash(i), wdHash(i + vec3(1, 0, 0)), f.x), mix(wdHash(i + vec3(0, 1, 0)), wdHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wdHash(i + vec3(0, 0, 1)), wdHash(i + vec3(1, 0, 1)), f.x), mix(wdHash(i + vec3(0, 1, 1)), wdHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wdFbm(vec3 p) { return wdNoise(p) * 0.53 + wdNoise(p * 2.07 + 3.1) * 0.27 + wdNoise(p * 4.3 - 5.2) * 0.2; }
/** Distance to the seams of a broken crust. */
float wdCrust(vec3 p) {
  p += (vec3(wdNoise(p * 1.7), wdNoise(p * 1.7 + 11.0), wdNoise(p * 1.7 + 23.0)) - 0.5) * 0.55;
  vec3 i = floor(p), f = fract(p);
  float a = 9.0, b = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z);
    vec3 o = g + vec3(wdHash(i + g), wdHash(i + g + 7.1), wdHash(i + g + 13.7)) - f;
    float d = dot(o, o);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
vec3 wdBump(vec3 n, vec3 view, float h) {
  vec3 dx = dFdx(view), dy = dFdy(view);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 b = abs(det) * n - g;
  float l = dot(b, b);
  return l > 1e-14 ? b * inversesqrt(l) : n;
}
vec3 wdFire(float k) { return mix(mix(vec3(0.5, 0.02, 0.0), vec3(1.0, 0.2, 0.02), smoothstep(0.0, 0.5, k)), vec3(1.0, 0.72, 0.28), smoothstep(0.55, 1.0, k)); }
float wdBurn() { return clamp((wdNoise(vRest * 1.6) * 0.5 + wdNoise(vRest * 5.0) * 0.33 + wdNoise(vRest * 14.0) * 0.17 - 0.5) * 1.5 + 0.3 + 0.4 * (1.0 - clamp(vRest.y / 9.0, 0.0, 1.0)), 0.02, 0.99); }
`;

const BODY = /* glsl */ `
  {
    vec3 p = vRest;
    float far_ = length(vViewPosition);
    float near_ = exp(-far_ * 0.055), mid_ = exp(-far_ * 0.016);
    float kind = vWhat.x, heat = vWhat.y;
    vec3 c = diffuseColor.rgb;
    float grit = wdNoise(p * 34.0);
    float broad = wdFbm(p * 1.4);
    wdMetal = 0.0; wdRough = 0.8; wdHeight = 0.0; wdGlow = vec3(0.0);
    float beat = 0.82 + 0.18 * sin(uTime * 2.1) + 0.1 * sin(uTime * 5.3 + p.y);
    float fury = uFury * beat;
    if (kind < 0.15) {
      // Hide: burnt to a crust, live coal in the seams where the heat comes through.
      float skin = wdFbm(p * vec3(7.0, 2.4, 7.0));
      c *= 0.7 + 0.6 * skin;
      wdRough = 0.62 + 0.25 * skin;
      wdHeight = skin * 0.035 * mid_ + grit * 0.004 * near_;
      if (heat > 0.03) {
        float seam = wdCrust(p * 2.3);
        float vein = 1.0 - smoothstep(0.0, 0.03 + 0.085 * heat, seam);
        float flow = wdNoise(p * 1.7 + vec3(0.0, uTime * 0.35, 0.0));
        float live = vein * smoothstep(0.12, 0.6, heat * (0.55 + 0.9 * flow));
        wdGlow = wdFire(live * (0.5 + 0.3 * flow)) * live * live * 1.9 * fury + vec3(0.5, 0.045, 0.0) * heat * heat * 0.12 * fury;
        c = mix(c, vec3(0.012), vein * smoothstep(0.05, 0.4, heat) * 0.8);
        wdHeight -= vein * 0.03 * mid_;
      }
    } else if (kind < 0.35) {
      // Cloth: heavy weave, soaked in soot, still smouldering along the tears.
      float weave = sin(p.x * 120.0) * sin(p.y * 120.0);
      c *= 0.72 + 0.5 * wdFbm(p * vec3(3.0, 0.9, 3.0));
      wdRough = 0.94;
      wdHeight = weave * 0.0012 * near_ + wdNoise(p * vec3(9.0, 1.6, 9.0)) * 0.02 * mid_;
      float ember = smoothstep(0.35, 1.0, heat * (0.6 + 0.7 * wdNoise(p * 5.0 + vec3(0.0, uTime * 0.6, 0.0))));
      c = mix(c, vec3(0.01), smoothstep(0.1, 0.6, heat) * 0.85);
      wdGlow = wdFire(ember * 0.62) * ember * 1.1 * fury;
    } else if (kind < 0.68) {
      float gold = step(0.54, kind);
      float cut = 0.0;
      if (kind < 0.43) {
        // A plate: heat says how far in from its edge. Rolled gold rim, a band of cut work, a bright line.
        float w = max(fwidth(heat), 0.004);
        gold = 1.0 - smoothstep(0.15 - w, 0.15 + w, heat);
        float band = smoothstep(0.19 - w, 0.19 + w, heat) * (1.0 - smoothstep(0.4 - w, 0.4 + w, heat));
        float knot = sin(p.x * 21.0 + sin(p.y * 17.0) * 1.6) * sin(p.y * 21.0 + sin(p.z * 17.0) * 1.6) + 0.55 * sin(p.z * 23.0);
        float vine = 1.0 - smoothstep(0.1, 0.3, abs(knot));
        float line = 1.0 - smoothstep(0.012, 0.012 + w * 1.5, abs(heat - 0.44));
        float worn = smoothstep(0.3, 0.62, broad + 0.12);
        gold = max(gold, max(line, vine * band * mid_) * worn);
        cut = band * (1.0 - vine) * mid_;
        c = mix(c * (1.0 - 0.5 * cut), vec3(0.2, 0.108, 0.036) * (0.6 + 0.6 * wdNoise(p * 9.0)), gold * (0.72 + 0.28 * smoothstep(0.17, 0.13, heat)));
        heat = 0.0;
      }
      // Plate: hammered, scoured bright on its edges, soot and rust in the hollows.
      float hammer = wdNoise(p * 5.2) * 0.6 + wdNoise(p * 11.0) * 0.4;
      float scratch = smoothstep(0.86, 0.95, wdNoise(p * vec3(3.0, 26.0, 9.0) + 7.0)) + smoothstep(0.88, 0.96, wdNoise(p * vec3(22.0, 4.0, 13.0)));
      float grime = smoothstep(0.42, 0.7, broad);
      c *= 0.74 + 0.55 * hammer;
      c = mix(c, c * vec3(0.5, 0.42, 0.4), grime * 0.75);
      c = mix(c, c * 2.1 + 0.03, scratch * 0.45 * near_);
      c = mix(c, vec3(0.09, 0.034, 0.016), smoothstep(0.6, 0.78, wdFbm(p * 3.1 + 19.0)) * 0.55 * (1.0 - gold));
      wdMetal = mix(0.82, 0.95, gold) * (1.0 - grime * 0.35);
      wdRough = max(0.44, mix(0.5, 0.42, gold) + grime * 0.3 + (hammer - 0.5) * 0.16);
      wdHeight = (hammer * 0.02 - scratch * 0.004 - cut * 0.012 + gold * 0.006) * mid_ + grit * 0.0018 * near_;
      if (heat > 0.03) {
        float run = wdNoise(vec3(p.x * 2.0, p.y * 2.0, p.z * 1.3 - uTime * 0.9));
        float seam = 1.0 - smoothstep(0.0, 0.09, wdCrust(p * 1.9));
        float live = smoothstep(0.25, 0.95, heat * (0.5 + 0.8 * run) + seam * heat * 0.35);
        wdGlow = wdFire(live * 0.72) * live * 1.7 * fury;
        c *= 1.0 - 0.7 * live;
      }
    } else if (kind < 0.82) {
      float grain = wdNoise(p * vec3(30.0, 5.0, 30.0));
      c *= 0.68 + 0.5 * wdFbm(p * 5.0) + 0.12 * grain;
      float crackB = 1.0 - smoothstep(0.0, 0.035, wdCrust(p * 3.6));
      c *= 1.0 - 0.6 * crackB * smoothstep(0.45, 0.6, broad);
      wdRough = 0.62 + 0.2 * grain;
      wdHeight = (grain * 0.006 - crackB * 0.008) * mid_;
      wdGlow = vec3(1.0, 0.2, 0.02) * heat * heat * 0.9 * fury;
    } else if (kind < 0.93) {
      // Hair: burnt black at the root, fire where it ends.
      float lick = wdNoise(vec3(p.x * 6.0, p.y * 2.4 + uTime * 1.6, p.z * 6.0));
      float live = smoothstep(0.38, 1.0, heat * (0.55 + 0.75 * lick));
      wdRough = 0.5;
      wdHeight = wdNoise(p * vec3(40.0, 4.0, 40.0)) * 0.01 * near_;
      wdGlow = wdFire(live * 0.6) * live * 1.3 * fury;
    } else {
      // The sun it swallowed.
      float boil = wdFbm(p * 5.0 + vec3(0.0, uTime * 0.5, uTime * 0.3));
      // Crusted over, and torn open again; the eyes (less heat) are only coals.
      float shell = smoothstep(0.02, 0.2, wdCrust(p * 3.4 + vec3(0.0, uTime * 0.12, 0.0)));
      float hot = mix(1.0, 0.22 + 0.5 * boil, shell) * heat;
      wdGlow = wdFire(0.25 + 0.75 * hot) * (0.25 + 1.5 * hot) * 1.9 * max(fury, 0.12);
      c = vec3(0.02);
    }
    diffuseColor.rgb = max(c, 0.0);
    if (uDissolve > 0.0) {
      float ahead = wdBurn() - uDissolve;
      diffuseColor.rgb *= smoothstep(0.02, 0.2, ahead);
      wdGlow = wdGlow * smoothstep(0.0, 0.3, ahead) + vec3(1.0, 0.26, 0.05) * (1.0 - smoothstep(0.0, 0.028, ahead)) * 1.5;
    }
  }`;

/** One material for the whole monster: `UV.x` says what a place is made of, `UV.y` how hot it is. */
export function wardenMaterial(uniforms: WardenUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, dithering: true });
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
  // Only now: a pixel thrown away earlier leaves its neighbours without slopes.
  if (uDissolve > 0.0 && wdBurn() < uDissolve) discard;
  {
    // The Court's light is low: its plate still has to read as plate.
    // A hard rim, as the heroes have: it must stand out from a dark sky.
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    totalEmissiveRadiance += vec3(1.0, 0.5, 0.3) * rim * clamp(dot(normal, up) * 0.6 + 0.4, 0.0, 1.0) * 0.32 * step(vWhat.x, 0.93);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(0.42, 0.26, 0.24) * (0.5 + 0.5 * dot(normal, up)) * step(vWhat.x, 0.93);
    totalEmissiveRadiance += wdGlow + vec3(0.5, 0.3, 0.2) * uFlash * (0.07 + 0.5 * rim);
  }`,
      );
  };
  material.customProgramCacheKey = () => 'aurelith-warden-3';
  return withPeek(material);
}

export function wardenUniforms(): WardenUniforms {
  return { uTime: { value: 0 }, uFury: { value: 1 }, uDissolve: { value: 0 }, uFlash: { value: 0 }, uRest: { value: new THREE.Matrix4() } };
}
