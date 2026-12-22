/**
 * The ready stance of a two-handed weapon (#88): while the hero idles or walks,
 * two cheap two-bone reaches bring the right hand to the carry and the left to
 * the haft. Attacks, casts and running let go and the clips take the arms back.
 */
import * as THREE from 'three';
import { damp } from '../characters/ProceduralKit';
import type { AnimGraph } from './AnimGraph';
import type { TwoHand } from './procedural/Arms';
import { handGrip, type KitContext } from './procedural/Gear';

interface Limb {
  upper: THREE.Bone;
  lower: THREE.Bone;
  hand: THREE.Bone;
  /** Grip centre and frame in hand space. */
  offset: THREE.Vector3;
  frame: THREE.Quaternion;
  pole: THREE.Vector3;
}

const _root = new THREE.Quaternion();
const _chest = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _shaft = new THREE.Vector3();
const _palm = new THREE.Vector3();
const _side = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _handQ = new THREE.Quaternion();
const _wrist = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _h = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _solved = new THREE.Quaternion();

/** Turn `bone` so the direction `from` → `to` (world) is applied, by `weight`. */
function swing(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, weight: number): void {
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_solved).premultiply(_q);
  set(bone, _solved, weight);
}

function set(bone: THREE.Object3D, world: THREE.Quaternion, weight: number): void {
  (bone.parent as THREE.Object3D).getWorldQuaternion(_parent).invert();
  bone.quaternion.slerp(_parent.multiply(world), weight);
  bone.updateWorldMatrix(false, true);
}

export class TwoHandHold {
  /** 0..1 how far the stance has the arms. */
  weight = 0;
  private readonly right: Limb | null;
  private readonly left: Limb | null;
  private readonly chest: THREE.Bone | null;
  private readonly scale: number;

  constructor(ctx: KitContext) {
    const limb = (side: 'l' | 'r'): Limb | null => {
      const grip = handGrip(ctx, side);
      const upper = ctx.bones.get(`upperarm_${side}`);
      const lower = ctx.bones.get(`lowerarm_${side}`);
      if (!grip || !upper || !lower) return null;
      const hand = grip.bone;
      hand.updateWorldMatrix(true, false);
      const offset = hand.worldToLocal(grip.position.clone());
      const frame = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(grip.quaternion);
      // Elbows out to the side, down and a little back.
      return { upper, lower, hand, offset, frame, pole: new THREE.Vector3(side === 'l' ? 1 : -1, -0.8, -0.5) };
    };
    this.right = limb('r');
    this.left = limb('l');
    this.chest = ctx.bones.get('spine_03') ?? null;
    let length = 0.52;
    if (this.right) {
      const at = (bone: THREE.Bone): THREE.Vector3 => bone.getWorldPosition(new THREE.Vector3());
      length = at(this.right.upper).distanceTo(at(this.right.lower)) + at(this.right.lower).distanceTo(at(this.right.hand));
    }
    this.scale = length / 0.52;
  }

  /** Call after the graph has posed the skeleton. */
  update(dt: number, stance: TwoHand | undefined, graph: AnimGraph, speed: number, root: THREE.Object3D): void {
    const ready = stance !== undefined && speed < 2.4 && !graph.upperActive && (graph.state === 'loco' || graph.state === 'fidget');
    // Let go fast so a blow is never held back; take hold gently.
    this.weight = damp(this.weight, ready ? 1 : 0, ready ? 6 : 18, dt);
    if (!stance) this.weight = 0;
    if (!stance || this.weight < 0.005 || !this.right || !this.left || !this.chest) return;
    root.updateWorldMatrix(true, false);
    this.chest.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    this.chest.getWorldPosition(_chest);
    _shaft.copy(stance.shaft).normalize().applyQuaternion(_root);
    _grip.copy(stance.grip).multiplyScalar(this.scale).applyQuaternion(_root).add(_chest);
    this.reach(this.right, _grip, stance.palmR);
    _grip.addScaledVector(_shaft, stance.along * this.scale);
    this.reach(this.left, _grip, stance.palmL);
  }

  /** Put a limb's grip on `point` with the haft through the fist. */
  private reach(limb: Limb, point: THREE.Vector3, palm: THREE.Vector3): void {
    _palm.copy(palm).applyQuaternion(_root);
    _palm.addScaledVector(_shaft, -_palm.dot(_shaft)).normalize();
    _side.crossVectors(_shaft, _palm);
    _handQ.setFromRotationMatrix(_basis.makeBasis(_side, _shaft, _palm)).multiply(_q.copy(limb.frame).invert());
    _wrist.copy(limb.offset).applyQuaternion(_handQ).negate().add(point);

    limb.upper.updateWorldMatrix(true, true);
    limb.upper.getWorldPosition(_s);
    limb.lower.getWorldPosition(_e);
    limb.hand.getWorldPosition(_h);
    const a = _s.distanceTo(_e);
    const b = _e.distanceTo(_h);
    _dir.subVectors(_wrist, _s);
    const d = THREE.MathUtils.clamp(_dir.length(), Math.abs(a - b) + 1e-4, a + b - 1e-4);
    _dir.normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    _bend.copy(limb.pole).applyQuaternion(_root);
    _bend.addScaledVector(_dir, -_bend.dot(_dir)).normalize();
    _to.copy(_dir).multiplyScalar(along).addScaledVector(_bend, Math.sqrt(Math.max(0, a * a - along * along)));
    swing(limb.upper, _from.subVectors(_e, _s), _to, this.weight);
    limb.lower.getWorldPosition(_e);
    limb.hand.getWorldPosition(_h);
    _to.copy(_s).addScaledVector(_dir, d).sub(_e);
    swing(limb.lower, _from.subVectors(_h, _e), _to, this.weight);
    set(limb.hand, _handQ, this.weight);
  }
}
