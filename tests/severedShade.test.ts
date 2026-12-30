import * as THREE from 'three';
import { expect, it } from 'vitest';
import { soupBounds } from '../src/destruction/Slicer';
import { slabShape } from '../src/world/TrainingArena';
import { CREASE, soften } from '../src/world/softShade';
import { meshSevered } from '../src/world/voxel/meshJob';
import { VoxelVolume } from '../src/world/voxel/VoxelVolume';

it('#260: a severed top is shaded in the worker exactly as the slice field would shade it', () => {
  const shape = slabShape();
  const volume = new VoxelVolume(shape);
  const y = shape.min.y + shape.size.y * 0.5;
  volume.carveSlab(0.3, 0.95, 0.1, 0.3 * (shape.min.x + shape.size.x / 2) + 0.95 * y + 0.1 * (shape.min.z + shape.size.z / 2), 0.6);
  const piece = volume.detach().pieces.sort((a, b) => b.samples - a.samples)[0];
  const out = meshSevered({ ...piece, scale: shape.voxel, painter: 0 });
  if (!out) throw new Error('nothing was severed');
  expect(out.soup.positions.length).toBeGreaterThan(9000);

  // As `SliceField.addPiece` does it: round the middle of the bounds, then `soften`.
  const P = out.soup.positions.slice();
  const b = soupBounds(out.soup);
  for (let i = 0; i < P.length; i++) P[i] -= (b[i % 3] + b[(i % 3) + 3]) * 0.5;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geometry.userData.parts = out.soup.parts;
  soften(geometry, { crease: CREASE.rock, caps: new Int32Array(0) });
  // Compared as a whole: a matcher over 100,000 numbers takes seconds.
  const same = (a: ArrayLike<number>, c: ArrayLike<number>): boolean => a.length === c.length && Array.prototype.every.call(a, (v: number, i: number) => v === c[i]);
  expect(same(out.shade.normals, geometry.getAttribute('normal').array)).toBe(true);
  expect(same(out.shade.soft, geometry.getAttribute('aSoft').array)).toBe(true);
  expect(same(out.shade.edge, geometry.getAttribute('aEdge').array)).toBe(true);
});
