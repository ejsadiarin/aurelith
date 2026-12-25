import * as THREE from 'three';
import { AT, type Pose } from './pose';
import { PoseRig } from './PoseRig';

/** From the hand on the scabbard to its mouth, from the hand on the sword to its guard, and the blade (m). */
const MOUTH = 0.163;
const GUARD = 0.092;
const LONG = 1.66;

const _q = new THREE.Quaternion();
const _saya = new THREE.Quaternion();
const _sword = new THREE.Quaternion();
const _home = new THREE.Quaternion();
const _along = new THREE.Vector3();
const _edge = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _at = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _one = new THREE.Quaternion();

/** The Blade's: a sword in one hand, its scabbard in the other, and the one going into the other. */
export class BladeRig extends PoseRig {
  private readonly holdFromHand = new THREE.Vector3();

  constructor(bones: ReadonlyMap<string, THREE.Object3D>) {
    super(bones);
    this.holdFromHand.copy(this.joints.get('saya')!.rest).sub(this.joints.get('hand_l')!.rest);
  }

  override apply(p: Pose): void {
    this.trunk(p);
    // The scabbard first: the sword may have to follow it.
    this.swordFrame.to(_along.fromArray(p, AT.fingers).normalize(), _edge.fromArray(p, AT.palm), _saya);
    _at.copy(this.holdFromHand).applyQuaternion(_saya);
    _grip.fromArray(p, AT.handL).sub(_at);
    this.reach(this.arms.l, _grip, _pole.fromArray(p, AT.elbowL));
    this.face(this.arms.l.end, _saya);
    const saya = this.place('saya', _one);

    this.swordFrame.to(_along.fromArray(p, AT.blade).normalize(), _edge.fromArray(p, AT.edge), _sword);
    _grip.fromArray(p, AT.handR);
    const held = Math.min(1, Math.max(0, p[AT.sheathe]));
    if (held > 0.001) {
      _along.set(0, 0, 1).applyQuaternion(saya.turn);
      _edge.set(0, -1, 0).applyQuaternion(saya.turn);
      _at.copy(saya.pos).addScaledVector(_along, MOUTH + GUARD + (1 - Math.min(1, p[AT.depth])) * LONG);
      _grip.lerp(_at, held);
      this.swordFrame.to(_along.negate(), _edge, _home);
      _sword.slerp(_home, held);
    }
    _at.copy(this.gripFromHand).applyQuaternion(_sword);
    this.reach(this.arms.r, _grip.sub(_at), _pole.fromArray(p, AT.elbowR));
    this.face(this.arms.r.end, _sword);
    this.place('sword', _one);
    // The brim sits a little low over the face, and over one ear.
    this.place('hat', _q.setFromEuler(HAT));
    this.stand(p);
  }
}
const HAT = new THREE.Euler(0.11, 0, -0.09);
