/**
 * Arms and torso follow the weapon (#88, #89). Three things can say where a
 * hand is: the body clip, a two-handed ready stance (idle, walking), or a
 * swing's choreography (`combat/swings`). Whichever has it, the change from one
 * to the next is carried inertially, as the graph does with clips: the hand
 * keeps its place and speed and settles into the new path, so nothing snaps.
 *
 * `body` (before foot IK) turns the hips and spine and puts the feet where the
 * swing wants them; `arms` (after it) solves both arms onto the weapon with a
 * two-bone reach. Offsets are hero-space from the chest, for a 0.52 m arm.
 */
import * as THREE from 'three';
import type { HandShape } from '../../combat/swings';
import { PoseInertia, quintic } from '../anim/Inertia';
import { BODY, BODY_CHANNELS, elbowPole, swingPose, type SwingPath, type SwingPose } from '../anim/swingPath';
import { clamp, damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import type { TwoHand } from './procedural/Arms';
import { handGrip, type KitContext } from './procedural/Gear';

/** The swing being played, as the `Mage` hands it to the rig. */
export interface SwingState {
  path: SwingPath;
  /** Seconds into the attack. */
  time: number;
  /** Changes with every attack, so a repeat blends in too. */
  key: number;
  /** Seconds to settle into it from whatever came before. */
  blend: number;
  /** Radians the target stands above the chest. */
  aim: number;
}

type Side = 'l' | 'r';
type Source = 'clip' | 'stance' | 'haft' | 'swing';

/** Seconds a hand takes to come back to the clip or up to the ready stance. */
const LET_GO = 0.4;
const LET_GO_FAST = 0.16;
const TAKE_HOLD = 0.42;
/** Seconds the torso and feet take back to the clip. */
const BODY_END = 0.42;

const SPINE = ['spine_01', 'spine_02', 'spine_03'] as const;
const SPINE_SHARE = [0.28, 0.34, 0.38] as const;

const UP = new THREE.Vector3(0, 1, 0);
const _root = new THREE.Quaternion();
const _rootInv = new THREE.Quaternion();
const _chest = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _wrist = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _h = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _axis = new THREE.Vector3();

/** Set a bone's world rotation. */
export function setWorld(bone: THREE.Object3D, world: THREE.Quaternion): void {
  (bone.parent as THREE.Object3D).getWorldQuaternion(_parent).invert();
  bone.quaternion.copy(_parent.multiply(world));
  bone.updateWorldMatrix(false, true);
}

/** Turn `bone` so the world direction `from` becomes `to`. */
function aimBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  _q3.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_q2);
  setWorld(bone, _q2.premultiply(_q3));
}

/** Two-bone reach of `end` to `target` (world), bending toward `pole`; `end` keeps no particular rotation. */
export function reach(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3): void {
  upper.getWorldPosition(_s);
  lower.getWorldPosition(_e);
  end.getWorldPosition(_h);
  const a = _s.distanceTo(_e);
  const b = _e.distanceTo(_h);
  _dir.subVectors(target, _s);
  // Near full length the elbow turns fast for every millimetre: close in on it softly.
  const full = (a + b) * 0.997;
  const soft = full * 0.95;
  let d = _dir.length();
  if (d > soft) d = soft + (full - soft) * (1 - Math.exp(-(d - soft) / (full - soft)));
  d = clamp(d, Math.abs(a - b) + 1e-3, full);
  _dir.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  _bend.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize();
  _to.copy(_dir).multiplyScalar(along).addScaledVector(_bend, Math.sqrt(Math.max(0, a * a - along * along)));
  aimBone(upper, _from.subVectors(_e, _s), _to);
  lower.getWorldPosition(_e);
  end.getWorldPosition(_h);
  _to.copy(_s).addScaledVector(_dir, d).sub(_e);
  aimBone(lower, _from.subVectors(_h, _e), _to);
}

/** Scalars that change goal without a jump. */
class Channels {
  readonly shown: Float32Array;
  private readonly offset: Float32Array;
  private readonly speed: Float32Array;
  private readonly slope: Float32Array;
  private readonly last: Float32Array;
  private span = 0;
  private t = 0;

  constructor(private readonly n: number) {
    this.shown = new Float32Array(n);
    this.offset = new Float32Array(n);
    this.speed = new Float32Array(n);
    this.slope = new Float32Array(n);
    this.last = new Float32Array(n);
  }

