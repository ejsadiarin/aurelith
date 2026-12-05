import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { sliceSoup, soupVolume, type Soup } from '../src/destruction/Slicer';

function soupOf(...geometries: THREE.BufferGeometry[]): Soup {
  const positions: number[] = [];
  const parts: number[] = [];
  for (const g of geometries) {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    parts.push(positions.length / 3, p.count);
    for (let i = 0; i < p.count; i++) positions.push(p.getX(i), p.getY(i), p.getZ(i));
  }
  const colors = new Float32Array(positions.length).fill(0.5);
  return { positions: Float32Array.from(positions), colors, parts: Int32Array.from(parts) };
}

/** Every edge of each part is shared by exactly two triangles (positions welded at 0.1 mm). */
function closedParts(soup: Soup): boolean {
  const P = soup.positions;
  const key = (i: number): string => `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`;
  for (let p = 0; p < soup.parts.length; p += 2) {
    const start = soup.parts[p];
    const count = soup.parts[p + 1];
    const edges = new Map<string, number>();
    for (let t = start; t < start + count; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = key(t + k);
        const b = key(t + ((k + 1) % 3));
        if (a === b) continue;
        const e = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    }
    for (const n of edges.values()) if (n !== 2) return false;
  }
  return true;
}

function unit(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

describe('Slicer (#21)', () => {
  it('a cube sliced diagonally keeps its volume and closes both halves', () => {
    const soup = soupOf(new THREE.BoxGeometry(2, 2, 2));
    const before = soupVolume(soup);
    expect(before).toBeCloseTo(8, 4);
    const [nx, ny, nz] = unit(1, 0.7, 0.4);
    const r = sliceSoup(soup, nx, ny, nz, 0.15);
    expect(r.above).not.toBeNull();
    expect(r.below).not.toBeNull();
    const sum = soupVolume(r.above!) + soupVolume(r.below!);
    expect(Math.abs(sum - before) / before).toBeLessThan(0.01);
    expect(soupVolume(r.above!)).toBeGreaterThan(0);
    expect(soupVolume(r.below!)).toBeGreaterThan(0);
    expect(closedParts(r.above!)).toBe(true);
    expect(closedParts(r.below!)).toBe(true);
    expect(r.capArea).toBeGreaterThan(3);
  });

  it('a cylinder sliced at a slant keeps its volume', () => {
    const soup = soupOf(new THREE.CylinderGeometry(0.6, 0.6, 3, 12));
    const before = soupVolume(soup);
    const [nx, ny, nz] = unit(0.4, 1, -0.2);
    const r = sliceSoup(soup, nx, ny, nz, 0.3);
    const sum = soupVolume(r.above!) + soupVolume(r.below!);
    expect(Math.abs(sum - before) / before).toBeLessThan(0.01);
    expect(closedParts(r.above!)).toBe(true);
    expect(closedParts(r.below!)).toBe(true);
  });

  it('a concave L made of two convex parts slices part by part', () => {
    const a = new THREE.BoxGeometry(3, 1, 1).translate(1, 0.5, 0);
    const b = new THREE.BoxGeometry(1, 3, 1).translate(-0.5, 1.5, 0);
    const soup = soupOf(a, b);
    const before = soupVolume(soup);
    expect(before).toBeCloseTo(6, 4);
    // A slanted plane through both legs.
    const [nx, ny, nz] = unit(1, 1, 0.3);
    const r = sliceSoup(soup, nx, ny, nz, 0.9);
    expect(r.above!.parts.length / 2).toBe(2);
    expect(r.below!.parts.length / 2).toBe(2);
    const sum = soupVolume(r.above!) + soupVolume(r.below!);
    expect(Math.abs(sum - before) / before).toBeLessThan(0.01);
    expect(closedParts(r.above!)).toBe(true);
    expect(closedParts(r.below!)).toBe(true);
  });

  it('parts wholly on one side are copied, and a miss slices nothing', () => {
    const soup = soupOf(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.BoxGeometry(1, 1, 1).translate(0, 3, 0));
    const r = sliceSoup(soup, 0, 1, 0, 1.75);
    expect(r.capArea).toBe(0);
    expect(r.above!.parts.length).toBe(2);
    expect(r.below!.parts.length).toBe(2);
    const miss = sliceSoup(soup, 0, 1, 0, 10);
    expect(miss.above).toBeNull();
    expect(miss.below!.positions.length).toBe(soup.positions.length);
  });

  it('re-slicing composes over three generations', () => {
    let soup = soupOf(new THREE.IcosahedronGeometry(1.2, 1));
    const total = soupVolume(soup);
    const planes: Array<[number, number, number, number]> = [
      [...unit(1, 0.2, 0), 0.1],
      [...unit(0, 1, 0.5), -0.2],
      [...unit(-0.3, 0.4, 1), 0.05],
    ];
    let kept = 0;
    for (const [nx, ny, nz, d] of planes) {
      const r = sliceSoup(soup, nx, ny, nz, d);
      expect(r.above && r.below).toBeTruthy();
      expect(closedParts(r.above!)).toBe(true);
      expect(closedParts(r.below!)).toBe(true);
      kept += soupVolume(r.above!);
      soup = r.below!;
    }
    kept += soupVolume(soup);
    expect(Math.abs(kept - total) / total).toBeLessThan(0.01);
  });
});
