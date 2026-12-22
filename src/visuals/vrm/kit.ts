/**
 * Class weapons on a VRM (#75). The character brings their own clothes, so
 * only what they hold (and the quiver) comes from AURELITH's kit; a class
 * look is an outfit or texture swap on the model itself (phase 2).
 */
import * as THREE from 'three';
import type { CelKit } from './celKit';
import type { ClassId, HeroId } from '../../game/types';
import {
  attach,
  bonePos,
  buildBow,
  buildQuiver,
  buildShield,
  buildStaff,
  buildSword,
  handGrip,
  type ClassKit,
  type KitContext,
} from '../hero/procedural/Gear';

/** Cape per class for the heroes who wear one: cloth and trim. */
export const CAPES: Partial<Record<HeroId, Record<ClassId, { cloth: number; trim: number }>>> = {
  elian: {
    mage: { cloth: 0x74344c, trim: 0xd9b36a },
    warrior: { cloth: 0x8c2a30, trim: 0xd9b36a },
    ranger: { cloth: 0x2f5a45, trim: 0xa98350 },
  },
};

export type VrmKits = Record<ClassId, Omit<ClassKit, 'cloths'>> & { palm: THREE.Object3D };

export function buildVrmKits(ctx: KitContext, cel: CelKit): VrmKits {
  const m = ctx.mats;
  const right = handGrip(ctx, 'r');
  const left = handGrip(ctx, 'l');
  const loose = new THREE.Object3D();
  ctx.model.add(loose);
  const hold = (grip: typeof right, object: THREE.Object3D): void => {
    if (grip) attach(grip.bone, object, grip.position, grip.quaternion);
    else loose.add(object);
  };
  const palm = new THREE.Object3D();
  palm.name = 'palm';
  if (left) attach(left.bone, palm, left.position.clone().addScaledVector(left.palm, 0.03));
  else loose.add(palm);

  const staff = buildStaff(m);
  hold(right, staff.group);

  const sword = buildSword(m);
  hold(right, sword.group);
  const shield = buildShield(m);
  const forearm = ctx.bones.get('lowerarm_l');
  if (forearm && left) {
    const back = left.palm.clone().negate();
    const up = left.fingers.clone();
    const x = new THREE.Vector3().crossVectors(up, back).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, back));
    const at = bonePos(ctx, 'lowerarm_l').lerp(bonePos(ctx, 'hand_l'), 0.55).addScaledVector(back, 0.075);
    attach(forearm, shield, at, q);
  } else loose.add(shield);

  const bow = buildBow(m);
  hold(left, bow.group);
  const quiver = buildQuiver(m);
  const chest = ctx.bones.get('spine_03');
  if (chest) {
    const at = bonePos(ctx, 'spine_03');
    attach(chest, quiver, new THREE.Vector3(0.04, at.y + 0.06, at.z - 0.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0, 0.5)));
  } else loose.add(quiver);

  for (const group of [staff.group, sword.group, shield, bow.group, quiver]) cel.weld(group);

  return {
    palm,
    mage: {
      objects: [staff.group],
      focus: staff.focus,
      upright: {
        object: staff.group,
        rest: staff.group.quaternion.clone(),
        target: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, 0, -0.1)),
        weight: 0.85,
      },
    },
    warrior: { objects: [sword.group, shield], focus: sword.focus, tip: sword.tip },
    ranger: {
      objects: [bow.group, quiver],
      focus: bow.focus,
      upright: {
        object: bow.group,
        rest: bow.group.quaternion.clone(),
        target: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0.12)),
        weight: 0.65,
      },
    },
  };
}
