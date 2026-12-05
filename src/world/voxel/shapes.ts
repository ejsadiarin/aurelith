import * as THREE from 'three';
import { hash1, hash3, mulberry32, smoothstep } from '../noise';
import type { VolumeShape } from './VoxelVolume';

/**
 * Volumetric formations (#23): signed distance fields for the voxel spires
 * and their painters. Shapes follow the stacked, leaning sandstone towers of
 * `Crags` (wide eroded foot, three bodies stepping in, a cap rock) so a
 * converted spire keeps its silhouette.
 */

export const MAT_SAND = 1;
export const MAT_ARENA = 2;

/** Colours one vertex: world position, smooth normal, material byte (bit 7 = fresh cut). */
export type VoxelPainter = (out: THREE.Color, x: number, y: number, z: number, nx: number, ny: number, nz: number, material: number) => void;

/** Smooth 3D value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const c = (dx: number, dy: number, dz: number): number => hash3(xi + dx, yi + dy, zi + dz, seed);
  const x00 = c(0, 0, 0) + (c(1, 0, 0) - c(0, 0, 0)) * u;
  const x10 = c(0, 1, 0) + (c(1, 1, 0) - c(0, 1, 0)) * u;
  const x01 = c(0, 0, 1) + (c(1, 0, 1) - c(0, 0, 1)) * u;
  const x11 = c(0, 1, 1) + (c(1, 1, 1) - c(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

export interface SpireSpec {
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
}

/** Radius profile of a stacked tower: steps in at two shoulders. */
function spireProfile(t: number): number {
  let r = 1.28 - smoothstep(0, 0.14, t) * 0.21;
  r -= smoothstep(0.14, 0.48, t) * 0.1;
  r -= smoothstep(0.47, 0.53, t) * 0.13;
  r -= smoothstep(0.53, 0.77, t) * 0.06;
  r -= smoothstep(0.76, 0.81, t) * 0.2;
  r -= smoothstep(0.81, 1, t) * 0.1;
  return r;
}

export function spireShape(spec: SpireSpec, groundAt: (x: number, z: number) => number, voxel = 0.9): VolumeShape {
  const { radius, height, seed } = spec;
  const groundY = groundAt(spec.x, spec.z);
  const baseY = groundY - 1.2;
  const rng = mulberry32(seed * 977 + 13);
  const yaw = rng() * Math.PI * 2;
  const leanX = (rng() - 0.5) * height * 0.045;
  const leanZ = (rng() - 0.5) * height * 0.045;
  const p1 = hash1(seed + 7) * 6.28;
  const p2 = hash1(seed + 11) * 6.28;
  const capped = hash1(seed + 91) > 0.36;
  const topY = baseY + height * (capped ? 1.04 : 1);
  const reach = radius * 1.45 + Math.max(Math.abs(leanX), Math.abs(leanZ));
  const ground = (x: number, z: number): number => groundAt(x, z);
  return {
    min: { x: spec.x - reach, y: baseY - 2.5, z: spec.z - reach },
    size: { x: reach * 2, y: topY - baseY + 4.5, z: reach * 2 },
    voxel,
    ground,
    sdf(x, y, z) {
      const t = Math.min(1.05, Math.max(0, (y - baseY) / height));
      const lean = Math.pow(t, 1.2);
      const dx = x - spec.x - leanX * lean;
      const dz = z - spec.z - leanZ * lean;
      const angle = Math.atan2(dz, dx) + yaw;
      // Each stacked body is its own squashed, turned block.
      const tier = t < 0.5 ? 0 : t < 0.79 ? 1 : 2;
      const squash = 0.14 + 0.06 * tier;
      let r = radius * spireProfile(t) * (1 + squash * Math.cos(2 * (angle - tier * 1.3 - p1)));
      // Wind-cut outline, broken beds and big weathered lumps.
      r *= 1 + 0.06 * Math.sin(3 * angle + p2);
      const lump = noise3(x * 0.11, y * 0.08, z * 0.11, seed) - 0.5;
      r += lump * 3.4 + (noise3(x * 0.32, y * 0.3, z * 0.32, seed + 5) - 0.5) * 1.3;
      r -= 0.7 * smoothstep(0.82, 0.97, Math.sin(y * 0.62 + 2.1 + lump * 3) * 0.5 + 0.5);
      const side = Math.hypot(dx, dz) - r;
      // A domed crown with a little cap rock.
      const crown = topY - Math.max(0, Math.hypot(dx, dz) - radius * 0.35) * 0.35 + (noise3(x * 0.3, 0, z * 0.3, seed + 3) - 0.5) * 1.2;
      const top = y - crown;
      return Math.max(side, top, groundY - 30 - y);
    },
    material: () => MAT_SAND,
  };
}

