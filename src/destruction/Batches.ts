import * as THREE from 'three';
import type { Soup } from './Slicer';
import type { Interior, SliceSource } from './SliceField';

/**
 * Sliceable objects inside merged scenery batches (#21).
 *
 * Ruins, crags and groves are drawn as a few merged meshes. Objects stay in
 * those batches (draw calls unchanged) until the first cut *promotes* one:
 * its parts' vertices collapse to a point (zero-area, invisible) in the
 * batch, its colliders go, and the slice field replaces it with pieces.
 * Reset world writes the saved vertices back.
 */

/** One `MeshBuilder` part (see `userData.parts`) of a batch mesh. */
export interface BatchPart {
  mesh: THREE.Mesh;
  part: number;
  /** Leaves grown over a canopy part (`foliage.ts`): hidden with the object, never cut. */
  leaves?: boolean;
}

export interface BatchObjectOptions {
  id: string;
  parts: BatchPart[];
  interior: Interior;
  /** Remove (false) or re-add (true) this object's colliders. */
  colliders?: (on: boolean) => void;
}

const _v = new THREE.Vector3();
const LEAF_DROP = 4096;

function ranges(mesh: THREE.Mesh): Int32Array {
  return (mesh.geometry.userData.parts as Int32Array | undefined) ?? (mesh.geometry.userData.leafParts as Int32Array | undefined) ?? new Int32Array(0);
}

export class BatchObject implements SliceSource {
  readonly id: string;
  readonly interior: Interior;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
  readonly baseY: number;
  private readonly parts: BatchPart[];
  private readonly leaves: BatchPart[];
  private saved: Float32Array[] | null = null;
  private readonly colliders?: (on: boolean) => void;

  constructor(options: BatchObjectOptions) {
    this.id = options.id;
    this.interior = options.interior;
    this.parts = options.parts.filter((p) => !p.leaves);
    this.leaves = options.parts.filter((p) => p.leaves);
    this.colliders = options.colliders;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const { mesh, part } of this.parts) {
      const r = ranges(mesh);
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const start = r[part * 2];
      const count = r[part * 2 + 1];
      for (let i = start; i < start + count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        min[0] = Math.min(min[0], _v.x);
        min[1] = Math.min(min[1], _v.y);
        min[2] = Math.min(min[2], _v.z);
        max[0] = Math.max(max[0], _v.x);
        max[1] = Math.max(max[1], _v.y);
        max[2] = Math.max(max[2], _v.z);
      }
    }
    this.x = (min[0] + max[0]) / 2;
    this.z = (min[2] + max[2]) / 2;
    this.radius = Math.max(0.2, Math.max(max[0] - min[0], max[2] - min[2]) / 2);
    this.baseY = min[1];
    this.height = Math.max(0.2, max[1] - min[1]);
  }

  /** World-space soup of every part (the matrix is the identity). */
  soup(): Soup {
    let total = 0;
    for (const { mesh, part } of this.parts) total += ranges(mesh)[part * 2 + 1];
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const out = new Int32Array(this.parts.length * 2);
    let o = 0;
    let k = 0;
    for (const { mesh, part } of this.parts) {
      const r = ranges(mesh);
      const start = r[part * 2];
      const count = r[part * 2 + 1];
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const col = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      out[k++] = o;
      out[k++] = count;
      for (let i = 0; i < count; i++) {
        _v.fromBufferAttribute(pos, start + i).applyMatrix4(mesh.matrixWorld);
        positions[(o + i) * 3] = _v.x;
        positions[(o + i) * 3 + 1] = _v.y;
        positions[(o + i) * 3 + 2] = _v.z;
      }
      colors.set((col.array as Float32Array).subarray(start * 3, (start + count) * 3), o * 3);
      o += count;
    }
    return { positions, colors, parts: out };
  }

  matrix(out: THREE.Matrix4): THREE.Matrix4 {
    return out.identity();
  }

  /** The healing world: ruins and cliffs stand. */
  stands: () => boolean = () => false;

  available(): boolean {
    return this.saved === null;
  }

  promote(): void {
    if (this.saved) return;
    this.saved = [];
    this.lift(-LEAF_DROP);
    for (const { mesh, part } of this.parts) {
      const r = ranges(mesh);
      const start = r[part * 2];
      const count = r[part * 2 + 1];
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      this.saved.push(arr.slice(start * 3, (start + count) * 3));
      const x = arr[start * 3];
      const y = arr[start * 3 + 1];
      const z = arr[start * 3 + 2];
      for (let i = start; i < start + count; i++) {
        arr[i * 3] = x;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = z;
      }
      pos.addUpdateRange(start * 3, count * 3);
      pos.needsUpdate = true;
    }
    this.colliders?.(false);
  }

  /** Send its leaves far below the world, or bring them back. */
  private lift(dy: number): void {
    for (const { mesh, part } of this.leaves) {
      const r = ranges(mesh);
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = r[part * 2]; i < r[part * 2] + r[part * 2 + 1]; i++) pos.setY(i, pos.getY(i) + dy);
      pos.addUpdateRange(r[part * 2] * 3, r[part * 2 + 1] * 3);
      pos.needsUpdate = true;
    }
  }

  restore(): void {
    if (!this.saved) return;
    let k = 0;
    for (const { mesh, part } of this.parts) {
      const r = ranges(mesh);
      const start = r[part * 2];
      const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const saved = this.saved[k++];
      (pos.array as Float32Array).set(saved, start * 3);
      pos.addUpdateRange(start * 3, saved.length);
      pos.needsUpdate = true;
    }
    this.saved = null;
    this.lift(LEAF_DROP);
    this.colliders?.(true);
  }
}

