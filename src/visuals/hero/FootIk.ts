/**
 * Terrain foot IK for the skinned hero (#11 Part B).
 *
 * Clips are authored on flat ground at the root's height. Each frame this
 * samples the ground under both feet, lowers the pelvis by the larger
 * downward offset, solves an analytic two-bone IK (bend plane kept from the
 * animated knee) so each ankle lands at its own ground height, tilts planted
 * feet to the surface normal, and locks every planted foot in world space for
 * its stance (idle or moving), so gait blends and turning can't skate it.
 */
import * as THREE from 'three';
import { clamp, damp } from '../characters/ProceduralKit';

export type GroundSampler = (x: number, z: number) => number;

interface Leg {
  thigh: THREE.Bone;
  calf: THREE.Bone;
  foot: THREE.Bone;
  ball: THREE.Bone | null;
  /** Locked ankle position (world) while idle. */
  lock: THREE.Vector3;
  locked: boolean;
  lockW: number;
  /** Smoothed ground offset (m) under this foot vs the root plane. */
  offset: number;
  /** Last foot-to-ground clearance after IK (debug/metrics). */
  clearance: number;
  /** Last toe-ball-to-ground clearance after IK (slide metrics). */
  ballClearance: number;
  /** Toe-ball forward coordinate in hero space last frame (stance detection). */
  prevZ: number;
}

export interface FootIkInput {
  /** 0..1: feet on the ground (not airborne, flying or lying down). */
  weight: number;
  /** Standing still: lock planted feet. */
  idle: boolean;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _n = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _foot = new THREE.Quaternion();
const _root = new THREE.Vector3();

/** Feet higher than this above their ground are swinging, not planted. */
const PLANT_HEIGHT = 0.06;

export class FootIk {
  private readonly legs: Leg[] = [];
  /** #17: called when a moving foot plants (side 0 left, 1 right; world toe-ball). */
  onPlant: ((side: number, at: THREE.Vector3) => void) | null = null;
  private readonly pelvis: THREE.Bone | null;
  private weight = 0;
  private pelvisDrop = 0;
  /** Ankle height above the sole when the foot is flat (bind pose). */
  private readonly ankleRest: number;
  /** Toe-ball height above the sole plane in bind pose. */
  private readonly ballRest: number;
  ground: GroundSampler | null = null;

  constructor(
    private readonly model: THREE.Object3D,
    bones: Map<string, THREE.Bone>,
  ) {
    this.pelvis = bones.get('pelvis') ?? null;
    for (const side of ['l', 'r'] as const) {
      const thigh = bones.get(`thigh_${side}`);
      const calf = bones.get(`calf_${side}`);
      const foot = bones.get(`foot_${side}`);
      if (!thigh || !calf || !foot) continue;
      this.legs.push({ thigh, calf, foot, ball: bones.get(`ball_${side}`) ?? null, lock: new THREE.Vector3(), locked: false, lockW: 0, offset: 0, clearance: 0, ballClearance: 0, prevZ: 0 });
    }
    model.updateMatrixWorld(true);
    const base = model.getWorldPosition(new THREE.Vector3()).y;
    const foot = this.legs[0]?.foot;
    const ball = this.legs[0]?.ball;
    this.ankleRest = foot ? foot.getWorldPosition(new THREE.Vector3()).y - base : 0.085;
    this.ballRest = ball ? ball.getWorldPosition(new THREE.Vector3()).y - base : 0.03;
  }

  /** Bones this solver writes (the graph restores them before each mixer pass). */
  get touched(): THREE.Bone[] {
    const out: THREE.Bone[] = [];
    if (this.pelvis) out.push(this.pelvis);
    for (const leg of this.legs) out.push(leg.thigh, leg.calf, leg.foot);
    return out;
  }

  /** Foot clearances (m above the ground under each sole) after the last solve. */
  get clearances(): number[] {
    return this.legs.map((leg) => leg.clearance);
  }

  /** Toe-ball clearances: the contact point while a foot is planted. */
  get ballClearances(): number[] {
    return this.legs.map((leg) => leg.ballClearance);
  }

