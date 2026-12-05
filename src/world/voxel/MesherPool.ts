import { meshAndPaint, type MeshJob, type PaintedMesh } from './meshJob';
import type { MeshRequest, MeshResult } from './mesher.worker';

/**
 * Two Surface Nets + paint workers (#23); falls back to meshing inline where Workers
 * don't exist (unit tests). Jobs resolve in submission order per worker.
 */
export class MesherPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<number, (out: PaintedMesh & { ms: number }) => void>();
  private nextId = 1;
  private turn = 0;
  readonly stats = { jobs: 0, lastMs: 0, maxMs: 0, inline: 0 };

  constructor(size = 2) {
    if (typeof Worker === 'undefined') return;
    for (let i = 0; i < size; i++) {
      try {
        const worker = new Worker(new URL('./mesher.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent<MeshResult>) => this.done(event.data);
        this.workers.push(worker);
      } catch {
        break;
      }
    }
  }

  get busy(): number {
    return this.pending.size;
  }

  mesh(input: MeshJob): Promise<PaintedMesh & { ms: number }> {
    this.stats.jobs++;
    if (this.workers.length === 0) {
      const t0 = performance.now();
      const out = meshAndPaint(input);
      this.stats.inline++;
      return Promise.resolve({ ...out, ms: performance.now() - t0 });
    }
    const id = this.nextId++;
    const request: MeshRequest = { ...input, id };
    const worker = this.workers[this.turn++ % this.workers.length];
    const transfer: Transferable[] = [input.sdf.buffer as ArrayBuffer];
    if (input.material) transfer.push(input.material.buffer as ArrayBuffer);
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      worker.postMessage(request, transfer);
    });
  }

  private done(result: MeshResult): void {
    const resolve = this.pending.get(result.id);
    if (!resolve) return;
    this.pending.delete(result.id);
    this.stats.lastMs = result.ms;
    this.stats.maxMs = Math.max(this.stats.maxMs, result.ms);
    resolve(result);
  }

  dispose(): void {
    for (const worker of this.workers) worker.terminate();
    this.workers.length = 0;
    this.pending.clear();
  }
}
