import * as THREE from 'three';
import { AT, type Pose } from './pose';

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _t = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _one = new THREE.Quaternion();
const _fingers = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _hold = new THREE.Vector3();

interface Joint {
  bone: THREE.Object3D;
  parent: Joint | null;
  /** From its parent, and from the ground, at rest. */
  offset: THREE.Vector3;
  rest: THREE.Vector3;
  /** Where and how it is now, in the Warden's own space. */
  pos: THREE.Vector3;
  turn: THREE.Quaternion;
}

/** The turn that takes one pair of directions (unit, then roughly square to it) onto another. */
class Frame {
  private readonly from = new THREE.Matrix4();

  constructor(along: THREE.Vector3, across: THREE.Vector3) {
    basis(along, across, this.from);
    this.from.transpose();
  }

  to(along: THREE.Vector3, across: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    return out.setFromRotationMatrix(basis(along, across, _m).multiply(this.from));
  }
}

function basis(along: THREE.Vector3, across: THREE.Vector3, out: THREE.Matrix4): THREE.Matrix4 {
  _x.copy(along).normalize();
  _z.crossVectors(_x, across);
  if (_z.lengthSq() < 1e-8) _z.crossVectors(_x, Math.abs(_x.y) < 0.9 ? _y.set(0, 1, 0) : _y.set(1, 0, 0));
  _z.normalize();
  _y.crossVectors(_z, _x);
  return out.makeBasis(_x, _y, _z);
}

interface Limb {
  upper: Joint;
  lower: Joint;
  end: Joint;
  a: number;
  b: number;
  upperFrame: Frame;
  lowerFrame: Frame;
}

