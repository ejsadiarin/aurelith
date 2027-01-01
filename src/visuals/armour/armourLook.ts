import * as THREE from 'three';

/** The pictures of one suit, as assets-src/blender/armour/forge.py bakes them. */
export interface ArmourMaps {
  /** sRGB. */
  color: THREE.Texture;
  /** In the frame three builds from the UVs, green down the picture. */
  normal: THREE.Texture;
  /** Red occlusion, green roughness, blue metal. */
  orm: THREE.Texture;
}

/** Where the light round a suit comes from: GLSL of its own, and the uniforms that needs. */
export interface ArmourLight {
  key: string;
  /** Declares `vec3 armourLight(vec3 p, vec3 n)`: what reaches a point of the suit's own space from that side, 1 for a well lit studio. */
  glsl: string;
  uniforms: Record<string, THREE.IUniform>;
}

/** The plain grey room of the reference sheets. */
export const STUDIO_LIGHT: ArmourLight = { key: 'studio', glsl: 'vec3 armourLight(vec3 p, vec3 n) { return vec3(1.0); }', uniforms: {} };

/** On somebody who walks about: the sun, its shadow and the sky of the scene itself, as every other body has them. */
export const SCENE_LIGHT: ArmourLight = { key: 'scene', glsl: 'vec3 armourLight(vec3 p, vec3 n) { return vec3(1.0); }', uniforms: {} };
/** three's own loop over the lights, asked only how much arrives: lit or not, with one clean edge, for the plates mirror the rest. */
const ARRIVES = /* glsl */ `
void RE_Direct_Armour(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.directDiffuse += directLight.color * smoothstep(-0.02, 0.14, dot(geometryNormal, directLight.direction));
}
void RE_IndirectDiffuse_Armour(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance;
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Armour
#define RE_IndirectDiffuse RE_IndirectDiffuse_Armour
`;

/**
 * What steel mirrors. Nothing in the game stands round a suit for it to reflect, so this is a smith's studio in numbers: a broad soft
 * window above the eye, a strip to either side, a floor in the dark. It turns with the eye about the upright axis (highlights stay
 * where a painter would set them) but never tips with it. Costs four exponentials and no texture, and adds no light to the scene.
 */
const STUDIO = /* glsl */ `
vec3 armourStudio(vec3 r, float rough) {
  float soft = clamp(rough * rough * 1.6, 0.02, 1.0);
  float k = 1.0 / soft;
  float ground = mix(0.4, 0.25, smoothstep(-0.8 - soft, 0.2 + soft, r.y));
  float sky = mix(ground, 1.3, smoothstep(0.05 - soft, 1.0, r.y));
  float key = exp((dot(r, vec3(-0.34, 0.68, 0.65)) - 1.0) * min(k * 2.6, 24.0));
  float fill = exp((dot(r, vec3(0.6, 0.5, 0.624)) - 1.0) * min(k * 2.8, 22.0));
  float side = exp(-pow(abs(abs(r.x) - 0.93) * 4.0, 2.0) / (0.35 + soft)) * smoothstep(-0.7, 0.3, r.y);
  return vec3(0.985, 0.985, 1.02) * (sky + 3.0 * key + 0.95 * fill + 0.3 * side);
}
`;

/**
 * The finish the owner chose on 2027-01-02 (#295): as the heroes are drawn, not as a photograph. Plates mirror the studio in three flat
 * tones and one sharp light, light meets shade in one clean edge, and the shade is blue violet, never black.
 */
