/**
 * Bone names (#75). The clip library, the AnimGraph, foot IK and the class
 * kits all speak UAL names (`pelvis`, `spine_01`, `hand_l`…), so a VRM's
 * humanoid bones are renamed to them once at load and every system above the
 * skeleton works unchanged.
 */
import type * as THREE from 'three';
import type { VRMHumanBoneName } from '@pixiv/three-vrm';

type Lookup = (name: VRMHumanBoneName) => THREE.Object3D | null;

const TORSO = ['spine', 'chest', 'upperChest'] as const;
/** Torso slots by how many of the three spine bones a model has. */
const TORSO_SLOTS: Record<number, readonly string[]> = {
  1: ['spine_03'],
  2: ['spine_01', 'spine_03'],
  3: ['spine_01', 'spine_02', 'spine_03'],
};

const CENTRE: ReadonlyArray<[string, VRMHumanBoneName]> = [
  ['pelvis', 'hips'],
  ['neck_01', 'neck'],
  ['Head', 'head'],
];

const SIDED: ReadonlyArray<[string, string]> = [
  ['clavicle', 'Shoulder'],
  ['upperarm', 'UpperArm'],
  ['lowerarm', 'LowerArm'],
  ['hand', 'Hand'],
  ['thigh', 'UpperLeg'],
  ['calf', 'LowerLeg'],
  ['foot', 'Foot'],
  ['ball', 'Toes'],
  ['thumb_01', 'ThumbMetacarpal'],
  ['thumb_02', 'ThumbProximal'],
  ['thumb_03', 'ThumbDistal'],
  ...(['Index', 'Middle', 'Ring', 'Little'] as const).flatMap((finger): Array<[string, string]> => {
    const ual = finger === 'Little' ? 'pinky' : finger.toLowerCase();
    return [
      [`${ual}_01`, `${finger}Proximal`],
      [`${ual}_02`, `${finger}Intermediate`],
      [`${ual}_03`, `${finger}Distal`],
    ];
  }),
];

/** UAL name → the VRM's own node, for every humanoid bone the model has. */
export function mapHumanoid(node: Lookup): Map<string, THREE.Object3D> {
  const out = new Map<string, THREE.Object3D>();
  const put = (ual: string, bone: VRMHumanBoneName): void => {
    const object = node(bone);
    if (object) out.set(ual, object);
  };
  for (const [ual, bone] of CENTRE) put(ual, bone);
  const torso = TORSO.filter((bone) => node(bone));
  TORSO_SLOTS[torso.length]?.forEach((slot, i) => put(slot, torso[i]));
  for (const [ual, bone] of SIDED) {
    put(`${ual}_l`, `left${bone}` as VRMHumanBoneName);
    put(`${ual}_r`, `right${bone}` as VRMHumanBoneName);
  }
  return out;
}
