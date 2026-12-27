import { describe, expect, it } from 'vitest';
import { piecesOf } from '../src/physics/Physics';
import { Terrain } from '../src/world/Terrain';
import bootTiles from '../src/world/terrain/bootTiles.json';
import { COARSE, HeightStore, TILE, coarseGround, readyTiles } from '../src/world/terrain/HeightStore';

/** #217: what is made ready ahead must be what the game would have made itself. */
describe('ground made ready ahead', () => {
  it('hands out the tile and the far samples it was given, and works out the rest', () => {
    const size = 64;
    const ready = new Map([[0, new Float32Array(TILE * TILE).fill(7)]]);
    const store = new HeightStore(size, (x, z) => x + z, ready);
    expect(store.sample(3, 3)).toBe(7);
    expect(ready.size).toBe(0);
    expect(store.sample(TILE, 0)).toBe(store.xOf(TILE) + store.xOf(0));
    coarseGround.rows = [];
    coarseGround.rows[4] = Float32Array.from({ length: 9 }, (_, i) => i * 100);
    expect(store.peek(5 * COARSE, 4 * COARSE)).toBe(500);
    expect(store.peek(5 * COARSE + 1, 4 * COARSE)).toBe(store.xOf(5 * COARSE + 1) + store.xOf(4 * COARSE));
    coarseGround.rows = [];
  });

  it('is the same land in a second terrain, as a worker has it', () => {
    const [a, b] = [new Terrain(), new Terrain()];
    const key = bootTiles[Math.floor(bootTiles.length / 2)];
    const at = [key % a.store.tilesPerSide, Math.floor(key / a.store.tilesPerSide)] as const;
    readyTiles.set(key, a.store.tile(...at).slice());
    const plain = a.store.tile(...at);
    expect(b.store.tile(...at)).toEqual(plain);
    expect(readyTiles.has(key)).toBe(false);
  });
});

describe('far colliders in pieces', () => {
  it('keep every triangle, none too many in one', () => {
    const n = 60;
    const v = new Float32Array((n + 1) * (n + 1) * 3);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.set([i, Math.sin(i * j), j], (j * (n + 1) + i) * 3);
    const index: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
    const key = (p: ArrayLike<number>, a: number, b: number, c: number): string => [a, b, c].map((k) => `${p[k * 3]},${p[k * 3 + 1]},${p[k * 3 + 2]}`).join(';');
    const wanted = new Set<string>();
    for (let t = 0; t < index.length; t += 3) wanted.add(key(v, index[t], index[t + 1], index[t + 2]));
    const pieces = piecesOf(v, Uint32Array.from(index));
    const got: string[] = [];
    for (const p of pieces) {
      expect(p.index.length / 3).toBeLessThanOrEqual(900);
      for (let t = 0; t < p.index.length; t += 3) got.push(key(p.v, p.index[t], p.index[t + 1], p.index[t + 2]));
    }
    expect(got.length).toBe(wanted.size);
    expect(new Set(got)).toEqual(wanted);
  });

  it('ends when all triangles lie in one place', () => {
    const index = new Uint32Array(3000).map((_, i) => i % 3);
    expect(piecesOf(new Float32Array(9), index)).toHaveLength(1);
  });
});
