import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FindId } from '../game/inventory';
import { propModel, type PropModelId } from './props/PropKit';

/**
 * Things to find on the ground (#236): Sunshells along the sea, Mooncaps in
 * Whisperwood. Where one lies is worked out from its cell alone, so nothing is
 * stored but what was taken; after the market's next filling they have grown
 * back. Drawn round the viewer only, one draw call a kind.
 */
export type GrowingFind = Exclude<FindId, 'glass'>;
export interface Find {
  key: string;
  id: GrowingFind;
  x: number;
  z: number;
  yaw: number;
  size: number;
}
export interface Lie {
  region(x: number, z: number): string;
  /** Metres from the waterline, positive on land. */
  inland(x: number, z: number): number;
  /** Dry, off the road and outside every house. */
  free(x: number, z: number): boolean;
}

export const CELL = 17;
export const REACH = 68;
const MOST = 48;
/** Larger than life: seen over the grass, and from a walk away. */
const SIZE: Record<GrowingFind, number> = { shell: 1.7, mooncap: 2.7 };
/** Share of the cells of a land that hold one. */
const SHARE: Record<GrowingFind, number> = { shell: 0.55, mooncap: 0.4 };

function dice(cx: number, cz: number, k: number): number {
  let h = Math.imul(cx, 374761393) + Math.imul(cz, 668265263) + Math.imul(k, 974711);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** What lies in a cell, if anything. */
export function findIn(cx: number, cz: number, lie: Lie): Find | null {
  const x = (cx + 0.1 + 0.8 * dice(cx, cz, 1)) * CELL;
  const z = (cz + 0.1 + 0.8 * dice(cx, cz, 2)) * CELL;
  const off = z > 400 ? lie.inland(x, z) : Infinity;
  const id: GrowingFind | null = off > 2.5 && off < 24 && lie.region(x, z) === 'beach' ? 'shell' : off > 40 && lie.region(x, z) === 'whisperwood' ? 'mooncap' : null;
  if (!id || dice(cx, cz, 3) > SHARE[id] || !lie.free(x, z)) return null;
  return { key: `${cx},${cz}`, id, x, z, yaw: dice(cx, cz, 4) * Math.PI * 2, size: 0.85 + 0.4 * dice(cx, cz, 5) };
}

const MODEL: Record<GrowingFind, PropModelId> = { shell: 'sunshell', mooncap: 'mooncap' };
const PLAIN: Record<GrowingFind, number> = { shell: 0xf6d9b4, mooncap: 0xbfe3f2 };

/** The Blender model with round shading inside each part, or a plain stand-in. */
function shape(id: GrowingFind): THREE.BufferGeometry {
  const parts = propModel(MODEL[id]);
  if (!parts) {
    const g = new THREE.SphereGeometry(0.1, 10, 6).scale(1, 0.6, 1).translate(0, 0.05, 0);
    const c = new THREE.Color(PLAIN[id]);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    return g;
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const { geometry, colors } of parts) {
    const smooth = mergeVertices(geometry.clone(), 1e-4);
    smooth.computeVertexNormals();
    const flat = smooth.toNonIndexed();
    pos.push(...flat.getAttribute('position').array);
    nor.push(...flat.getAttribute('normal').array);
    for (let f = 0; f < colors.length; f += 3) for (let k = 0; k < 3; k++) col.push(colors[f], colors[f + 1], colors[f + 2]);
    smooth.dispose();
    flat.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Finds {
  readonly group = new THREE.Group();
  private readonly meshes: Record<GrowingFind, THREE.InstancedMesh>;
  private readonly near: Find[] = [];
  private readonly taken = new Set<string>();
  private turn = -1;
  private at = '';

  constructor(private readonly lie: Lie, private readonly ground: (x: number, z: number) => number) {
    this.group.name = 'finds';
    const make = (id: GrowingFind): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape(id), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: id === 'shell' ? 0.42 : 0.7, emissive: id === 'mooncap' ? 0x6f9fb8 : 0x000000, emissiveIntensity: 0.95 }), MOST);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.meshes = { shell: make('shell'), mooncap: make('mooncap') };
  }

  /** The models have arrived. */
  dress(): void {
    for (const id of Object.keys(this.meshes) as GrowingFind[]) {
      this.meshes[id].geometry.dispose();
      this.meshes[id].geometry = shape(id);
    }
  }

  update(x: number, z: number, turn: number): void {
    if (turn !== this.turn) {
      this.turn = turn;
      this.taken.clear();
      this.at = '';
    }
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const at = `${cx},${cz}`;
    if (at === this.at) return;
    this.at = at;
    this.near.length = 0;
    const r = Math.ceil(REACH / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (i * i + j * j > r * r) continue;
      const find = findIn(cx + i, cz + j, this.lie);
      if (find && !this.taken.has(find.key)) this.near.push(find);
    }
    this.draw();
  }

  private draw(): void {
    for (const id of Object.keys(this.meshes) as GrowingFind[]) {
      const mesh = this.meshes[id];
      let n = 0;
      for (const f of this.near) {
        if (f.id !== id || n >= MOST) continue;
        _p.set(f.x, this.ground(f.x, f.z) - 0.008, f.z);
        mesh.setMatrixAt(n++, _m.compose(_p, _q.setFromAxisAngle(UP, f.yaw), _s.setScalar(f.size * SIZE[id])));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  nearest(x: number, z: number, radius: number): Find | null {
    let best: Find | null = null;
    let bestD = radius;
    for (const f of this.near) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < bestD) [best, bestD] = [f, d];
    }
    return best;
  }

  each(visit: (find: Find) => void): void {
    for (const f of this.near) visit(f);
  }

  list(): Find[] {
    return this.near.map((f) => ({ ...f }));
  }

  take(key: string): Find | null {
    const i = this.near.findIndex((f) => f.key === key);
    if (i < 0) return null;
    this.taken.add(key);
    const [find] = this.near.splice(i, 1);
    this.draw();
    return find;
  }

  dispose(): void {
    for (const mesh of Object.values(this.meshes)) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}
