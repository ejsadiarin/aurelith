import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fractureSeeds, fractureSoup, seededRandom } from '../src/destruction/Fracture';
import { soupBounds, soupVolume, type Soup } from '../src/destruction/Slicer';

function soupOf(...geometries: THREE.BufferGeometry[]): Soup {
  const positions: number[] = [];
  const parts: number[] = [];
  for (const g of geometries) {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    parts.push(positions.length / 3, p.count);
    for (let i = 0; i < p.count; i++) positions.push(p.getX(i), p.getY(i), p.getZ(i));
  }
  return { positions: Float32Array.from(positions), colors: new Float32Array(positions.length).fill(0.5), parts: Int32Array.from(parts) };
}

describe('Voronoi fracture (#22)', () => {
  it('a boulder shatters into ≥ 8 chunks that tile its volume (no gaps, no overlap)', () => {
    const soup = soupOf(new THREE.IcosahedronGeometry(1.2, 1), new THREE.BoxGeometry(0.8, 0.6, 0.8).translate(0.9, -0.3, 0));
    const total = soupVolume(soup);
    const seeds = fractureSeeds(soup, 14, { x: 0.8, y: 0.4, z: 0 }, seededRandom(7));
    const chunks = fractureSoup(soup, seeds);
    expect(chunks.length).toBeGreaterThanOrEqual(8);
    const sum = chunks.reduce((v, c) => v + soupVolume(c.soup), 0);
    expect(Math.abs(sum - total) / total).toBeLessThan(0.01);
    for (const c of chunks) expect(soupVolume(c.soup)).toBeGreaterThan(0);
  });

  it('is deterministic for a seed', () => {
    const soup = soupOf(new THREE.BoxGeometry(2, 1, 1));
    const a = fractureSoup(soup, fractureSeeds(soup, 10, null, seededRandom(3)));
    const b = fractureSoup(soup, fractureSeeds(soup, 10, null, seededRandom(3)));
    expect(a.map((c) => soupVolume(c.soup).toFixed(6))).toEqual(b.map((c) => soupVolume(c.soup).toFixed(6)));
  });

  it('wood splinters: cells run long along the grain', () => {
    const soup = soupOf(new THREE.CylinderGeometry(0.4, 0.45, 4, 10));
    const total = soupVolume(soup);
    const seeds = fractureSeeds(soup, 12, null, seededRandom(11));
    const chunks = fractureSoup(soup, seeds, { grain: { x: 0, y: 1, z: 0 }, grainSquash: 0.2 });
    const sum = chunks.reduce((v, c) => v + soupVolume(c.soup), 0);
    expect(Math.abs(sum - total) / total).toBeLessThan(0.01);
    // Mean aspect: height over width of each chunk's bounds.
    let aspect = 0;
    for (const c of chunks) {
      const b = soupBounds(c.soup);
      aspect += (b[4] - b[1]) / Math.max(b[3] - b[0], b[5] - b[2]);
    }
    aspect /= chunks.length;
    expect(aspect).toBeGreaterThan(1.5);
  });
});
