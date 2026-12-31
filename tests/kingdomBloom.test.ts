import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { spraysOf } from '../src/world/kingdom/bloom';

describe('blossoms of the kingdom (#274)', () => {
  it('a triangle opens into a spray round its right angle, however the packer turned it', () => {
    const [middle, long, short] = [[2, 3, 4], [2.2, 3, 4], [2, 3.09, 4]];
    for (const turned of [[middle, long, short], [long, short, middle], [short, middle, long]]) {
      const piece = new THREE.BufferGeometry();
      piece.setAttribute('position', new THREE.Float32BufferAttribute(turned.flat(), 3));
      piece.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      piece.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.5, 0.2, 0.3, 1, 0.5, 0.2, 0.3, 1, 0.5, 0.2, 0.3], 4));
      const g = spraysOf(piece);
      const [at, leaf] = [g.getAttribute('position'), g.getAttribute('aLeaf')];
      expect(at.count).toBe(4);
      for (let i = 0; i < 4; i++) {
        expect([at.getX(i), at.getY(i), at.getZ(i)]).toEqual(middle);
        expect(leaf.getZ(i)).toBeCloseTo(0.2, 4);
        // 0.45 of the long leg: blossoms.
        expect(Math.floor(leaf.getW(i))).toBe(1);
      }
    }
  });
});
