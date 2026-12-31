import type { HeightJob } from './heights.worker';
import { COARSE, FINE, coarseGround, readyTiles } from './HeightStore';
import { TERRAIN_SIZE } from '../Terrain';

const BATCH = 6;

/**
 * #217: building the world asks for the height of some hundred thousand points, on the thread that draws the page.
 * Which tiles it will want is known (`scripts/boot-tiles.ts` writes them down), so the other cores work them out
 * while the files are still coming; the kingdom's (`kingdomTiles.json`) behind the title, before it is laid out. A tile that is missing here is simply worked out on the spot, as before.
 */
export function heightsAhead(tiles: readonly number[]): Promise<void> {
  if (typeof Worker === 'undefined') return Promise.resolve();
  const jobs: HeightJob[] = [];
  for (let i = 0; i < tiles.length; i += BATCH) jobs.push({ tiles: tiles.slice(i, i + BATCH) });
  // The far land's coarse grid once, with the first tiles.
  const rows = coarseGround.rows.length > 0 ? [] : Array.from({ length: TERRAIN_SIZE / FINE / COARSE + 1 }, (_, j) => j);
  for (let j = 0; j < rows.length; j += BATCH * 4) jobs.push({ rows: rows.slice(j, j + BATCH * 4) });
  const hands = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  const workers: Worker[] = [];
  const work = Array.from({ length: hands }, () =>
    new Promise<void>((resolve) => {
      try {
        const worker = new Worker(new URL('./heights.worker.ts', import.meta.url), { type: 'module' });
        workers.push(worker);
        const next = (): void => {
          const job = jobs.shift();
          if (job) worker.postMessage(job);
          else resolve();
        };
        worker.onmessage = (event: MessageEvent<{ job: HeightJob; out: Float32Array[] }>) => {
          const { job, out } = event.data;
          job.tiles?.forEach((key, i) => readyTiles.set(key, out[i]));
          job.rows?.forEach((j, i) => (coarseGround.rows[j] = out[i]));
          next();
        };
        worker.onerror = () => resolve();
        next();
      } catch {
        resolve();
      }
    }),
  );
  // Never wait for long: the game can do it alone.
  const patience = new Promise<void>((resolve) => window.setTimeout(resolve, 6000));
  return Promise.race([Promise.all(work).then(() => undefined), patience]).finally(() => {
    for (const worker of workers) worker.terminate();
  });
}
