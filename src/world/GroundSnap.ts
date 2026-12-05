import * as THREE from 'three';

/**
 * Keeps instanced ground cover (grass, clover, flowers, reeds, stones,
 * mushrooms, litter) seated on the terrain after craters and cuts (#18).
 *
 * At registration every instance's height above the ground is recorded and
 * bucketed by 16 m cell, so a reshape only revisits the instances inside the
 * touched rectangle. Hidden (zero-scale) instances stay hidden.
 */

const CELL = 16;

interface Entry {
  mesh: THREE.InstancedMesh;
  touched: boolean;
  /** Height above the terrain at registration, per instance. */
  offset: Float32Array;
}

export interface GroundSnapStats {
  instances: number;
  lastMoved: number;
  lastMs: number;
}

export class GroundSnap {
  private readonly entries: Entry[] = [];
  /** cell key → packed (entry << 20 | instance). */
  private readonly cells = new Map<number, number[]>();
  readonly stats: GroundSnapStats = { instances: 0, lastMoved: 0, lastMs: 0 };

  constructor(private readonly heightAt: (x: number, z: number) => number) {}

  /** Track every InstancedMesh under `root` (identity world transform assumed). */
  registerTree(root: THREE.Object3D): void {
    root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) this.register(object);
    });
  }

  register(mesh: THREE.InstancedMesh): void {
    const index = this.entries.length;
    const arr = mesh.instanceMatrix.array as Float32Array;
    const total = arr.length / 16;
    const offset = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const o = i * 16;
      const x = arr[o + 12];
      const z = arr[o + 14];
      offset[i] = arr[o + 13] - this.heightAt(x, z);
      const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
      let list = this.cells.get(key);
      if (!list) {
        list = [];
        this.cells.set(key, list);
      }
      list.push((index << 20) | i);
    }
    this.entries.push({ mesh, offset, touched: false });
    this.stats.instances += total;
  }

  /** Re-seat every instance inside the rectangle on the current ground. */
  resnap(minX: number, minZ: number, maxX: number, maxZ: number): void {
    const t0 = performance.now();
    let moved = 0;
    const c0 = Math.floor(minX / CELL);
    const c1 = Math.floor(maxX / CELL);
    const r0 = Math.floor(minZ / CELL);
    const r1 = Math.floor(maxZ / CELL);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const list = this.cells.get(cellKey(c, r));
        if (!list) continue;
        for (const packed of list) {
          const entry = this.entries[packed >>> 20];
          const i = packed & 0xfffff;
          const arr = entry.mesh.instanceMatrix.array as Float32Array;
          const o = i * 16;
          if (arr[o + 15] === 0) continue; // scorched away
          const x = arr[o + 12];
          const z = arr[o + 14];
          if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
          const y = this.heightAt(x, z) + entry.offset[i];
          if (Math.abs(arr[o + 13] - y) < 1e-4) continue;
          arr[o + 13] = y;
          entry.touched = true;
          moved++;
        }
      }
    }
    for (const entry of this.entries) {
      if (!entry.touched) continue;
      entry.touched = false;
      entry.mesh.instanceMatrix.needsUpdate = true;
      // Instance bounds changed: culling recomputes them.
      entry.mesh.boundingSphere = null;
    }
    this.stats.lastMoved = moved;
    this.stats.lastMs = performance.now() - t0;
  }

  /**
   * Harness: up to `count` visible instances inside a disc, each with its
   * height error against the ground (instance Y − offset − heightAt).
   */
  sample(x: number, z: number, radius: number, count: number): Array<{ x: number; z: number; error: number }> {
    const out: Array<{ x: number; z: number; error: number }> = [];
    const r2 = radius * radius;
    for (let r = Math.floor((z - radius) / CELL); r <= Math.floor((z + radius) / CELL); r++) {
      for (let c = Math.floor((x - radius) / CELL); c <= Math.floor((x + radius) / CELL); c++) {
        const list = this.cells.get(cellKey(c, r));
        if (!list) continue;
        for (const packed of list) {
          const entry = this.entries[packed >>> 20];
          const i = packed & 0xfffff;
          if (i >= entry.mesh.count) continue;
          const arr = entry.mesh.instanceMatrix.array as Float32Array;
          const o = i * 16;
          if (arr[o + 15] === 0) continue;
          const ix = arr[o + 12];
          const iz = arr[o + 14];
          if ((ix - x) * (ix - x) + (iz - z) * (iz - z) > r2) continue;
          out.push({ x: ix, z: iz, error: arr[o + 13] - entry.offset[i] - this.heightAt(ix, iz) });
          if (out.length >= count) return out;
        }
      }
    }
    return out;
  }
}

function cellKey(c: number, r: number): number {
  return (r + 1024) * 2048 + (c + 1024);
}
