import { describe, expect, it } from 'vitest';
import { surfaceNets } from '../src/world/voxel/SurfaceNets';

function grid(n: number, f: (x: number, y: number, z: number) => number): Float32Array {
  const out = new Float32Array(n * n * n);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[x + n * (y + n * z)] = f(x, y, z);
  return out;
}

/** Signed volume of a triangle mesh (positive when faces wind outward). */
function volume(p: Float32Array, idx: Uint32Array): number {
  let v = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

function edgeUse(idx: Uint32Array): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < idx.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[i + k];
      const b = idx[i + ((k + 1) % 3)];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
  }
  return m;
}

describe('Surface Nets (#23)', () => {
  it('meshes a sphere as a closed, outward-wound surface of the right volume', () => {
    const n = 24;
    const r = 8;
    const c = (n - 1) / 2;
    const sdf = grid(n, (x, y, z) => Math.hypot(x - c, y - c, z - c) - r);
    const out = surfaceNets({ sdf, nx: n, ny: n, nz: n, scale: 1, ox: 0, oy: 0, oz: 0 });
    expect(out.indices.length).toBeGreaterThan(300);
    for (const count of edgeUse(out.indices).values()) expect(count).toBe(2);
    const v = volume(out.positions, out.indices);
    expect(v).toBeGreaterThan(0);
    expect(Math.abs(v - (4 / 3) * Math.PI * r ** 3) / ((4 / 3) * Math.PI * r ** 3)).toBeLessThan(0.05);
  });

  it('chunks tile: faces owned by two halves sum to the whole', () => {
    const n = 20;
    const sdf = grid(n, (x, y, z) => Math.max(Math.abs(x - 9.5) - 6, Math.abs(y - 9.5) - 4, Math.abs(z - 9.5) - 7));
    const whole = surfaceNets({ sdf, nx: n, ny: n, nz: n, scale: 1, ox: 0, oy: 0, oz: 0, lo: [1, 1, 1], hi: [n - 1, n - 1, n - 1] });
    const left = surfaceNets({ sdf, nx: n, ny: n, nz: n, scale: 1, ox: 0, oy: 0, oz: 0, lo: [1, 1, 1], hi: [10, n - 1, n - 1] });
    const right = surfaceNets({ sdf, nx: n, ny: n, nz: n, scale: 1, ox: 0, oy: 0, oz: 0, lo: [10, 1, 1], hi: [n - 1, n - 1, n - 1] });
    expect(left.indices.length + right.indices.length).toBe(whole.indices.length);
    expect(volume(left.positions, left.indices) + volume(right.positions, right.indices)).toBeCloseTo(volume(whole.positions, whole.indices), 3);
  });

  it('carries the nearest solid material onto each vertex', () => {
    const n = 12;
    const sdf = grid(n, (_x, y) => y - 5.5);
    const material = new Uint8Array(n * n * n);
    for (let i = 0; i < material.length; i++) material[i] = 3;
    const out = surfaceNets({ sdf, material, nx: n, ny: n, nz: n, scale: 0.5, ox: 0, oy: 0, oz: 0 });
    expect(out.materials.every((m) => m === 3)).toBe(true);
    for (let i = 1; i < out.positions.length; i += 3) expect(out.positions[i]).toBeCloseTo(2.75, 5);
  });
});
