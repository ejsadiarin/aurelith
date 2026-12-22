/**
 * Class looks on a VRM (#75). The character brings their own clothes, so a
 * class is an outfit or texture swap on the model (phase 2) and Elian's cape;
 * what the hands hold is `hero/procedural/Arms.ts` (#88).
 */
import * as THREE from 'three';
import type { ClassId, HeroId } from '../../game/types';
import { attach, handGrip, type KitContext } from '../hero/procedural/Gear';

/** Cape per class for the heroes who wear one: cloth and trim. */
export const CAPES: Partial<Record<HeroId, Record<ClassId, { cloth: number; trim: number }>>> = {
  elian: {
    mage: { cloth: 0x74344c, trim: 0xd9b36a },
    warrior: { cloth: 0x8c2a30, trim: 0xd9b36a },
    ranger: { cloth: 0x2f5a45, trim: 0xa98350 },
  },
};

export type VrmKits = { palm: THREE.Object3D };

export function buildVrmKits(ctx: KitContext): VrmKits {
  const left = handGrip(ctx, 'l');
  const palm = new THREE.Object3D();
  palm.name = 'palm';
  if (left) attach(left.bone, palm, left.position.clone().addScaledVector(left.palm, 0.03));
  else ctx.model.add(palm);
  return { palm };
}
