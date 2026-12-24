/**
 * Loads the VRM heroes (#75). Imported on demand by `Mage.attachAssets`, so
 * the default rig never downloads three-vrm or a character.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader, VrmSource } from '../../assets/AssetLoader';
import type { Attire, HeroId } from '../../game/types';
import type { HeroMaterials } from '../hero/heroMaterials';
import { vrmOverride } from './flag';
import { VrmHeroRig, type Outfits } from './VrmHeroRig';

/** Every hero whose VRM loads; a missing or broken file leaves that hero to the classic rig. */
export async function loadVrmHeroes(
  heroes: readonly HeroId[],
  assets: AssetLoader,
  anims: GLTF,
  mats: HeroMaterials,
  attire: Attire = 'traveller',
): Promise<Partial<Record<HeroId, VrmHeroRig>>> {
  const out: Partial<Record<HeroId, VrmHeroRig>> = {};
  const override = vrmOverride();
  await Promise.all(
    heroes.map(async (hero) => {
      // An avatar under review wears only its own outfit.
      const outfits: Outfits = {};
      if (!override && attire === 'traveller') {
        for (const classId of ['warrior', 'ranger'] as const) {
          const texture = await assets.load<THREE.Texture>(`vrm-${hero}-${classId}`);
          if (!texture) continue;
          texture.flipY = false;
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          texture.anisotropy = 4;
          texture.needsUpdate = true;
          outfits[classId] = texture;
        }
      }
      const source = override
        ? await assets.loadEntry<VrmSource>({ id: `vrm:${override}`, url: override, kind: 'vrm', group: 'lazy' })
        : await assets.load<VrmSource>(attire === 'traveller' ? `vrm-${hero}` : `vrm-${hero}-${attire}`);
      if (!source) return;
      try {
        out[hero] = new VrmHeroRig(hero, await source.instance(), { root: anims.scene, clips: anims.animations }, mats, outfits, attire);
      } catch (error) {
        console.warn(`AURELITH assets: ${hero}'s VRM can't be used; keeping the current hero`, error);
      }
    }),
  );
  return out;
}
