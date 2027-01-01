/**
 * Loads the VRM heroes (#75). Imported on demand by `Mage.attachAssets`, so
 * the default rig never downloads three-vrm or a character.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetLoader, VrmSource } from '../../assets/AssetLoader';
import type { Attire, HeroId } from '../../game/types';
import { createHeroMaterials, type HeroMaterials } from '../hero/heroMaterials';
import { DYES, firstDyes } from '../../game/attire';
import type { WeaponModels } from '../hero/procedural/WeaponModels';
import { vrmOverride } from './flag';
import { VrmHeroRig, type Outfits } from './VrmHeroRig';
import { type Look, partFiles } from '../../game/looks';
import { joinVrm } from './join';

const ready = (texture: THREE.Texture): THREE.Texture => {
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
};

/** #155: a hero of the player's own, put together from the files of their look. */
export async function loadCreated(look: Look, assets: AssetLoader, anims: GLTF, mats: HeroMaterials, weapons: WeaponModels | null = null): Promise<VrmHeroRig> {
  const source = await assets.loadJoined(partFiles(look).map((name) => `assets/models/vrm/created/${name}.vrm`), joinVrm);
  const rig = new VrmHeroRig(look.gender === 'male' ? 'elian' : 'seraphine', await source.instance(), { root: anims.scene, clips: anims.animations }, mats, {}, 'traveller', weapons, true);
  rig.wearLook(look);
  return rig;
}

/** What the king does with his body: he sits, stands and fidgets. Every clip more is laid onto his bones while the player rides in. */
const KING_CLIPS: ReadonlySet<string> = new Set(['Idle_Loop', 'Idle_Rest', 'Idle_Roll', 'Idle_FoldArms_Loop', 'Yes', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Sword_Idle', 'Idle_Shield_Loop']);

/** #276, #285: King Darius' body, his advisor's or the smith's, driven like a hero's; null without the file. */
export async function loadKing(assets: AssetLoader, who: 'king' | 'sebastian' | 'smith' = 'king'): Promise<VrmHeroRig | null> {
  const [source, anims] = await Promise.all([assets.load<VrmSource>(`vrm-${who}`), assets.load<GLTF>('hero-anims')]);
  if (!source || !anims) return null;
  const vrm = await source.instance();
  // The file is unpacked; a frame between, before the bones take their clips.
  await new Promise((resolve) => setTimeout(resolve, 60));
  return new VrmHeroRig('elian', vrm, { root: anims.scene, clips: anims.animations.filter((clip) => KING_CLIPS.has(clip.name)) }, createHeroMaterials(), {}, 'traveller', null, true);
}

/** Every hero whose VRM loads; a missing or broken file leaves that hero to the classic rig. */
export async function loadVrmHeroes(
  heroes: readonly HeroId[],
  assets: AssetLoader,
  anims: GLTF,
  mats: HeroMaterials,
  attire: Attire = 'traveller',
  weapons: WeaponModels | null = null,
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
          outfits[classId] = ready(texture);
        }
      }
      if (!override && attire !== 'traveller') {
        await Promise.all(DYES[attire].map(async ({ id }) => {
          if (id === firstDyes(hero)[attire]) return;
          const texture = await assets.load<THREE.Texture>(`vrm-${hero}-${attire}-${id}`);
          if (texture) outfits[id] = ready(texture);
        }));
      }
      const source = override
        ? await assets.loadEntry<VrmSource>({ id: `vrm:${override}`, url: override, kind: 'vrm', group: 'lazy' })
        : await assets.load<VrmSource>(attire === 'traveller' ? `vrm-${hero}` : `vrm-${hero}-${attire}`);
      if (!source) return;
      try {
        out[hero] = new VrmHeroRig(hero, await source.instance(), { root: anims.scene, clips: anims.animations }, mats, outfits, attire, weapons);
      } catch (error) {
        console.warn(`AURELITH assets: ${hero}'s VRM can't be used; keeping the current hero`, error);
      }
    }),
  );
  return out;
}
