import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Rank } from '../src/visuals/hollow/dye';
import { rankScales, SCALES } from '../src/visuals/hollow/rankScales';
import type { SuitModel } from '../src/visuals/armour/wear';

const RANKS: readonly Rank[] = ['grey', 'blue', 'purple', 'red', 'black'];

/** A breastplate with a rim standing out of it, on one bone: round like a barrel, 0.16 m before the middle. */
function plate(): SuitModel {
  const geometry = new THREE.CylinderGeometry(0.2, 0.17, 0.6, 48, 40).translate(0, 1.35, 0);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getY(i) - 1.41) < 0.01) at.setXYZ(i, at.getX(i) * 1.05, at.getY(i), at.getZ(i) * 1.05);
  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(new Uint8Array(at.count * 4).fill(3), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(at.count * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  return { geometry, maps: {} as SuitModel['maps'], cape: null };
}

describe('the sign of rank (#283)', () => {
  it('is one dragon scale for the least knight and one more for each step up', () => {
    expect(RANKS.map((r) => SCALES[r])).toEqual([1, 2, 3, 4, 5]);
  });

  it('lies on the breast of any suit: as many scales as the rank has, none of them sunk into the plate', () => {
    const suit = plate();
    const target = new THREE.Mesh(suit.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const one = rankScales(suit, 'grey').geometry.getAttribute('position').count;
    for (const rank of RANKS) {
      const { geometry } = rankScales(suit, rank);
      const at = geometry.getAttribute('position');
      expect(at.count).toBe(one * SCALES[rank]);
      expect(geometry.getAttribute('skinIndex').getX(0)).toBe(3);
      const ray = new THREE.Raycaster();
      for (let i = 0; i < at.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(at, i);
        // From outside straight at the plate: the scale comes first, and not by more than a finger's breadth.
        ray.set(new THREE.Vector3(p.x, p.y, 1), new THREE.Vector3(0, 0, -1));
        const gap = p.z - ray.intersectObject(target)[0].point.z;
        expect(gap).toBeGreaterThan(0);
        expect(gap).toBeLessThan(0.03);
      }
    }
  });
});
