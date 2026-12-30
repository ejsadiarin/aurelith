import type { NetsInput } from './SurfaceNets';

/**
 * One volumetric region (#23): a mountain, a spire, a mesa. A signed distance
 * grid (`< 0` solid) with a material byte per sample (palette index; bit 7 =
 * fresh cut). Edits are CSG on the samples; `detach` flood-fills from the
 * ground and lifts out what a cut has severed. Pure: no scene or physics.
 */

export const CHUNK = 32;
export const FRESH = 0x80;

export interface VolumeShape {
  /** World min corner and size (m); samples cover it at `voxel` spacing. */
  min: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  voxel: number;
  sdf(x: number, y: number, z: number): number;
  material(x: number, y: number, z: number): number;
  /** Ground height: solid samples within a voxel of it anchor the volume. */
  ground(x: number, z: number): number;
}

/** A severed piece: its own little grid, ready to mesh. */
export interface Detached {
  sdf: Float32Array;
  material: Uint8Array;
  nx: number;
  ny: number;
  nz: number;
  ox: number;
  oy: number;
  oz: number;
  samples: number;
}

/** Sample-index box [x0, y0, z0, x1, y1, z1] (inclusive). */
export type SampleBox = [number, number, number, number, number, number];

export class VoxelVolume {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly voxel: number;
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly data: Float32Array;
  readonly mat: Uint8Array;
  /** Per column: the highest sample index at or below the ground (+1 voxel). */
  private readonly anchorTop: Int16Array;
  /** #42: samples that turned from rock to air, or the other way, since `detach` last looked: only beside them can anything have come loose. */
  private altered: number[] = [];
  /** What `detach` has been to, by its running number: nothing to clear between cuts. */
  private readonly marks: Uint32Array;
  private readonly queue: Int32Array;
  private mark = 0;

  constructor(private readonly shape: VolumeShape) {
    const v = shape.voxel;
    this.voxel = v;
    // One empty sample layer all round keeps the surface closed.
    this.ox = shape.min.x - v;
    this.oy = shape.min.y - v;
    this.oz = shape.min.z - v;
    this.nx = Math.ceil(shape.size.x / v) + 3;
    this.ny = Math.ceil(shape.size.y / v) + 3;
    this.nz = Math.ceil(shape.size.z / v) + 3;
    this.data = new Float32Array(this.nx * this.ny * this.nz);
    this.mat = new Uint8Array(this.data.length);
    this.anchorTop = new Int16Array(this.nx * this.nz);
    this.marks = new Uint32Array(this.data.length);
    this.queue = new Int32Array(this.data.length);
    this.rebuild();
  }

  get bytes(): number {
    return this.data.byteLength + this.mat.byteLength + this.anchorTop.byteLength + this.marks.byteLength + this.queue.byteLength;
  }

  index(x: number, y: number, z: number): number {
    return x + this.nx * (y + this.ny * z);
  }

