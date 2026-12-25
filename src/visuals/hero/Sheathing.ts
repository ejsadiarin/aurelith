/**
 * Putting a katana away, and drawing it calmly (#95; owner, 2026-12-26): the
 * blade sweeps across, the left hand draws the scabbard back and turns its
 * mouth to meet it, the tip goes in, the blade slides home along the scabbard,
 * and only then do the hands let go. Drawing is the same way back.
 *
 * One number says how far it is: `t`, 0 in the hands … 1 in the scabbard. All
 * places are hero space; it runs last, on arms that are otherwise final.
 */
import * as THREE from 'three';
import { gripFrame } from '../anim/swingPath';
import { damp } from '../characters/ProceduralKit';
import { handGrip, type KitContext } from './procedural/Gear';
import { reach, setWorld } from './WeaponPose';

/** When each part of it is over, as shares of the whole. */
const MEET = 0.36;
const ENTER = 0.42;
const HOME = 0.86;
/** The scabbard while it waits: its line (hilt → tip), and how far the left hand has drawn the mouth back. */
const WAIT_LINE = new THREE.Vector3(0.86, -0.17, -0.48).normalize();
const WAIT_MOUTH = new THREE.Vector3(0.03, 0.02, -0.15);
/** How far out the blade is as the tip goes in, for a 0.52 m arm: no arm is as long as the blade. */
const OUT = 0.62;
/** The blade's way over: up and across before her, not through her. */
const OVER = new THREE.Vector3(0.72, 0.55, 0.42).normalize();
/** The shoulders give a little to the left as it goes home. */
const TURN = 0.2;
/** Seconds the arms take to leave it for a sudden blow. */
const BREAK = 0.1;
const RIGHT_ELBOW = new THREE.Vector3(-0.7, -0.75, -0.1).normalize();
const LEFT_ELBOW = new THREE.Vector3(0.55, -0.35, -0.8).normalize();
const FORE = new THREE.Vector3(-0.15, -0.35, 0.9);
const UP = new THREE.Vector3(0, 1, 0);

interface Limb {
  upper: THREE.Bone;
  lower: THREE.Bone;
  hand: THREE.Bone;
  /** The grip in hand space. */
  offset: THREE.Vector3;
  frame: THREE.Quaternion;
}

const ease = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * u * (u * (6 * u - 15) + 10);
};

const _root = new THREE.Quaternion();
const _rootInv = new THREE.Quaternion();
const _at = new THREE.Vector3();
const _seatP = new THREE.Vector3();
const _seatQ = new THREE.Quaternion();
const _liveP = new THREE.Vector3();
const _liveQ = new THREE.Quaternion();
const _bladeP = new THREE.Vector3();
const _bladeQ = new THREE.Quaternion();
const _lineQ = new THREE.Quaternion();
const _waitQ = new THREE.Quaternion();
const _overQ = new THREE.Quaternion();
const _mouth = new THREE.Vector3();
const _line = new THREE.Vector3();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _x = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);

/** The weapon's turn with its blade along `y`, the edge (−X) up. */
function edgeUp(y: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _x.copy(UP).addScaledVector(y, -y.y).normalize().negate();
  _z.crossVectors(_x, y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, y, _z));
}

export class Sheathing {
  private readonly right: Limb | null;
  private readonly left: Limb | null;
  private readonly chest: THREE.Bone | null;
  private readonly scale: number;
  /** Where the blade was when it began, or where the hands have it (hero space). */
  private readonly fromP = new THREE.Vector3();
  private readonly fromQ = new THREE.Quaternion();
  /** The last pose shown, for a sudden end. */
  private readonly lastP = new THREE.Vector3();
  private readonly lastQ = new THREE.Quaternion();
  private held = false;
  private breaking = 0;
  active = false;
  /** Whether each hand is closed round something. */
  readonly fists = { r: false, l: false };

  constructor(ctx: KitContext, private readonly mouth: number) {
    const limb = (side: 'l' | 'r'): Limb | null => {
      const grip = handGrip(ctx, side);
      const upper = ctx.bones.get(`upperarm_${side}`);
      const lower = ctx.bones.get(`lowerarm_${side}`);
      if (!grip || !upper || !lower) return null;
      grip.bone.updateWorldMatrix(true, false);
      return { upper, lower, hand: grip.bone, offset: grip.bone.worldToLocal(grip.position.clone()), frame: grip.bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(grip.quaternion) };
    };
    this.right = limb('r');
    this.left = limb('l');
    this.chest = ctx.bones.get('spine_03') ?? null;
    const r = this.right;
    const at = (b: THREE.Bone): THREE.Vector3 => b.getWorldPosition(new THREE.Vector3());
    this.scale = r ? (at(r.upper).distanceTo(at(r.lower)) + at(r.lower).distanceTo(at(r.hand))) / 0.52 : 1;
  }

