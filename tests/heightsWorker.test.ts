import { describe, expect, it } from 'vitest';
import { HeightStore, TILE } from '../src/world/terrain/HeightStore';
import { answer } from '../src/world/terrain/heights.worker';

describe('heights worked out beside the game (#238)', () => {
  it('a row asked for after its tiles were given away is whole', () => {
    const store = new HeightStore(128, (x, z) => x * 0.1 + z);
    const tiles = answer(store, { tiles: [0, 1, 5, 6] });
    // What a transfer to another thread does.
    structuredClone(tiles, { transfer: tiles.map((t) => t.buffer as ArrayBuffer) });
    expect(tiles[0].length).toBe(0);
    for (const row of answer(store, { rows: [0, 1, 2, 5] })) expect([...row].every(Number.isFinite)).toBe(true);
    expect(answer(store, { tiles: [0] })[0].length).toBe(TILE * TILE);
  });
});
