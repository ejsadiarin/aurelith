import * as THREE from 'three';
import { AT, type Pose } from './pose';
import { Frame, PoseRig } from './PoseRig';

const _q = new THREE.Quaternion();
const _t = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _one = new THREE.Quaternion();
const _fingers = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _hold = new THREE.Vector3();

/** The Warden's: a sword hand, a claw that can take the grip as well, plates that ride on the arms. */
export class WardenRig extends PoseRig {
  private readonly clawFrame = new Frame(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0));

  override apply(p: Pose): void {
    this.trunk(p);
    this.bend('jaw', p[AT.jaw] * 0.52, 0, 0);

    // The sword hand: the wrist goes where the grip has to be.
    _fingers.set(p[AT.blade], p[AT.blade + 1], p[AT.blade + 2]).normalize();
    _palm.set(p[AT.edge], p[AT.edge + 1], p[AT.edge + 2]);
    const sword = this.swordFrame.to(_fingers, _palm, new2(0));
    _hold.set(p[AT.handR], p[AT.handR + 1], p[AT.handR + 2]);
    _t.copy(this.gripFromHand).applyQuaternion(sword);
    _y2.copy(_hold).sub(_t);
    this.reach(this.arms.r, _y2, _pole.set(p[AT.elbowR], p[AT.elbowR + 1], p[AT.elbowR + 2]));
    this.face(this.arms.r.end, sword);
    this.place('sword', _one);

    // The claw: free, or on the grip above the other hand.
    const claw = this.clawFrame.to(_fingers.set(p[AT.fingers], p[AT.fingers + 1], p[AT.fingers + 2]), _palm.set(p[AT.palm], p[AT.palm + 1], p[AT.palm + 2]), new2(1));
    _y2.set(p[AT.handL], p[AT.handL + 1], p[AT.handL + 2]);
    const grip = Math.min(1, Math.max(0, p[AT.grip]));
    if (grip > 0.001) {
      const grasp = this.joints.get('sword')!;
      _d2.set(0, 0, 1).applyQuaternion(grasp.turn);
      // Its palm lies on the grip from its own side.
      _palm.set(-1, -0.15, -0.2).addScaledVector(_d2, -_d2.dot(_palm)).normalize();
      _fingers.crossVectors(_palm, _d2);
      if (_fingers.z < 0) _fingers.negate();
      claw.slerp(this.clawFrame.to(_fingers, _palm, new2(2)), grip);
      _hold.copy(grasp.pos).addScaledVector(_d2, -1.0).addScaledVector(_palm, -0.42).addScaledVector(_fingers, -0.42);
      _y2.lerp(_hold, grip);
    }
    this.reach(this.arms.l, _y2, _pole.set(p[AT.elbowL], p[AT.elbowL + 1], p[AT.elbowL + 2]));
    this.face(this.arms.l.end, claw);
    const curl = p[AT.curl];
    for (let i = 0; i < 4; i++) {
      const k = i === 3 ? 0.6 : 1;
      this.bend(`claw_${i}1`, i === 3 ? -0.3 * curl : (i - 1) * 0.16 * (1 - curl), 0, -curl * 1.0 * k + 0.15);
      this.bend(`claw_${i}2`, 0, 0, -curl * 1.25 * k + 0.1);
    }
    for (const s of ['l', 'r'] as const) {
      // The pauldron rides up with the arm, not all the way.
      const arm = this.arms[s].upper;
      this.place(`pauldron_${s}`, _q.copy(_one).slerp(arm.bone.quaternion, 0.42));
    }
    this.stand(p);
  }
}

const _y2 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const pool = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const new2 = (i: number): THREE.Quaternion => pool[i];