  /** The goal changes to one that stood at `before` a step (`dt`) ago and is at `goal` now: carry on from what is shown. */
  blend(before: ArrayLike<number>, goal: ArrayLike<number>, seconds: number, dt: number): void {
    for (let i = 0; i < this.n; i++) {
      this.offset[i] = this.last[i] - before[i];
      this.slope[i] = dt > 0 ? this.speed[i] - (goal[i] - before[i]) / dt : 0;
    }
    this.span = seconds;
    this.t = 0;
  }

  apply(goal: ArrayLike<number>, dt: number): void {
    this.t += dt;
    const live = this.t < this.span;
    for (let i = 0; i < this.n; i++) {
      this.shown[i] = goal[i] + (live ? quintic(this.offset[i], this.slope[i], 0, this.span, this.t) : 0);
      if (dt > 0) this.speed[i] = (this.shown[i] - this.last[i]) / dt;
      this.last[i] = this.shown[i];
    }
  }
}

class Hand {
  source: Source = 'clip';
  key = 0;
  /** The running blend: seconds left, its length. */
  left = 0;
  span = 0;
  readonly q = new Float32Array(4);
  readonly p = new Float32Array(3);
  /** Where the goal stood a step ago, for its own speed at a change of source. */
  readonly beforeQ = new Float32Array(4);
  readonly beforeP = new Float32Array(3);
  private readonly inertia = new PoseInertia(1);
  /** Elbow direction (hero space): shown, and where the running blend found it. */
  readonly pole = new THREE.Vector3(0, -1, 0);
  readonly poleFrom = new THREE.Vector3(0, -1, 0);
  /** The clip's own hand, this frame and last. */
  readonly clipP = new THREE.Vector3();
  readonly clipQ = new THREE.Quaternion();
  readonly lastP = new THREE.Vector3();
  readonly lastQ = new THREE.Quaternion();

  constructor(
    readonly side: Side,
    readonly clavicle: THREE.Bone | null,
    readonly upper: THREE.Bone,
    readonly lower: THREE.Bone,
    readonly hand: THREE.Bone,
    /** Grip centre and frame in hand space. */
    readonly offset: THREE.Vector3,
    readonly frame: THREE.Quaternion,
  ) {}

  /** This frame's goal, and where it stood a step ago. */
  set(p: THREE.Vector3, q: THREE.Quaternion, beforeP = p, beforeQ = q): void {
    p.toArray(this.p);
    q.toArray(this.q);
    beforeP.toArray(this.beforeP);
    beforeQ.toArray(this.beforeQ);
  }

  /** Follow the goal in `p`/`q` (hero space), carrying a change of source over `seconds`. */
  follow(source: Source, key: number, seconds: number, dt: number): void {
    if (source !== this.source || key !== this.key) {
      this.inertia.blendJoint(0, seconds, this.beforeQ, this.q, dt);
      this.inertia.blendPosition(seconds, this.beforeP, this.p, dt);
      this.left = this.span = seconds;
      this.poleFrom.copy(this.pole);
      this.source = source;
      this.key = key;
    } else this.left = Math.max(0, this.left - dt);
    this.inertia.apply(this.q, this.p, dt);
  }

  forget(): void {
    this.inertia.reset();
    this.left = 0;
  }
}

interface Leg {
  thigh: THREE.Bone;
  calf: THREE.Bone;
  foot: THREE.Bone;
  at: THREE.Vector3;
  q: THREE.Quaternion;
  knee: THREE.Vector3;
}

export class WeaponPose {
  /** 0..1 how far the weapon, not the clip, has the arms (the carry angle lets go). */
  weight = 0;
  private readonly right: Hand | null;
  private readonly left: Hand | null;
  private readonly bones: ReadonlyMap<string, THREE.Bone>;
  private readonly chest: THREE.Bone | null;
  private readonly legs: Leg[] = [];
  private readonly scale: number;
  private readonly pose = swingPose();
  private readonly before = swingPose();
  private readonly torso = new Channels(BODY_CHANNELS);
  private readonly zero = new Float32Array(BODY_CHANNELS);
  private readonly haft = new Channels(2);
  private readonly haftGoal = new Float32Array(2);
  private haftKey = -2;
  private haftTurn = 0;
  private bodyKey = -1;
  private standing = 1;
  private readonly aimQ = new THREE.Quaternion();

