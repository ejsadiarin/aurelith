import * as THREE from 'three';
import { surfaceNets, type NetsInput, type NetsOutput } from './SurfaceNets';
import { PAINTERS } from './shapes';

/** A chunk (or severed piece) to mesh and paint: runs in the worker, or inline without one. */
export interface MeshJob extends NetsInput {
  /** Index into `PAINTERS`. */
  painter: number;
}

export interface PaintedMesh extends NetsOutput {
  /** rgb per vertex (painted from smooth normals). */
  colors: Float32Array;
}

const _c = new THREE.Color();

export function meshAndPaint(job: MeshJob): PaintedMesh {
  const out = surfaceNets(job);
  const P = out.positions;
  const I = out.indices;
  const count = P.length / 3;
  // Area-weighted vertex normals, for the painter only (the mesh is lit by the slope of the field).
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3;
    const b = I[t + 1] * 3;
    const c = I[t + 2] * 3;
    const ux = P[b] - P[a];
    const uy = P[b + 1] - P[a + 1];
    const uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a];
    const vy = P[c + 1] - P[a + 1];
    const vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    N[a] += nx;
    N[a + 1] += ny;
    N[a + 2] += nz;
    N[b] += nx;
    N[b + 1] += ny;
    N[b + 2] += nz;
    N[c] += nx;
    N[c + 1] += ny;
    N[c + 2] += nz;
  }
  const colors = new Float32Array(P.length);
  const paint = PAINTERS[job.painter] ?? PAINTERS[0];
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    const l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1;
    paint(_c, P[o], P[o + 1], P[o + 2], N[o] / l, N[o + 1] / l, N[o + 2] / l, out.materials[i]);
    colors[o] = _c.r;
    colors[o + 1] = _c.g;
    colors[o + 2] = _c.b;
  }
  return { ...out, colors };
}