  update(dt: number, input: FootIkInput): void {
    const ground = this.ground;
    this.weight = damp(this.weight, ground ? clamp(input.weight, 0, 1) : 0, 10, dt);
    if (!ground || !this.pelvis || this.legs.length < 2) return;
    this.model.updateMatrixWorld(true);
    this.model.getWorldPosition(_root);
    const rootY = _root.y;

    // Ground offsets under each foot (sole = ankle minus its rest height).
    let lowest = 0;
    for (const leg of this.legs) {
      leg.foot.getWorldPosition(_a);
      let g = ground(_a.x, _a.z);
      if (leg.ball) {
        leg.ball.getWorldPosition(_b);
        g = Math.max(g, ground(_b.x, _b.z));
      }
      leg.offset = damp(leg.offset, clamp(g - rootY, -0.6, 0.6), 24, dt);
      lowest = Math.min(lowest, leg.offset);
    }
    this.pelvisDrop = damp(this.pelvisDrop, lowest * this.weight, 16, dt);
    if (this.weight < 0.001) {
      for (const leg of this.legs) leg.clearance = this.clearance(leg, ground);
      return;
    }

    // Lower the pelvis so the downhill leg can reach.
    if (Math.abs(this.pelvisDrop) > 1e-4 && this.pelvis.parent) {
      this.pelvis.getWorldPosition(_a);
      _a.y += this.pelvisDrop;
      this.pelvis.parent.worldToLocal(_a);
      this.pelvis.position.copy(_a);
      this.pelvis.updateMatrixWorld(true);
    }

    for (const leg of this.legs) {
      leg.foot.getWorldPosition(_c);
      // Animated ankle height above the flat plane (lift during swing survives).
      const lift = _c.y - this.pelvisDrop - rootY;
      _t.set(_c.x, rootY + leg.offset + lift, _c.z);

      // Stance detection on the toe-ball: low, and travelling backward relative
      // to the body (a swinging foot moves forward). Idle feet are always stance.
      const ball = leg.ball ?? leg.foot;
      ball.getWorldPosition(_b);
      const ballLift = _b.y - this.pelvisDrop - rootY;
      this.model.worldToLocal(_n.copy(_b));
      const vz = dt > 0 ? (_n.z - leg.prevZ) / dt : 0;
      leg.prevZ = _n.z;
      const low = ballLift < this.ballRest + (input.idle ? 0.06 : 0.04);
      const planted = low && (input.idle || vz < 0.25);

      // Stance lock: a planted toe-ball holds its world position until the
      // clip lifts it (or, idling, until the body turns or drifts too far), so
      // gait blends and speed changes can't skate it.
      const wantLock = planted && this.weight > 0.5;
      if (wantLock && !leg.locked && leg.lockW < 0.05) {
        leg.lock.copy(_b);
        leg.locked = true;
        leg.lockW = 1;
        // #17: a foot-plant while moving is a footstep.
        if (!input.idle) this.onPlant?.(leg === this.legs[0] ? 0 : 1, _b);
      }
      const reach = input.idle ? 0.22 : 0.45;
      const dx = leg.lock.x - _b.x;
      const dz = leg.lock.z - _b.z;
      // Hold until the foot lifts (or overreaches), so the catch-up to the
      // animated pose always happens in the air, never as a slide.
      if (leg.locked && (!low || this.weight <= 0.5 || Math.hypot(dx, dz) > reach)) leg.locked = false;
      // Release quickly as the foot lifts: the catch-up happens mid-swing.
      leg.lockW = leg.locked ? 1 : Math.max(0, leg.lockW - dt * 16);
      if (leg.lockW > 0.001) {
        _t.x += dx * leg.lockW;
        _t.z += dz * leg.lockW;
      }

      // Blend toward the animated ankle by the IK weight.
      _t.lerpVectors(_c, _t, this.weight);
      leg.foot.getWorldQuaternion(_foot);
      this.solve(leg, _t);

      // Keep the animated foot orientation, tilted to the ground when planted.
      if (low) {
        const tilt = this.weight * (1 - clamp((lift - this.ankleRest) / PLANT_HEIGHT, 0, 1));
        this.normal(_t.x, _t.z, ground, _n);
        _q.setFromUnitVectors(_up, _n);
        _q2.identity().slerp(_q, tilt);
        _foot.premultiply(_q2);
      }
      this.setWorldQuaternion(leg.foot, _foot);
      leg.clearance = this.clearance(leg, ground);
    }
  }

  /** Analytic two-bone IK in world space; the bend plane comes from the animated knee. */
  private solve(leg: Leg, target: THREE.Vector3): void {
    leg.thigh.getWorldPosition(_a);
    leg.calf.getWorldPosition(_b);
    leg.foot.getWorldPosition(_c);
    const l1 = _a.distanceTo(_b);
    const l2 = _b.distanceTo(_c);
    _axis.subVectors(target, _a);
    let d = _axis.length();
    if (d < 1e-5) return;
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    _axis.normalize();
    target.copy(_a).addScaledVector(_axis, d);
    _bend.subVectors(_b, _a);
    _bend.addScaledVector(_axis, -_bend.dot(_axis));
    if (_bend.lengthSq() < 1e-8) {
      // Straight leg: bend the knee forward (toward the toes).
      leg.foot.getWorldDirection(_bend);
      _bend.addScaledVector(_axis, -_bend.dot(_axis));
    }
    _bend.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    _knee.copy(_a).addScaledVector(_axis, along).addScaledVector(_bend, height);

    this.rotateToward(leg.thigh, _from.subVectors(_b, _a), _to.subVectors(_knee, _a));
    leg.calf.getWorldPosition(_b);
    leg.foot.getWorldPosition(_c);
    this.rotateToward(leg.calf, _from.subVectors(_c, _b), _to.subVectors(target, _b));
  }

  /** Rotate `bone` (in world space) so direction `from` points along `to`. */
  private rotateToward(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3): void {
    if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
    _q.setFromUnitVectors(from.normalize(), to.normalize());
    bone.getWorldQuaternion(_q2);
    _q2.premultiply(_q);
    this.setWorldQuaternion(bone, _q2);
  }

  private setWorldQuaternion(bone: THREE.Bone, world: THREE.Quaternion): void {
    const parent = bone.parent;
    if (!parent) return;
    parent.getWorldQuaternion(_q);
    bone.quaternion.copy(_q.invert().multiply(world));
    bone.updateMatrixWorld(true);
  }

  private normal(x: number, z: number, ground: GroundSampler, out: THREE.Vector3): THREE.Vector3 {
    const e = 0.18;
    const dx = ground(x + e, z) - ground(x - e, z);
    const dz = ground(x, z + e) - ground(x, z - e);
    return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }

  private clearance(leg: Leg, ground: GroundSampler): number {
    leg.foot.getWorldPosition(_c);
    let sole = _c.y - this.ankleRest - ground(_c.x, _c.z);
    if (leg.ball) {
      leg.ball.getWorldPosition(_b);
      leg.ballClearance = _b.y - this.ballRest - ground(_b.x, _b.z);
      sole = Math.min(sole, leg.ballClearance);
    }
    return sole;
  }
}
