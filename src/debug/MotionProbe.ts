/**
 * Motion probe (#76): records the hero's pose frame by frame for
 * `npm run motion:probe` (`__aurelith.motion`, debug builds only).
 *
 * One sample per simulation step: every major joint's rotation in its parent
 * (pops), the hips/head/hands/weapon tip/toe-balls in the world (slides and
 * jerks), the facing, and what the graph and the ability timeline were doing.
 */
import * as THREE from 'three';
import type { Mage } from '../visuals/Mage';

/** Major joints by their rig name (UAL = Unreal humanoid naming). Fingers and leaves are ignored. */
export const PROBE_BONES = [
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'thigh_r',
  'calf_r',
  'foot_r',
] as const;

/** World points per sample: pelvis, head, hand_l, hand_r, ball_l, ball_r, weapon tip. */
export const PROBE_POINTS = ['pelvis', 'Head', 'hand_l', 'hand_r', 'ball_l', 'ball_r', 'tip'] as const;

export interface MotionSample {
  /** Parent-space quaternions, PROBE_BONES order (x y z w each). */
  q: number[];
  /** World positions, PROBE_POINTS order (x y z each). */
  p: number[];
  /** Hero root position and visual yaw. */
  root: [number, number, number];
  yaw: number;
  speed: number;
  state: string;
  action: string | null;
  phase: string;
  /** Seconds into the action. */
  at: number;
  /** Toe-ball clearances over the ground (left, right). */
  ball: number[];
  /** Tag set by the script (`mark`). */
  mark: string;
}

const _v = new THREE.Vector3();

export class MotionProbe {
  private samples: MotionSample[] = [];
  private tag = '';

  constructor(
    private readonly mage: Mage,
    private readonly speed: () => number,
  ) {}

  /** Drop what was recorded and start again. */
  clear(): void {
    this.samples = [];
    this.tag = '';
  }

  /** Label the samples from here on (input changes, cast moments). */
  mark(tag: string): void {
    this.tag = tag;
  }

  /** Record the current pose. Call after every step. */
  sample(): void {
    const rig = this.mage.rig;
    if (!rig) return;
    this.mage.root.updateMatrixWorld(true);
    const q: number[] = [];
    for (const name of PROBE_BONES) {
      const bone = rig.bones.get(name);
      if (bone) q.push(bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w);
      else q.push(0, 0, 0, 1);
    }
    const p: number[] = [];
    for (const name of PROBE_POINTS) {
      const object: THREE.Object3D | null | undefined = name === 'tip' ? rig.tip : rig.bones.get(name);
      if (object) object.getWorldPosition(_v);
      else _v.set(0, 0, 0);
      p.push(_v.x, _v.y, _v.z);
    }
    const action = this.mage.action;
    const root = this.mage.root.position;
    this.samples.push({
      q,
      p,
      root: [root.x, root.y, root.z],
      yaw: this.mage.root.rotation.y,
      speed: this.speed(),
      state: rig.graph.state,
      action: action.id,
      phase: action.phase,
      at: action.time,
      ball: [...rig.footIk.ballClearances],
      mark: this.tag,
    });
    this.tag = '';
  }

  take(): MotionSample[] {
    const out = this.samples;
    this.clear();
    return out;
  }

  /** Hit reaction from a world point; `heavy` knocks down. */
  hurt(x: number, z: number, heavy = false): void {
    const from = new THREE.Vector3(x, this.mage.root.position.y, z);
    if (heavy) this.mage.knockdown(from);
    else this.mage.hurt(from);
  }

  /** Perform an ability pose without gameplay. */
  perform(id: string): void {
    this.mage.perform(id as Parameters<Mage['perform']>[0]);
  }
}
