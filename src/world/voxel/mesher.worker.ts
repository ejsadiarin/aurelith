/// <reference lib="webworker" />
/**
 * Voxel meshing worker (#23): Surface Nets + painting off the main thread.
 * Requests and results transfer their buffers.
 */
import { meshAndPaint, type MeshJob, type PaintedMesh } from './meshJob';

export interface MeshRequest extends MeshJob {
  id: number;
}

export interface MeshResult extends PaintedMesh {
  id: number;
  ms: number;
}

self.onmessage = (event: MessageEvent<MeshRequest>) => {
  const t0 = performance.now();
  const out = meshAndPaint(event.data);
  const result: MeshResult = { id: event.data.id, ...out, ms: performance.now() - t0 };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(result, [out.positions.buffer, out.normals.buffer, out.materials.buffer, out.indices.buffer, out.colors.buffer]);
};
