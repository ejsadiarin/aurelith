/**
 * Terrain foot IK for the skinned hero (#11 Part B).
 *
 * Clips are authored on flat ground at the root's height. Each frame this
 * samples the ground under both feet, shortens the stride along a slope
 * (`SlopeGait`, #283), gives or takes a little height at the pelvis so that the
 * standing leg keeps about the length its clip gave it, solves an analytic
 * two-bone IK (bend plane kept from the animated knee) so each foot lands on its
 * own ground, tilts feet about the toe-ball to the slope, and locks every planted foot in world space for
 * its stance, so gait blends and turning can't skate it. Standing, a foot whose
 * pose has moved away lifts and steps to it instead of sliding (#76).
 */
import * as THREE from 'three';
import { spring, stepSpring, type Spring } from '../anim/springs';
import { clamp, damp } from '../characters/ProceduralKit';
import { SlopeGait, stanceOn } from './SlopeGait';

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
  /** Smoothed height of the ground under this foot, world. */
  ground: number;
  /** What this frame's first pass found for the second: the ankle's and foot's goal, and how much the leg carries. */
  goal: THREE.Vector3;
  turn: THREE.Quaternion;
  toe: THREE.Vector3;
  heading: number;
  carries: number;
  /** The ground it stands on is out of reach. */
  strained: boolean;
  /** Last foot-to-ground clearance after IK (debug/metrics). */
  clearance: number;
  /** Last toe-ball-to-ground clearance after IK (slide metrics). */
  ballClearance: number;
  /** Animated toe-ball last frame: from the root (stance detection) and in the world (its speed). */
  prev: THREE.Vector3;
  /** Where the ground was last asked for. */
  at: THREE.Vector2;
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
const _level = new THREE.Quaternion();
const _tilt = new THREE.Quaternion();
const _move = new THREE.Vector3();

/** A leg stretches to this share of its length before the hips come down for it. */
const REACH = 0.985;
/** Most a moving body sinks to reach a foot, m; most a heel comes up for it, radians. */
const SINK = 0.03;
const HEEL = 0.75;
/** A moving foot this far out of the leg's reach lets go of the ground, m. */
const STRAIN = 0.05;
/** How far the feet go with hips that lean into a slope, m per rise. */
const FEET_WITH = 0.16;
/** How much of what a slope takes from or adds to the standing leg the hips make up. */
const HIPS_GIVE = 0.35;
/** Of the slope's tilt a foot in the air keeps this much; how much higher it is carried uphill, m per rise. */
const SWING_TILT = 0.55;
const SWING_RISE = 0.16;