  /**
   * Pose blade, scabbard and arms at `t`; false when there is nothing to do and
   * the plain carry has the weapon. `calm`: neither in hand nor away, and in no hurry.
   */
  update(dt: number, t: number, calm: boolean, toHand: boolean, object: THREE.Object3D, home: THREE.Vector3, anchor: THREE.Object3D, sheath: { object: THREE.Object3D; position: THREE.Vector3; rest: THREE.Quaternion }, root: THREE.Object3D): boolean {
    const { right, left, chest } = this;
    if (!right || !left || !chest) return false;
    if (!calm) {
      // A blow in the middle of it: from here into the hand's own way, the scabbard back to the hip.
      if (this.active && this.held) this.breaking = BREAK;
      this.active = false;
      if (this.breaking <= 0) return false;
      this.breaking -= dt;
      const k = Math.max(0, this.breaking / BREAK);
      this.frame(root);
      object.position.copy(home);
      this.live(object, root);
      _bladeP.lerpVectors(_liveP, this.lastP, k * k * (3 - 2 * k));
      _bladeQ.slerpQuaternions(_liveQ, this.lastQ, k * k * (3 - 2 * k));
      this.follow(right, object, home, _bladeP, _bladeQ, 1, RIGHT_ELBOW);
      return true;
    }
    this.breaking = 0;
    this.frame(root);
    object.position.copy(home);
    this.live(object, root);
    if (!this.active) {
      this.fromP.copy(_liveP);
      this.fromQ.copy(_liveQ);
    } else if (toHand) {
      // On the way out it goes where the hands are going.
      const k = 1 - damp(1, 0, 14, dt);
      this.fromP.lerp(_liveP, k);
      this.fromQ.slerp(_liveQ, k);
    }
    this.active = true;

    // The shoulders first: everything is measured on them.
    const turn = TURN * ease(ENTER, HOME, t) * (1 - ease(HOME, 1, t));
    if (turn > 1e-3) {
      chest.getWorldQuaternion(_q);
      setWorld(chest, _q.premultiply(_q2.setFromAxisAngle(UP, turn)));
    }

    // The scabbard: at the hip, to where it waits, and home again with the blade.
    anchor.updateWorldMatrix(true, false);
    anchor.matrixWorld.decompose(_p, _q, _s);
    _seatP.copy(_p).sub(_at).applyQuaternion(_rootInv);
    _seatQ.copy(_rootInv).multiply(_q);
    const wait = t < ENTER ? ease(0.05, MEET, t) : 1 - ease(ENTER, HOME - 0.06, t);
    edgeUp(WAIT_LINE, _waitQ);
    _lineQ.slerpQuaternions(_seatQ, _waitQ, wait);
    _line.set(0, 1, 0).applyQuaternion(_lineQ);
    _mouth.set(0, this.mouth, 0).applyQuaternion(_seatQ).add(_seatP).addScaledVector(WAIT_MOUTH, wait * this.scale);

    // The blade: over to the mouth, then along the scabbard's own line.
    const out = OUT * this.scale * (1 - ease(ENTER - 0.03, HOME, t));
    _bladeP.copy(_mouth).addScaledVector(_line, -(this.mouth + out));
    _bladeQ.copy(_lineQ);
    if (t < MEET) {
      const k = ease(0, MEET, t);
      _overQ.copy(edgeUp(OVER, _q2));
      _q.slerpQuaternions(this.fromQ, _overQ, k);
      _q2.slerpQuaternions(_overQ, _bladeQ, k);
      _bladeQ.slerpQuaternions(_q, _q2, k);
      _p2.copy(_bladeP);
      _bladeP.lerpVectors(this.fromP, _p2, k);
      _bladeP.z += Math.sin(Math.PI * k) * 0.06;
      _bladeP.y += Math.sin(Math.PI * k) * 0.05;
    }

    // The right hand has it until it is home.
    this.held = t < HOME + 0.02;
    const letGo = 1 - ease(HOME + 0.02, 1, t);
    this.lastP.copy(_bladeP);
    this.lastQ.copy(_bladeQ);
    this.follow(right, object, home, _bladeP, _bladeQ, letGo, RIGHT_ELBOW);
    // Exactly on its line, whatever the arm could reach.
    this.put(object, _bladeP, _bladeQ);

    // The left hand round the scabbard just behind its mouth, the thumb at the guard.
    const hold = ease(0, 0.24, t) * (1 - ease(HOME + 0.04, 1, t));
    if (hold > 1e-3) {
      _q.copy(gripFrame('l', _p.copy(_line).negate(), FORE));
      this.grasp(left, _p2.copy(_mouth).addScaledVector(_line, 0.06), _q, hold, LEFT_ELBOW);
    }
    this.fists.r = letGo > 0.5;
    this.fists.l = hold > 0.55 || t < 0.06;

    // Scabbard and blade share a line: in the blade's own frame it sits as at rest, further on by what is still out.
    _p.set(0, -this.mouth, 0).applyQuaternion(_lineQ).add(_mouth).applyQuaternion(_root).add(_at);
    _m.compose(_p, _q.copy(_root).multiply(_lineQ), _one);
    _m2.copy(anchor.matrixWorld).invert().multiply(_m).multiply(_m.compose(sheath.position, sheath.rest, _one));
    _m2.decompose(sheath.object.position, sheath.object.quaternion, _p2);
    return true;
  }

