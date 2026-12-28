import { Terrain } from '../Terrain';
import { COARSE, type HeightStore } from './HeightStore';

/** Fills height tiles and rows of the coarse grid of the valley with the very function the game uses (#217). */
export interface HeightJob {
  tiles?: number[];
  rows?: number[];
}

let land: Terrain | null = null;

/**
 * The arrays are the caller's to give away. Handing out the store's own tiles emptied them, and a later row read
 * from an empty tile was full of NaN: holes in the far land and black patches over the screen, elsewhere at every start (#238).
 */
export function answer(store: HeightStore, { tiles, rows }: HeightJob): Float32Array[] {
  return tiles
    ? tiles.map((key) => store.tile(key % store.tilesPerSide, Math.floor(key / store.tilesPerSide)).slice())
    : rows!.map((j) => Float32Array.from({ length: store.cells / COARSE + 1 }, (_, i) => store.peek(i * COARSE, j * COARSE)));
}

if (typeof self !== 'undefined') self.onmessage = (event: MessageEvent<HeightJob>) => {
  land ??= new Terrain();
  const out = answer(land.store, event.data);
  (self as unknown as Worker).postMessage({ job: event.data, out }, out.map((t) => t.buffer as ArrayBuffer));
};
