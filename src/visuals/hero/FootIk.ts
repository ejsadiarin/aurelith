/**
 * Terrain foot IK for the skinned hero (#11 Part B).
 *
 * Clips are authored on flat ground at the root's height. Each frame this
 * samples the ground under both feet, lowers the pelvis by the larger
 * downward offset, solves an analytic two-bone IK (bend plane kept from the
 * animated knee) so each ankle lands at its own ground height, tilts planted
 * feet to the surface normal, and locks every planted foot in world space for
 * its stance, so gait blends and turning can't skate it. Standing, a foot whose
 * pose has moved away lifts and steps to it instead of sliding (#76).
 */
import * as THREE from 'three';
import { spring, stepSpring, type Spring } from '../anim/springs';
import { clamp, damp } from '../characters/ProceduralKit';

export type GroundSampler = (x: number, z: number) => number;

interface Leg {
  thigh: THREE.Bone;
  calf: THREE.Bone;
  foot: THREE.Bone;
  ball: THREE.Bone | null;
  /** Where the toe-ball stands (world) and which way the foot points, while locked. */
  lock: THREE.Vector3;
  lockYaw: number;
  locked: boolean;
  /** Offset of the shown toe-ball from the animated one; springs home after a release. */
  offX: Spring;
  offZ: Spring;
  offYaw: Spring;
  /** Standing re-step: progress 0..1 (−1 none), its length, height and start. */
  step: number;
  stepTime: number;
  stepLift: number;
  from: THREE.Vector3;
  fromYaw: number;
  /** Extra lift while the foot travels close to the ground, m. */
  skim: number;
  /** Inverse of the foot's bind rotation in hero space. */
  bindInverse: THREE.Quaternion;
  /** Smoothed ground offset (m) under this foot vs the root plane. */
  offset: number;
  /** Last foot-to-ground clearance after IK (debug/metrics). */
  clearance: number;
  /** Last toe-ball-to-ground clearance after IK (slide metrics). */
  ballClearance: number;
  /** Animated toe-ball last frame: hero space (stance detection) and world (its speed). */
  prev: THREE.Vector3;
  prevWorld: THREE.Vector3;
  seen: boolean;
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
const _travel = new THREE.Vector3();
const _ahead = new THREE.Vector3();

/** Feet higher than this above their ground are swinging, not planted. */
const PLANT_HEIGHT = 0.06;

/** Standing: a foot this far (m) or this turned (rad) from its pose steps back to it. */
const STEP_ERROR = 0.07;
const STEP_TURN = 0.6;
/** Least height (m) of a foot that is travelling over the ground. */
const SKIM_CLEARANCE = 0.055;
/** Release spring of a foot leaving the ground, Hz. */
const RELEASE_HZ = 4.5;
/** Least the knee leads the hip–ankle line toward the toes when picking the bend plane, m. */
const KNEE_GIVE = 0.05;
/** Most a planted foot may twist against its pose while the body turns over it. */
const MAX_TWIST = 0.7;
/**
 * #125: the body turning faster than this (rad/s) takes its legs along: the feet
 * step round under the hips, one and then the other, instead of staying planted
 * until the turn is over.
 */
const TURNING = 2.2;
const TURN_STEP = 0.1;
const TURN_TWIST = 0.42;
const TURN_ERROR = 0.05;
const TURN_RELEASE_HZ = 11;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (u: number): number => u * u * (3 - 2 * u);

export class FootIk {
  private readonly legs: Leg[] = [];
  /** #17: called when a moving foot plants (side 0 left, 1 right; world toe-ball). */
  onPlant: ((side: number, at: THREE.Vector3) => void) | null = null;
  private readonly pelvis: THREE.Bone | null;
  private weight = 0;
  /** The pose has its feet on the ground (not fading out of it). */
  private planting = false;
  private readonly lastRoot = new THREE.Vector3();
  /** Unit travel direction in hero space. */
  private readonly travel = new THREE.Vector3(0, 0, 1);
  private pelvisDrop = 0;
  private lastYaw = Number.NaN;
  /** The body is turning: hold on for a moment after it ends, until both feet are under it. */
  private turning = 0;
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
      this.legs.push({ thigh, calf, foot, ball: bones.get(`ball_${side}`) ?? null, lock: new THREE.Vector3(), lockYaw: 0, locked: false, offX: spring(), offZ: spring(), offYaw: spring(), step: -1, stepTime: 0.2, stepLift: 0.05, from: new THREE.Vector3(), fromYaw: 0, skim: 0, bindInverse: new THREE.Quaternion(), offset: 0, clearance: 0, ballClearance: 0, prev: new THREE.Vector3(), prevWorld: new THREE.Vector3(), seen: false });
    }
    model.updateMatrixWorld(true);
    model.getWorldQuaternion(_q2);
    for (const leg of this.legs) leg.bindInverse.copy(leg.foot.getWorldQuaternion(_q)).premultiply(_q.copy(_q2).invert()).invert();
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