/** Turns a pose into joints: the spine by its angles, arms and legs by where their ends must be. */
export class WardenRig {
  private readonly joints = new Map<string, Joint>();
  private readonly arms: Record<'l' | 'r', Limb>;
  private readonly legs: Record<'l' | 'r', Limb>;
  private readonly swordFrame = new Frame(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));
  private readonly clawFrame = new Frame(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0));
  private readonly gripFromHand = new THREE.Vector3();

  constructor(bones: ReadonlyMap<string, THREE.Object3D>) {
    const add = (name: string): Joint => {
      const known = this.joints.get(name);
      if (known) return known;
      const bone = bones.get(name);
      if (!bone) throw new Error(`the Warden has no bone ${name}`);
      const parent = bone.parent && bones.has(bone.parent.name) ? add(bone.parent.name) : null;
      const offset = bone.position.clone();
      const rest = parent ? parent.rest.clone().add(offset) : offset.clone();
      const joint: Joint = { bone, parent, offset, rest, pos: rest.clone(), turn: new THREE.Quaternion() };
      this.joints.set(name, joint);
      return joint;
    };
    for (const name of bones.keys()) add(name);
    const limb = (names: [string, string, string], pole: THREE.Vector3): Limb => {
      const [upper, lower, end] = names.map((n) => this.joints.get(n)!);
      const u = lower.rest.clone().sub(upper.rest);
      const l = end.rest.clone().sub(lower.rest);
      return { upper, lower, end, a: u.length(), b: l.length(), upperFrame: new Frame(u, pole), lowerFrame: new Frame(l, pole) };
    };
    const back = new THREE.Vector3(0, 0, -1);
    const ahead = new THREE.Vector3(0, 0, 1);
    this.arms = { l: limb(['upperarm_l', 'lowerarm_l', 'hand_l'], back), r: limb(['upperarm_r', 'lowerarm_r', 'hand_r'], back) };
    this.legs = { l: limb(['thigh_l', 'calf_l', 'foot_l'], ahead), r: limb(['thigh_r', 'calf_r', 'foot_r'], ahead) };
    this.gripFromHand.copy(this.joints.get('sword')!.rest).sub(this.joints.get('hand_r')!.rest);
  }

  joint(name: string): Joint {
    return this.joints.get(name)!;
  }

  private place(name: string, local: THREE.Quaternion): Joint {
    const j = this.joints.get(name)!;
    j.bone.quaternion.copy(local);
    if (j.parent) {
      j.turn.multiplyQuaternions(j.parent.turn, local);
      j.pos.copy(j.offset).applyQuaternion(j.parent.turn).add(j.parent.pos);
    } else {
      j.turn.copy(local);
      j.pos.copy(j.offset);
    }
    return j;
  }

  /** The same by its turn in the Warden's space. */
  private face(j: Joint, turn: THREE.Quaternion): void {
    j.turn.copy(turn);
    j.bone.quaternion.copy(j.parent ? _q2.copy(j.parent.turn).invert().multiply(turn) : turn);
    if (j.parent) j.pos.copy(j.offset).applyQuaternion(j.parent.turn).add(j.parent.pos);
  }

  private bend(name: string, pitch: number, yaw: number, roll: number): Joint {
    return this.place(name, _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ')));
  }

  /** Two bones to a point, the joint between them toward `pole`. */
  private reach(limb: Limb, target: THREE.Vector3, pole: THREE.Vector3): void {
    const { upper, lower, a, b } = limb;
    upper.pos.copy(upper.offset).applyQuaternion(upper.parent!.turn).add(upper.parent!.pos);
    _d.subVectors(target, upper.pos);
    const far = a + b - 0.015;
    const d = Math.min(Math.max(_d.length(), Math.abs(a - b) + 0.05), far);
    _d.normalize();
    _c.copy(pole).addScaledVector(_d, -pole.dot(_d));
    if (_c.lengthSq() < 1e-6) _c.set(0, 0, 1).addScaledVector(_d, -_d.z);
    _c.normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    // The joint, then the end.
    _a.copy(upper.pos).addScaledVector(_d, along).addScaledVector(_c, out);
    _b.copy(upper.pos).addScaledVector(_d, d);
    _t.subVectors(_a, upper.pos);
    this.face(upper, limb.upperFrame.to(_t, _c, _q));
    _t.subVectors(_b, _a);
    this.face(lower, limb.lowerFrame.to(_t, _c, _q));
  }

  apply(p: Pose): void {
    const root = this.joints.get('root')!;
    root.turn.identity();
    root.pos.copy(root.offset);
    const pelvis = this.joints.get('pelvis')!;
    this.bend('pelvis', p[AT.hipTurn], p[AT.hipTurn + 1], p[AT.hipTurn + 2]);
    pelvis.pos.x += p[AT.hip];
    pelvis.pos.y += p[AT.hip + 1];
    pelvis.pos.z += p[AT.hip + 2];
    pelvis.bone.position.copy(pelvis.pos).sub(root.pos);
    const [cp, cy, cr] = [p[AT.chest], p[AT.chest + 1], p[AT.chest + 2]];
    this.bend('spine_01', cp * 0.3, cy * 0.25, cr * 0.3);
    this.bend('spine_02', cp * 0.38, cy * 0.35, cr * 0.35);
    this.bend('spine_03', cp * 0.32, cy * 0.4, cr * 0.35);
    this.bend('neck_01', p[AT.head] * 0.45, p[AT.head + 1] * 0.45, p[AT.head + 2] * 0.4);
    this.bend('Head', p[AT.head] * 0.55, p[AT.head + 1] * 0.55, p[AT.head + 2] * 0.6);
    this.bend('jaw', p[AT.jaw] * 0.52, 0, 0);
    this.bend('clavicle_r', 0, p[AT.shoulderR + 1] * 0.6, -p[AT.shoulderR] * 0.62);
    this.bend('clavicle_l', 0, -p[AT.shoulderL + 1] * 0.6, p[AT.shoulderL] * 0.62);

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
      const at = s === 'l' ? AT.footL : AT.footR;
      const leg = this.legs[s];
      const yaw = p[at + 3];
      _y2.set(p[at], leg.end.rest.y + p[at + 1], p[at + 2]);
      this.reach(leg, _y2, _pole.set(Math.sin(yaw) + (s === 'l' ? 0.22 : -0.22), 0.05, Math.cos(yaw)));
      this.face(leg.end, _q.setFromEuler(_e.set(p[at + 4], yaw, 0, 'YXZ')));
      this.bend(`ball_${s}`, -Math.max(0, p[at + 4]) * 0.72, 0, 0);
    }
  }
}

const _y2 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const pool = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const new2 = (i: number): THREE.Quaternion => pool[i];
