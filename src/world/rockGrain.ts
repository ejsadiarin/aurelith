import * as THREE from 'three';
import { loadTerrainLayers } from './terrain/TerrainLayers';
import { LAYER } from './terrain/TerrainTextures';

/**
 * Real surface for the vertex-coloured world (#78): cliffs, ruins, props and
 * rubble keep their painted colour and gain the grain and relief of the
 * terrain's rock layer, projected from three sides in object space (so it
 * travels with a falling piece). Until the layers load, or without them,
 * `uGrain.w` is 0 and nothing changes.
 */
const blank = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, 1);
blank.needsUpdate = true;
const shared = {
  uGrainTex: { value: blank as THREE.Texture },
  uGrainNrm: { value: blank as THREE.Texture },
  /** layer, mean luminance, unused, on/off */
  uGrain: { value: new THREE.Vector4(0, 0.5, 0, 0) },
};
let asked = false;

export interface GrainOptions {
  /** Metres per repeat of the large pattern. */
  scale: number;
  /** How far the grain darkens and lightens the paint (0..1). */
  strength: number;
  /** Relief. */
  bump: number;
}

export function withRockGrain<T extends THREE.MeshStandardMaterial>(material: T, o: GrainOptions): T {
  if (!asked && typeof window !== 'undefined') {
    asked = true;
    void loadTerrainLayers().then((layers) => {
      if (!layers) return;
      shared.uGrainTex.value = layers.albedo;
      shared.uGrainNrm.value = layers.normal;
      shared.uGrain.value.set(LAYER.rock, layers.means[LAYER.rock], 0, 1);
    });
  }
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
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
      .replace('#include <common>', `#include <common>
precision highp sampler2DArray;
varying vec3 vGrainP;
varying vec3 vGrainN;
uniform sampler2DArray uGrainTex;
uniform sampler2DArray uGrainNrm;
uniform vec4 uGrain;
uniform mat3 normalMatrix;
vec3 gRelief;
float grainAt(vec3 p, vec3 w, float soft) {
  vec3 l = vec3(0.299, 0.587, 0.114);
  return dot(texture(uGrainTex, vec3(p.zy, uGrain.x), soft).rgb, l) * w.x + dot(texture(uGrainTex, vec3(p.xz, uGrain.x), soft).rgb, l) * w.y + dot(texture(uGrainTex, vec3(p.xy, uGrain.x), soft).rgb, l) * w.z;
}
vec3 reliefAt(vec3 p, vec3 w, float soft) {
  vec2 x = texture(uGrainNrm, vec3(p.zy, uGrain.x), soft).xy * 2.0 - 1.0;
  vec2 y = texture(uGrainNrm, vec3(p.xz, uGrain.x), soft).xy * 2.0 - 1.0;
  vec2 z = texture(uGrainNrm, vec3(p.xy, uGrain.x), soft).xy * 2.0 - 1.0;
  return vec3(0.0, x.y, x.x) * w.x + vec3(y.x, 0.0, y.y) * w.y + vec3(z.x, z.y, 0.0) * w.z;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  gRelief = vec3(0.0);
  if (uGrain.w > 0.5) {
    vec3 gw = abs(normalize(vGrainN));
    gw = pow(gw, vec3(4.0));
    gw /= gw.x + gw.y + gw.z;
    vec3 gp = vGrainP / ${o.scale.toFixed(3)};
    // Broad weathering, then the rock's own blocks; sampled soft so it reads as form, not speckle.
    float big = grainAt(gp * 0.17 + 0.3, gw, 2.5) / uGrain.y - 1.0;
    float mid = grainAt(gp * 0.6, gw, 1.5) / uGrain.y - 1.0;
    float near = 1.0 - smoothstep(35.0, 140.0, length(vViewPosition));
    float h = big * 0.75 + mid * 0.6;
    diffuseColor.rgb *= clamp(1.0 + h * ${(o.strength * 1.25).toFixed(3)}, 0.5, 1.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.82, 0.92), smoothstep(-0.05, -0.4, h) * ${o.strength.toFixed(3)});
    gRelief = (reliefAt(gp * 0.6, gw, 0.0) + reliefAt(gp * 0.17 + 0.3, gw, 0.0) * 0.8) * near;
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(normal + normalMatrix * gRelief * ${o.bump.toFixed(3)});`);
  };
  material.customProgramCacheKey = () => `${key}|grain-${o.scale}-${o.strength}-${o.bump}`;
  return material;
}