/** Standing: a foot this far (m) or this turned (rad) from its pose steps back to it. */
const STEP_ERROR = 0.07;
const STEP_TURN = 0.6;
/** Least height (m) of a foot that is travelling over the ground. */
const SKIM_CLEARANCE = 0.055;
/** Release spring of a foot leaving the ground, Hz. */
const RELEASE_HZ = 4.5;
/** Least the knee leads the hip–ankle line toward the toes when picking the bend plane, m. */
const KNEE_GIVE = 0.05;
/** Most the knee follows a foot that points aside of the body's facing, radians. */
const KNEE_TURN = 0.3;
/** #287: coming to a stop the knee stays over its foot: most it stands aside, m, and for how long after the last step, s. */
const SETTLE_ASIDE = 0.025;
const SETTLE = { full: 0.35, gone: 0.75 } as const;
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
  /** The slope under the feet; `stride` goes to the graph, whose steps are as much quicker. */
  readonly slope = new SlopeGait();
  /** 0…1 standing, for the feet's nearness on a slope. */
  private stands = 0;
  private lastYaw = Number.NaN;
  /** Seconds since it came to a stop, and how much of `SETTLE` that leaves. */
  private stoodFor: number = SETTLE.gone;
  private settles = 0;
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
      this.legs.push({ thigh, calf, foot, ball: bones.get(`ball_${side}`) ?? null, lock: new THREE.Vector3(), lockYaw: 0, locked: false, offX: spring(), offZ: spring(), offYaw: spring(), step: -1, stepTime: 0.2, stepLift: 0.05, from: new THREE.Vector3(), fromYaw: 0, skim: 0, bindInverse: new THREE.Quaternion(), ground: 0, goal: new THREE.Vector3(), turn: new THREE.Quaternion(), toe: new THREE.Vector3(), heading: 0, carries: 0, strained: false, clearance: 0, ballClearance: 0, prev: new THREE.Vector3(), at: new THREE.Vector2(), prevWorld: new THREE.Vector3(), seen: false });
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

  /** Which feet hold their place on the ground right now. */
  get planted(): boolean[] {
    return this.legs.map((leg) => leg.locked);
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

    // Direction of travel in hero space, from the root's own movement.
    _travel.subVectors(_root, this.lastRoot);
    this.lastRoot.copy(_root);
    _travel.y = 0;
    const moved = dt > 0 ? _travel.length() / dt : 0;
    if (this.weight < 0.001) {
      this.pelvisDrop = 0;
      this.slope.forget();
      for (const leg of this.legs) {
        this.forget(leg);
        leg.clearance = this.clearance(leg, ground);
      }
      return;
    }
    if (moved > 40) {
      this.slope.forget();
      for (const leg of this.legs) this.forget(leg);
    }
    if (moved > 0.4 && moved <= 40) {
      this.model.getWorldQuaternion(_q).invert();
      this.travel.copy(_travel.normalize().applyQuaternion(_q)).setY(0).normalize();
    } else if (moved < 0.05) this.travel.set(0, 0, 1);

    // The body leans over its feet, the feet stay with the ground: they are read in the upright frame.
    _tilt.setFromAxisAngle(_up, facing);
    _level.copy(_tilt).multiply(this.model.getWorldQuaternion(_q).invert());
    const way = _travel.copy(this.travel).applyQuaternion(_tilt);
    const { slope } = this;
    slope.update(dt, ground, _root.x, _root.z, way.x, way.z, !input.idle);
    const { x: fallX, y: fallZ } = slope.fall;
    const steep = Math.hypot(fallX, fallZ);
    this.stoodFor = input.idle ? Math.min(SETTLE.gone, this.stoodFor + dt) : 0;
    this.settles = input.idle ? clamp((SETTLE.gone - this.stoodFor) / (SETTLE.gone - SETTLE.full), 0, 1) : 0;
    this.stands = damp(this.stands, input.idle ? 1 : 0, 10, dt);
    const nearer = steep > 0.01 ? (1 - stanceOn(steep)) * this.stands : 0;
    const shorter = 1 - slope.stride;
    _n.set(-fallX, 1, -fallZ).normalize();
    _tilt.setFromUnitVectors(_up, _n);

    for (const leg of this.legs) {
      const ball = leg.ball ?? leg.foot;
      leg.foot.getWorldPosition(_c).sub(_root).applyQuaternion(_level);
      ball.getWorldPosition(_b).sub(_root).applyQuaternion(_level);
      // Shorter steps along the way, a narrower stand along the fall of the ground.
      // The lean takes the hips ahead: the feet go part of the way with them.
      const out = (_b.x * way.x + _b.z * way.z) * shorter - slope.grade * FEET_WITH;
      const down = nearer > 0 ? ((_b.x * fallX + _b.z * fallZ) / (steep * steep)) * nearer : 0;
      _move.set(-way.x * out - fallX * down, 0, -way.z * out - fallZ * down);
      _b.add(_move).add(_root);
      _c.add(_move).add(_root);

      // Stance detection on the toe-ball: low, and travelling against the body's
      // own movement (a swinging foot overtakes it). Idle feet are always stance.
      const ballLift = _b.y - rootY;
      _n.set(_b.x - _root.x, 0, _b.z - _root.z);
      const along = dt > 0 && leg.seen ? _move.subVectors(_n, leg.prev).dot(way) / dt : 0;
      leg.prev.copy(_n);
      const vx = dt > 0 && leg.seen ? (_b.x - leg.prevWorld.x) / dt : 0;
      const vz = dt > 0 && leg.seen ? (_b.z - leg.prevWorld.z) / dt : 0;

      // The ground under the foot: carried along the slope as the foot goes, eased over what is not slope.
      // A planted foot stands where it stands, not where its pose has got to.
      const [gx, gz] = [_b.x + leg.offX.x, _b.z + leg.offZ.x];
      let under = ground(gx, gz);
      if (leg.ball) under = Math.max(under, ground(_c.x + leg.offX.x, _c.z + leg.offZ.x) - fallX * (_c.x - _b.x) - fallZ * (_c.z - _b.z));
      const plane = rootY + fallX * (gx - _root.x) + fallZ * (gz - _root.z);
      under = clamp(under, plane - 0.5, plane + 0.5);
      leg.ground = leg.seen ? damp(leg.ground + fallX * (gx - leg.at.x) + fallZ * (gz - leg.at.y), under, leg.locked ? 45 : 24, dt) : under;
      leg.at.set(gx, gz);
      leg.prevWorld.copy(_b);
      leg.seen = true;

      // Which way the foot points, read from its side axis: that stays level
      // however far the foot pitches.
      leg.foot.getWorldQuaternion(leg.turn).premultiply(_level);
      _q.copy(leg.turn).multiply(leg.bindInverse);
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
        if (leg.locked && (!low || spun || leg.strained || this.weight <= 0.5 || Math.hypot(leg.lock.x - _b.x, leg.lock.z - _b.z) > 0.34)) this.release(leg, vx, vz);
        if (leg.locked) this.hold(leg, yaw);
        else this.springHome(leg, dt);
      }

      // A foot that travels over the ground clears it instead of skimming it, and
      // a pose blended too low never sinks the toes in.
      const height = ballLift - this.ballRest;
      const skims = leg.locked || leg.step >= 0 ? 0 : clamp((Math.hypot(vx, vz) - 1.2) / 2.4, 0, 1) * (1 - clamp(height / 0.07, 0, 1));
      leg.skim = damp(leg.skim, skims * SKIM_CLEARANCE, 22, dt);
      const swings = clamp((height - 0.04) / 0.22, 0, 1);
      rise += leg.skim + Math.max(0, -height - 0.006) + swings * Math.max(0, slope.grade) * SWING_RISE;

      // The foot as one piece: turned by its twist, laid to the slope about the toe-ball, carried to its place.
      const twist = leg.offYaw.x * this.weight;
      _q.setFromAxisAngle(_up, twist);
      _q2.identity().slerp(_tilt, (1 - slope.stepped) * (1 - swings * (1 - SWING_TILT)));
      _q.premultiply(_q2);
      leg.turn.premultiply(_q);
      leg.heading = yaw + twist;
      leg.toe.set(_b.x + leg.offX.x, leg.ground + ballLift + rise, _b.z + leg.offZ.x);
      leg.goal.subVectors(_c, _b).applyQuaternion(_q).add(leg.toe);
      leg.carries = leg.locked ? 1 : 1 - clamp(height / 0.12, 0, 1);
    }

    this.sink(dt, rootY);

    for (const leg of this.legs) {
      // Blend toward the animated ankle by the IK weight.
      leg.foot.getWorldPosition(_c);
      _t.lerpVectors(_c, leg.goal, this.weight);
      leg.foot.getWorldQuaternion(_foot).slerp(leg.turn, this.weight);
      const most = KNEE_TURN * (1 - 0.5 * this.settles);
      const knee = facing + clamp(wrap(leg.heading - facing), -most, most);
      this.solve(leg, _t, _ahead.set(Math.sin(knee), 0, Math.cos(knee)));
      this.setWorldQuaternion(leg.foot, _foot);
      if (leg.ball && leg.carries > 0.01) this.peel(leg, leg.ball);
      leg.clearance = this.clearance(leg, ground);
    }
  }

  /** A leg at its full length: the heel comes up, the toes stay where they stand. */
  private peel(leg: Leg, ball: THREE.Bone): void {
    leg.strained = false;
    leg.foot.getWorldPosition(_a);
    ball.getWorldPosition(_b);
    _from.subVectors(_b, _a);
    _to.subVectors(leg.toe, _a);
    const angle = _from.angleTo(_to);
    if (angle < 0.004) return;
    _q.setFromUnitVectors(_from.normalize(), _to.normalize());
    _q2.identity().slerp(_q, leg.carries * this.weight * Math.min(1, HEEL / angle));
    leg.foot.getWorldQuaternion(_foot).premultiply(_q2);
    this.setWorldQuaternion(leg.foot, _foot);
    leg.strained = ball.getWorldPosition(_b).distanceTo(leg.toe) > STRAIN;
  }

  /**
   * The hips' height: the leg that carries keeps about the length its clip gave it (on the flat: no change), and comes
   * down only as far as the lower foot needs to be reached with a leg all but straight.
   */
  private sink(dt: number, rootY: number): void {
    const { pelvis } = this;
    if (!pelvis?.parent) return;
    let keep = 0;
    let weights = 0;
    let need = -Infinity;
    for (const leg of this.legs) {
      leg.thigh.getWorldPosition(_a);
      leg.calf.getWorldPosition(_b);
      leg.foot.getWorldPosition(_c);
      const own = _a.distanceTo(_c);
      const long = Math.max(own, (_a.distanceTo(_b) + _b.distanceTo(_c)) * REACH);
      const flat = Math.hypot(leg.goal.x - _a.x, leg.goal.z - _a.z);
      const height = _a.y - leg.goal.y;
      const at = (r: number): number => height - Math.sqrt(Math.max(0.04, r * r - flat * flat));
      keep += at(own) * leg.carries;
      weights += leg.carries;
      if (leg.carries > 0.02) need = Math.max(need, at(long) - (1 - leg.carries) * 0.2);
    }
    const give = weights > 0 ? (keep / Math.max(1, weights)) * HIPS_GIVE : 0;
    // On the move a leg that gets too short pushes off its toes instead (`peel`); only a body that stands comes down for it.
    const most = SINK + (0.6 - SINK) * this.stands + clamp(rootY - this.slope.here, 0, 0.5);
    const drop = clamp(Math.max(give, Math.min(need, most)), -0.12, 0.6) * this.weight;
    this.pelvisDrop = damp(this.pelvisDrop, -drop, -drop < this.pelvisDrop ? 20 : 10, dt);
    if (Math.abs(this.pelvisDrop) < 1e-4) return;
    pelvis.getWorldPosition(_a);
    _a.y += this.pelvisDrop;
    pelvis.parent.worldToLocal(_a);
    pelvis.position.copy(_a);
    pelvis.updateMatrixWorld(true);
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
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    // #287: a leg bent further than its clip bends forward. Turning the plane as it is would carry a knee that stands a
    // centimetre aside on a nearly straight leg a hand's breadth out on a bent one: it stays as far aside as it was.
    const was = _bend.length();
    if (ahead.lengthSq() > 0.05 && this.planting && height > was && was > 1e-5) {
      const on = _bend.dot(ahead.normalize());
      _bend.addScaledVector(ahead, -on);
      const aside = _bend.length();
      const keeps = Math.min(aside, height);
      const forward = Math.sqrt(Math.max(0, height * height - keeps * keeps));
      _knee.copy(_bend).multiplyScalar(aside > 1e-5 ? keeps / aside : 0).addScaledVector(ahead, forward);
      // Only as far as the leg stands under the body: a flip or a fall keeps the clip's own knees.
      _bend.addScaledVector(ahead, on).multiplyScalar(height / was);
      _bend.lerp(_knee, this.weight * clamp((-_axis.y - 0.35) / 0.35, 0, 1));
    }
    _bend.normalize();
    if (this.settles > 0 && this.planting && ahead.lengthSq() > 0.05) {
      const on = _bend.dot(ahead.normalize());
      _bend.addScaledVector(ahead, -on);
      const aside = _bend.length();
      const most = SETTLE_ASIDE / Math.max(height, 1e-4);
      if (on > 0 && aside > most) {
        const keeps = aside + (most - aside) * this.settles;
        _bend.multiplyScalar(keeps / aside).addScaledVector(ahead, Math.sqrt(Math.max(0, 1 - keeps * keeps)));
      } else _bend.addScaledVector(ahead, on);
    }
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
