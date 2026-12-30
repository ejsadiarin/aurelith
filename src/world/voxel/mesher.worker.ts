/// <reference lib="webworker" />
/**
 * Voxel meshing worker (#23): Surface Nets + painting off the main thread.
 * Requests and results transfer their buffers.
 */
import { meshAndPaint, type MeshJob, type PaintedMesh } from './meshJob';
import { chunkOf, type VoxelLayer } from './VoxelVolume';

export interface MeshRequest extends MeshJob {
  id: number;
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

self.onmessage = ({ data }: MessageEvent<MeshRequest | LayerRequest>) => {
  if (!('layer' in data)) return answer(data.id, () => data);
  for (const { id, i, j } of data.chunks) answer(id, () => ({ ...chunkOf(data.layer, i, j), painter: data.painter }));
};

function answer(id: number, job: () => MeshJob): void {
  const t0 = performance.now();
  const out = meshAndPaint(job());
  const result: MeshResult = { id, ...out, ms: performance.now() - t0 };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(result, [out.positions.buffer, out.normals.buffer, out.materials.buffer, out.indices.buffer, out.colors.buffer]);
}
