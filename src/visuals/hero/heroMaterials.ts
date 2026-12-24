/**
 * Shared toon/metal materials for the skinned heroes' procedural kit (#10):
 * staff, sword, shield, bow, armour, circlet, cape and skirt. One set serves
 * both heroes; `Mage.dispose()` releases it.
 */
import * as THREE from 'three';
import { createToonGradient, toon } from '../characters/ProceduralKit';
import { FORGE, type WeaponLook } from './procedural/WeaponModels';

export interface HeroMaterials {
  gradient: THREE.DataTexture;
  skinGradient: THREE.DataTexture;
  gold: THREE.MeshStandardMaterial;
  goldBright: THREE.MeshStandardMaterial;
  wine: THREE.MeshToonMaterial;
  wineDeep: THREE.MeshToonMaterial;
  plum: THREE.MeshToonMaterial;
  crimson: THREE.MeshToonMaterial;
  crimsonDeep: THREE.MeshToonMaterial;
  forest: THREE.MeshToonMaterial;
  leather: THREE.MeshToonMaterial;
  leatherLight: THREE.MeshToonMaterial;
  wood: THREE.MeshToonMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  blade: THREE.MeshStandardMaterial;
  string: THREE.MeshBasicMaterial;
  aether: THREE.MeshStandardMaterial;
  aetherGlow: THREE.MeshBasicMaterial;
  aetherGlowSoft: THREE.MeshBasicMaterial;
  palmRune: THREE.MeshBasicMaterial;
}

export function createHeroMaterials(): HeroMaterials {
  const gradient = createToonGradient([102, 176, 255]);
  const skinGradient = createToonGradient([70, 120, 170, 215, 255]);
  const cloth = (color: number): THREE.MeshToonMaterial => toon(gradient, color, { side: THREE.DoubleSide });
  return {
    gradient,
    skinGradient,
    gold: new THREE.MeshStandardMaterial({ color: 0xe7b65f, metalness: 0.42, roughness: 0.3, emissive: 0x2c1a06, emissiveIntensity: 0.32 }),
    goldBright: new THREE.MeshStandardMaterial({ color: 0xf6d590, metalness: 0.38, roughness: 0.24, emissive: 0x5c3c12, emissiveIntensity: 0.4 }),
    wine: cloth(0x8e2a3d),
    wineDeep: cloth(0x5a1528),
    plum: cloth(0x4a2147),
    crimson: cloth(0xa3242c),
    crimsonDeep: cloth(0x641419),
    forest: cloth(0x2f5a45),
    leather: toon(gradient, 0x6b4128),
    leatherLight: toon(gradient, 0x9a6a3e),
    wood: toon(gradient, 0x6e4426),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.35, roughness: 0.42, emissive: 0x1a2026, emissiveIntensity: 0.4 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x5d646d, metalness: 0.55, roughness: 0.4 }),
    blade: new THREE.MeshStandardMaterial({ color: 0xe2ecf2, metalness: 0.74, roughness: 0.18, emissive: 0x1c2a33, emissiveIntensity: 0.25 }),
    string: new THREE.MeshBasicMaterial({ color: 0xe9dcc0 }),
    aether: new THREE.MeshStandardMaterial({ color: 0xa9fff2, emissive: 0x2fd9c5, emissiveIntensity: 1.0, metalness: 0.1, roughness: 0.18 }),
    aetherGlow: new THREE.MeshBasicMaterial({
      color: 0x8ffff0,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    aetherGlowSoft: new THREE.MeshBasicMaterial({
      color: 0xc6fff6,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    palmRune: new THREE.MeshBasicMaterial({
      color: 0xffe3a3,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  };
}

/** #152: the modelled weapons on the classic heroes: the toon steps of their clothes, with metal and light of its own. */
export function createWeaponLook(gradient: THREE.Texture): WeaponLook {
  const glow = { value: 1 };
  const surface = new THREE.MeshToonMaterial({ gradientMap: gradient, vertexColors: true, side: THREE.DoubleSide });
  surface.name = 'hero-weapon';
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.uForge = glow;
    shader.vertexShader = FORGE.vertexHead + shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\n${FORGE.vertexMain}`);
    shader.fragmentShader = FORGE.fragmentHead + shader.fragmentShader.replace('#include <opaque_fragment>', `{
      vec3 col = outgoingLight;
      vec3 forgeV = normalize( vViewPosition );
      ${FORGE.fragment}
      outgoingLight = col;
    }
    #include <opaque_fragment>`);
  };
  surface.customProgramCacheKey = () => 'hero-weapon';
  return { surface, glow };
}

export function disposeHeroMaterials(m: HeroMaterials): void {
  for (const value of Object.values(m)) {
    if (value instanceof THREE.Material || value instanceof THREE.Texture) value.dispose();
  }
}
