/**
 * #238: come close and the hero turns the face to you: most of all up, when the camera looks down on them. Neck and
 * head share the way; the eyes (`VrmFace`) take the rest. Only in front, only at ease: an action, a run or a talk
 * with somebody else has the head to itself.
 */
import * as THREE from 'three';
import { spring, stepSpring } from '../anim/springs';
import { clamp } from '../characters/ProceduralKit';
import { setWorld } from './WeaponPose';

/** Noticed from here in, m, and fully from there. */
const NOTICE = { from: 4.2, full: 2.8 } as const;
/** The most the head turns, radians, and how far off to the side somebody is still looked at. */
const MOST = { up: 0.62, down: 0.2, side: 0.6, behind: 1.9 } as const;
/** What of the way the head goes: the eyes do the rest. */
const SHARE = 0.72;

/** Yaw (to the hero's left) and pitch (up) of the head for a viewer at (x, y, z) from it in hero space. Pure. */
export function facing(x: number, y: number, z: number, out: { yaw: number; pitch: number }): { yaw: number; pitch: number } {
  const near = clamp((NOTICE.from - Math.hypot(x, y, z)) / (NOTICE.from - NOTICE.full), 0, 1);
  const angle = Math.atan2(x, z);
  // Gone gently toward the shoulder, so nobody snaps from one side to the other.
  const front = clamp((MOST.behind - Math.abs(angle)) / 0.7, 0, 1);
  const w = near * near * (3 - 2 * near) * front * front * (3 - 2 * front) * SHARE;
  out.yaw = clamp(angle, -MOST.side / SHARE, MOST.side / SHARE) * w;
  out.pitch = clamp(Math.atan2(y, Math.hypot(x, z)), -MOST.down / SHARE, MOST.up / SHARE) * w;
  return out;
}

const _root = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
const _pitch = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _goal = { yaw: 0, pitch: 0 };

export class FaceViewer {
  private readonly yaw = spring();
  private readonly pitch = spring();

  constructor(private readonly bones: ReadonlyMap<string, THREE.Bone>) {}

  update(dt: number, eye: THREE.Vector3 | null, root: THREE.Object3D): void {
    const head = this.bones.get('Head');
    if (!head) return;
    _goal.yaw = _goal.pitch = 0;
    root.getWorldQuaternion(_root);
    if (eye) {
      head.getWorldPosition(_p).sub(eye).negate().applyQuaternion(_q.copy(_root).invert());
      facing(_p.x, _p.y, _p.z, _goal);
    }
    const yaw = stepSpring(this.yaw, _goal.yaw, 1.1, 1, dt);
    const pitch = stepSpring(this.pitch, _goal.pitch, 1.1, 1, dt);
    if (Math.abs(yaw) + Math.abs(pitch) < 1e-3) return;
    for (const [name, share] of PARTS) {
      const bone = this.bones.get(name);
      if (!bone) continue;
      // Up about the side the head already looks to.
      _turn.setFromAxisAngle(_axis.set(0, 1, 0).applyQuaternion(_root), yaw * share);
      _pitch.setFromAxisAngle(_axis.set(Math.cos(yaw), 0, -Math.sin(yaw)).applyQuaternion(_root), -pitch * share);
      bone.getWorldQuaternion(_q);
      setWorld(bone, _q.premultiply(_turn).premultiply(_pitch));
    }
  }
}

const PARTS = [['neck_01', 0.4], ['Head', 0.6]] as const;
