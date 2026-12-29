import * as THREE from 'three';
import { clamp } from '../characters/ProceduralKit';
import { setWorld } from './WeaponPose';

const _root = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _have = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _axis = new THREE.Vector3();
export const X = new THREE.Vector3(1, 0, 0);
export const Z = new THREE.Vector3(0, 0, 1);

/** Lays a body over whatever its clips did, bone by bone, in the body's own axes (+z forward, +x its left). */
export abstract class BonePose {
  constructor(protected readonly bones: ReadonlyMap<string, THREE.Bone>) {}

  /** Before the first bone of a frame. */
  protected begin(root: THREE.Object3D): void {
    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(_root);
    _inv.copy(_root).invert();
  }

  protected sideOf(name: string): number {
    const bone = this.bones.get(name);
    const hips = this.bones.get('pelvis');
    if (!bone || !hips) return 1;
    bone.getWorldPosition(_a).sub(hips.getWorldPosition(_b)).applyQuaternion(_inv);
    return _a.x >= 0 ? 1 : -1;
  }

  /** Turn a bone about one of the body's own axes. */
  protected turn(name: string, axis: THREE.Vector3, angle: number): void {
    const bone = this.bones.get(name);
    if (!bone || Math.abs(angle) < 1e-4) return;
    bone.updateWorldMatrix(true, false);
    bone.getWorldQuaternion(_have);
    setWorld(bone, _have.premultiply(_turn.setFromAxisAngle(_axis.copy(axis).applyQuaternion(_root), angle)));
    bone.updateWorldMatrix(false, true);
  }

  /** Swing a bone so that its child lies along `dir` (body axes), by the share `w`. */
  protected aim(name: string, child: string, dir: THREE.Vector3, w: number): void {
    const bone = this.bones.get(name);
    const end = this.bones.get(child);
    if (!bone || !end) return;
    dir.normalize().applyQuaternion(_root);
    bone.updateWorldMatrix(true, true);
    end.getWorldPosition(_a).sub(bone.getWorldPosition(_b)).normalize();
    _axis.crossVectors(_a, dir);
    const sin = _axis.length();
    if (sin < 1e-5) return;
    const angle = Math.atan2(sin, _a.dot(dir)) * clamp(w, 0, 1);
    bone.getWorldQuaternion(_have);
    setWorld(bone, _have.premultiply(_turn.setFromAxisAngle(_axis.divideScalar(sin), angle)));
    bone.updateWorldMatrix(false, true);
  }
}