const SAND_PALE = new THREE.Color(0xf3e7cf);
const SAND_LIGHT = new THREE.Color(0xe6d4b4);
const SAND_MID = new THREE.Color(0xd5bd98);
const SAND_BED = new THREE.Color(0xb39676);
const COOL_SHADOW = new THREE.Color(0x8b8794);
const ARENA_A = new THREE.Color(0xd7a978);
const ARENA_B = new THREE.Color(0xb98458);
const ARENA_C = new THREE.Color(0x9c6b4c);
const ARENA_TOP = new THREE.Color(0x8fa65a);
/** Fresh-cut rock: the unweathered heart of the sandstone. */
const FRESH_SAND = new THREE.Color(0xf7d9ad);
const FRESH_DEEP = new THREE.Color(0xe9b98a);

/** Painters by id (workers can't take closures): `VoxelRegion.painter`. */
export const PAINTERS: VoxelPainter[] = [];

/** Sandstone beds, after `paintSandstone` in Crags; fresh cuts are paler and warmer. */
export const paintVoxelSandstone: VoxelPainter = (out, x, y, z, nx, ny, nz, material) => {
  const up = Math.max(0, ny);
  const fresh = (material & 0x80) !== 0;
  if ((material & 0x7f) === MAT_ARENA) {
    const band = 0.5 + 0.5 * Math.sin(y * 1.35 + noise3(x * 0.15, 0, z * 0.15) * 3.2);
    out.copy(ARENA_A).lerp(ARENA_B, band).lerp(ARENA_C, smoothstep(0.55, 0.15, ny) * 0.3);
    if (!fresh && ny > 0.82 && y > 7) out.lerp(ARENA_TOP, 0.55);
  } else {
    const bed = Math.sin(y * 0.58 + 1.35) * 0.5 + 0.5;
    const broad = smoothstep(0.38, 0.86, Math.sin(y * 0.31 + 0.7) * 0.5 + 0.5);
    const seam = smoothstep(0.7, 0.94, Math.sin(y * 0.9 + 2.1) * 0.5 + 0.5);
    out.copy(SAND_LIGHT).lerp(SAND_MID, (1 - bed) * 0.5).lerp(SAND_BED, broad * 0.16 + seam * 0.12);
    out.lerp(SAND_PALE, 0.15 + up * 0.3);
    const facingSun = nx * -0.54 + nz * 0.4;
    out.lerp(COOL_SHADOW, Math.max(0, -facingSun) * 0.1);
  }
  if (fresh) out.lerp(FRESH_SAND, 0.62).lerp(FRESH_DEEP, (Math.sin(y * 2.3 + x * 0.2) * 0.5 + 0.5) * 0.3);
  // Per-vertex grain so the facets read like the hand-painted crags.
  out.multiplyScalar(0.92 + hash3(Math.round(x * 4), Math.round(y * 4), Math.round(z * 4)) * 0.12);
};


export const PAINT_SANDSTONE = PAINTERS.push(paintVoxelSandstone) - 1;