  /** Sample the shape again (Reset world). */
  rebuild(): void {
    this.altered = [];
    const { nx, ny, nz, voxel: v } = this;
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const wx = this.ox + x * v;
        const wz = this.oz + z * v;
        this.anchorTop[x + nx * z] = Math.floor((this.shape.ground(wx, wz) + v - this.oy) / v);
        for (let y = 0; y < ny; y++) {
          const i = this.index(x, y, z);
          const border = x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1;
          const wy = this.oy + y * v;
          const d = border ? v : this.shape.sdf(wx, wy, wz);
          this.data[i] = d;
          this.mat[i] = d < v * 2 ? this.shape.material(wx, wy, wz) & 0x7f : 1;
        }
      }
    }
  }

  /** World AABB of the samples. */
  bounds(): [number, number, number, number, number, number] {
    const v = this.voxel;
    return [this.ox, this.oy, this.oz, this.ox + (this.nx - 1) * v, this.oy + (this.ny - 1) * v, this.oz + (this.nz - 1) * v];
  }

  /** Is the world point inside solid rock? */
  solidAt(x: number, y: number, z: number): boolean {
    const v = this.voxel;
    const i = Math.round((x - this.ox) / v);
    const j = Math.round((y - this.oy) / v);
    const k = Math.round((z - this.oz) / v);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return false;
    return this.data[this.index(i, j, k)] < 0;
  }

  /** Highest solid surface in the column under (x, z), or null. */
  topAt(x: number, z: number): number | null {
    const v = this.voxel;
    const i = Math.round((x - this.ox) / v);
    const k = Math.round((z - this.oz) / v);
    if (i < 1 || k < 1 || i >= this.nx - 1 || k >= this.nz - 1) return null;
    for (let j = this.ny - 2; j > 0; j--) {
      const a = this.data[this.index(i, j, k)];
      if (a >= 0) continue;
      const b = this.data[this.index(i, j + 1, k)];
      return this.oy + (j + a / (a - b)) * v;
    }
    return null;
  }

  /**
   * CSG on the samples near a shape: `field(x, y, z)` is the shape's signed
   * distance; subtract (carve) or union (add). Fresh-cut marks the new
   * surface. Returns the touched sample box, or null.
   */
  apply(box: [number, number, number, number, number, number], field: (x: number, y: number, z: number) => number, mode: 'carve' | 'add', material = 0): SampleBox | null {
    const v = this.voxel;
    const x0 = Math.max(1, Math.floor((box[0] - this.ox) / v) - 1);
    const y0 = Math.max(1, Math.floor((box[1] - this.oy) / v) - 1);
    const z0 = Math.max(1, Math.floor((box[2] - this.oz) / v) - 1);
    const x1 = Math.min(this.nx - 2, Math.ceil((box[3] - this.ox) / v) + 1);
    const y1 = Math.min(this.ny - 2, Math.ceil((box[4] - this.oy) / v) + 1);
    const z1 = Math.min(this.nz - 2, Math.ceil((box[5] - this.oz) / v) + 1);
    if (x0 > x1 || y0 > y1 || z0 > z1) return null;
    let changed = false;
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = this.index(x, y, z);
          const d = field(this.ox + x * v, this.oy + y * v, this.oz + z * v);
          const old = this.data[i];
          if (mode === 'carve') {
            if (-d <= old) continue;
            this.data[i] = -d;
            if (old < 0 && d <= 0) this.altered.push(i);
            if (Math.abs(d) < v * 1.5) this.mat[i] = (this.mat[i] & 0x7f) | FRESH;
          } else {
            if (d >= old) continue;
            this.data[i] = d;
            if (old >= 0 && d < 0) this.altered.push(i);
            this.mat[i] = material & 0x7f;
          }
          changed = true;
        }
      }
    }
    return changed ? [x0, y0, z0, x1, y1, z1] : null;
  }

  carveSphere(cx: number, cy: number, cz: number, r: number): SampleBox | null {
    return this.apply([cx - r, cy - r, cz - r, cx + r, cy + r, cz + r], (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r, 'carve');
  }

  carveCapsule(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): SampleBox | null {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l2 = dx * dx + dy * dy + dz * dz || 1;
    return this.apply(
      [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r],
      (x, y, z) => {
        let t = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - r;
      },
      'carve',
    );
  }

  /** Remove a slab of `thickness` around the plane n·p = d, through the whole volume. */
  carveSlab(nx: number, ny: number, nz: number, d: number, thickness: number): SampleBox | null {
    const half = thickness / 2;
    const v = this.voxel;
    const { data, mat } = this;
    // #42: only six voxels to either side: that leaves the surface the very same, normals too (four move a few normals by a thousandth).
    const reach = half + v * 6;
    let changed = false;
    for (let z = 1; z <= this.nz - 2; z++) {
      for (let y = 1; y <= this.ny - 2; y++) {
        // Along x the distance runs evenly: from `at` in steps of `step`.
        const at = nx * this.ox + ny * (this.oy + y * v) + nz * (this.oz + z * v) - d;
        const step = nx * v;
        let x0 = 1;
        let x1 = this.nx - 2;
        if (Math.abs(step) < 1e-9) {
          if (Math.abs(at) > reach) continue;
        } else {
          const a = (-reach - at) / step;
          const b = (reach - at) / step;
          x0 = Math.max(x0, Math.ceil(Math.min(a, b)));
          x1 = Math.min(x1, Math.floor(Math.max(a, b)));
        }
        const row = this.index(0, y, z);
        for (let x = x0; x <= x1; x++) {
          const i = row + x;
          const old = data[i];
          const cut = half - Math.abs(at + step * x);
          if (cut <= old) continue;
          data[i] = cut;
          if (old < 0 && cut >= 0) this.altered.push(i);
          if (Math.abs(cut) < v * 1.5) mat[i] = (mat[i] & 0x7f) | FRESH;
          changed = true;
        }
      }
    }
    return changed ? [1, 1, 1, this.nx - 2, this.ny - 2, this.nz - 2] : null;
  }

  /** #102: a standing slot from (ax, az) to (bx, bz), between two heights: what an upright blade leaves. */
  carveSlot(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, half: number): SampleBox | null {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const midY = (y0 + y1) / 2;
    const tall = (y1 - y0) / 2;
    return this.apply(
      [Math.min(ax, bx) - half, y0, Math.min(az, bz) - half, Math.max(ax, bx) + half, y1, Math.max(az, bz) + half],
      (x, y, z) => {
        const px = x - ax;
        const pz = z - az;
        return Math.max(Math.abs(px * dz - pz * dx) - half, Math.abs(px * dx + pz * dz - len / 2) - len / 2 - half * 0.5, Math.abs(y - midY) - tall);
      },
      'carve',
    );
  }

  /** #102: a groove of radius `r` along the points in `line` (x, y, z, …). */
  carveGroove(line: ArrayLike<number>, r: number): SampleBox | null {
    const n = Math.floor(line.length / 3);
    if (n < 2) return null;
    const box: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 3; i++) {
      box[i % 3] = Math.min(box[i % 3], line[i] - r);
      box[3 + (i % 3)] = Math.max(box[3 + (i % 3)], line[i] + r);
    }
    return this.apply(
      box,
      (x, y, z) => {
        let best = Infinity;
        for (let i = 0; i + 5 < n * 3; i += 3) {
          const ax = line[i];
          const ay = line[i + 1];
          const az = line[i + 2];
          const dx = line[i + 3] - ax;
          const dy = line[i + 4] - ay;
          const dz = line[i + 5] - az;
          let t = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1);
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t));
        }
        return best - r;
      },
      'carve',
    );
  }

  addSphere(cx: number, cy: number, cz: number, r: number, material: number): SampleBox | null {
    return this.apply([cx - r, cy - r, cz - r, cx + r, cy + r, cz + r], (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r, 'add', material);
  }

  /**
   * Every solid island that no longer hangs together with the ground is lifted
   * out of the volume and returned (largest first). Islands under `minSamples`
   * just vanish (dust). Whatever is loose now touches a sample altered since
   * the last look, so the search starts there, goes down first, and stops at
   * the first anchored sample (#42); `tests/voxelVolume.test.ts` holds it
   * against a flood of the whole volume.
   */
  detach(minSamples = 8): { pieces: Detached[]; box: SampleBox | null; removed: number } {
    const { nx, ny, nz, data, marks, queue } = this;
    const sy = nx;
    const sz = nx * ny;
    const altered = this.altered;
    this.altered = [];
    // Each search has its own number; from `first` on they belong to this look.
    if (this.mark > 0xfffffff0 - altered.length * 7) {
      marks.fill(0);
      this.mark = 0;
    }
    const first = this.mark + 1;
    const loose: Array<{ from: number; cells: Int32Array }> = [];
    const stack: number[] = [];
    const sides = [0, -sy, 1, -1, sz, -sz, sy];
    /** Does the rock at `start` stand on the ground? If not, all of it is one island. */
    const search = (start: number): void => {
      const mine = ++this.mark;
      let tail = 0;
      let least = start;
      stack.length = 0;
      stack.push(start);
      marks[start] = mine;
      while (stack.length > 0) {
        const at = stack.pop()!;
        queue[tail++] = at;
        if (at < least) least = at;
        const y = Math.floor(at / nx) % ny;
        if (y >= 1 && y <= Math.min(ny - 2, this.anchorTop[(at % nx) + nx * Math.floor(at / sz)])) return;
        // The way down is pushed last and so taken first.
        for (let k = 6; k > 0; k--) {
          const to = at + sides[k];
          if (data[to] >= 0 || marks[to] === mine) continue;
          // Reached by an earlier search of this look: that one ended on the ground, or it would have come here itself.
          if (marks[to] >= first) return;
          marks[to] = mine;
          stack.push(to);
        }
      }
      loose.push({ from: least, cells: queue.slice(0, tail) });
    };
    for (const cell of altered) for (const side of sides) if (data[cell + side] < 0 && marks[cell + side] < first) search(cell + side);
    loose.sort((a, b) => a.from - b.from);
    const pieces: Detached[] = [];
    let removed = 0;
    const box: SampleBox = [nx, ny, nz, -1, -1, -1];
    for (const { cells } of loose) {
      const count = cells.length;
      let x0 = nx;
      let y0 = ny;
      let z0 = nz;
      let x1 = -1;
      let y1 = -1;
      let z1 = -1;
      for (let q = 0; q < count; q++) {
        const j = cells[q];
        const x = j % nx;
        const y = Math.floor(j / nx) % ny;
        const z = Math.floor(j / sz);
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (z < z0) z0 = z;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
        if (z > z1) z1 = z;
      }
      // Its own grid, one empty sample all round.
      const bx = x1 - x0 + 3;
      const by = y1 - y0 + 3;
      const bz = z1 - z0 + 3;
      const sdf = new Float32Array(bx * by * bz).fill(this.voxel);
      const material = new Uint8Array(sdf.length).fill(1);
      for (let q = 0; q < count; q++) {
        const j = cells[q];
        const x = j % nx;
        const y = Math.floor(j / nx) % ny;
        const z = Math.floor(j / sz);
        const k = x - x0 + 1 + bx * (y - y0 + 1 + by * (z - z0 + 1));
        sdf[k] = this.data[j];
        material[k] = this.mat[j];
        this.data[j] = this.voxel;
      }
      removed += count;
      box[0] = Math.min(box[0], x0 - 1);
      box[1] = Math.min(box[1], y0 - 1);
      box[2] = Math.min(box[2], z0 - 1);
      box[3] = Math.max(box[3], x1 + 1);
      box[4] = Math.max(box[4], y1 + 1);
      box[5] = Math.max(box[5], z1 + 1);
      if (count < minSamples) continue;
      const v = this.voxel;
      pieces.push({ sdf, material, nx: bx, ny: by, nz: bz, ox: this.ox + (x0 - 1) * v, oy: this.oy + (y0 - 1) * v, oz: this.oz + (z0 - 1) * v, samples: count });
    }
    pieces.sort((a, b) => b.samples - a.samples);
    return { pieces, box: removed > 0 ? box : null, removed };
  }

  /** Chunk grid size. */
  chunkCounts(): [number, number, number] {
    return [Math.ceil((this.nx - 1) / CHUNK), Math.ceil((this.ny - 1) / CHUNK), Math.ceil((this.nz - 1) / CHUNK)];
  }

  /** Chunks whose faces a sample box can change. */
  chunksIn(box: SampleBox, out: Array<[number, number, number]> = []): Array<[number, number, number]> {
    const [cx, cy, cz] = this.chunkCounts();
    for (let k = Math.max(0, Math.floor((box[2] - 1) / CHUNK)); k <= Math.min(cz - 1, Math.floor((box[5] + 1) / CHUNK)); k++) {
      for (let j = Math.max(0, Math.floor((box[1] - 1) / CHUNK)); j <= Math.min(cy - 1, Math.floor((box[4] + 1) / CHUNK)); j++) {
        for (let i = Math.max(0, Math.floor((box[0] - 1) / CHUNK)); i <= Math.min(cx - 1, Math.floor((box[3] + 1) / CHUNK)); i++) out.push([i, j, k]);
      }
    }
    return out;
  }

  /**
   * Mesher input for one chunk: its samples plus one on each side (outside
   * the volume reads as empty). Faces are owned by edges starting inside it.
   */
  chunkInput(i: number, j: number, k: number): NetsInput {
    const n = CHUNK + 3;
    const sdf = new Float32Array(n * n * n);
    const material = new Uint8Array(sdf.length);
    const gx = i * CHUNK - 1;
    const gy = j * CHUNK - 1;
    const gz = k * CHUNK - 1;
    sdf.fill(this.voxel);
    // Copy whole x-rows of the overlap.
    const x0 = Math.max(0, -gx);
    const x1 = Math.min(n, this.nx - gx);
    for (let z = 0; z < n; z++) {
      const Z = gz + z;
      if (Z < 0 || Z >= this.nz || x1 <= x0) continue;
      for (let y = 0; y < n; y++) {
        const Y = gy + y;
        if (Y < 0 || Y >= this.ny) continue;
        const o = x0 + n * (y + n * z);
        const s = this.index(gx + x0, Y, Z);
        sdf.set(this.data.subarray(s, s + x1 - x0), o);
        material.set(this.mat.subarray(s, s + x1 - x0), o);
      }
    }
    const v = this.voxel;
    return { sdf, material, nx: n, ny: n, nz: n, scale: v, ox: this.ox + gx * v, oy: this.oy + gy * v, oz: this.oz + gz * v, lo: [1, 1, 1], hi: [CHUNK + 1, CHUNK + 1, CHUNK + 1] };
  }

  /** Solid volume (m³), for stats and tests. */
  solidVolume(): number {
    let n = 0;
    for (let i = 0; i < this.data.length; i++) if (this.data[i] < 0) n++;
    return n * this.voxel ** 3;
  }
}