  private frame(root: THREE.Object3D): void {
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    _rootInv.copy(_root).invert();
    root.getWorldPosition(_at);
  }

  /** Where the hand as the clip has it would hold the weapon (hero space). */
  private live(object: THREE.Object3D, root: THREE.Object3D): void {
    const hand = object.parent as THREE.Object3D;
    hand.updateWorldMatrix(true, false);
    object.updateMatrix();
    _m.multiplyMatrices(hand.matrixWorld, object.matrix).decompose(_p, _q, _s);
    _liveP.copy(_p).sub(root.getWorldPosition(_p2)).applyQuaternion(_rootInv);
    _liveQ.copy(_rootInv).multiply(_q);
  }

  /** The arm that brings the weapon to `p`, `q` (hero space), `w` of the way from its own pose. */
  private follow(limb: Limb, object: THREE.Object3D, home: THREE.Vector3, p: THREE.Vector3, q: THREE.Quaternion, w: number, pole: THREE.Vector3): void {
    if (w <= 1e-3) return;
    // The hand's turn with the weapon as it lies in it.
    _q2.copy(_root).multiply(q).multiply(_q.copy(object.quaternion).invert());
    _p.copy(p).applyQuaternion(_root).add(_at);
    limb.hand.updateWorldMatrix(true, false);
    limb.hand.matrixWorld.decompose(_p2, _q, _s);
    _p.sub(_x.copy(home).multiply(_s).applyQuaternion(_q2));
    this.solve(limb, _p, _q2, w, pole);
  }

  /** A hand with its grip at `p` and its grip frame at `q` (hero space). */
  private grasp(limb: Limb, p: THREE.Vector3, q: THREE.Quaternion, w: number, pole: THREE.Vector3): void {
    _q2.copy(_root).multiply(q).multiply(_q.copy(limb.frame).invert());
    _p.copy(p).applyQuaternion(_root).add(_at);
    limb.hand.updateWorldMatrix(true, false);
    limb.hand.matrixWorld.decompose(_x, _q, _s);
    _p.sub(_x.copy(limb.offset).multiply(_s).applyQuaternion(_q2));
    this.solve(limb, _p, _q2, w, pole);
  }

  /** Wrist to `p` (world), the hand turned to `q`, blended from where they are. */
  private solve(limb: Limb, p: THREE.Vector3, q: THREE.Quaternion, w: number, pole: THREE.Vector3): void {
    limb.upper.updateWorldMatrix(true, true);
    limb.hand.matrixWorld.decompose(_x, _q, _s);
    p.lerpVectors(_x, p, w);
    q.slerpQuaternions(_q, q, w);
    // The elbow it has, turned toward the one it should have.
    limb.upper.getWorldPosition(_s);
    limb.lower.getWorldPosition(_z).sub(_s);
    _x.sub(_s).normalize();
    _z.addScaledVector(_x, -_z.dot(_x));
    if (_z.lengthSq() > 1e-6) _z.normalize();
    _z.lerp(_x.copy(pole).applyQuaternion(_root), w).normalize();
    reach(limb.upper, limb.lower, limb.hand, p, _z);
    setWorld(limb.hand, q);
  }

  /** The weapon itself at `p`, `q` (hero space), whichever hand it hangs from. */
  private put(object: THREE.Object3D, p: THREE.Vector3, q: THREE.Quaternion): void {
    const hand = object.parent as THREE.Object3D;
    hand.updateWorldMatrix(true, false);
    hand.getWorldQuaternion(_q);
    object.quaternion.copy(_q.invert().multiply(_root)).multiply(q);
    object.position.copy(hand.worldToLocal(_p.copy(p).applyQuaternion(_root).add(_at)));
  }
}
