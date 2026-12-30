import * as THREE from 'three';
import { surfaceNets, type NetsInput, type NetsOutput } from './SurfaceNets';
import { PAINTERS } from './shapes';
import { soupBounds, type Soup } from '../../destruction/Slicer';
import { CREASE, softShade, type SoftShade } from '../softSoup';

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

/** A severed piece, ready to become a body: its faceted soup in world space, and its shading. */
export interface SeveredPiece {
  soup: Soup;
  /** Worked out round the middle of the piece's bounds, where `SliceField.addPiece` puts its origin. */
  shade: SoftShade;
}

/** Mesh a severed piece and shade it as rock (#260: 33 ms on the main thread for a mountain top). Null for a crumb. */
export function meshSevered(job: MeshJob): SeveredPiece | null {
  const { positions: P, colors: C, indices: I } = meshAndPaint(job);
  if (I.length < 12) return null;
  // De-index into a soup: one part (its hull is the body's collider).
  const positions = new Float32Array(I.length * 3);
  const colors = new Float32Array(I.length * 3);
  for (let t = 0; t < I.length; t++) {
    const s = I[t] * 3;
    for (let k = 0; k < 3; k++) {
      positions[t * 3 + k] = P[s + k];
      colors[t * 3 + k] = C[s + k];
    }
  }
  const soup: Soup = { positions, colors, parts: Int32Array.from([0, I.length]) };
  const b = soupBounds(soup);
  const middle = [(b[0] + b[3]) * 0.5, (b[1] + b[4]) * 0.5, (b[2] + b[5]) * 0.5];
  const centred = positions.map((v, i) => v - middle[i % 3]);
  return { soup, shade: softShade(centred, soup.parts, { crease: CREASE.rock }) };
}
