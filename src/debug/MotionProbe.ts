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
import type { Arms } from '../visuals/hero/procedural/Arms';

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
  /** Hips and shoulders turned from the facing, radians, to the hero's left (#99). */
  turn: [hips: number, chest: number];
  /** Where the head is turned, hero space (x y z w). */
  head: number[];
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
  /** The gait shown (walk, jog, sprint shares) and where in its cycle it is. */
  gait: number[];
  /** Tag set by the script (`mark`). */
  mark: string;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _root = new THREE.Quaternion();

/** How far each knee (left, right) stands outside the line from hip to ankle, seen from the front of the body, cm (#287); below 0 inside. */
export function kneesOut(bones: ReadonlyMap<string, THREE.Object3D>, root: THREE.Object3D): [number, number] {
  root.updateMatrixWorld(true);
  const left = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(_q));
  const at = (name: string): THREE.Vector3 => bones.get(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  const one = (side: 'l' | 'r'): number => {
    const [hip, knee, foot] = [at(`thigh_${side}`), at(`calf_${side}`), at(`foot_${side}`)];
    const k = THREE.MathUtils.clamp((hip.y - knee.y) / Math.max(0.05, hip.y - foot.y), 0, 1);
    return knee.sub(hip.lerp(foot, k)).dot(left) * (side === 'l' ? 100 : -100);
  };
  return [one('l'), one('r')];
}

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
    // The hips by their sockets, the chest by its collarbones: bones that never move in their parents.
    this.mage.root.getWorldQuaternion(_root).invert();
    const across = (bone: string): number => {
      const l = rig.bones.get(`${bone}_l`);
      const r = rig.bones.get(`${bone}_r`);
      if (!l || !r) return 0;
      l.getWorldPosition(_v).sub(r.getWorldPosition(_w)).applyQuaternion(_root);
      return Math.atan2(-_v.z, _v.x);
    };
    const turn: [number, number] = [across('thigh'), across('clavicle')];
    const head = rig.bones.get('Head')?.getWorldQuaternion(_q).premultiply(_root).toArray() ?? [0, 0, 0, 1];
    const action = this.mage.action;
    const root = this.mage.root.position;
    this.samples.push({
      q,
      p,
      turn,
      head,
      root: [root.x, root.y, root.z],
      yaw: this.mage.root.rotation.y,
      speed: this.speed(),
      state: rig.graph.state,
      action: action.id,
      phase: action.phase,
      at: action.time,
      ball: [...rig.footIk.ballClearances],
      gait: rig.graph.gaitShares,
      mark: this.tag,
    });
    this.tag = '';
  }

  knees(): [number, number] {
    const { rig } = this.mage;
    return rig ? kneesOut(rig.bones, this.mage.root) : [0, 0];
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

  private readonly still = new Map<THREE.SkinnedMesh, THREE.Mesh>();
  /** The mesh as it is posed now, in world space: posing the skin again for every ray would take seconds. */
  private posed(mesh: THREE.SkinnedMesh): THREE.Mesh {
    const from = mesh.geometry.getAttribute('position');
    let still = this.still.get(mesh);
    if (!still || still.geometry.getAttribute('position').count !== from.count) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(from.count * 3), 3));
      geometry.setIndex(mesh.geometry.getIndex());
      still = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      still.userData.of = mesh;
      this.still.set(mesh, still);
    }
    const to = still.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < from.count; i++) {
      mesh.getVertexPosition(i, _v).applyMatrix4(mesh.matrixWorld);
      to.setXYZ(i, _v.x, _v.y, _v.z);
    }
    still.geometry.computeBoundingSphere();
    return still;
  }

  /**
   * #213: what goes through the body now. A line down the middle of every weapon,
   * scabbard and shield the hero carries is held against the posed skin, clothes and hair;
   * each entry is `<thing>><bone it meets>`. The hand that holds it does not count.
   */
  through(): { hits: string[]; aim: number[][] } {
    const rig = this.mage.rig as unknown as { root: THREE.Object3D; arms: Arms; bones: ReadonlyMap<string, THREE.Bone>; carry: { items: Record<string, Array<{ sheath: THREE.Object3D | null }>> } } | null;
    if (!rig) return { hits: [], aim: [] };
    this.mage.root.updateMatrixWorld(true);
    this.mage.root.getWorldQuaternion(_root).invert();
    const bodies: THREE.Mesh[] = [];
    rig.root.traverseVisible((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      bodies.push(this.posed(mesh));
    });
    const hits = new Set<string>();
    const aim: number[][] = [];
    const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent));
    const ray = new THREE.Raycaster();
    const line = (name: string, from: THREE.Vector3, to: THREE.Vector3, spare: RegExp): void => {
      ray.set(from, _w.subVectors(to, from).normalize());
      ray.far = from.distanceTo(to);
      for (const hit of ray.intersectObjects(bodies, false)) {
        const mesh = hit.object.userData.of as THREE.SkinnedMesh;
        const index = mesh.geometry.getAttribute('skinIndex');
        const weight = mesh.geometry.getAttribute('skinWeight');
        const at = hit.face?.a ?? 0;
        let best = 0;
        for (let k = 1; k < 4; k++) if (weight.getComponent(at, k) > weight.getComponent(at, best)) best = k;
        const bone = mesh.skeleton.bones[index.getComponent(at, best)].name;
        if (!spare.test(bone)) hits.add(`${name}>${bone}`);
      }
    };
    /** The box round a thing in its own space, weapons with their bind size. */
    const box = (object: THREE.Object3D): THREE.Box3 => {
      const inverse = object.matrixWorld.clone().invert();
      const all = new THREE.Box3();
      object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.visible) return;
        mesh.geometry.computeBoundingBox();
        all.union((mesh.geometry.boundingBox as THREE.Box3).clone().applyMatrix4(mesh.matrixWorld.clone().premultiply(inverse)));
      });
      return all;
    };
    const drawn = this.mage.stanceState().drawn > 0.5;
    for (const [family, arm] of Object.entries(rig.arms.families)) {
      for (const [i, { object }] of arm.held.entries()) {
        if (!seen(object)) continue;
        const { min, max } = box(object);
        // A wide sleeve hangs round the hand it belongs to.
        const spare = /^(hand|index|middle|ring|pinky|thumb)_|Sleeve/;
        const end = (y: number): THREE.Vector3 => object.localToWorld(new THREE.Vector3(0, y, 0));
        // Away it lies in its scabbard, which is looked at below; the hilt is what stands out.
        if (drawn || family === 'staff' || family === 'spear') {
          line(family, end(0.09), end(max.y), spare);
          // A katana's cord hangs below its pommel and may lie against the body.
          line(family, end(-0.09), end(family === 'katana' ? -0.24 : min.y), spare);
        } else line(`${family} at rest`, end(min.y), end(rig.carry.items[family]?.[i]?.sheath ? 0.05 : max.y), /^$/);
        aim.push(_v.set(0, 1, 0).transformDirection(object.matrixWorld).applyQuaternion(_root).toArray());
      }
      for (const item of rig.carry.items[family] ?? []) {
        if (!item.sheath || !seen(item.sheath)) continue;
        const { min, max } = box(item.sheath);
        const end = (y: number): THREE.Vector3 => (item.sheath as THREE.Object3D).localToWorld(new THREE.Vector3((min.x + max.x) / 2, y, (min.z + max.z) / 2));
        line(`${family} scabbard`, end(min.y), end(max.y), /^$/);
      }
    }
    if (seen(rig.arms.shield)) {
      const { min, max } = box(rig.arms.shield);
      const r = Math.min(max.x - min.x, max.y - min.y) * 0.47;
      const at = (x: number, y: number): THREE.Vector3 => rig.arms.shield.localToWorld(new THREE.Vector3((min.x + max.x) / 2 + x, (min.y + max.y) / 2 + y, (min.z + max.z) / 2));
      for (let k = 0; k < 6; k++) line('shield', at(Math.cos((k * Math.PI) / 6) * r, Math.sin((k * Math.PI) / 6) * r), at(-Math.cos((k * Math.PI) / 6) * r, -Math.sin((k * Math.PI) / 6) * r), /^(hand|lowerarm|index|middle|ring|pinky|thumb)_/);
    }
    return { hits: [...hits], aim };
  }

  /** 0 on foot … 1 in the saddle. */
  seated(): number {
    return this.mage.saddle.weight;
  }

  /** #247: how far each weapon put away is from its rest place, m; a staff in the saddle floats and is left out. */
  astray(): Record<string, number> {
    const rig = this.mage.rig as unknown as { arms: Arms; carry: { mounted: boolean; items: Record<string, Array<{ anchor: THREE.Object3D }>> } } | null;
    const out: Record<string, number> = {};
    if (!rig || this.mage.stanceState().drawn > 0) return out;
    this.mage.root.updateMatrixWorld(true);
    for (const [family, arm] of Object.entries(rig.arms.families)) {
      if (family === 'staff' || (family === 'spear' && !rig.carry.mounted)) continue;
      for (const [i, { object }] of arm.held.entries()) {
        const item = rig.carry.items[family]?.[i];
        if (item && object.visible) out[`${family}${i || ''}`] = object.getWorldPosition(_v).distanceTo(item.anchor.getWorldPosition(_w));
      }
    }
    return out;
  }

  /** Perform an ability pose without gameplay. */
  perform(id: string): void {
    this.mage.perform(id as Parameters<Mage['perform']>[0]);
  }
}
