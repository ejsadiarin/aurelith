import * as THREE from 'three';

/**
 * Brushwork (#128, before: #78's rock grain). Everything made or hewn keeps
 * its painted vertex colour and gains the strokes of a brush, laid on from
 * three sides in object space (so they travel with a falling piece): broad
 * washes, dry streaks and, on rock, flat hewn planes with crisp borders and
 * dark beds. Mirrors `painted` in assets-src/blender/world/kit.py; the
 * strokes are public/assets/world/strokes.webp (R shards, G streaks, B beds,
 * A wash). Until they load, or without them, `uStrokesOn` is 0 and nothing
 * changes.
 */
const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
blank.needsUpdate = true;
const shared = { uStrokes: { value: blank as THREE.Texture }, uStrokesOn: { value: 0 } };
let asked = false;

export interface GrainOptions {
  /** Metres per repeat. */
  scale: number;
  /** How far the washes darken and lighten the paint (0–1). */
  strength: number;
  /** Hewn planes, beds and nicks: rock 0.6–0.8, carpentry 0. */
  hew?: number;
}

function load(): void {
  if (asked || typeof document === 'undefined') return;
  asked = true;
  new THREE.TextureLoader().load(`${import.meta.env.BASE_URL ?? '/'}assets/world/strokes.webp`, (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    shared.uStrokes.value = t;
    shared.uStrokesOn.value = 1;
  });
}

export function withRockGrain<T extends THREE.MeshStandardMaterial>(material: T, o: GrainOptions): T {
  load();
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const f = (v: number): string => v.toFixed(3);
  const hew = o.hew ?? 0;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainP;\nvarying vec3 vGrainN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vGrainP = transformed;
  vGrainN = objectNormal;
  #ifdef USE_INSTANCING
    vGrainP = mat3(instanceMatrix) * transformed + fract(instanceMatrix[3].xyz * 0.37) * 9.0;
    vGrainN = mat3(instanceMatrix) * objectNormal;
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainP;\nvarying vec3 vGrainN;\nuniform sampler2D uStrokes;\nuniform float uStrokesOn;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  if (uStrokesOn > 0.5) {
    vec3 gw = pow(abs(normalize(vGrainN)), vec3(5.0));
    gw /= gw.x + gw.y + gw.z;
    vec3 gp = vGrainP / ${f(o.scale)};
    // Strokes run upright on walls (texture up = world up).
    vec4 s = texture2D(uStrokes, gp.zy) * gw.x + texture2D(uStrokes, gp.xz) * gw.y + texture2D(uStrokes, gp.xy) * gw.z;
    float near = 1.0 - smoothstep(60.0, 220.0, length(vViewPosition)) * 0.6;
    diffuseColor.rgb *= 1.0 + ((s.r - 0.5) * 1.1 + (s.g - 0.5) * 0.8 + (s.a - 0.5) * 0.9) * ${f(o.strength)} * near;
    ${hew > 0 ? `
    float face = smoothstep(0.44, 0.5, s.r) * 0.5 + smoothstep(0.56, 0.61, s.r) * 0.5;
    vec3 hewn = diffuseColor.rgb * mix(vec3(0.66, 0.66, 0.82), vec3(1.2, 1.16, 1.07), face);
    diffuseColor.rgb = mix(diffuseColor.rgb, hewn, ${f(hew)} * near);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.6, 0.76), smoothstep(0.4, 0.33, s.b) * ${f(hew * 0.35)} * near);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.27, 1.18), smoothstep(0.6, 0.66, s.g) * ${f(hew * 0.6)} * near);` : ''}
  }`);
  };
  material.customProgramCacheKey = () => `${key}|strokes-${o.scale}-${o.strength}-${hew}`;
  return material;
}
