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
import { spring, stepSpring } from '../anim/springs';
import { BODY, BODY_CHANNELS, easyGrip, elbowPole, swingPose, type SwingPath, type SwingPose } from '../anim/swingPath';
import { clamp, damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import { SHIELD_RUN, type Hold, type RunHold, type TwoHand } from './procedural/Arms';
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
type Source = 'clip' | 'stance' | 'haft' | 'swing' | 'run' | 'past';

/** Seconds a hand takes to come back to the clip or up to the ready stance. */
const LET_GO = 0.4;
const LET_GO_FAST = 0.16;
const TAKE_HOLD = 0.42;
const TAKE_RUN = 0.52;
/** #213: from this speed on what is held has its own place (a two-handed stance: until it lets go), and how much of the arm's swing stays in it. */
const RUN_FROM = 1.1;
const STANCE_UNTIL = 2.4;
/** …and coming to a stop it waits for this: over a braking leg the hilt would be in the thigh. */
const STANCE_AGAIN = { speed: 0.5, after: 0.32 };
const RUN_SWING = 0.4;
/** How much further out a hand swings past a scabbard at its hip, m. */
const PAST_SHEATH = 0.15;
/** Behind the hand: a low arm lies along the swings' own rule for the elbow, which then turns over from one frame to the next. */
const RUN_ELBOW = new THREE.Vector3(-0.75, -0.3, -0.8);
/** Seconds the torso and feet take back to the clip. */
const BODY_END = 0.42;
/** #99: the same with a body clip under the swing: as long as the graph takes to leave it, so its steps and ours cancel out. */
const BODY_END_OWN = 0.32;

/** #99: while the legs run, the chest turns this much of what it does standing. */
const RUN_TURN = 0.72;
/** #99: how far the head may turn on the shoulders to stay on the enemy, and what it leaves of their turn. */
const NECK_MOST = 1.25;
const GAZE_LEFT = 0.12;
const GAZE_HOLD = 0.88;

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
const _arm = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];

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
  /** The ready stance's own elbow direction, if it has one. */
  elbow: THREE.Vector3 | null = null;
  /** Where the shoulder is from the chest, this frame, last frame, and mostly. */
  readonly root = new THREE.Vector3();
  readonly lastRoot = new THREE.Vector3();
  readonly midRoot = new THREE.Vector3();
  /** The clip's arm, only moved aside: its own elbow stays. */
  loose = false;
  /** The running blend began at the clip's own arm; the weapon arm's only when it was out straight, as at the end of a roll. */
  offClip = false;
  stretched = false;
  /** The clip's own hand, this frame and last. */
  readonly clipP = new THREE.Vector3();
  readonly clipQ = new THREE.Quaternion();
  readonly lastP = new THREE.Vector3();
  readonly lastQ = new THREE.Quaternion();
  /** The middle of the clip's swing. */
  readonly middle = new THREE.Vector3();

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
      this.offClip = this.source === 'clip' && (source === 'run' || source === 'past') && (this.side === 'l' || this.stretched);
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
  ball: THREE.Bone | null;
  thigh: THREE.Bone;
  calf: THREE.Bone;
  foot: THREE.Bone;
  at: THREE.Vector3;
  q: THREE.Quaternion;
  knee: THREE.Vector3;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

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
  /** A shield hangs on the left forearm: that has to roll with the hand, or it shows the enemy its straps. */
  shield = false;
  /** A scabbard hangs at the left hip: that hand swings past outside it. */
  sheathed = false;
  private roll = 0;
  private readonly rolling = spring();
  private twist: number | null = null;
  private running = false;
  private stopped = 0;
  private readonly wristRest = new THREE.Quaternion();
  private bodyKey = -1;
  private standing = 1;
  /** #99: goals of a swing whose turns are headings, as turns of the clip's body. */
  private readonly goal = new Float32Array(BODY_CHANNELS);
  private readonly goalBefore = new Float32Array(BODY_CHANNELS);
  private clipHip = 0;
  private clipChest = 0;
  private clipSeen = false;
  /** 0..1 how much the head is held on the enemy. */
  private gaze = 0;
  private readonly held = new THREE.Quaternion();
  private readonly headRest = new THREE.Quaternion();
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
    const head = ctx.bones.get('Head');
    // Built in the bind pose: the head looks straight ahead.
    if (head) this.headRest.copy(head.getWorldQuaternion(_q)).invert();
    this.right = limb('r');
    this.left = limb('l');
    if (this.left) this.wristRest.copy(this.left.hand.quaternion).invert();
    this.chest = ctx.bones.get('spine_03') ?? null;
    const r = this.right;
    this.scale = r ? (at(r.upper).distanceTo(at(r.lower)) + at(r.lower).distanceTo(at(r.hand))) / 0.52 : 1;
    for (const side of ['l', 'r'] as const) {
      const thigh = ctx.bones.get(`thigh_${side}`);
      const calf = ctx.bones.get(`calf_${side}`);
      const foot = ctx.bones.get(`foot_${side}`);
      if (thigh && calf && foot) this.legs.push({ ball: ctx.bones.get(`ball_${side}`) ?? null, thigh, calf, foot, at: new THREE.Vector3(), q: new THREE.Quaternion(), knee: new THREE.Vector3() });
    }
  }

  /** #99: where the hips or the shoulders face (radians to the hero's left), read across bones fixed in them. `_rootInv` must be set. */
  private facing(bone: 'thigh' | 'clavicle'): number {
    const l = this.bones.get(`${bone}_l`);
    const r = this.bones.get(`${bone}_r`);
    if (!l || !r) return 0;
    l.getWorldPosition(_s).sub(r.getWorldPosition(_e)).applyQuaternion(_rootInv);
    return Math.atan2(-_s.z, _s.x);
  }

  /** A swing's headings as turns away from where the clip has the body. */
  private headings(from: Float32Array, out: Float32Array, hip: number, chest: number): Float32Array {
    out.set(from);
    out[BODY.hip] = wrap(from[BODY.hip] - hip);
    out[BODY.yaw] = wrap(from[BODY.yaw] * (RUN_TURN + (1 - RUN_TURN) * this.standing) - chest);
    return out;
  }

  /** What the fingers do this frame, or null to leave them to the weapon's own grip. */
  shape(side: Side, swing: SwingState | null): HandShape | null {
    const spec = swing?.path.spec;
    if (!spec) return side === 'l' && this.resting > 0.35 ? 'fist' : null;
    return spec.hands?.[side] ?? (side === 'l' && spec.left === 'haft' ? 'fist' : null);
  }

  /** Torso, hips and feet of the swing. Call after the graph, before foot IK. */
  body(dt: number, swing: SwingState | null, graph: AnimGraph, root: THREE.Object3D): void {
    let goal: ArrayLike<number> = this.zero;
    const headed = swing !== null && swing.path.spec.body !== undefined;
    if (swing) goal = swing.path.sample(swing.time, this.pose).body;
    let hip = 0;
    let chest = 0;
    if (headed) {
      root.updateWorldMatrix(true, true);
      _rootInv.copy(root.getWorldQuaternion(_root)).invert();
      hip = this.facing('thigh');
      chest = this.facing('clavicle');
      goal = this.headings(this.pose.body, this.goal, hip, chest);
    }
    const key = swing ? swing.key : -1;
    if (key !== this.bodyKey) {
      let before: ArrayLike<number> = swing ? swing.path.sample(swing.time - dt, this.before).body : goal;
      // The clip's own speed is part of the goal's; without a frame before, it stands.
      if (headed) before = this.headings(this.before.body, this.goalBefore, this.clipSeen ? this.clipHip : hip, this.clipSeen ? this.clipChest : chest);
      this.torso.blend(before, goal, swing ? swing.blend : this.clipSeen ? BODY_END_OWN : BODY_END, dt);
      this.bodyKey = key;
    }
    this.clipHip = hip;
    this.clipChest = chest;
    this.clipSeen = headed;
    this.torso.apply(goal, dt);
    this.gaze = damp(this.gaze, headed ? 1 : 0, headed ? 16 : 7, dt);
    this.standing = damp(this.standing, graph.standing ? 1 : 0, 14, dt);
    const b = this.torso.shown;
    let still = !swing && this.gaze < 1e-3;
    for (let i = 0; i < b.length && still; i++) if (Math.abs(b[i]) > 1e-4) still = false;
    if (still) return;

    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(_root);
    const stand = this.standing;
    const yaw = b[BODY.yaw];
    const lean = b[BODY.lean];
    const pelvis = this.bones.get('pelvis');
    const hipYaw = b[BODY.hip] * stand;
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
        leg.at.add(_p.set(b[i === 0 ? BODY.leftX : BODY.rightX], b[i === 0 ? BODY.leftLift : BODY.rightLift], b[i === 0 ? BODY.leftZ : BODY.rightZ]).multiplyScalar(this.scale * stand).applyQuaternion(_root));
        this.pivot(leg, b[i === 0 ? BODY.leftTurn : BODY.rightTurn] * stand, b[i === 0 ? BODY.leftHeel : BODY.rightHeel] * stand);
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
    // #99: a body that turns this far needs the head held on the enemy, not merely turned back.
    const own = 1 - this.gaze;
    if (neck && head && this.gaze > 1e-3) {
      _rootInv.copy(_root).invert();
      const shoulders = this.facing('clavicle');
      const look = clamp(shoulders * GAZE_LEFT, shoulders - NECK_MOST, shoulders + NECK_MOST);
      // Level and towards the enemy: the neck takes its part of the way, the head the rest.
      this.held.copy(_root).multiply(_q2.setFromAxisAngle(UP, look)).multiply(_q3.copy(this.headRest).invert());
      this.hold(neck, head, this.gaze * 0.45);
      this.hold(head, head, this.gaze * GAZE_HOLD);
    }
    if (own < 1e-3) return;
    if (neck) {
      this.turn(neck, _axis.set(1, 0, 0), -lean * 0.3 * own);
      this.turn(neck, UP, -yaw * 0.4 * own);
    }
    if (head) {
      this.turn(head, _axis.set(1, 0, 0), -lean * 0.4 * own);
      this.turn(head, UP, -yaw * 0.45 * own);
    }
  }

  /** #99: the foot turned on the spot about its ball, and the heel lifted off it. */
  private pivot(leg: Leg, turn: number, heel: number): void {
    if ((Math.abs(turn) < 1e-4 && Math.abs(heel) < 1e-4) || !leg.ball) return;
    leg.ball.getWorldPosition(_p).sub(leg.foot.getWorldPosition(_s)).add(leg.at);
    _q3.setFromAxisAngle(UP, turn);
    // Heel up: about the foot's own side axis, from its ankle to its ball.
    _dir.subVectors(_p, leg.at).setY(0).applyQuaternion(_q3).normalize();
    _q2.setFromAxisAngle(_axis.set(_dir.z, 0, -_dir.x), heel);
    _q3.premultiply(_q2);
    leg.at.sub(_p).applyQuaternion(_q3).add(_p);
    leg.q.premultiply(_q3);
    leg.knee.applyQuaternion(_q2.setFromAxisAngle(UP, turn * 0.6));
  }

  /** Turn `bone` by `share` of what `head` lacks to stand at `held` (world). */
  private hold(bone: THREE.Object3D, head: THREE.Object3D, share: number): void {
    head.getWorldQuaternion(_q3).invert().premultiply(this.held);
    _q2.identity().slerp(_q3, share);
    bone.getWorldQuaternion(_q);
    setWorld(bone, _q.premultiply(_q2));
  }

  /** Both arms onto the weapon. Call after foot IK, when the chest is final. */
  arms(dt: number, stance: TwoHand | undefined, swing: SwingState | null, graph: AnimGraph, speed: number, root: THREE.Object3D, run?: RunHold, wanted = 0): void {
    const { right, left, chest } = this;
    if (!right || !left || !chest) return;
    if (speed > STANCE_UNTIL || wanted > STANCE_UNTIL) this.running = true;
    else if (wanted > 0) this.running = false;
    this.stopped = speed < STANCE_AGAIN.speed ? this.stopped + dt : 0;
    // With empty hands too: let go and taken up at every tap of a key, the arms shook (#235).
    if (this.stopped > STANCE_AGAIN.after) this.running = false;
    const ready = !swing && stance !== undefined && !this.running && !graph.upperActive && (graph.state === 'loco' || graph.state === 'fidget');
    const runs = !swing && !ready && !graph.armsTaken && (this.running || speed > RUN_FROM || run?.still === true) && (graph.state === 'loco' || graph.state === 'fidget' || graph.state === 'air' || graph.state === 'land');
    const runR = runs ? run?.r : undefined;
    const runL = runs ? (this.shield ? SHIELD_RUN : run?.l) : undefined;
    const spec = swing?.path.spec;
    const past = !swing && !ready && !runL && this.sheathed && !graph.upperActive && (graph.state === 'loco' || graph.state === 'land');
    const sourceR: Source = swing ? 'swing' : ready ? 'stance' : runR ? 'run' : 'clip';
    // Only poses that say which way the shield faces.
    // On a spring: taken up at full speed, the forearm jerked round in its first frame.
    this.roll = clamp(stepSpring(this.rolling, this.shield && (runL || (spec?.left === 'own' && spec.keys[0].lf !== undefined)) ? 1 : 0, 4, 1, dt), 0, 1);
    const sourceL: Source = (spec ? spec.left === 'haft' : ready) ? 'haft' : spec?.left === 'own' ? 'swing' : runL ? 'run' : past ? 'past' : 'clip';
    const taken = sourceR !== 'clip' || (runL !== undefined && !this.shield);
    this.weight = damp(this.weight, taken ? 1 : 0, taken ? 14 : 8, dt);

    root.updateWorldMatrix(true, false);
    chest.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    // Head over heels, the arms turn with the body.
    if (swing && graph.flip(_q)) _root.multiply(_q);
    _rootInv.copy(_root).invert();
    chest.getWorldPosition(_chest);
    this.read(right, dt);
    this.read(left, dt);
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
    const seconds = (source: Source): number => (source === 'clip' ? letGo : swing ? swing.blend : source === 'run' ? TAKE_RUN : TAKE_HOLD);
    const key = swing ? swing.key : 0;

    if (runR) this.carry(right, runR);
    else if (sourceR === 'clip') right.set(right.clipP, right.clipQ, right.lastP, right.lastQ);
    else if (swing) right.set(goal.right, goal.rightQ, before.right, before.rightQ);
    else right.set(goal.right, goal.rightQ);
    right.elbow = (ready && stance?.elbow) || (runR ? RUN_ELBOW : null);
    left.elbow = (ready && stance?.elbow) || (runL ? RUN_ELBOW : null);
    left.loose = past;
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
      if (runL) this.carry(left, runL);
      else if (past) {
        _p.copy(left.clipP).setX(left.clipP.x + PAST_SHEATH * this.scale);
        _from.copy(left.lastP).setX(left.lastP.x + PAST_SHEATH * this.scale);
        left.set(_p, left.clipQ, _from, left.lastQ);
      } else if (sourceL === 'clip') left.set(left.clipP, left.clipQ, left.lastP, left.lastQ);
      else left.set(goal.left, goal.leftQ, before.left, before.leftQ);
    }
    left.follow(sourceL, sourceL === 'swing' ? key : 0, seconds(sourceL), dt);
    this.solve(left);
  }

  /** #238: 0…1 how far the left hand has come to rest on the sword at the hip. */
  private resting = 0;

  /** #238: strolling with the sword put away, the left hand lies on it. After everything else that moves the arm. */
  restOn(dt: number, hilt: { at: THREE.Object3D; along: number } | null, root: THREE.Object3D): void {
    const hand = this.left;
    this.resting = damp(this.resting, hilt ? 1 : 0, hilt ? 3.2 : 7, dt);
    if (this.resting < 0.004) this.restAt = null;
    const fresh = hilt !== null && this.restAt?.at !== hilt.at;
    if (fresh) this.restAt = hilt;
    if (!hand || !this.restAt || !this.chest) return;
    const u = THREE.MathUtils.smoothstep(this.resting, 0, 0.96);
    root.getWorldQuaternion(_root);
    _rootInv.copy(_root).invert();
    const { at, along } = this.restAt;
    at.updateWorldMatrix(true, false);
    at.getWorldQuaternion(_q);
    _axis.set(0, 1, 0).applyQuaternion(_q);
    at.getWorldPosition(_p).addScaledVector(_axis, along * this.scale);
    _wrist.copy(_p);
    if (fresh) {
      // One hold for as long as it lies there, thumb toward the guard; it goes along with the sword.
      this.chest.getWorldPosition(_chest);
      _p.sub(_chest).applyQuaternion(_rootInv).divideScalar(this.scale);
      _axis.negate().applyQuaternion(_rootInv).normalize();
      this.restQ.copy(_q).invert().multiply(_root).multiply(easyGrip('l', _p, _axis)).multiply(_q2.copy(hand.frame).invert());
    }
    _q.multiply(this.restQ);
    _wrist.sub(_p.copy(hand.offset).applyQuaternion(_q).multiplyScalar(hand.hand.getWorldScale(_h).x));
    _arm[0].copy(hand.upper.quaternion);
    _arm[1].copy(hand.lower.quaternion);
    _arm[2].copy(hand.hand.quaternion);
    hand.upper.updateWorldMatrix(true, true);
    reach(hand.upper, hand.lower, hand.hand, _wrist, _pole.set(0.8, -0.25, -0.75).applyQuaternion(_root).normalize());
    setWorld(hand.hand, _q);
    hand.upper.quaternion.copy(_arm[0].slerp(hand.upper.quaternion, u));
    hand.lower.quaternion.copy(_arm[1].slerp(hand.lower.quaternion, u));
    hand.hand.quaternion.copy(_arm[2].slerp(hand.hand.quaternion, u));
    hand.upper.updateWorldMatrix(false, true);
  }

  private restAt: { at: THREE.Object3D; along: number } | null = null;
  private readonly restQ = new THREE.Quaternion();

  /** Another weapon in the hands: they go on from where they are. */
  change(): void {
    if (this.right) this.right.key = NaN;
    if (this.left) this.left.key = NaN;
    this.haftKey = -3;
  }

  /** After a teleport: nothing to carry over. */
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

  /** #213: on the run the hand keeps its place; some of the arm's swing stays. */
  private carry(hand: Hand, hold: Hold): void {
    _p.subVectors(hand.clipP, hand.middle).multiplyScalar(hold.swing ?? RUN_SWING);
    _from.subVectors(hand.lastP, hand.middle).multiplyScalar(hold.swing ?? RUN_SWING);
    // Never inward: that is where the body is.
    _p.x *= 0.3;
    _from.x *= 0.3;
    // It goes along with its own shoulder: a flinch or a twist of the chest moves the arm, it does not fold it.
    _p.add(hand.root).sub(hand.midRoot);
    _from.add(hand.lastRoot).sub(hand.midRoot);
    _p.addScaledVector(hold.at, this.scale);
    _from.addScaledVector(hold.at, this.scale);
    hand.set(_p, hold.frame, _from, hold.frame);
  }

  /** The clip's own grip, chest-relative in hero space. */
  private read(hand: Hand, dt: number): void {
    hand.lastP.copy(hand.clipP);
    hand.lastQ.copy(hand.clipQ);
    hand.hand.updateWorldMatrix(true, false);
    hand.hand.getWorldQuaternion(hand.clipQ).multiply(hand.frame).premultiply(_rootInv);
    hand.clipP.copy(hand.offset).applyMatrix4(hand.hand.matrixWorld).sub(_chest).applyQuaternion(_rootInv);
    hand.lastRoot.copy(hand.root);
    hand.upper.getWorldPosition(hand.root).sub(_chest).applyQuaternion(_rootInv);
    hand.stretched = hand.upper.getWorldPosition(_s).distanceTo(hand.hand.getWorldPosition(_h)) > 0.99 * (_s.distanceTo(hand.lower.getWorldPosition(_e)) + _e.distanceTo(_h));
    hand.midRoot.lerp(hand.root, 1 - Math.exp(-2.5 * dt));
    hand.middle.lerp(hand.clipP, 1 - Math.exp(-2.5 * dt));
  }

  /** Put a hand's grip where `follow` says. */
  private solve(hand: Hand): void {
    const clip = hand.source === 'clip';
    hand.upper.updateWorldMatrix(true, true);
    if (clip || hand.loose) {
      // The clip's elbow, so letting go ends exactly on its arm.
      hand.upper.getWorldPosition(_s);
      hand.lower.getWorldPosition(_e);
      hand.hand.getWorldPosition(_h);
      _dir.subVectors(_h, _s).normalize();
      _pole.subVectors(_e, _s);
      _pole.addScaledVector(_dir, -_pole.dot(_dir));
      if (_pole.lengthSq() > 1e-5) _pole.normalize().applyQuaternion(_rootInv);
      else _pole.copy(hand.pole);
      if (clip && hand.left <= 0) {
        hand.pole.copy(_pole);
        return;
      }
    }
    _q.fromArray(hand.q).premultiply(_root);
    _wrist.fromArray(hand.p).applyQuaternion(_root).add(_chest);
    _q2.copy(hand.frame).invert();
    _q.multiply(_q2);
    _wrist.sub(_p.copy(hand.offset).applyQuaternion(_q).multiplyScalar(hand.hand.getWorldScale(_h).x));
    if (!clip && !hand.loose) {
      hand.upper.getWorldPosition(_s);
      if (hand.elbow) _pole.copy(hand.elbow).setX(hand.side === 'l' ? -hand.elbow.x : hand.elbow.x).normalize();
      else elbowPole(hand.side, _p.subVectors(_wrist, _s).applyQuaternion(_rootInv), _pole);
    }
    // The elbow swings over with the blend, starting and ending at rest.
    const u = hand.span > 0 ? 1 - hand.left / hand.span : 1;
    hand.pole.lerpVectors(hand.poleFrom, _pole, u * u * u * (u * (6 * u - 15) + 10));
    if (hand.pole.lengthSq() < 1e-4) hand.pole.copy(_pole);
    hand.pole.normalize();
    _pole.copy(hand.pole).applyQuaternion(_root);
    // Letting go, the clip's own arm comes in before the end, and it goes out as slowly when a hold on the run takes over: the reach never quite stretches an arm, and that last bit was a jerk.
    const own = clip ? THREE.MathUtils.smoothstep(u, 0.25, 1) : hand.offClip ? 1 - THREE.MathUtils.smoothstep(u, 0, hand.side === 'l' ? 0.7 : 0.6) : 0;
    if (own > 0) {
      _arm[0].copy(hand.upper.quaternion);
      _arm[1].copy(hand.lower.quaternion);
      _arm[2].copy(hand.hand.quaternion);
    }
    reach(hand.upper, hand.lower, hand.hand, _wrist, _pole);
    setWorld(hand.hand, _q);
    if (own > 0) {
      hand.upper.quaternion.slerp(_arm[0], own);
      hand.lower.quaternion.slerp(_arm[1], own);
      hand.hand.quaternion.slerp(_arm[2], own);
      hand.upper.updateWorldMatrix(false, true);
    }
    if (hand.side === 'l') {
      if (this.roll > 0.01) this.rollForearm(hand);
      else this.twist = null;
    }
  }

  /** Hand the wrist's twist about the forearm to the forearm itself. `_q` is the hand's world turn. */
  private rollForearm(hand: Hand): void {
    _q2.copy(hand.hand.quaternion).multiply(this.wristRest);
    _dir.copy(hand.hand.position).normalize();
    let twist = 2 * Math.atan2(_dir.x * _q2.x + _dir.y * _q2.y + _dir.z * _q2.z, _q2.w);
    if (twist > Math.PI) twist -= Math.PI * 2;
    else if (twist < -Math.PI) twist += Math.PI * 2;
    // The same way round as a frame ago: half taken over, a turn past 180° jumped to the other side.
    if (this.twist !== null) twist += Math.PI * 2 * Math.round((this.twist - twist) / (Math.PI * 2));
    this.twist = twist;
    hand.lower.quaternion.multiply(_q2.setFromAxisAngle(_dir, twist * this.roll));
    hand.lower.updateWorldMatrix(false, true);
    setWorld(hand.hand, _q);
  }

  /** Turn a bone about an axis of the hero's own space. */
  private turn(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-5) return;
    bone.getWorldQuaternion(_q);
    setWorld(bone, _q.premultiply(_q2.setFromAxisAngle(_from.copy(axis).applyQuaternion(_root), angle)));
  }
}

