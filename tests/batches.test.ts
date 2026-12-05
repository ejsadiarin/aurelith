import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MeshBuilder, trs } from '../src/world/geometry';
import { BatchObject, groupParts } from '../src/destruction/Batches';
import { sliceBudgetFor } from '../src/world/Destruction';

function batch(): THREE.Mesh {
  const b = new MeshBuilder({ solids: 0.3 });
  // A floor slab (ground, never an object).
  b.add(new THREE.BoxGeometry(12, 0.2, 12), 0x888888, { matrix: trs(0, 0.1, 0) });
  // A column: two stacked drums and a cap, touching.
  b.add(new THREE.CylinderGeometry(0.5, 0.5, 2, 8), 0x888888, { matrix: trs(-3, 1.2, 0) });
  b.add(new THREE.CylinderGeometry(0.45, 0.45, 2, 8), 0x888888, { matrix: trs(-3, 3.2, 0) });
  b.add(new THREE.BoxGeometry(1.2, 0.3, 1.2), 0x888888, { matrix: trs(-3, 4.35, 0) });
  // A separate stone, with a small gold ring on it.
  b.add(new THREE.BoxGeometry(0.8, 2, 0.6), 0x888888, { matrix: trs(3, 1.2, 0) });
  b.add(new THREE.TorusGeometry(0.1, 0.02, 3, 8), 0xffcc00, { matrix: trs(3, 2.1, 0.31) });
  // A lone pebble (too small to be an object).
  b.add(new THREE.BoxGeometry(0.1, 0.1, 0.1), 0x888888, { matrix: trs(5, 0.25, 5) });
  return new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial());
}

describe('Batch objects (#21)', () => {
  it('groups touching parts into objects; floors and lone crumbs stay ground', () => {
    const mesh = batch();
    expect((mesh.geometry.userData.parts as Int32Array).length).toBe(14);
    const groups = groupParts([mesh]);
    const sizes = groups.map((g) => g.length).sort();
    expect(sizes).toEqual([2, 3]);
  });

  it('promotes by collapsing its parts in the batch, and restores exactly', () => {
    const mesh = batch();
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const before = (pos.array as Float32Array).slice();
    const column = groupParts([mesh]).find((g) => g.length === 3)!;
    let colliders = 0;
    const object = new BatchObject({ id: 'col', parts: column, interior: 'stone', colliders: (on) => (colliders += on ? 1 : -1) });
    expect(object.height).toBeGreaterThan(4);
    expect(object.soup().parts.length).toBe(6);
    object.promote();
    expect(object.available()).toBe(false);
    expect(colliders).toBe(-1);
    const ranges = mesh.geometry.userData.parts as Int32Array;
    const start = ranges[column[0].part * 2];
    const arr = pos.array as Float32Array;
    expect(arr[start * 3]).toBe(arr[(start + 5) * 3]);
    object.restore();
    expect(Array.from(arr)).toEqual(Array.from(before));
    expect(colliders).toBe(0);
  });

  it('piece budgets follow the debris presets', () => {
    expect([120, 250, 400, 700].map(sliceBudgetFor)).toEqual([40, 80, 150, 250]);
    expect(sliceBudgetFor(40)).toBeGreaterThanOrEqual(12);
  });
});