  constructor(ctx: KitContext) {
    this.bones = ctx.bones;
    const at = (bone: THREE.Bone): THREE.Vector3 => bone.getWorldPosition(new THREE.Vector3());
    const limb = (side: Side): Hand | null => {
      const grip = handGrip(ctx, side);
      const upper = ctx.bones.get(`upperarm_${side}`);
      const lower = ctx.bones.get(`lowerarm_${side}`);
      if (!grip || !upper || !lower) return null;
      const hand = grip.bone;
      hand.updateWorldMatrix(true, false);
      const offset = hand.worldToLocal(grip.position.clone());
      const frame = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(grip.quaternion);
      return new Hand(side, ctx.bones.get(`clavicle_${side}`) ?? null, upper, lower, hand, offset, frame);
    };
    this.right = limb('r');
    this.left = limb('l');
    this.chest = ctx.bones.get('spine_03') ?? null;
    const r = this.right;
    this.scale = r ? (at(r.upper).distanceTo(at(r.lower)) + at(r.lower).distanceTo(at(r.hand))) / 0.52 : 1;
    for (const side of ['l', 'r'] as const) {
      const thigh = ctx.bones.get(`thigh_${side}`);
      const calf = ctx.bones.get(`calf_${side}`);
      const foot = ctx.bones.get(`foot_${side}`);
      if (thigh && calf && foot) this.legs.push({ thigh, calf, foot, at: new THREE.Vector3(), q: new THREE.Quaternion(), knee: new THREE.Vector3() });
    }
  }

  /** What the fingers do this frame, or null to leave them to the weapon's own grip. */
  shape(side: Side, swing: SwingState | null): HandShape | null {
    const spec = swing?.path.spec;
    if (!spec) return null;
    return spec.hands?.[side] ?? (side === 'l' && spec.left === 'haft' ? 'fist' : null);
  }

  /** Torso, hips and feet of the swing. Call after the graph, before foot IK. */
  body(dt: number, swing: SwingState | null, graph: AnimGraph, root: THREE.Object3D): void {
    let goal: ArrayLike<number> = this.zero;
    if (swing) goal = swing.path.sample(swing.time, this.pose).body;
    const key = swing ? swing.key : -1;
    if (key !== this.bodyKey) {
      const before = swing ? swing.path.sample(swing.time - dt, this.before).body : goal;
      this.torso.blend(before, goal, swing ? swing.blend : BODY_END, dt);
      this.bodyKey = key;
    }
    this.torso.apply(goal, dt);
    this.standing = damp(this.standing, graph.standing ? 1 : 0, 14, dt);
    const b = this.torso.shown;
    let still = !swing;
    for (let i = 0; i < b.length && still; i++) if (Math.abs(b[i]) > 1e-4) still = false;
    if (still) return;

    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(_root);
    const stand = this.standing;
    const yaw = b[BODY.yaw];
    const lean = b[BODY.lean];
    const pelvis = this.bones.get('pelvis');
    const hipYaw = yaw * 0.45 * stand;
    const hipLean = lean * 0.35 * stand;
    if (pelvis?.parent && stand > 0.01) {
      for (let i = 0; i < this.legs.length; i++) {
        const leg = this.legs[i];
        leg.foot.getWorldPosition(leg.at);
        leg.foot.getWorldQuaternion(leg.q);
        // The knee keeps leading the toes, a little outward.
        leg.calf.getWorldPosition(leg.knee);
        leg.thigh.getWorldPosition(_s);
        leg.knee.sub(_s).addScaledVector(_dir.subVectors(leg.at, _s).normalize(), -leg.knee.dot(_dir)).normalize();
        leg.knee.addScaledVector(_p.set(i === 0 ? 0.25 : -0.25, 0, 1).applyQuaternion(_root), 1.2).normalize();
        leg.at.add(_p.set(b[i === 0 ? BODY.leftX : BODY.rightX], 0, b[i === 0 ? BODY.leftZ : BODY.rightZ]).multiplyScalar(this.scale * stand).applyQuaternion(_root));
      }
      this.turn(pelvis, UP, hipYaw);
      this.turn(pelvis, _axis.set(1, 0, 0), hipLean);
      pelvis.getWorldPosition(_p);
      _p.add(_e.set(b[BODY.x], -b[BODY.drop], b[BODY.z]).multiplyScalar(this.scale * stand).applyQuaternion(_root));
      pelvis.position.copy(pelvis.parent.worldToLocal(_p));
      pelvis.updateWorldMatrix(false, true);
      for (const leg of this.legs) {
        _p.copy(leg.at);
        reach(leg.thigh, leg.calf, leg.foot, _p, leg.knee);
        setWorld(leg.foot, _q.copy(leg.q));
      }
    }
    // The spine takes the rest, more of it higher up; the eyes stay on the enemy.
    const turn = yaw - hipYaw;
    const bend = lean - hipLean;
    for (let i = 0; i < 3; i++) {
      const bone = this.bones.get(SPINE[i]);
      if (!bone) continue;
      this.turn(bone, UP, turn * SPINE_SHARE[i]);
      // Bent about the hero's own side axis, whatever the hips do.
      this.turn(bone, _axis.set(1, 0, 0), bend * SPINE_SHARE[i]);
      this.turn(bone, _axis.set(0, 0, 1), b[BODY.side] * SPINE_SHARE[i]);
    }
    const neck = this.bones.get('neck_01');
    const head = this.bones.get('Head');
    if (neck) {
      this.turn(neck, _axis.set(1, 0, 0), -lean * 0.3);
      this.turn(neck, UP, -yaw * 0.4);
    }
    if (head) {
      this.turn(head, _axis.set(1, 0, 0), -lean * 0.4);
      this.turn(head, UP, -yaw * 0.45);
    }
  }

