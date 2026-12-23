/**
 * Surface Nets (#23): a smooth, low-triangle isosurface of a signed distance
 * grid (after Mikola Lysenko, "Smooth Voxel Terrain (Part 2)", 0fps.net).
 *
 * Convention: `sdf < 0` is solid. One vertex per cell that the surface
 * crosses, at the mean of its edge crossings; one quad per grid edge with a
 * sign change, joining the four cells around it. Pure: runs in the mesher
 * worker and in tests.
 */

export interface NetsInput {
  /** Samples, x fastest: index = x + nx * (y + ny * z). */
  sdf: Float32Array;
  /** Per-sample material (palette index; bit 7 = fresh cut). */
  material?: Uint8Array;
  nx: number;
  ny: number;
  nz: number;
  /** World size of one cell and the world position of sample (0, 0, 0). */
  scale: number;
  ox: number;
  oy: number;
  oz: number;
  /**
   * Emit faces only for cells in [lo, hi) per axis (chunk interiors; the
   * padding samples around them just complete the boundary cells).
   */
  lo?: [number, number, number];
  hi?: [number, number, number];
}

export interface NetsOutput {
  positions: Float32Array;
  /** Slope of the field at each vertex, unit length. */
  normals: Float32Array;
  /** Material of the solid sample nearest each vertex. */
  materials: Uint8Array;
  indices: Uint32Array;
}

const CORNERS: Array<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];
/** The 12 cube edges as corner pairs. */
const EDGES: Array<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

export function surfaceNets(input: NetsInput): NetsOutput {
  const { sdf, nx, ny, nz, scale, ox, oy, oz } = input;
  const material = input.material;
  const cx = nx - 1;
  const cy = ny - 1;
  const cz = nz - 1;
  // Cell → vertex index (-1: none).
  const cellVertex = new Int32Array(cx * cy * cz).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const materials: number[] = [];
  const indices: number[] = [];
  const v = new Float32Array(8);
  const at = (x: number, y: number, z: number): number => x + nx * (y + ny * z);

  for (let z = 0; z < cz; z++) {
    for (let y = 0; y < cy; y++) {
      for (let x = 0; x < cx; x++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const k = CORNERS[c];
          const s = sdf[at(x + k[0], y + k[1], z + k[2])];
          v[c] = s;
          if (s < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 0xff) continue;
        let px = 0;
        let py = 0;
        let pz = 0;
        let n = 0;
        let mat = 0;
        for (const [a, b] of EDGES) {
          const va = v[a];
          const vb = v[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const ka = CORNERS[a];
          const kb = CORNERS[b];
          px += ka[0] + (kb[0] - ka[0]) * t;
          py += ka[1] + (kb[1] - ka[1]) * t;
          pz += ka[2] + (kb[2] - ka[2]) * t;
          n++;
        }
        if (material) {
          // The least-deep solid corner is the surface's material.
          let best = -Infinity;
          for (let c = 0; c < 8; c++) {
            if (v[c] >= 0 || v[c] <= best) continue;
            best = v[c];
            const k = CORNERS[c];
            mat = material[at(x + k[0], y + k[1], z + k[2])];
          }
        }
        cellVertex[x + cx * (y + cy * z)] = positions.length / 3;
        positions.push(ox + (x + px / n) * scale, oy + (y + py / n) * scale, oz + (z + pz / n) * scale);
        materials.push(mat);
        // The field's own slope there: the same from either chunk, so seams don't show.
        const fx = px / n, fy = py / n, fz = pz / n;
        const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
        const gx = mix(mix(v[1] - v[0], v[3] - v[2], fy), mix(v[5] - v[4], v[7] - v[6], fy), fz);
        const gy = mix(mix(v[2] - v[0], v[3] - v[1], fx), mix(v[6] - v[4], v[7] - v[5], fx), fz);
        const gz = mix(mix(v[4] - v[0], v[5] - v[1], fx), mix(v[6] - v[2], v[7] - v[3], fx), fy);
        const gl = Math.hypot(gx, gy, gz) || 1;
        normals.push(gx / gl, gy / gl, gz / gl);
      }
    }
  }

  const lo = input.lo ?? [0, 0, 0];
  const hi = input.hi ?? [cx, cy, cz];
  const cell = (x: number, y: number, z: number): number => cellVertex[x + cx * (y + cy * z)];
  // For every sample edge (p, p + axis) with a sign change, a quad of the 4
  // cells sharing that edge. Cells are indexed by their min corner.
  for (let z = 1; z < cz; z++) {
    for (let y = 1; y < cy; y++) {
      for (let x = 1; x < cx; x++) {
        // Ownership: the edge's start sample lies in the chunk's interior.
        if (x < lo[0] || y < lo[1] || z < lo[2] || x >= hi[0] || y >= hi[1] || z >= hi[2]) continue;
        const s0 = sdf[at(x, y, z)] < 0;
        for (let axis = 0; axis < 3; axis++) {
          const ex = x + (axis === 0 ? 1 : 0);
          const ey = y + (axis === 1 ? 1 : 0);
          const ez = z + (axis === 2 ? 1 : 0);
          if (ex > cx || ey > cy || ez > cz) continue;
          const s1 = sdf[at(ex, ey, ez)] < 0;
          if (s0 === s1) continue;
          // The four cells around the edge.
          let a: number;
          let b: number;
          let c: number;
          let d: number;
          if (axis === 0) {
            a = cell(x, y - 1, z - 1);
            b = cell(x, y, z - 1);
            c = cell(x, y, z);
            d = cell(x, y - 1, z);
          } else if (axis === 1) {
            a = cell(x - 1, y, z - 1);
            b = cell(x - 1, y, z);
            c = cell(x, y, z);
            d = cell(x, y, z - 1);
          } else {
            a = cell(x - 1, y - 1, z);
            b = cell(x, y - 1, z);
            c = cell(x, y, z);
            d = cell(x - 1, y, z);
          }
          if (a < 0 || b < 0 || c < 0 || d < 0) continue;
          // Solid at the low end → the face looks toward +axis.
          if (s0) indices.push(a, b, c, a, c, d);
          else indices.push(a, c, b, a, d, c);
        }
      }
    }
  }
  // Keep only the vertices the faces use (boundary cells outside the chunk).
  const remap = new Int32Array(positions.length / 3).fill(-1);
  const outPos: number[] = [];
  const outNor: number[] = [];
  const outMat: number[] = [];
  for (let i = 0; i < indices.length; i++) {
    const old = indices[i];
    if (remap[old] < 0) {
      remap[old] = outMat.length;
      outPos.push(positions[old * 3], positions[old * 3 + 1], positions[old * 3 + 2]);
      outNor.push(normals[old * 3], normals[old * 3 + 1], normals[old * 3 + 2]);
      outMat.push(materials[old]);
    }
    indices[i] = remap[old];
  }
  return { positions: Float32Array.from(outPos), normals: Float32Array.from(outNor), materials: Uint8Array.from(outMat), indices: Uint32Array.from(indices) };
}
