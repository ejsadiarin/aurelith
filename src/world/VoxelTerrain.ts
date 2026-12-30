import { strokePlane, type StrokeSample } from '../destruction/SliceField';
import * as THREE from 'three';
import { withRockGrain } from './rockGrain';
import { LAYER, type Physics, type Rapier } from '../physics/Physics';
import type { Soup } from '../destruction/Slicer';
import { CHUNK, FRESH, VoxelVolume, type Detached, type SampleBox, type VolumeShape } from './voxel/VoxelVolume';
import { MesherPool } from './voxel/MesherPool';
import type { PaintedMesh } from './voxel/meshJob';

/**
 * Volumetric terrain (#23): mountains, spires and cliffs as signed distance
 * voxels (`VoxelVolume`), meshed in 32³ chunks by Surface Nets on two
 * workers, with a static Rapier trimesh per chunk. The heightfield stays the
 * meadow; volumes stand on it and can be carved without depth clamps,
 * bored through (Hollow Purple) and sliced (Cleave), and a severed top
 * leaves the volume as a rigid body.
 *
 * Edits are an ordered op list (saved, replayed on load). An edit's chunk
 * meshes and detached pieces swap in together when the workers finish; the
 * old meshes and colliders stay until then.
 */

/** [0, x, y, z, r] sphere · [1, ax, ay, az, bx, by, bz, r] capsule · [2, nx, ny, nz, d, t, volume] slab · [3, x, y, z, r, material] add · [4, ax, az, bx, bz, y0, y1, half] upright slot · [5, r, x, y, z, …] groove. */
export type VoxelOp = number[];

export interface VoxelRegion {
  id: string;
  shape: VolumeShape;
  /** Painter id (`PAINTERS` in voxel/shapes): workers paint the chunks. */
  painter: number;
}

export interface VoxelEdit {
  kind: 'crater' | 'tunnel' | 'slice' | 'add';
  x: number;
  y: number;
  z: number;
  /** Solid volume removed (m³), for dust, shake and audio scale. */
  removed: number;
  detached: number;
}

interface ChunkState {
  i: number;
  j: number;
  k: number;
  mesh: THREE.Mesh | null;
  collider: Rapier.Collider | null;
  /** Latest requested version; results of older requests are dropped. */
  want: number;
  triangles: number;
}

interface VolumeState {
  region: VoxelRegion;
  volume: VoxelVolume;
  chunks: Map<number, ChunkState>;
}

interface ChunkResult {
  state: VolumeState;
  chunk: ChunkState;
  version: number;
  out: PaintedMesh;
}

interface ColliderJob {
  chunk: ChunkState;
  positions: Float32Array;
  indices: Uint32Array;
}

const GLOW_SECONDS = 1.6;
/** Tilt of a Cleave's plane through a formation (rad): enough for the top to slide. */
const SLICE_SLANT = 0.42;
let sharedPool: MesherPool | null = null;
let poolUsers = 0;


export class VoxelTerrain {
  readonly group = new THREE.Group();
  private readonly volumes: VolumeState[] = [];
  private readonly material: THREE.MeshStandardMaterial;
  private readonly uniforms = { uVoxelTime: { value: 0 } };
  private readonly pool: MesherPool;
  private readonly ops: VoxelOp[] = [];
  private pending = 0;
  /** Trimesh rebuilds, spread over frames (the old collider stays until then). */
  private readonly colliderJobs: ColliderJob[] = [];
  private waiters: Array<() => void> = [];
  private time = 0;
  /** Latest edit window: fresh vertices inside it glow. */
  private glowBox: [number, number, number, number, number, number] | null = null;
  private glowAt = -100;
  private disposed = false;
  /** A severed piece leaves the volume: its soup in world space. */
  onDetach: ((soup: Soup, vx: number, vy: number, vz: number) => void) | null = null;
  onEdit: ((edit: VoxelEdit) => void) | null = null;
  readonly stats = { edits: 0, lastMainMs: 0, maxMainMs: 0, lastApplyMs: 0, maxApplyMs: 0, lastSwapMs: 0, maxSwapMs: 0, maxColliderFrameMs: 0, detached: 0, chunkMeshes: 0 };

