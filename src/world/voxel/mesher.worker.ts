/// <reference lib="webworker" />
/**
 * Voxel meshing worker (#23): Surface Nets + painting off the main thread.
 * Requests and results transfer their buffers.
 */
import { meshAndPaint, meshSevered, type MeshJob, type PaintedMesh, type SeveredPiece } from './meshJob';
import { chunkOf, type VoxelLayer } from './VoxelVolume';

export interface MeshRequest extends MeshJob {
  id: number;
}

/** A severed piece, to be meshed, unfolded and shaded (#260). */
export interface SeveredRequest {
  id: number;
  severed: MeshJob;
}

export interface SeveredResult {
  id: number;
  ms: number;
  severed: SeveredPiece | null;
}

/** Chunks of one layer, cut out of it here instead of on the main thread (#42). */
export interface LayerRequest {
  layer: VoxelLayer;
  painter: number;
  chunks: Array<{ id: number; i: number; j: number }>;
}

export interface MeshResult extends PaintedMesh {
  id: number;
  ms: number;
}

self.onmessage = ({ data }: MessageEvent<MeshRequest | LayerRequest | SeveredRequest>) => {
  if ('severed' in data) return answerSevered(data);
  if (!('layer' in data)) return answer(data.id, () => data);
  for (const { id, i, j } of data.chunks) answer(id, () => ({ ...chunkOf(data.layer, i, j), painter: data.painter }));
};

function answer(id: number, job: () => MeshJob): void {
  const t0 = performance.now();
  const out = meshAndPaint(job());
  const result: MeshResult = { id, ...out, ms: performance.now() - t0 };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(result, [out.positions.buffer, out.normals.buffer, out.materials.buffer, out.indices.buffer, out.colors.buffer]);
}

function answerSevered({ id, severed: job }: SeveredRequest): void {
  const t0 = performance.now();
  const severed = meshSevered(job);
  const result: SeveredResult = { id, severed, ms: performance.now() - t0 };
  const arrays = severed ? [severed.soup.positions, severed.soup.colors, severed.soup.parts, severed.shade.normals, severed.shade.soft, severed.shade.edge] : [];
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(result, arrays.map((a) => a.buffer as ArrayBuffer));
}
