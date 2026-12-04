/**
 * Skinned half-cape on its own spring chain (#10). The chain hangs from the
 * upper back (spine_03); each joint is a damped spring toward a target that
 * keeps the cloth hanging with gravity against torso pitch, streams it back
 * with forward speed, lifts it while falling and adds a speed-scaled flutter.
 */
import * as THREE from 'three';
import { clamp } from '../../characters/ProceduralKit';
import type { RigInput } from '../HeroRig';
import { attach, bonePos, type KitContext } from './Gear';

export interface CapeSpec {
  material: THREE.Material;
  trim: THREE.Material;
  width: number;
  length: number;
  /** Bone the cape hangs from. */
  bone: string;
}

const JOINTS = 5;
const COLUMNS = 8;
const ROWS = 12;

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _up = new THREE.Vector3();

export class SkinnedCape {
  readonly mesh: THREE.SkinnedMesh;
  private readonly chain: THREE.Bone[] = [];
  private readonly pitch = new Float32Array(JOINTS);
  private readonly pitchVel = new Float32Array(JOINTS);
  private readonly roll = new Float32Array(JOINTS);
  private readonly rollVel = new Float32Array(JOINTS);
  private readonly anchor: THREE.Bone;
  private readonly restInverse = new THREE.Quaternion();

  constructor(ctx: KitContext, spec: CapeSpec) {
    const anchor = ctx.bones.get(spec.bone);
    if (!anchor) throw new Error(`cape: missing bone ${spec.bone}`);
    this.anchor = anchor;
    anchor.updateWorldMatrix(true, false);
    anchor.getWorldQuaternion(this.restInverse).invert();
    const chest = bonePos(ctx, spec.bone);
    const neck = bonePos(ctx, 'neck_01');
    const top = new THREE.Vector3(0, neck.y - 0.02, chest.z - 0.1);
    const segment = spec.length / (JOINTS - 1);

    // Chain: joint 0 is fixed on the back; the rest swing.
    let parent: THREE.Object3D = anchor;
    for (let i = 0; i < JOINTS; i++) {
      const bone = new THREE.Bone();
      bone.name = `cape_${i}`;
      if (i === 0) attach(anchor, bone, top.clone());
      else {
        bone.position.set(0, -segment, 0);
        parent.add(bone);
      }
      this.chain.push(bone);
      parent = bone;
    }

    // Grid in character space, wrapping slightly around the shoulders.
    const positions: number[] = [];
    const uvs: number[] = [];
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const width = spec.width * (0.62 + 0.5 * t);
      for (let c = 0; c <= COLUMNS; c++) {
        const u = c / COLUMNS - 0.5;
        const x = u * width;
        // Sides wrap forward at the shoulders; a gentle hem scallop.
        const wrap = (1 - t) * 0.55 * u * u * 1.6;
        const scallop = t === 1 ? 0.025 * Math.cos(u * Math.PI * 6) : 0;
        positions.push(x, top.y - t * spec.length + scallop, top.z + wrap - t * 0.02);
        uvs.push(c / COLUMNS, 1 - t);
        const along = t * (JOINTS - 1);
        const i0 = Math.min(JOINTS - 2, Math.floor(along));
        const f = along - i0;
        skinIndex.push(i0, i0 + 1, 0, 0);
        skinWeight.push(1 - f, f, 0, 0);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLUMNS; c++) {
        const a = r * (COLUMNS + 1) + c;
        const b = a + COLUMNS + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    // Gold trim on the last row of quads.
    const quads = ROWS * COLUMNS * 6;
    const trimStart = (ROWS - 1) * COLUMNS * 6;
    geometry.addGroup(0, trimStart, 0);
    geometry.addGroup(trimStart, quads - trimStart, 1);

    this.mesh = new THREE.SkinnedMesh(geometry, [spec.material, spec.trim]);
    this.mesh.name = 'kit-cape';
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    ctx.model.add(this.mesh);
    ctx.model.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.chain), this.mesh.matrixWorld);
  }

  update(dt: number, input: RigInput): void {
    if (!this.mesh.visible || dt <= 0) return;
    const step = Math.min(dt, 1 / 30);
    // Torso pitch relative to the hero root: the cape hangs with gravity.
    const root = this.mesh.parent;
    if (!root) return;
    root.getWorldQuaternion(_q).invert();
    this.anchor.getWorldQuaternion(_q2);
    _q.multiply(_q2).multiply(this.restInverse);
    _up.set(0, 1, 0).applyQuaternion(_q);
    const torsoPitch = Math.atan2(_up.z, _up.y);
    const forward = Math.max(0, input.localVelocityZ);
    const lift = clamp(forward * 0.085, 0, 0.95) + clamp(-input.verticalSpeed * 0.05, -0.15, 0.5) + input.flight * 0.35 + (input.charge ?? 0) * 0.7;
    const side = clamp(-input.localVelocityX * 0.05, -0.3, 0.3) + clamp(input.turnRate * 0.05, -0.25, 0.25);
    const flutterAmp = 0.025 + Math.min(0.09, forward * 0.012) + (input.charge ?? 0) * 0.08;
    for (let i = 1; i < JOINTS; i++) {
      const share = i / (JOINTS - 1);
      const target =
        (i === 1 ? -torsoPitch + 0.08 : 0) +
        lift * (0.32 + 0.12 * share) +
        Math.sin(input.elapsed * (5.5 + forward * 0.6) - i * 0.9) * flutterAmp * share;
      const stiffness = 70 * (1 - 0.18 * i);
      const damping = 9 - i * 0.8;
      this.pitchVel[i] += ((target - this.pitch[i]) * stiffness - this.pitchVel[i] * damping) * step;
      this.pitch[i] += this.pitchVel[i] * step;
      // Never fold forward through the legs.
      if (i === 1) this.pitch[i] = Math.max(-torsoPitch - 0.1, this.pitch[i]);
      else this.pitch[i] = Math.max(-0.05, this.pitch[i]);
      const rollTarget = side * share;
      this.rollVel[i] += ((rollTarget - this.roll[i]) * stiffness * 0.6 - this.rollVel[i] * damping) * step;
      this.roll[i] += this.rollVel[i] * step;
      this.chain[i].rotation.set(this.pitch[i], 0, this.roll[i]);
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.mesh.removeFromParent();
    this.chain[0].removeFromParent();
  }
}