  constructor(private readonly physics: Physics) {
    this.group.name = 'VoxelTerrain';
    if (!sharedPool) sharedPool = new MesherPool(2);
    poolUsers++;
    this.pool = sharedPool;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, dithering: true });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uVoxelTime = this.uniforms.uVoxelTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uVoxelTime;\nvarying float vGlow;')
        // Weathered rock is round; where the surface turns hard (a cut's rim) it stays an edge.
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          normal = normalize(mix(facet, normal, smoothstep(0.78, 0.9, dot(facet, normal))));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float hot = clamp(1.0 - (uVoxelTime - vGlow) / ${GLOW_SECONDS.toFixed(2)}, 0.0, 1.0);
          totalEmissiveRadiance += vec3(1.0, 0.56, 0.24) * hot * hot * 1.3;`,
        );
    };
    withRockGrain(this.material, { scale: 17, strength: 0.32, hew: 0.36 });
  }

  /** Add a formation and mesh it (async). */
  add(region: VoxelRegion): void {
    const volume = new VoxelVolume(region.shape);
    const state: VolumeState = { region, volume, chunks: new Map() };
    this.volumes.push(state);
    this.remeshAll(state);
  }

  get regions(): readonly string[] {
    return this.volumes.map((v) => v.region.id);
  }

  /**
   * Resolves when every requested mesh has swapped in, with its collider
   * (debug/tests: drains the collider queue at once, so it works paused).
   */
  async ready(): Promise<void> {
    while (this.pending > 0) await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.drainColliders(Infinity);
  }

  private drainColliders(budgetMs: number): void {
    const t0 = performance.now();
    while (this.colliderJobs.length > 0) {
      const job = this.colliderJobs.shift()!;
      this.physics.removeCollider(job.chunk.collider);
      job.chunk.collider = this.physics.addTrimesh(job.positions, job.indices, LAYER.STATIC);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  /* Queries -------------------------------------------------------- */

  /** Highest volume surface over (x, z), or null where no volume stands. */
  topAt(x: number, z: number): number | null {
    let best: number | null = null;
    for (const { volume } of this.volumes) {
      const b = volume.bounds();
      if (x < b[0] || x > b[3] || z < b[2] || z > b[5]) continue;
      const top = volume.topAt(x, z);
      if (top !== null && (best === null || top > best)) best = top;
    }
    return best;
  }

  solidAt(x: number, y: number, z: number): boolean {
    for (const { volume } of this.volumes) if (volume.solidAt(x, y, z)) return true;
    return false;
  }

  /** Does a horizontal segment at height y cross solid rock (sampled per voxel)? */
  crosses(ax: number, az: number, bx: number, bz: number, y: number): VoxelVolume[] {
    const out: VoxelVolume[] = [];
    for (const { volume } of this.volumes) {
      const b = volume.bounds();
      if (Math.max(ax, bx) < b[0] || Math.min(ax, bx) > b[3] || Math.max(az, bz) < b[2] || Math.min(az, bz) > b[5]) continue;
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / volume.voxel));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        if (volume.solidAt(ax + (bx - ax) * t, y, az + (bz - az) * t)) {
          out.push(volume);
          break;
        }
      }
    }
    return out;
  }

  /** Volume bounds as [minX, minY, minZ, maxX, maxY, maxZ] with the column top and ground. */
  info(): Array<{ id: string; bounds: number[]; chunks: number; triangles: number; bytes: number; solid: number; fresh: number }> {
    return this.volumes.map(({ region, volume, chunks }) => {
      let triangles = 0;
      for (const c of chunks.values()) triangles += c.triangles;
      let fresh = 0;
      for (let i = 0; i < volume.mat.length; i++) if (volume.mat[i] & FRESH && volume.data[i] < 0) fresh++;
      return { id: region.id, bounds: volume.bounds().map((n) => Math.round(n * 10) / 10), chunks: chunks.size, triangles, bytes: volume.bytes, solid: Math.round(volume.solidVolume()), fresh };
    });
  }

  get bytes(): number {
    let n = 0;
    for (const { volume } of this.volumes) n += volume.bytes;
    return n;
  }

  get workerStats(): MesherPool['stats'] {
    return this.pool.stats;
  }

  /**
   * Push a flying sphere out of the rock: march along the volume's
   * gradient (finite differences of the samples).
   */
  pushOut(position: THREE.Vector3, radius: number): boolean {
    let hit = false;
    for (const { volume } of this.volumes) {
      const b = volume.bounds();
      if (position.x < b[0] - radius || position.x > b[3] + radius || position.y < b[1] - radius || position.y > b[4] + radius || position.z < b[2] - radius || position.z > b[5] + radius) continue;
      for (let pass = 0; pass < 4; pass++) {
        const d = this.sample(volume, position.x, position.y, position.z);
        if (d >= radius) break;
        const e = volume.voxel;
        let gx = this.sample(volume, position.x + e, position.y, position.z) - this.sample(volume, position.x - e, position.y, position.z);
        let gy = this.sample(volume, position.x, position.y + e, position.z) - this.sample(volume, position.x, position.y - e, position.z);
        let gz = this.sample(volume, position.x, position.y, position.z + e) - this.sample(volume, position.x, position.y, position.z - e);
        const l = Math.hypot(gx, gy, gz);
        if (l < 1e-5) {
          gx = 0;
          gy = 1;
          gz = 0;
        } else {
          gx /= l;
          gy /= l;
          gz /= l;
        }
        const push = radius - d + 0.02;
        position.x += gx * push;
        position.y += gy * push;
        position.z += gz * push;
        hit = true;
      }
    }
    return hit;
  }

  /** Trilinear SDF sample (outside the grid reads as open air). */
  private sample(volume: VoxelVolume, x: number, y: number, z: number): number {
    const v = volume.voxel;
    const fx = (x - volume.ox) / v;
    const fy = (y - volume.oy) / v;
    const fz = (z - volume.oz) / v;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    // The outermost layer is a closing shell of `v` (not a distance): reading
    // it would hold a flyer a voxel off every top (#53), so past the inner
    // samples it is open air that grows with the distance.
    const ox = Math.max(1 - fx, 0, fx - (volume.nx - 2));
    const oy = Math.max(1 - fy, 0, fy - (volume.ny - 2));
    const oz = Math.max(1 - fz, 0, fz - (volume.nz - 2));
    if (ox > 0 || oy > 0 || oz > 0) return v * (4 + Math.hypot(ox, oy, oz));
    const tx = fx - i;
    const ty = fy - j;
    const tz = fz - k;
    const d = volume.data;
    const sx = 1;
    const sy = volume.nx;
    const sz = volume.nx * volume.ny;
    const o = volume.index(i, j, k);
    const c00 = d[o] + (d[o + sx] - d[o]) * tx;
    const c10 = d[o + sy] + (d[o + sy + sx] - d[o + sy]) * tx;
    const c01 = d[o + sz] + (d[o + sz + sx] - d[o + sz]) * tx;
    const c11 = d[o + sz + sy] + (d[o + sz + sy + sx] - d[o + sz + sy]) * tx;
    const c0 = c00 + (c10 - c00) * ty;
    const c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  }

  /* Edits ---------------------------------------------------------- */

  carveSphere(x: number, y: number, z: number, r: number): number {
    return this.edit([0, x, y, z, r], 'crater');
  }

  carveCapsule(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): number {
    return this.edit([1, ax, ay, az, bx, by, bz, r], 'tunnel');
  }

  /** Remove a slab of `thickness` around the plane n·p = d through one volume. */
  sliceSlab(volume: number, nx: number, ny: number, nz: number, d: number, thickness: number): number {
    return this.edit([2, nx, ny, nz, d, thickness, volume], 'slice');
  }

  /**
   * Cleave (#21 → #23): each volume the stroke crosses is cut by one plane
   * through the whole formation. Default: through the slash at ~45% of the
   * formation's height, tilted away from the hero so the top slides off;
   * with `eye`, the plane through the eye and the stroke (Alt-drag).
   */
  slicePath(points: ReadonlyArray<{ x: number; z: number }>, from: { x: number; z: number }, eye: THREE.Vector3 | null = null): number {
    let cuts = 0;
    const done = new Set<number>();
    for (let s = 0; s + 1 < points.length; s++) {
      const a = points[s];
      const b = points[s + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-4) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      for (let index = 0; index < this.volumes.length; index++) {
        if (done.has(index)) continue;
        const { volume, region } = this.volumes[index];
        const bounds = volume.bounds();
        const cx = (bounds[0] + bounds[3]) / 2;
        const cz = (bounds[2] + bounds[5]) / 2;
        const ground = region.shape.ground(cx, cz);
        const top = volume.topAt(cx, cz) ?? bounds[4];
        const cutY = ground + Math.max(2.5, (top - ground) * 0.45);
        if (this.crosses(a.x, a.z, b.x, b.z, cutY).indexOf(volume) < 0) continue;
        done.add(index);
        let nx: number;
        let ny: number;
        let nz: number;
        let d: number;
        if (eye) {
          const e1x = a.x - eye.x;
          const e1y = cutY - eye.y;
          const e1z = a.z - eye.z;
          const e2x = b.x - eye.x;
          const e2y = cutY - eye.y;
          const e2z = b.z - eye.z;
          nx = e1y * e2z - e1z * e2y;
          ny = e1z * e2x - e1x * e2z;
          nz = e1x * e2y - e1y * e2x;
          const l = Math.hypot(nx, ny, nz) || 1;
          const sign = ny < 0 ? -1 : 1;
          nx = (nx / l) * sign;
          ny = (ny / l) * sign;
          nz = (nz / l) * sign;
          d = nx * eye.x + ny * eye.y + nz * eye.z;
        } else {
          let sx = dz;
          let sz = -dx;
          if (sx * (cx - from.x) + sz * (cz - from.z) < 0) {
            sx = -sx;
            sz = -sz;
          }
          nx = sx * Math.sin(SLICE_SLANT);
          ny = Math.cos(SLICE_SLANT);
          nz = sz * Math.sin(SLICE_SLANT);
          d = nx * a.x + ny * cutY + nz * a.z;
        }
        if (this.sliceSlab(index, nx, ny, nz, d, Math.max(0.5, volume.voxel * 1.6)) > 0) cuts++;
      }
    }
    return cuts;
  }

  /**
   * #102: an upright blade `top` metres tall goes from a to b: a slot through
   * whatever rock stands on that stretch. Returns the formations it cut.
   */
  slot(ax: number, az: number, bx: number, bz: number, top: number): number {
    let cuts = 0;
    for (const { volume, region } of this.volumes) {
      const ground = region.shape.ground((ax + bx) / 2, (az + bz) / 2);
      const b = volume.bounds();
      if (Math.max(ax, bx) < b[0] || Math.min(ax, bx) > b[3] || Math.max(az, bz) < b[2] || Math.min(az, bz) > b[5]) continue;
      if (this.crosses(ax, az, bx, bz, ground + 1.2).indexOf(volume) < 0 && this.crosses(ax, az, bx, bz, ground + top * 0.6).indexOf(volume) < 0) continue;
      this.edit([4, ax, az, bx, bz, ground - 1, ground + top, Math.max(0.3, volume.voxel * 0.7)], 'slice');
      if (this.lastTouched) cuts++;
    }
    return cuts;
  }

  /**
   * #102: a blade too weak for rock strikes it going (dx, dz) at (x, z): a
   * shallow upright groove down the face it meets, `top` metres high.
   */
  scratch(x: number, z: number, dx: number, dz: number, top: number): boolean {
    let marked = false;
    for (const { volume, region } of this.volumes) {
      const ground = region.shape.ground(x, z);
      const b = volume.bounds();
      if (x < b[0] - 8 || x > b[3] + 8 || z < b[2] - 8 || z > b[5] + 8) continue;
      const line: number[] = [];
      for (let y = ground + 0.4; y <= ground + top; y += 1.1) {
        // Down the face: the first rock on this height, looking along the flight.
        let hit = Infinity;
        for (let s = -5; s <= 8; s += volume.voxel * 0.5) {
          if (volume.solidAt(x + dx * s, y, z + dz * s)) {
            hit = s;
            break;
          }
        }
        if (hit === Infinity) {
          // Over the top of the rock: the groove ends here.
          if (line.length > 0) break;
          continue;
        }
        line.push(x + dx * hit, y, z + dz * hit);
      }
      if (line.length < 6) continue;
      this.edit([5, volume.voxel * 0.95, ...line], 'crater');
      marked = true;
    }
    return marked;
  }

  /** Whether the last edit changed any rock. */
  private lastTouched = false;

  /**
   * #55: cut every formation the screen stroke touched (first surface hit
   * inside its bounds) by the plane through the eye and the stroke across it.
   */
  sliceStroke(samples: ReadonlyArray<StrokeSample>, eye: { x: number; y: number; z: number }, seen?: Set<string>): number {
    let cuts = 0;
    for (let index = 0; index < this.volumes.length; index++) {
      if (seen?.has(`rock:${index}`)) continue;
      const { volume } = this.volumes[index];
      const b = volume.bounds();
      let first = -1;
      let last = -1;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        if (s.hit !== 2) continue;
        if (s.x < b[0] - 0.6 || s.x > b[3] + 0.6 || s.y < b[1] - 0.6 || s.y > b[4] + 0.6 || s.z < b[2] - 0.6 || s.z > b[5] + 0.6) continue;
        if (first < 0) first = i;
        last = i;
      }
      if (first < 0) continue;
      const plane = strokePlane(samples[Math.max(0, first - 1)], samples[Math.min(samples.length - 1, last + 1)], eye);
      if (!plane) continue;
      if (this.sliceSlab(index, plane.nx, plane.ny, plane.nz, plane.d, Math.max(0.5, volume.voxel * 1.6)) > 0) {
        cuts++;
        seen?.add(`rock:${index}`);
      }
    }
    return cuts;
  }

  addSphere(x: number, y: number, z: number, r: number, material: number): number {
    return this.edit([3, x, y, z, r, material], 'add');
  }

  /** The op list, for the save. */
  get editLog(): readonly VoxelOp[] {
    return this.ops;
  }

  /** Replay a saved op list (severed pieces are already gone). */
  restore(ops: readonly VoxelOp[]): number {
    let n = 0;
    for (const op of ops) {
      if (!Array.isArray(op) || op.some((v) => typeof v !== 'number' || !Number.isFinite(v))) continue;
      for (const state of this.volumes) this.applyOp(state.volume, op);
      this.ops.push(op.slice());
      n++;
    }
    if (n === 0) return 0;
    for (const state of this.volumes) {
      state.volume.detach();
      // Replayed fresh cuts are weathered over: plain rock.
      for (let i = 0; i < state.volume.mat.length; i++) state.volume.mat[i] &= ~FRESH;
      this.remeshAll(state);
    }
    return n;
  }

  /** Back to the pristine formations. */
  reset(): void {
    // Nothing was cut since it was built: it stands as it stood.
    if (this.ops.length === 0 && !this.glowBox) return;
    this.ops.length = 0;
    this.glowBox = null;
    for (const state of this.volumes) {
      state.volume.rebuild();
      this.remeshAll(state);
    }
  }

  update(dt: number): void {
    this.time += dt;
    this.uniforms.uVoxelTime.value = this.time;
    if (this.colliderJobs.length === 0) return;
    // ≤ 3 ms of trimesh builds per frame (at least one).
    const t0 = performance.now();
    this.drainColliders(3);
    this.stats.maxColliderFrameMs = Math.max(this.stats.maxColliderFrameMs, performance.now() - t0);
  }

  private flush(): void {
    if (this.pending > 0) return;
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }

  private applyOp(volume: VoxelVolume, op: VoxelOp): SampleBox | null {
    switch (op[0]) {
      case 0:
        return volume.carveSphere(op[1], op[2], op[3], op[4]);
      case 1:
        return volume.carveCapsule(op[1], op[2], op[3], op[4], op[5], op[6], op[7]);
      case 2:
        return op[6] === undefined || this.volumes[op[6]]?.volume === volume ? volume.carveSlab(op[1], op[2], op[3], op[4], op[5]) : null;
      case 3:
        return volume.addSphere(op[1], op[2], op[3], op[4], op[5]);
      case 4:
        return volume.carveSlot(op[1], op[2], op[3], op[4], op[5], op[6], op[7]);
      case 5:
        return volume.carveGroove(op.slice(2), op[1]);
      default:
        return null;
    }
  }

  /** The healing world: rock stands; blows only throw chips off it. */
  stands = false;
  /** A blow met rock that stands: where, and how big it was. */
  onStrike: ((x: number, y: number, z: number, size: number) => void) | null = null;

  /** Where an op first meets rock, or null. */
  private meets(op: VoxelOp): [number, number, number, number] | null {
    if (op[0] === 0) return this.near(op[1], op[2], op[3], op[4]) ? [op[1], op[2], op[3], op[4]] : null;
    if (op[0] === 5) return [op[2], op[3], op[4], 0.8];
    if (op[0] !== 1 && op[0] !== 4) return null;
    const line = op[0] === 1 ? [op[1], op[2], op[3], op[4], op[5], op[6]] : [op[1], (op[5] + op[6]) / 2, op[2], op[3], (op[5] + op[6]) / 2, op[4]];
    const n = Math.max(1, Math.ceil(Math.hypot(line[3] - line[0], line[4] - line[1], line[5] - line[2])));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const at = [line[0] + (line[3] - line[0]) * t, line[1] + (line[4] - line[1]) * t, line[2] + (line[5] - line[2]) * t];
      if (this.solidAt(at[0], at[1], at[2])) return [at[0], at[1], at[2], op[0] === 1 ? op[7] : 1.2];
    }
    return null;
  }

  private near(x: number, y: number, z: number, r: number): boolean {
    const d = r * 0.7;
    return this.solidAt(x, y, z) || this.solidAt(x + d, y, z) || this.solidAt(x - d, y, z) || this.solidAt(x, y, z + d) || this.solidAt(x, y, z - d) || this.solidAt(x, y - d, z);
  }

  /** Apply an op to every volume; returns the solid volume removed (m³). */
  private edit(raw: VoxelOp, kind: VoxelEdit['kind']): number {
    if (this.stands && kind !== 'add') {
      const met = this.meets(raw);
      this.lastTouched = met !== null;
      if (met) this.onStrike?.(...met);
      return 0;
    }
    const t0 = performance.now();
    const op = raw.map((v, i) => (i === 0 ? v : Math.round(v * 1000) / 1000));
    let removed = 0;
    let detachedCount = 0;
    let touched = false;
    const results: Array<Promise<ChunkResult | null>> = [];
    const pieces: Array<Promise<{ soup: Soup; v: [number, number, number] } | null>> = [];
    for (const state of this.volumes) {
      const { volume } = state;
      const before = kind === 'add' ? 0 : this.countSolid(volume, op);
      const box = this.applyOp(volume, op);
      if (!box) continue;
      touched = true;
      removed += Math.max(0, before - this.countSolid(volume, op)) * volume.voxel ** 3;
      // Big carves and every slice can sever something.
      let changed: SampleBox = box;
      if (kind === 'slice' || (kind !== 'add' && (op[0] === 1 || (op[0] === 0 && op[4] >= 3)))) {
        const { pieces: severed, box: lifted, removed: liftedSamples } = volume.detach();
        if (lifted) changed = union(box, lifted);
        detachedCount += severed.length;
        for (const piece of severed.slice(0, 3)) pieces.push(this.meshPiece(state, piece, kind === 'slice' ? op : null));
        if (liftedSamples > 0) this.stats.detached += severed.length;
      }
      this.markGlow(volume, changed);
      results.push(...this.requestChunks(state, volume.chunksIn(changed)));
    }
    this.lastTouched = touched;
    if (!touched) return 0;
    this.ops.push(op);
    this.stats.edits++;
    const mainMs = performance.now() - t0;
    this.stats.lastMainMs = mainMs;
    this.stats.maxMainMs = Math.max(this.stats.maxMainMs, mainMs);
    this.pending++;
    const started = t0;
    void Promise.all([Promise.all(results), Promise.all(pieces)]).then(([chunks, severed]) => {
      if (this.disposed) return;
      const s0 = performance.now();
      for (const result of chunks) if (result) this.swapChunk(result);
      for (const piece of severed) if (piece) this.onDetach?.(piece.soup, piece.v[0], piece.v[1], piece.v[2]);
      this.stats.lastSwapMs = performance.now() - s0;
      this.stats.maxSwapMs = Math.max(this.stats.maxSwapMs, this.stats.lastSwapMs);
      const applyMs = performance.now() - started;
      this.stats.lastApplyMs = applyMs;
      this.stats.maxApplyMs = Math.max(this.stats.maxApplyMs, applyMs);
      this.settle();
    });
    const g = this.glowBox;
    const x = kind === 'tunnel' ? (op[1] + op[4]) / 2 : kind === 'slice' && g ? (g[0] + g[3]) / 2 : op[1];
    const y = kind === 'tunnel' ? (op[2] + op[5]) / 2 : kind === 'slice' && g ? (g[1] + g[4]) / 2 : op[2];
    const z = kind === 'tunnel' ? (op[3] + op[6]) / 2 : kind === 'slice' && g ? (g[2] + g[5]) / 2 : op[3];
    this.onEdit?.({ kind, x, y, z, removed, detached: detachedCount });
    return removed > 0 || detachedCount > 0 ? Math.max(removed, 0.001) : 0;
  }

  /** Solid samples in an op's reach (removed-volume estimate). */
  private countSolid(volume: VoxelVolume, op: VoxelOp): number {
    if (op[0] === 2 || op[0] >= 4) return 0;
    const r = op[0] === 1 ? op[7] : op[4];
    const v = volume.voxel;
    const x0 = Math.max(0, Math.floor(((op[0] === 1 ? Math.min(op[1], op[4]) : op[1]) - r - volume.ox) / v));
    const x1 = Math.min(volume.nx - 1, Math.ceil(((op[0] === 1 ? Math.max(op[1], op[4]) : op[1]) + r - volume.ox) / v));
    const y0 = Math.max(0, Math.floor(((op[0] === 1 ? Math.min(op[2], op[5]) : op[2]) - r - volume.oy) / v));
    const y1 = Math.min(volume.ny - 1, Math.ceil(((op[0] === 1 ? Math.max(op[2], op[5]) : op[2]) + r - volume.oy) / v));
    const z0 = Math.max(0, Math.floor(((op[0] === 1 ? Math.min(op[3], op[6]) : op[3]) - r - volume.oz) / v));
    const z1 = Math.min(volume.nz - 1, Math.ceil(((op[0] === 1 ? Math.max(op[3], op[6]) : op[3]) + r - volume.oz) / v));
    let n = 0;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (volume.data[volume.index(x, y, z)] < 0) n++;
    return n;
  }

  private markGlow(volume: VoxelVolume, box: SampleBox): void {
    const v = volume.voxel;
    this.glowAt = this.time;
    this.glowBox = [volume.ox + box[0] * v, volume.oy + box[1] * v, volume.oz + box[2] * v, volume.ox + box[3] * v, volume.oy + box[4] * v, volume.oz + box[5] * v];
  }

  private remeshAll(state: VolumeState): void {
    const [cx, cy, cz] = state.volume.chunkCounts();
    const all: Array<[number, number, number]> = [];
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) all.push([i, j, k]);
    this.pending++;
    void Promise.all(this.requestChunks(state, all)).then((chunks) => {
      if (this.disposed) return;
      for (const result of chunks) if (result) this.swapChunk(result);
      this.settle();
    });
  }

  private settle(): void {
    this.pending--;
    this.flush();
  }

  /** Ask for the meshes of chunks [i, j, k]; those of one layer travel together. */
  private requestChunks(state: VolumeState, list: ReadonlyArray<readonly [number, number, number]>): Array<Promise<ChunkResult>> {
    const [cx, cy, cz] = state.volume.chunkCounts();
    const results: Array<Promise<ChunkResult>> = [];
    for (let k = 0; k < cz; k++) {
      const layer = list.filter((c) => c[2] === k);
      if (layer.length === 0) continue;
      const meshes = this.pool.meshLayer(state.volume.layer(k), state.region.painter, layer.map((c) => [c[0], c[1]] as const));
      layer.forEach(([i, j], n) => {
        const key = i + cx * (j + cy * k);
        let chunk = state.chunks.get(key);
        if (!chunk) {
          chunk = { i, j, k, mesh: null, collider: null, want: 0, triangles: 0 };
          state.chunks.set(key, chunk);
        }
        const version = ++chunk.want;
        const target = chunk;
        results.push(meshes[n].then((out) => ({ state, chunk: target, version, out })));
      });
    }
    return results;
  }

  private swapChunk({ state, chunk, version, out }: ChunkResult): void {
    if (version !== chunk.want) return;
    this.stats.chunkMeshes++;
    if (chunk.mesh) {
      chunk.mesh.geometry.dispose();
      this.group.remove(chunk.mesh);
      chunk.mesh = null;
    }
    // Its collider follows within a few frames (the old one holds until then).
    for (let q = this.colliderJobs.length - 1; q >= 0; q--) if (this.colliderJobs[q].chunk === chunk) this.colliderJobs.splice(q, 1);
    chunk.triangles = out.indices.length / 3;
    if (out.indices.length === 0) {
      this.physics.removeCollider(chunk.collider);
      chunk.collider = null;
      return;
    }
    this.colliderJobs.push({ chunk, positions: out.positions, indices: out.indices });
    const geometry = this.buildGeometry(out);
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = `voxel-${state.region.id}-${chunk.i}.${chunk.j}.${chunk.k}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    chunk.mesh = mesh;
  }

  /** Rounded by the field's slope (the shader keeps cut rims sharp); fresh vertices in the latest edit glow. */
  private buildGeometry(out: PaintedMesh): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(out.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(out.normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(out.indices, 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(out.colors, 3));
    const P = out.positions;
    const count = P.length / 3;
    const glow = new Float32Array(count).fill(-100);
    const box = this.glowBox;
    if (box) {
      for (let i = 0; i < count; i++) {
        if (!(out.materials[i] & FRESH)) continue;
        const x = P[i * 3];
        const y = P[i * 3 + 1];
        const z = P[i * 3 + 2];
        if (x >= box[0] && x <= box[3] && y >= box[1] && y <= box[4] && z >= box[2] && z <= box[5]) glow[i] = this.glowAt;
      }
    }
    geometry.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    geometry.computeBoundingSphere();
    return geometry;
  }

  /** Mesh a severed piece (worker) into a world-space faceted soup. */
  private meshPiece(state: VolumeState, piece: Detached, slab: VoxelOp | null): Promise<{ soup: Soup; v: [number, number, number] } | null> {
    const v = state.volume.voxel;
    return this.pool.mesh({ sdf: piece.sdf, material: piece.material, nx: piece.nx, ny: piece.ny, nz: piece.nz, scale: v, ox: piece.ox, oy: piece.oy, oz: piece.oz, painter: state.region.painter }).then((out) => {
      if (out.indices.length < 12) return null;
      const colors = out.colors;
      // De-index into a soup: one part (its hull is the body's collider).
      const tris = out.indices.length;
      const positions = new Float32Array(tris * 3);
      const soupColors = new Float32Array(tris * 3);
      for (let t = 0; t < tris; t++) {
        const s = out.indices[t] * 3;
        positions[t * 3] = out.positions[s];
        positions[t * 3 + 1] = out.positions[s + 1];
        positions[t * 3 + 2] = out.positions[s + 2];
        soupColors[t * 3] = colors[s];
        soupColors[t * 3 + 1] = colors[s + 1];
        soupColors[t * 3 + 2] = colors[s + 2];
      }
      const soup: Soup = { positions, colors: soupColors, parts: Int32Array.from([0, tris]) };
      // A severed top starts sliding down its cut (away from the blade).
      let vx = 0;
      let vz = 0;
      if (slab) {
        const h = Math.hypot(slab[1], slab[3]) || 1;
        vx = (slab[1] / h) * 1.6;
        vz = (slab[3] / h) * 1.6;
      }
      return { soup, v: [vx, -0.2, vz] as [number, number, number] };
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const state of this.volumes) {
      for (const chunk of state.chunks.values()) {
        chunk.mesh?.geometry.dispose();
        this.physics.removeCollider(chunk.collider);
      }
      state.chunks.clear();
    }
    this.colliderJobs.length = 0;
    this.group.clear();
    this.material.dispose();
    poolUsers--;
    if (poolUsers === 0 && sharedPool) {
      sharedPool.dispose();
      sharedPool = null;
    }
  }
}

function union(a: SampleBox, b: SampleBox): SampleBox {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])];
}

export { CHUNK };