  /** Both arms onto the weapon. Call after foot IK, when the chest is final. */
  arms(dt: number, stance: TwoHand | undefined, swing: SwingState | null, graph: AnimGraph, speed: number, root: THREE.Object3D): void {
    const { right, left, chest } = this;
    if (!right || !left || !chest) return;
    const ready = !swing && stance !== undefined && speed < 2.4 && !graph.upperActive && (graph.state === 'loco' || graph.state === 'fidget');
    const spec = swing?.path.spec;
    const sourceR: Source = swing ? 'swing' : ready ? 'stance' : 'clip';
    const sourceL: Source = (spec ? spec.left === 'haft' : ready) ? 'haft' : spec?.left === 'own' ? 'swing' : 'clip';
    this.weight = damp(this.weight, sourceR === 'clip' ? 0 : 1, sourceR === 'clip' ? 8 : 14, dt);

    root.updateWorldMatrix(true, false);
    chest.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    // Head over heels, the arms turn with the body.
    if (swing && graph.flip(_q)) _root.multiply(_q);
    _rootInv.copy(_root).invert();
    chest.getWorldPosition(_chest);
    this.read(right);
    this.read(left);
    const { pose: goal, before } = this;
    if (swing) {
      this.place(swing, swing.time, goal);
      this.place(swing, swing.time - dt, before);
    } else if (ready && stance) {
      goal.right.copy(stance.grip).multiplyScalar(this.scale);
      goal.rightQ.copy(stance.frame);
      goal.along = stance.along;
      goal.twist = stance.twist;
    }
    const letGo = graph.upperActive ? LET_GO_FAST : LET_GO;
    const seconds = (source: Source): number => (source === 'clip' ? letGo : swing ? swing.blend : TAKE_HOLD);
    const key = swing ? swing.key : 0;

    if (sourceR === 'clip') right.set(right.clipP, right.clipQ, right.lastP, right.lastQ);
    else if (swing) right.set(goal.right, goal.rightQ, before.right, before.rightQ);
    else right.set(goal.right, goal.rightQ);
    right.follow(sourceR, sourceR === 'swing' ? key : 0, seconds(sourceR), dt);
    this.solve(right);

    if (sourceL === 'haft') {
      this.haftGoal[0] = goal.along * this.scale;
      this.haftGoal[1] = goal.twist + this.haftTurn;
      const haftKey = swing ? key : 0;
      if (haftKey !== this.haftKey) {
        // The nearer way round the haft.
        this.haftTurn = this.haftKey === -2 ? 0 : Math.PI * 2 * Math.round((this.haft.shown[1] - goal.twist) / (Math.PI * 2));
        this.haftGoal[1] = goal.twist + this.haftTurn;
        this.haft.blend(this.haftGoal, this.haftGoal, this.haftKey === -2 ? 0 : seconds('haft'), dt);
        this.haftKey = haftKey;
      }
      this.haft.apply(this.haftGoal, dt);
      // Where the right hand really got to.
      right.hand.updateWorldMatrix(true, false);
      right.hand.getWorldQuaternion(_q).multiply(right.frame).premultiply(_rootInv);
      _p.copy(right.offset).applyMatrix4(right.hand.matrixWorld).sub(_chest).applyQuaternion(_rootInv);
      _p.add(_from.set(0, this.haft.shown[0], 0).applyQuaternion(_q));
      _q.multiply(_q2.setFromAxisAngle(UP, this.haft.shown[1]));
      left.set(_p, _q);
    } else {
      this.haftKey = -2;
      if (sourceL === 'clip') left.set(left.clipP, left.clipQ, left.lastP, left.lastQ);
      else left.set(goal.left, goal.leftQ, before.left, before.leftQ);
    }
    left.follow(sourceL, sourceL === 'swing' ? key : 0, seconds(sourceL), dt);
    this.solve(left);
  }

