/**
 * Stunned: the head hangs and rolls, the body sways round its feet, and the
 * free hands hold the head. Goes on top of whatever clip plays, on the heroes
 * and on the Hollow alike (one skeleton, UAL names).
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import { layHand, type HandBones } from '../hero/PetHand';
import { reach } from '../hero/WeaponPose';

/** Radians a second of the reeling. */
const PACE = 4;
const BENT = [['spine_02', 0.26], ['spine_03', 0.26], ['Head', 0.62]] as const;

const _root = new THREE.Quaternion();
const _head = new THREE.Vector3();
const _neck = new THREE.Vector3();
const _up = new THREE.Vector3();
const _side = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _goal = new THREE.Vector3();
const _wrist = new THREE.Vector3();
const _fingers = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _was = new THREE.Quaternion();

interface Side {
  sign: number;
  bones: HandBones;
  weight: number;
}

export class DizzyPose {
  /** 0 steady … 1 reeling. */
  weight = 0;
  private readonly bent: { bone: THREE.Object3D; share: number; was: THREE.Quaternion }[] = [];
  private readonly sides: Side[] = [];
  private readonly arms: { bone: THREE.Object3D; was: THREE.Quaternion }[] = [];
  private readonly head: THREE.Object3D | undefined;
  private readonly neck: THREE.Object3D | undefined;
  private laid = false;

  constructor(bone: (name: string) => THREE.Object3D | undefined) {
    for (const [name, share] of BENT) {
      const b = bone(name);
      if (b) this.bent.push({ bone: b, share, was: new THREE.Quaternion() });
    }
    this.head = bone('Head');
    this.neck = bone('neck_01');
    for (const s of ['l', 'r'] as const) {
      const of = (name: string): THREE.Bone | undefined => bone(`${name}_${s}`) as THREE.Bone | undefined;
      const bones: HandBones = { upper: of('upperarm'), lower: of('lowerarm'), hand: of('hand'), index: of('index_01'), middle: of('middle_01'), pinky: of('pinky_01') };
      this.sides.push({ sign: s === 'l' ? 1 : -1, bones, weight: 0 });
      for (const b of [bones.upper, bones.lower, bones.hand]) if (b) this.arms.push({ bone: b, was: new THREE.Quaternion() });
    }
  }

  /** Give the bones back as the clip had them. Before the clip moves on, where it does not write every bone every frame. */
  lift(): void {
    if (!this.laid) return;
    this.laid = false;
    for (const { bone, was } of this.bent) bone.quaternion.copy(was);
    for (const { bone, was } of this.arms) bone.quaternion.copy(was);
  }

  /** `size`: the body's height over 1.7 m. `left`, `right`: that hand is free to hold the head. */
  lay(dt: number, on: boolean, clock: number, root: THREE.Object3D, size: number, left: boolean, right: boolean): void {
    this.weight = damp(this.weight, on ? 1 : 0, on ? 9 : 6, dt);
    if (this.weight < 0.01) {
      for (const side of this.sides) side.weight = 0;
      return;
    }
    this.laid = true;
    for (const { bone, was } of this.arms) was.copy(bone.quaternion);
    for (const { bone, share, was } of this.bent) {
      was.copy(bone.quaternion);
      bone.rotateX(this.weight * share * (0.6 + 0.3 * Math.sin(clock * PACE)));
      bone.rotateZ(this.weight * share * 0.62 * Math.cos(clock * PACE));
    }
    const { head, neck } = this;
    if (!head || !neck) return;
    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(_root);
    head.getWorldPosition(_head);
    neck.getWorldPosition(_neck);
    _up.subVectors(_head, _neck).normalize();
    _side.set(1, 0, 0).applyQuaternion(_root);
    _side.addScaledVector(_up, -_side.dot(_up)).normalize();
    _fwd.crossVectors(_side, _up).normalize();
    for (const side of this.sides) {
      side.weight = damp(side.weight, on && (side.sign > 0 ? left : right) ? 1 : 0, 8, dt);
      const { upper, lower, hand } = side.bones;
      const w = side.weight * side.weight * (3 - 2 * side.weight);
      if (w < 0.01 || !upper || !lower || !hand) continue;
      hand.getWorldQuaternion(_was);
      hand.getWorldPosition(_wrist);
      // The palm at the temple, the fingers up and back into the hair.
      _palm.copy(_side).multiplyScalar(-side.sign).addScaledVector(_fwd, -0.35).normalize();
      _fingers.copy(_up).addScaledVector(_fwd, -0.35).addScaledVector(_side, -0.25 * side.sign).normalize();
      _goal.copy(_head).addScaledVector(_up, 0.1 * size).addScaledVector(_side, side.sign * 0.115 * size).addScaledVector(_fwd, 0.055 * size);
      _goal.addScaledVector(_fingers, -0.075 * size);
      _goal.lerpVectors(_wrist, _goal, w);
      _pole.set(0.75 * side.sign, -0.55, 0.35).normalize().applyQuaternion(_root);
      reach(upper, lower, hand, _goal, _pole);
      layHand(side.bones, _was, _fingers, _palm, w, side.sign);
    }
  }
}