const SHADE = /* glsl */ `
{
  const vec3 L = vec3(0.3, 0.55, 0.15);
  vec3 V = normalize(vViewPosition);
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 right = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
  mat3 stand = mat3(right, up, cross(right, up));
  vec3 n = normal * stand;
  vec3 r = reflect(-V, normal) * stand;
  float facing = clamp(dot(normal, V), 0.0, 1.0);
  float ao = texture2D(aoMap, vAoMapUv).r;
  #ifdef DOUBLE_SIDED
    // The inside of a plate: dull, and in the dark.
    float inside = gl_FrontFacing ? 0.0 : 1.0;
  #else
    float inside = 0.0;
  #endif
  float rough = mix(roughnessFactor, 0.8, inside);
  #ifdef ARMOUR_SCENE
    vec3 sun = reflectedLight.directDiffuse * RECIPROCAL_PI;
    vec3 sky = reflectedLight.indirectDiffuse * RECIPROCAL_PI;
    float sunny = clamp(dot(sun, L) / (dot(sun, L) + dot(sky, L) * 1.4 + 1e-4) * 1.7, 0.0, 1.0);
    // The sky counts for more than it does on cloth: a plate in the shade still mirrors it. Steel stays steel under any sky.
    float day = dot(sun + sky * 4.0, L);
    vec3 lit = mix(vec3(1.0), (sun + sky * 4.0) / max(day, 1e-4), 0.3) * max(day, dot(sky, L) * 7.0);
    reflectedLight.indirectDiffuse = reflectedLight.directSpecular = reflectedLight.indirectSpecular = vec3(0.0);
  #else
    // Light as it comes from where the plate looks and from where it mirrors, in the suit's own space.
    vec3 lit = armourLight(vArmourAt, normalize(vArmourN + 0.8 * reflect(-normalize(vArmourEye), vArmourN)));
    // Lamplight is light: only the dark corners of a room count as shade.
    float sunny = mix(0.45, 1.0, smoothstep(0.12, 0.32, dot(lit, L)));
  #endif
  // What a plate mirrors.
  float seen = dot(armourStudio(r, max(rough, 0.3)), vec3(0.3333));
  float tone = mix(0.4, 0.7, smoothstep(0.5, 0.62, seen)) + 0.3 * smoothstep(0.98, 1.1, seen) + 1.25 * smoothstep(1.85, 2.1, seen);
  float plain = mix(0.7, 0.95, smoothstep(0.0, 0.2, n.y + 0.3));
  // Gold is gold and blue is blue: a painter's colours, a step fuller than the metal's own.
  vec3 own = max(mix(vec3(dot(diffuseColor.rgb, L)), diffuseColor.rgb, 1.35), 0.0);
  vec3 col = own * mix(plain, tone, metalnessFactor) * (1.0 - 0.5 * inside);
  col *= mix(vec3(0.5, 0.45, 0.68), vec3(1.0), smoothstep(0.1, 0.7, ao));
  col *= mix(vec3(0.66, 0.68, 0.98), vec3(1.06, 1.03, 0.98), sunny);
  float edge = smoothstep(0.62, 0.72, 1.0 - facing) * smoothstep(-0.2, 0.5, n.y + 0.4 * abs(n.x));
  col += (own * 0.5 + 0.1) * edge * (0.35 + 0.65 * sunny) * (1.0 - inside);
  reflectedLight.directDiffuse = col * lit * ARMOUR_GAIN;
}
`;

/**
 * Steel, leather, mail and cloth of one suit in one material. `gain` evens out how bright a place's own light is measured; `place`
 * leads from the mesh into the space that light is measured in.
 */
export function armourMaterial(maps: ArmourMaps, light: ArmourLight = STUDIO_LIGHT, gain = 1.28, place = new THREE.Matrix4()): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: maps.color, normalMap: maps.normal, aoMap: maps.orm, roughnessMap: maps.orm, metalnessMap: maps.orm, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  material.name = `armour-${light.key}`;
  const scene = light === SCENE_LIGHT;
  material.defines = { ...material.defines, ARMOUR_GAIN: gain.toFixed(3), ...(scene ? { ARMOUR_SCENE: '', PLAIN_LIGHT: '' } : {}) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light.uniforms, { armourPlace: { value: place.clone() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 armourPlace;\nvarying vec3 vArmourAt;\nvarying vec3 vArmourN;\nvarying vec3 vArmourEye;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vArmourAt = (armourPlace * vec4(transformed, 1.0)).xyz;
  vArmourN = normalize(mat3(armourPlace) * objectNormal);
  vArmourEye = (armourPlace * inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - vArmourAt;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vArmourAt;\nvarying vec3 vArmourN;\nvarying vec3 vArmourEye;\n${STUDIO}\n${light.glsl}\nvoid main() {`)
      .replace('#include <aomap_fragment>', '')
      // The fine brushing goes, rims and ornament stay.
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, 0.7 )'))
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, vNormalMapUv, 0.8 )') + '\n  // Two sides that meet at a point may cancel out: no number may reach the picture, the glow would smear it.\n  normal = dot(normal, normal) > 0.25 ? normal : normalize(vViewPosition);');
    if (scene) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${ARRIVES}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SHADE}`);
    else shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', SHADE).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '');
  };
  material.customProgramCacheKey = () => `aurelith-armour-${light.key}-${gain}`;
  return material;
}

/** Settings every picture of a suit needs, however it was loaded. */
export function armourTexture(t: THREE.Texture, color: boolean, anisotropy = 8): THREE.Texture {
  t.flipY = false;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
