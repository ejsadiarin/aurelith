import { Terrain } from '../Terrain';
import { COARSE } from './HeightStore';

/** Fills height tiles and rows of the coarse grid of the valley with the very function the game uses (#217). */
export interface HeightJob {
  tiles?: number[];
  rows?: number[];
}

let land: Terrain | null = null;

self.onmessage = (event: MessageEvent<HeightJob>) => {
  land ??= new Terrain();
  const { store } = land;
  const { tiles, rows } = event.data;
  const out = tiles
    ? tiles.map((key) => store.tile(key % store.tilesPerSide, Math.floor(key / store.tilesPerSide)))
    : rows!.map((j) => Float32Array.from({ length: store.cells / COARSE + 1 }, (_, i) => store.peek(i * COARSE, j * COARSE)));
  (self as unknown as Worker).postMessage({ job: event.data, out }, out.map((t) => t.buffer as ArrayBuffer));
};