  /** #125: how far each foot points away from its pose, radians (the hips lead by this much). */
  get twists(): number[] {
    return this.legs.map((leg) => leg.offYaw.x * this.weight);
  }

  update(dt: number, input: FootIkInput): void {
    const ground = this.ground;
    this.model.getWorldQuaternion(_q);
    _n.set(0, 0, 1).applyQuaternion(_q);
    const facing = Math.atan2(_n.x, _n.z);
    const rate = dt > 0 && !Number.isNaN(this.lastYaw) ? Math.abs(wrap(facing - this.lastYaw)) / dt : 0;
    this.lastYaw = facing;
    const behind = input.idle && this.legs.some((leg) => leg.step >= 0 || Math.abs(leg.offYaw.x) > TURN_TWIST / 2);
    if (rate > TURNING) this.turning = 0.12;
    else if (!behind) this.turning = Math.max(0, this.turning - dt);
    const wanted = ground ? clamp(input.weight, 0, 1) : 0;
    this.planting = wanted > 0;
    // Feet meet the ground quickly on a landing and let go of it gently.
    this.weight = damp(this.weight, wanted, wanted > this.weight ? 20 : 10, dt);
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
      this.lastRoot.copy(_root);
      for (const leg of this.legs) {
        this.forget(leg);
        leg.clearance = this.clearance(leg, ground);
      }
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

    // Direction of travel in hero space, from the root's own movement.
    _travel.subVectors(_root, this.lastRoot);
    this.lastRoot.copy(_root);
    _travel.y = 0;
    const moved = dt > 0 ? _travel.length() / dt : 0;
    if (moved > 40) for (const leg of this.legs) this.forget(leg);
    if (moved > 0.4 && moved <= 40) {
      this.model.getWorldQuaternion(_q).invert();
      this.travel.copy(_travel.normalize().applyQuaternion(_q)).setY(0).normalize();
    } else if (moved < 0.05) this.travel.set(0, 0, 1);

    for (const leg of this.legs) {
      leg.foot.getWorldPosition(_c);
      // Animated ankle height above the flat plane (lift during swing survives).
      const lift = _c.y - this.pelvisDrop - rootY;
      _t.set(_c.x, rootY + leg.offset + lift, _c.z);

      // Stance detection on the toe-ball: low, and travelling against the body's
      // own movement (a swinging foot overtakes it). Idle feet are always stance.
      const ball = leg.ball ?? leg.foot;
      ball.getWorldPosition(_b);
      const ballLift = _b.y - this.pelvisDrop - rootY;
      this.model.worldToLocal(_n.copy(_b));
      const along = dt > 0 && leg.seen ? _n.sub(leg.prev).dot(this.travel) / dt : 0;
      this.model.worldToLocal(leg.prev.copy(_b));
      const vx = dt > 0 && leg.seen ? (_b.x - leg.prevWorld.x) / dt : 0;
      const vz = dt > 0 && leg.seen ? (_b.z - leg.prevWorld.z) / dt : 0;
      leg.prevWorld.copy(_b);
      leg.seen = true;
      // Which way the foot points, read from its side axis: that stays level
      // however far the foot pitches.
      leg.foot.getWorldQuaternion(_q).multiply(leg.bindInverse);
      _n.set(1, 0, 0).applyQuaternion(_q);
      const yaw = Math.atan2(-_n.z, _n.x);
      const low = ballLift < this.ballRest + (input.idle ? 0.06 : 0.04);
      const planted = low && (input.idle || along < 0.25);

      let rise = 0;
      if (input.idle && this.weight > 0.5) rise = this.stand(leg, dt, yaw, Math.hypot(vx, vz), low);
      else {
        leg.step = -1;
        // Stance lock: a planted toe-ball holds its world position until the
        // clip lifts it, so gait blends and turns can't skate it.
        const spun = this.turning > 0 && (Math.abs(leg.offYaw.x) > TURN_TWIST || Math.hypot(leg.offX.x, leg.offZ.x) > TURN_ERROR * 2);
        if (planted && !spun && this.weight > 0.5 && !leg.locked && Math.hypot(leg.offX.x, leg.offZ.x) < 0.09) {
          leg.lock.set(_b.x + leg.offX.x, _b.y, _b.z + leg.offZ.x);
          leg.lockYaw = yaw + leg.offYaw.x;
          leg.locked = true;
          // #17: a foot-plant while moving is a footstep.
          if (!input.idle) this.onPlant?.(leg === this.legs[0] ? 0 : 1, _b);
        }
        // Hold until the foot lifts (or overreaches), so the catch-up to the
        // animated pose always happens in the air, never as a slide.
        if (leg.locked && (!low || spun || this.weight <= 0.5 || Math.hypot(leg.lock.x - _b.x, leg.lock.z - _b.z) > 0.34)) this.release(leg, vx, vz);
        if (leg.locked) this.hold(leg, yaw);
        else this.springHome(leg, dt);
      }

      // A foot that travels over the ground clears it instead of skimming it, and
      // a pose blended too low never sinks the toes in.
      const height = ballLift - this.ballRest;
      const skims = leg.locked || leg.step >= 0 ? 0 : clamp((Math.hypot(vx, vz) - 1.2) / 2.4, 0, 1) * (1 - clamp(height / 0.07, 0, 1));
      leg.skim = damp(leg.skim, skims * SKIM_CLEARANCE, 22, dt);
      rise += leg.skim + Math.max(0, -height - 0.006);

      // Swing the ankle around the toe-ball by the foot's twist, then carry both.
      const twist = leg.offYaw.x * this.weight;
      if (Math.abs(twist) > 1e-4) {
        _a.set(_t.x - _b.x, 0, _t.z - _b.z).applyAxisAngle(_up, twist);
        _t.x = _b.x + _a.x;
        _t.z = _b.z + _a.z;
      }
      _t.x += leg.offX.x;
      _t.z += leg.offZ.x;
      _t.y += rise;

      // Blend toward the animated ankle by the IK weight.
      _t.lerpVectors(_c, _t, this.weight);
      leg.foot.getWorldQuaternion(_foot);
      if (Math.abs(twist) > 1e-4) _foot.premultiply(_q.setFromAxisAngle(_up, twist));
      const heading = yaw + twist;
      this.solve(leg, _t, _ahead.set(Math.sin(heading), 0, Math.cos(heading)));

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

  /**
   * Standing: feet stay where they are; one whose pose has moved away (the
   * stance after a run, a turn in place, a lunge) lifts and steps to it. `_b`
   * is the animated toe-ball. Returns the step's lift.
   */
  private stand(leg: Leg, dt: number, yaw: number, speed: number, low: boolean): number {
    if (!low) {
      // The clip itself has the foot off the ground: follow it.
      if (leg.locked || leg.step >= 0) this.release(leg, 0, 0);
      leg.step = -1;
      this.springHome(leg, dt);
      return 0;
    }
    if (!leg.locked && leg.step < 0) {
      leg.lock.set(_b.x + leg.offX.x, _b.y, _b.z + leg.offZ.x);
      leg.lockYaw = yaw + leg.offYaw.x;
      leg.locked = true;
    }
    if (leg.step < 0) {
      const error = Math.hypot(leg.lock.x - _b.x, leg.lock.z - _b.z);
      const turn = Math.abs(wrap(leg.lockYaw - yaw));
      const other = this.legs[leg === this.legs[0] ? 1 : 0];
      const spinning = this.turning > 0;
      const free = other.step < 0 || other.step > (spinning ? 0.5 : 0.75) || error > 0.24;
      if ((error > (spinning ? TURN_ERROR : STEP_ERROR) || turn > (spinning ? TURN_TWIST / 2 : STEP_TURN)) && free) {
        leg.step = 0;
        leg.from.copy(leg.lock);
        // From where the foot is seen: a hold that ran out of twist has already turned some of the way.
        leg.fromYaw = yaw + clamp(wrap(leg.lockYaw - yaw), -MAX_TWIST, MAX_TWIST);
        // A foot the clip throws forward (a lunge) goes with it; a settling one takes its time.
        leg.stepTime = spinning ? TURN_STEP : speed > 1.5 ? 0.11 : clamp(0.17 + error * 0.22, 0.17, 0.27);
        leg.stepLift = clamp(0.03 + error * 0.16, 0.035, 0.1);
      }
    }
    if (leg.step >= 0) {
      leg.step = Math.min(1, leg.step + dt / leg.stepTime);
      const k = ease(leg.step);
      leg.offX.x = (leg.from.x - _b.x) * (1 - k);
      leg.offZ.x = (leg.from.z - _b.z) * (1 - k);
      leg.offYaw.x = wrap(leg.fromYaw - yaw) * (1 - k);
      leg.offX.v = leg.offZ.v = leg.offYaw.v = 0;
      const rise = Math.sin(Math.PI * leg.step) * Math.sin(Math.PI * leg.step) * leg.stepLift;
      if (leg.step >= 1) {
        leg.step = -1;
        leg.lock.copy(_b);
        leg.lockYaw = yaw;
        leg.locked = true;
      }
      return rise;
    }
    this.hold(leg, yaw);
    return 0;
  }

  /** The planted foot keeps its place while the pose moves on. */
  private hold(leg: Leg, yaw: number): void {
    leg.offX.x = leg.lock.x - _b.x;
    leg.offZ.x = leg.lock.z - _b.z;
    leg.offYaw.x = clamp(wrap(leg.lockYaw - yaw), -MAX_TWIST, MAX_TWIST);
    leg.offX.v = leg.offZ.v = leg.offYaw.v = 0;
  }

  /** Let the foot go: it leaves at rest and catches its pose up in the swing. */
  private release(leg: Leg, vx: number, vz: number): void {
    if (leg.locked) {
      leg.offX.v = -clamp(vx, -5, 5);
      leg.offZ.v = -clamp(vz, -5, 5);
    }
    leg.locked = false;
  }

  private springHome(leg: Leg, dt: number): void {
    const hz = this.turning > 0 ? TURN_RELEASE_HZ : RELEASE_HZ;
    stepSpring(leg.offX, 0, hz, 1, dt);
    stepSpring(leg.offZ, 0, hz, 1, dt);
    stepSpring(leg.offYaw, 0, hz, 1, dt);
  }

  private forget(leg: Leg): void {
    leg.locked = false;
    leg.step = -1;
    leg.seen = false;
    leg.offX.x = leg.offX.v = leg.offZ.x = leg.offZ.v = leg.offYaw.x = leg.offYaw.v = 0;
  }

  /**
   * Analytic two-bone IK in world space; the bend plane comes from the animated
   * knee, which always gives a little toward the toes (`ahead`): a pose blended
   * through a straight leg can't flip it backwards.
   */
  private solve(leg: Leg, target: THREE.Vector3, ahead: THREE.Vector3): void {
    leg.thigh.getWorldPosition(_a);
    leg.calf.getWorldPosition(_b);
    leg.foot.getWorldPosition(_c);
    const l1 = _a.distanceTo(_b);
    const l2 = _b.distanceTo(_c);
    _axis.subVectors(target, _a);
    let d = _axis.length();
    if (d < 1e-5) return;
    // Stretching past the animated length closes in on straight, never snaps to
    // it: near full reach the knee turns fast for every millimetre.
    const own = _a.distanceTo(_c);
    if (d > own) {
      const room = Math.max(1e-4, (l1 + l2) * 0.998 - own);
      d = own + room * (1 - Math.exp(-(d - own) / room));
    }
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    _axis.normalize();
    target.copy(_a).addScaledVector(_axis, d);
    _bend.subVectors(_b, _a);
    _bend.addScaledVector(_axis, -_bend.dot(_axis));
    ahead.addScaledVector(_axis, -ahead.dot(_axis));
    if (ahead.lengthSq() > 0.05 && this.planting) {
      const give = _bend.dot(ahead.normalize());
      // Only for a leg under the body: a flip or a fall keeps the clip's own knees.
      const least = KNEE_GIVE * this.weight * clamp((-_axis.y - 0.35) / 0.35, 0, 1);
      if (give < least) _bend.addScaledVector(ahead, least - give);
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
