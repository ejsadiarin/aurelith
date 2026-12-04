/**
 * Spring cloth (#13): a skinned cloth panel hung from a bone on several
 * spring-bone chains (columns × joints). Used for the half-cape, the
 * Sunblade tabard, the Dawnsworn sash and the Veilrunner scarf. The chains
 * swing in SpringBones (gravity, inertia, airflow, body colliders); the
 * mesh blends each vertex between its two nearest columns and joints.
 */
import * as THREE from 'three';
import type { SpringBones, SpringChainSettings } from '../../anim/SpringBones';
import { attach, bonePos, type KitContext } from './Gear';

export interface CapeSpec {
  material: THREE.Material;
  trim: THREE.Material;
  /** Width at the top, m. */
  width: number;
  /** Width at the hem (default 1.3 × width). */
  hemWidth?: number;
  length: number;
  /** Bone the cloth hangs from. */
  bone: string;
  /** Top-centre in character space (default: upper back under the neck). */
  top?: THREE.Vector3;
  /** Chains across the width. */
  columns?: number;
  /** Swinging joints per chain. */
  joints?: number;
  /** How far the sides wrap forward around the body at the top, m. */
  wrap?: number;
  /** +1 hangs in front of the body, −1 behind (sets the hem trim and the offset of each joint). */
  facing?: 1 | -1;
  settings?: Partial<SpringChainSettings>;
  name?: string;
}

const ROWS = 12;
const DEFAULT_SETTINGS: SpringChainSettings = { stiffness: 0.6, drag: 0.32, gravity: 0.9, hitRadius: 0.03, windScale: 1 };

export class SpringCloth {
  readonly mesh: THREE.SkinnedMesh;
  readonly chains: THREE.Bone[][] = [];
  readonly settings: SpringChainSettings;

  constructor(ctx: KitContext, spec: CapeSpec) {
    const anchor = ctx.bones.get(spec.bone);
    if (!anchor) throw new Error(`cloth: missing bone ${spec.bone}`);
    this.settings = { ...DEFAULT_SETTINGS, ...spec.settings };
    const columns = Math.max(1, spec.columns ?? 3);
    const joints = Math.max(1, spec.joints ?? 4);
    const facing = spec.facing ?? -1;
    const chest = bonePos(ctx, spec.bone);
    const neck = bonePos(ctx, 'neck_01');
    const top = spec.top?.clone() ?? new THREE.Vector3(0, neck.y - 0.02, chest.z - 0.1);
    const hemWidth = spec.hemWidth ?? spec.width * 1.3;
    const wrap = spec.wrap ?? 0.12;
    const segment = spec.length / joints;
    const columnU = (c: number): number => (columns === 1 ? 0 : c / (columns - 1) - 0.5);

    // Chains: a fixed root on the anchor, then joints hanging straight down
    // (and slightly away from the body).
    for (let c = 0; c < columns; c++) {
      const u = columnU(c);
      const root = new THREE.Bone();
      root.name = `${spec.name ?? 'cloth'}_${c}_0`;
      attach(anchor, root, new THREE.Vector3(top.x + u * spec.width * 0.9, top.y, top.z + wrap * u * u * 4));
      const chain = [root];
      let parent: THREE.Bone = root;
      for (let k = 1; k <= joints; k++) {
        const bone = new THREE.Bone();
        bone.name = `${spec.name ?? 'cloth'}_${c}_${k}`;
        const spread = (hemWidth - spec.width) * 0.9 * u / joints;
        bone.position.set(spread, -segment, facing * 0.012);
        parent.add(bone);
        chain.push(bone);
        parent = bone;
      }
      this.chains.push(chain);
    }
    anchor.updateMatrixWorld(true);

    // Grid in character space, skinned across the two nearest columns.
    const cols = Math.max(2, columns * 3);
    const positions: number[] = [];
    const uvs: number[] = [];
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    const indices: number[] = [];
    const per = joints + 1;
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const width = spec.width + (hemWidth - spec.width) * t;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols - 0.5;
        const scallop = r === ROWS ? 0.02 * Math.cos(u * Math.PI * 6) : 0;
        positions.push(top.x + u * width, top.y - t * spec.length + scallop, top.z + wrap * u * u * 4 * (1 - t) + facing * 0.012 * t * joints);
        uvs.push(c / cols, 1 - t);
        const along = t * joints;
        const j = Math.min(joints - 1, Math.floor(along));
        const f = along - j;
        const across = columns === 1 ? 0 : (u + 0.5) * (columns - 1);
        const c0 = Math.min(columns - 1, Math.floor(across));
        const c1 = Math.min(columns - 1, c0 + 1);
        const g = columns === 1 ? 0 : across - c0;
        skinIndex.push(c0 * per + j, c0 * per + j + 1, c1 * per + j, c1 * per + j + 1);
        skinWeight.push((1 - g) * (1 - f), (1 - g) * f, g * (1 - f), g * f);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + cols + 1;
        if (facing < 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    // A trim band on the last row of quads.
    const quads = ROWS * cols * 6;
    const trimStart = (ROWS - 1) * cols * 6;
    geometry.addGroup(0, trimStart, 0);
    geometry.addGroup(trimStart, quads - trimStart, 1);

    this.mesh = new THREE.SkinnedMesh(geometry, [spec.material, spec.trim]);
    this.mesh.name = `kit-${spec.name ?? 'cloth'}`;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    ctx.model.add(this.mesh);
    ctx.model.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.chains.flat()), this.mesh.matrixWorld);
  }

  /** Register every chain with a spring system. */
  register(springs: SpringBones): void {
    for (const chain of this.chains) springs.addChain(chain, this.settings, 0.05);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.mesh.removeFromParent();
    for (const chain of this.chains) chain[0].removeFromParent();
  }
}
