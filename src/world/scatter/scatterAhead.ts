import type { Placement } from './rules';
import type { Obstacles } from './sampler';

/** Where trees, bushes and rocks stand, worked out by another thread while the heroes are unpacked (#217). Null: do it yourself. */
export function scatterAhead(seed: number, obstacles: Obstacles): Promise<Placement[] | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    const done = (list: Placement[] | null): void => {
      worker?.terminate();
      resolve(list);
    };
    try {
      worker = new Worker(new URL('./scatter.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<Placement[]>) => done(event.data);
      worker.onerror = () => done(null);
      worker.postMessage({ seed, obstacles });
    } catch {
      done(null);
    }
    setTimeout(() => done(null), 15000);
  });
}
