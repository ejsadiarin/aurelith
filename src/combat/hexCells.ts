/**
 * Where the cells of a hexagon barrier sit (#104): Rune Mirror's pane, the
 * Lattice wall and the Cloister sphere. Pure, in the barrier's own frame:
 * x across, y up, z ahead.
 */
export interface HexSeat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way the cell faces. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Along the cell's face, towards a neighbour (its flat side). */
  readonly tx: number;
  readonly ty: number;
  readonly tz: number;
  /** Corner radius (m). */
  readonly size: number;
  /** The cells it touches. */
  readonly near: readonly number[];
}

type Draft = Omit<HexSeat, 'near'>;
const ROW = Math.sqrt(3) / 2;

function link(cells: Draft[], reach: number): HexSeat[] {
  return cells.map((a, i) => ({
    ...a,
    near: cells.flatMap((b, j) => (j !== i && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < reach ? [j] : [])),
  }));
}

/** On a cylinder of radius `bend` that opens towards the caster: ahead in the middle, falling back at the sides. */
function bent(x: number, y: number, ahead: number, bend: number, size: number): Draft {
  const a = x / bend;
  return { x: Math.sin(a) * bend, y, z: ahead - bend * (1 - Math.cos(a)), nx: Math.sin(a), ny: 0, nz: Math.cos(a), tx: Math.cos(a), ty: 0, tz: -Math.sin(a), size };
}

/** A round pane of `rings` rings about its middle cell, `ahead` metres before the feet, its middle `height` up. */
export function hexPane(rings: number, spacing: number, ahead: number, height: number, bend = 1.8): HexSeat[] {
  const cells: Draft[] = [];
  for (let r = -rings; r <= rings; r++) {
    for (let q = -rings; q <= rings; q++) {
      if (Math.abs(q + r) > rings) continue;
      cells.push(bent((q + r / 2) * spacing, height + r * ROW * spacing, ahead, bend, spacing / Math.sqrt(3)));
    }
  }
  return link(cells, spacing * 1.2);
}

/** A standing wall about the origin, its top edge rounded off at the ends. */
export function hexWall(width: number, height: number, spacing: number, bend = 9): HexSeat[] {
  const cells: Draft[] = [];
  const rows = Math.round(height / (ROW * spacing));
  for (let r = 0; r < rows; r++) {
    const y = spacing * 0.5 + r * ROW * spacing;
    const shift = r % 2 ? 0.5 : 0;
    const half = width / 2;
    for (let q = -Math.ceil(half / spacing) - 1; q <= Math.ceil(half / spacing) + 1; q++) {
      const x = (q + shift) * spacing;
      const u = Math.abs(x) / half;
      if (u > 1.001 || y > height * (1.04 - 0.34 * u * u * u)) continue;
      cells.push(bent(x, y, 0, bend, spacing / Math.sqrt(3)));
    }
  }
  return link(cells, spacing * 1.2);
}

/** A whole sphere, its middle `lift` above the feet: the corners of a divided icosahedron, one cell each. */
export function hexSphere(radius: number, lift: number, frequency = 4): HexSeat[] {
  const g = (1 + Math.sqrt(5)) / 2;
  const corners: Array<[number, number, number]> = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) corners.push([0, a, b], [a, b, 0], [b, 0, a]);
  const edge = (p: number[], q: number[]): boolean => Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - 2) < 1e-6;
  const points = new Map<string, [number, number, number]>();
  for (let i = 0; i < 12; i++) {
    for (let j = i + 1; j < 12; j++) {
      for (let k = j + 1; k < 12; k++) {
        const [A, B, C] = [corners[i], corners[j], corners[k]];
        if (!edge(A, B) || !edge(B, C) || !edge(A, C)) continue;
        for (let u = 0; u <= frequency; u++) {
          for (let v = 0; v <= frequency - u; v++) {
            const w = frequency - u - v;
            const p = [0, 1, 2].map((n) => A[n] * u + B[n] * v + C[n] * w);
            const l = Math.hypot(p[0], p[1], p[2]);
            const at: [number, number, number] = [p[0] / l, p[1] / l, p[2] / l];
            points.set(at.map((n) => Math.round(n * 1000)).join(), at);
          }
        }
      }
    }
  }
  const all = [...points.values()];
  const cells: Draft[] = [];
  let widest = 0;
  for (const p of all) {
    const near = all
      .filter((q) => q !== p)
      .sort((a, b) => dot(b, p) - dot(a, p))
      .slice(0, 6);
    const gap = (near.reduce((s, q) => s + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), 0) / 6) * radius;
    widest = Math.max(widest, gap);
    // Towards the nearest neighbour, laid into the face.
    const q = near[0];
    const d = dot(p, q);
    const t = [q[0] - p[0] * d, q[1] - p[1] * d, q[2] - p[2] * d];
    const l = Math.hypot(t[0], t[1], t[2]);
    cells.push({ x: p[0] * radius, y: p[1] * radius + lift, z: p[2] * radius, nx: p[0], ny: p[1], nz: p[2], tx: t[0] / l, ty: t[1] / l, tz: t[2] / l, size: gap / Math.sqrt(3) });
  }
  return link(cells, widest * 1.25);
}

function dot(a: readonly number[], b: readonly number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
