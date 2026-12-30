import { meshAndPaint, meshSevered, type MeshJob, type PaintedMesh, type SeveredPiece } from './meshJob';
import type { LayerRequest, MeshRequest, MeshResult, SeveredRequest, SeveredResult } from './mesher.worker';
import { chunkOf, type VoxelLayer } from './VoxelVolume';

/**
 * Two Surface Nets + paint workers (#23); falls back to meshing inline where Workers
 * don't exist (unit tests). Jobs resolve in submission order per worker.
 */
export class MesherPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<number, (out: PaintedMesh & { ms: number }) => void>();
  private readonly severing = new Map<number, (out: SeveredPiece | null) => void>();
  private nextId = 1;
  private turn = 0;
  readonly stats = { jobs: 0, lastMs: 0, maxMs: 0, inline: 0 };

  constructor(size = 2) {
    if (typeof Worker === 'undefined') return;
    for (let i = 0; i < size; i++) {
      try {
        const worker = new Worker(new URL('./mesher.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent<MeshResult | SeveredResult>) => this.done(event.data);
        this.workers.push(worker);
      } catch {
        break;
      }
    }
  }

  get busy(): number {
    return this.pending.size + this.severing.size;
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

  /** Mesh chunks [i, j] of one layer, whose samples go to a worker in one piece (#42). One promise per chunk, in order. */
  meshLayer(layer: VoxelLayer, painter: number, chunks: ReadonlyArray<readonly [number, number]>): Array<Promise<PaintedMesh & { ms: number }>> {
    if (this.workers.length === 0) return chunks.map(([i, j]) => this.mesh({ ...chunkOf(layer, i, j), painter }));
    this.stats.jobs += chunks.length;
    const request: LayerRequest = { layer, painter, chunks: chunks.map(([i, j]) => ({ id: this.nextId++, i, j })) };
    const results = request.chunks.map(({ id }) => new Promise<PaintedMesh & { ms: number }>((resolve) => this.pending.set(id, resolve)));
    this.workers[this.turn++ % this.workers.length].postMessage(request, [layer.data.buffer as ArrayBuffer, layer.mat.buffer as ArrayBuffer]);
    return results;
  }

  /** A severed piece as a shaded soup; null when nothing worth a body is left of it. */
  meshSevered(job: MeshJob): Promise<SeveredPiece | null> {
    this.stats.jobs++;
    if (this.workers.length === 0) {
      this.stats.inline++;
      return Promise.resolve(meshSevered(job));
    }
    const request: SeveredRequest = { id: this.nextId++, severed: job };
    const transfer: Transferable[] = [job.sdf.buffer as ArrayBuffer];
    if (job.material) transfer.push(job.material.buffer as ArrayBuffer);
    return new Promise((resolve) => {
      this.severing.set(request.id, resolve);
      this.workers[this.turn++ % this.workers.length].postMessage(request, transfer);
    });
  }

  private done(result: MeshResult | SeveredResult): void {
    if ('severed' in result) {
      const settle = this.severing.get(result.id);
      this.severing.delete(result.id);
      settle?.(result.severed);
      return;
    }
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
    this.severing.clear();
  }
}