export interface GroupOptions {
  /** Parts smaller than this (largest extent, m) never join or form objects. */
  minSize?: number;
  /** Flat, wide parts (floors, plinths, road slabs) stay unsliceable ground. */
  floorMaxHeight?: number;
  floorMinSpan?: number;
  /** AABB padding when testing contact (m). */
  pad?: number;
  /** Biggest object footprint radius kept (m); larger groups are skipped. */
  maxRadius?: number;
}

/**
 * Group batch parts into objects: parts whose bounds touch belong together
 * (a column's drums and its lintel; a spire's stacked rocks; a stone and its
 * gold ring). Small parts join the object they touch but never seed one.
 */
export function groupParts(meshes: THREE.Mesh[], options: GroupOptions = {}): BatchPart[][] {
  const minSize = options.minSize ?? 0.3;
  const floorMaxHeight = options.floorMaxHeight ?? 0.4;
  const floorMinSpan = options.floorMinSpan ?? 2;
  const pad = options.pad ?? 0.04;
  const maxRadius = options.maxRadius ?? 40;
  const items: Array<{ ref: BatchPart; min: number[]; max: number[]; big: boolean }> = [];
  for (const mesh of meshes) {
    const r = ranges(mesh);
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    mesh.updateMatrixWorld();
    for (let part = 0; part < r.length / 2; part++) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = r[part * 2]; i < r[part * 2] + r[part * 2 + 1]; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        min[0] = Math.min(min[0], _v.x);
        min[1] = Math.min(min[1], _v.y);
        min[2] = Math.min(min[2], _v.z);
        max[0] = Math.max(max[0], _v.x);
        max[1] = Math.max(max[1], _v.y);
        max[2] = Math.max(max[2], _v.z);
      }
      const sx = max[0] - min[0];
      const sy = max[1] - min[1];
      const sz = max[2] - min[2];
      if (sy < floorMaxHeight && Math.max(sx, sz) > floorMinSpan) continue; // ground, not an object
      items.push({ ref: { mesh, part }, min, max, big: Math.max(sx, sy, sz) >= minSize });
    }
  }

  // Union-find over touching bounds, bucketed on a coarse grid.
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const CELL = 4;
  const cells = new Map<string, number[]>();
  items.forEach((item, i) => {
    for (let cx = Math.floor((item.min[0] - pad) / CELL); cx <= Math.floor((item.max[0] + pad) / CELL); cx++) {
      for (let cz = Math.floor((item.min[2] - pad) / CELL); cz <= Math.floor((item.max[2] + pad) / CELL); cz++) {
        const key = `${cx},${cz}`;
        const list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
      }
    }
  });
  const touches = (a: (typeof items)[number], b: (typeof items)[number]): boolean =>
    a.min[0] - pad <= b.max[0] && b.min[0] - pad <= a.max[0] && a.min[1] - pad <= b.max[1] && b.min[1] - pad <= a.max[1] && a.min[2] - pad <= b.max[2] && b.min[2] - pad <= a.max[2];
  for (const list of cells.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const i = list[a];
        const j = list[b];
        // Small parts (rings, glyph beads) attach to big ones; two smalls don't chain.
        if (!items[i].big && !items[j].big) continue;
        const ri = find(i);
        const rj = find(j);
        if (ri === rj || !touches(items[i], items[j])) continue;
        parent[ri] = rj;
      }
    }
  }
  const groups = new Map<number, { parts: BatchPart[]; big: boolean; min: number[]; max: number[] }>();
  items.forEach((item, i) => {
    const root = find(i);
    let g = groups.get(root);
    if (!g) {
      g = { parts: [], big: false, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      groups.set(root, g);
    }
    g.parts.push(item.ref);
    g.big ||= item.big;
    for (let k = 0; k < 3; k++) {
      g.min[k] = Math.min(g.min[k], item.min[k]);
      g.max[k] = Math.max(g.max[k], item.max[k]);
    }
  });
  const out: BatchPart[][] = [];
  for (const g of groups.values()) {
    if (!g.big) continue;
    if (Math.max(g.max[0] - g.min[0], g.max[2] - g.min[2]) / 2 > maxRadius) continue;
    out.push(g.parts);
  }
  return out;
}
