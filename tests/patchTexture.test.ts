import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dropPatches, packRect, patchTexture, pendingPatches } from '../src/world/patchTexture';

const texture = (): THREE.DataTexture => new THREE.DataTexture(new Uint8Array(64 * 64 * 4), 64, 64);

describe('changed rectangles of a texture (#245)', () => {
  it('joins neighbours and keeps far ones apart', () => {
    const t = texture();
    patchTexture(t, 0, 0, 7, 7);
    patchTexture(t, 8, 0, 15, 7);
    patchTexture(t, 50, 50, 55, 55);
    expect(pendingPatches(t)).toEqual([{ x0: 0, y0: 0, x1: 15, y1: 7 }, { x0: 50, y0: 50, x1: 55, y1: 55 }]);
    dropPatches(t);
    expect(pendingPatches(t)).toEqual([]);
  });

  it('never keeps more than a few, and loses none', () => {
    const t = texture();
    for (let i = 0; i < 9; i++) patchTexture(t, i * 7, (i * 23) % 60, i * 7, (i * 23) % 60);
    const list = pendingPatches(t);
    expect(list.length).toBeLessThanOrEqual(4);
    for (let i = 0; i < 9; i++) expect(list.some((r) => r.x0 <= i * 7 && r.x1 >= i * 7 && r.y0 <= (i * 23) % 60 && r.y1 >= (i * 23) % 60)).toBe(true);
    dropPatches(t);
  });

  it('packs the rectangle row on row', () => {
    const from = Uint8Array.from({ length: 4 * 3 * 4 }, (_, i) => i);
    const into = new Uint8Array(2 * 2 * 4);
    packRect(from, 4, { x0: 1, y0: 1, x1: 2, y1: 2 }, into);
    expect([...into]).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 36, 37, 38, 39, 40, 41, 42, 43]);
  });
});