  /** After a teleport or a change of weapon: nothing to carry over. */
  reset(): void {
    this.right?.forget();
    this.left?.forget();
  }

  /** The swing at `time`, in this body's size and pitched to its target. */
  private place(swing: SwingState, time: number, out: SwingPose): void {
    swing.path.sample(time, out);
    // Up or down to the target, about the shoulders.
    this.aimQ.setFromAxisAngle(_axis.set(1, 0, 0), -swing.aim * out.aim);
    out.right.applyQuaternion(this.aimQ).multiplyScalar(this.scale);
    out.rightQ.premultiply(this.aimQ);
    out.left.applyQuaternion(this.aimQ).multiplyScalar(this.scale);
    out.leftQ.premultiply(this.aimQ);
  }

  /** The clip's own grip, chest-relative in hero space. */
  private read(hand: Hand): void {
    hand.lastP.copy(hand.clipP);
    hand.lastQ.copy(hand.clipQ);
    hand.hand.updateWorldMatrix(true, false);
    hand.hand.getWorldQuaternion(hand.clipQ).multiply(hand.frame).premultiply(_rootInv);
    hand.clipP.copy(hand.offset).applyMatrix4(hand.hand.matrixWorld).sub(_chest).applyQuaternion(_rootInv);
  }

  /** Put a hand's grip where `follow` says. */
  private solve(hand: Hand): void {
    const clip = hand.source === 'clip';
    hand.upper.updateWorldMatrix(true, true);
    if (clip) {
      // The clip's elbow, so letting go ends exactly on its arm.
      hand.upper.getWorldPosition(_s);
      hand.lower.getWorldPosition(_e);
      hand.hand.getWorldPosition(_h);
      _dir.subVectors(_h, _s).normalize();
      _pole.subVectors(_e, _s);
      _pole.addScaledVector(_dir, -_pole.dot(_dir));
      if (_pole.lengthSq() > 1e-5) _pole.normalize().applyQuaternion(_rootInv);
      else _pole.copy(hand.pole);
      if (hand.left <= 0) {
        hand.pole.copy(_pole);
        return;
      }
    }
    _q.fromArray(hand.q).premultiply(_root);
    _wrist.fromArray(hand.p).applyQuaternion(_root).add(_chest);
    _q2.copy(hand.frame).invert();
    _q.multiply(_q2);
    _wrist.sub(_p.copy(hand.offset).applyQuaternion(_q).multiplyScalar(hand.hand.getWorldScale(_h).x));
    if (!clip) {
      hand.upper.getWorldPosition(_s);
      elbowPole(hand.side, _p.subVectors(_wrist, _s).applyQuaternion(_rootInv), _pole);
    }
    // The elbow swings over with the blend, starting and ending at rest.
    const u = hand.span > 0 ? 1 - hand.left / hand.span : 1;
    hand.pole.lerpVectors(hand.poleFrom, _pole, u * u * u * (u * (6 * u - 15) + 10));
    if (hand.pole.lengthSq() < 1e-4) hand.pole.copy(_pole);
    hand.pole.normalize();
    _pole.copy(hand.pole).applyQuaternion(_root);
    reach(hand.upper, hand.lower, hand.hand, _wrist, _pole);
    setWorld(hand.hand, _q);
  }

  /** Turn a bone about an axis of the hero's own space. */
  private turn(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-5) return;
    bone.getWorldQuaternion(_q);
    setWorld(bone, _q.premultiply(_q2.setFromAxisAngle(_from.copy(axis).applyQuaternion(_root), angle)));
  }
}

