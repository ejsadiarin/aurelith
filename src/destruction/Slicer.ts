/**
 * Plane slicing for faceted triangle soup (#21).
 *
 * Geometry here is what `MeshBuilder` makes: non-indexed triangles with flat
 * per-face colours, merged from many overlapping primitives. The merged mesh
 * is not manifold, but every primitive (box, drum, icosahedron, rock, limb) is
 * closed and (near) convex, and the builder records each primitive's vertex
 * range as a *part*. Slicing a convex part by a plane leaves one convex cut
 * section, so each part is clipped on its own (Sutherland–Hodgman per
 * triangle) and capped with the 2D convex hull of its cut points, fanned from
 * the centroid. Parts never interact, so overlaps between primitives stay
 * harmless and caps are always closed.
 *
 * Pure (no three.js scene objects): runs in tests and workers alike.
 */

/** Faceted soup: xyz and rgb per vertex, plus `[start, count]` vertex ranges per part. */
export interface Soup {
  positions: Float32Array;
  colors: Float32Array;
  parts: Int32Array;
}

/**
 * Colours a cap vertex: `center` is the fan's hub, else a rim point. `surface`
 * is the part's first face colour (rgb 0–1). Write rgb into `out`.
 */
export type CapPainter = (out: Float32Array, surface: Float32Array, center: boolean, part: number) => void;

export interface SliceResult {
  /** Side the plane normal points to (n·p > d). */
  above: Soup | null;
  below: Soup | null;
  /** Total cap area (m²): 0 means the plane missed every part. */
  capArea: number;
  /** Cap vertex ranges in `above` / `below` (for the hot-cut glow). */
  aboveCaps: Int32Array;
  belowCaps: Int32Array;
}

const EPS = 1e-5;

/** Growable float buffer without per-push allocations. */
class Floats {
  data: Float32Array;
  length = 0;

  constructor(capacity: number) {
    this.data = new Float32Array(Math.max(16, capacity));
  }

  reserve(extra: number): void {
    if (this.length + extra <= this.data.length) return;
    let size = this.data.length * 2;
    while (size < this.length + extra) size *= 2;
    const next = new Float32Array(size);
    next.set(this.data.subarray(0, this.length));
    this.data = next;
  }

  push3(a: number, b: number, c: number): void {
    this.reserve(3);
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    this.data[this.length++] = c;
  }

  copy(): Float32Array {
    return this.data.slice(0, this.length);
  }
}

class SideBuilder {
  readonly pos: Floats;
  readonly col: Floats;
  readonly parts: number[] = [];
  readonly caps: number[] = [];
  private partStart = 0;

  constructor(capacity: number) {
    this.pos = new Floats(capacity);
    this.col = new Floats(capacity);
  }

  get vertices(): number {
    return this.pos.length / 3;
  }

  beginPart(): void {
    this.partStart = this.vertices;
  }

  endPart(): void {
    const count = this.vertices - this.partStart;
    if (count >= 3) this.parts.push(this.partStart, count);
  }

  soup(): Soup | null {
    if (this.parts.length === 0) return null;
    return { positions: this.pos.copy(), colors: this.col.copy(), parts: Int32Array.from(this.parts) };
  }
}

// Scratch (module-level; slicing is synchronous).
const polyA: number[] = [];
const polyB: number[] = [];
let cutPts = new Float32Array(3 * 256);
let cutCount = 0;
const hull2: number[] = [];
const order: number[] = [];
const surface = new Float32Array(3);
const capCol = new Float32Array(3);
const hubCol = new Float32Array(3);
let projU = new Float64Array(512);
let projV = new Float64Array(512);

function pushCut(x: number, y: number, z: number): void {
  if ((cutCount + 1) * 3 > cutPts.length) {
    const next = new Float32Array(cutPts.length * 2);
    next.set(cutPts);
    cutPts = next;
  }
  cutPts[cutCount * 3] = x;
  cutPts[cutCount * 3 + 1] = y;
  cutPts[cutCount * 3 + 2] = z;
  cutCount++;
}

/** Fan-triangulate a convex polygon (flat xyz list) into a side, one colour. */
function emitPolygon(side: SideBuilder, poly: number[], r: number, g: number, b: number): void {
  const n = poly.length / 3;
  if (n < 3) return;
  side.pos.reserve((n - 2) * 9);
  side.col.reserve((n - 2) * 9);
  for (let i = 1; i < n - 1; i++) {
    side.pos.push3(poly[0], poly[1], poly[2]);
    side.pos.push3(poly[i * 3], poly[i * 3 + 1], poly[i * 3 + 2]);
    side.pos.push3(poly[(i + 1) * 3], poly[(i + 1) * 3 + 1], poly[(i + 1) * 3 + 2]);
    side.col.push3(r, g, b);
    side.col.push3(r, g, b);
    side.col.push3(r, g, b);
  }
}

/**
 * Cap a part's cut: 2D convex hull of the cut points in the plane, fanned
 * from its centroid. Writes the cap into both sides with opposite windings
 * (`below` faces +n, `above` faces −n). Returns the cap area.
 */
function emitCap(
  above: SideBuilder,
  below: SideBuilder,
  nx: number,
  ny: number,
  nz: number,
  ux: number,
  uy: number,
  uz: number,
  vx: number,
  vy: number,
  vz: number,
  painter: CapPainter,
  part: number,
): number {
  if (cutCount < 3) return 0;
  // Sort cut points by (u, v) for Andrew's monotone chain.
  order.length = 0;
  if (projU.length < cutCount) {
    projU = new Float64Array(cutCount * 2);
    projV = new Float64Array(cutCount * 2);
  }
  const us = projU;
  const vs = projV;
  for (let i = 0; i < cutCount; i++) {
    const x = cutPts[i * 3];
    const y = cutPts[i * 3 + 1];
    const z = cutPts[i * 3 + 2];
    us[i] = x * ux + y * uy + z * uz;
    vs[i] = x * vx + y * vy + z * vz;
    order.push(i);
  }
  order.sort((a, b) => us[a] - us[b] || vs[a] - vs[b]);
  // Drop duplicates (each cut point is found by both faces sharing its edge).
  let w = 0;
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    if (w > 0) {
      const j = order[w - 1];
      if (Math.abs(us[i] - us[j]) < 1e-7 && Math.abs(vs[i] - vs[j]) < 1e-7) continue;
    }
    order[w++] = i;
  }
  order.length = w;
  if (w < 3) return 0;
  // Monotone chain keeping collinear points, so every face's cut edge is a
  // rim edge (no T-junctions between the cap and the clipped faces).
  hull2.length = 0;
  const cross = (o: number, a: number, b: number): number => (us[a] - us[o]) * (vs[b] - vs[o]) - (vs[a] - vs[o]) * (us[b] - us[o]);
  const tol = -1e-6; // float32 inputs: near-collinear counts as collinear
  for (const i of order) {
    while (hull2.length >= 2 && cross(hull2[hull2.length - 2], hull2[hull2.length - 1], i) < tol) hull2.pop();
    hull2.push(i);
  }
  const lower = hull2.length + 1;
  for (let k = order.length - 2; k >= 0; k--) {
    const i = order[k];
    while (hull2.length >= lower && cross(hull2[hull2.length - 2], hull2[hull2.length - 1], i) < tol) hull2.pop();
    hull2.push(i);
  }
  hull2.pop();
  // Collinear runs can leave points on both chains; keep the first visit.
  for (let k = hull2.length - 1; k > 0; k--) {
    if (hull2.indexOf(hull2[k]) !== k) hull2.splice(k, 1);
  }
  const h = hull2.length;
  if (h < 3) return 0;

  // Centroid (area-weighted is overkill: the hub only anchors the fan).
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const i of hull2) {
    cx += cutPts[i * 3];
    cy += cutPts[i * 3 + 1];
    cz += cutPts[i * 3 + 2];
  }
  cx /= h;
  cy /= h;
  cz /= h;

  // The hull is counter-clockwise in (u, v); u × v = n, so CCW faces +n.
  let area = 0;
  painter(capCol, surface, false, part);
  painter(hubCol, surface, true, part);
  above.pos.reserve(h * 9);
  above.col.reserve(h * 9);
  below.pos.reserve(h * 9);
  below.col.reserve(h * 9);
  const aStart = above.vertices;
  const bStart = below.vertices;
  for (let k = 0; k < h; k++) {
    const a = hull2[k];
    const b = hull2[(k + 1) % h];
    const ax = cutPts[a * 3];
    const ay = cutPts[a * 3 + 1];
    const az = cutPts[a * 3 + 2];
    const bx = cutPts[b * 3];
    const by = cutPts[b * 3 + 1];
    const bz = cutPts[b * 3 + 2];
    // Triangle area via |(a−c) × (b−c)| / 2, projected on n (planar).
    const e1x = ax - cx;
    const e1y = ay - cy;
    const e1z = az - cz;
    const e2x = bx - cx;
    const e2y = by - cy;
    const e2z = bz - cz;
    area += 0.5 * ((e1y * e2z - e1z * e2y) * nx + (e1z * e2x - e1x * e2z) * ny + (e1x * e2y - e1y * e2x) * nz);
    // below: (c, a, b) faces +n.
    below.pos.push3(cx, cy, cz);
    below.pos.push3(ax, ay, az);
    below.pos.push3(bx, by, bz);
    below.col.push3(hubCol[0], hubCol[1], hubCol[2]);
    below.col.push3(capCol[0], capCol[1], capCol[2]);
    below.col.push3(capCol[0], capCol[1], capCol[2]);
    // above: (c, b, a) faces −n.
    above.pos.push3(cx, cy, cz);
    above.pos.push3(bx, by, bz);
    above.pos.push3(ax, ay, az);
    above.col.push3(hubCol[0], hubCol[1], hubCol[2]);
    above.col.push3(capCol[0], capCol[1], capCol[2]);
    above.col.push3(capCol[0], capCol[1], capCol[2]);
  }
  above.caps.push(aStart, above.vertices - aStart);
  below.caps.push(bStart, below.vertices - bStart);
  return Math.abs(area);
}

const defaultPainter: CapPainter = (out, surf, center) => {
  const lift = center ? 0.12 : 0.28;
  out[0] = surf[0] + (1 - surf[0]) * lift;
  out[1] = surf[1] + (1 - surf[1]) * lift;
  out[2] = surf[2] + (1 - surf[2]) * lift;
};

/**
 * Slice `soup` by the plane n·p = d (n unit length). Parts wholly on one side
 * are copied; straddling parts are clipped and capped.
 */
export function sliceSoup(
  soup: Soup,
  nx: number,
  ny: number,
  nz: number,
  d: number,
  painter: CapPainter = defaultPainter,
): SliceResult {
  const P = soup.positions;
  const C = soup.colors;
  const capacity = P.length + 256;
  const above = new SideBuilder(capacity);
  const below = new SideBuilder(capacity);

  // An in-plane basis with u × v = n.
  let ux: number;
  let uy: number;
  let uz: number;
  if (Math.abs(nx) < 0.9) {
    // u = normalize(x̂ × n)
    ux = 0;
    uy = -nz;
    uz = ny;
  } else {
    // u = normalize(ŷ × n)
    ux = nz;
    uy = 0;
    uz = -nx;
  }
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;

  let capArea = 0;
  const parts = soup.parts;
  for (let p = 0; p < parts.length; p += 2) {
    const start = parts[p];
    const count = parts[p + 1];
    let anyAbove = false;
    let anyBelow = false;
    for (let i = start; i < start + count; i++) {
      const s = P[i * 3] * nx + P[i * 3 + 1] * ny + P[i * 3 + 2] * nz - d;
      if (s > EPS) anyAbove = true;
      else if (s < -EPS) anyBelow = true;
      if (anyAbove && anyBelow) break;
    }
    if (!anyAbove || !anyBelow) {
      const side = anyAbove ? above : below;
      side.beginPart();
      side.pos.reserve(count * 3);
      side.col.reserve(count * 3);
      side.pos.data.set(P.subarray(start * 3, (start + count) * 3), side.pos.length);
      side.col.data.set(C.subarray(start * 3, (start + count) * 3), side.col.length);
      side.pos.length += count * 3;
      side.col.length += count * 3;
      side.endPart();
      continue;
    }

    surface[0] = C[start * 3];
    surface[1] = C[start * 3 + 1];
    surface[2] = C[start * 3 + 2];
    above.beginPart();
    below.beginPart();
    cutCount = 0;
    for (let t = start; t + 2 < start + count; t += 3) {
      const r = C[t * 3];
      const g = C[t * 3 + 1];
      const b = C[t * 3 + 2];
      polyA.length = 0;
      polyB.length = 0;
      for (let k = 0; k < 3; k++) {
        const i = t + k;
        const j = t + ((k + 1) % 3);
        const px = P[i * 3];
        const py = P[i * 3 + 1];
        const pz = P[i * 3 + 2];
        const qx = P[j * 3];
        const qy = P[j * 3 + 1];
        const qz = P[j * 3 + 2];
        const si = px * nx + py * ny + pz * nz - d;
        const sj = qx * nx + qy * ny + qz * nz - d;
        if (si >= -EPS) polyA.push(px, py, pz);
        if (si <= EPS) polyB.push(px, py, pz);
        if (Math.abs(si) <= EPS) pushCut(px, py, pz);
        if ((si > EPS && sj < -EPS) || (si < -EPS && sj > EPS)) {
          // Interpolate from the positive end so both faces sharing this edge
          // produce bit-identical points.
          let x: number;
          let y: number;
          let z: number;
          if (si > 0) {
            const f = si / (si - sj);
            x = px + (qx - px) * f;
            y = py + (qy - py) * f;
            z = pz + (qz - pz) * f;
          } else {
            const f = sj / (sj - si);
            x = qx + (px - qx) * f;
            y = qy + (py - qy) * f;
            z = qz + (pz - qz) * f;
          }
          polyA.push(x, y, z);
          polyB.push(x, y, z);
          pushCut(x, y, z);
        }
      }
      // A face lying in the plane goes below only.
      if (polyA.length === 9 && polyB.length === 9) polyA.length = 0;
      emitPolygon(above, polyA, r, g, b);
      emitPolygon(below, polyB, r, g, b);
    }
    capArea += emitCap(above, below, nx, ny, nz, ux, uy, uz, vx, vy, vz, painter, p / 2);
    above.endPart();
    below.endPart();
  }

  return {
    above: above.soup(),
    below: below.soup(),
    capArea,
    aboveCaps: Int32Array.from(above.caps),
    belowCaps: Int32Array.from(below.caps),
  };
}

/** Signed volume of closed, outward-wound soup (m³). */
export function soupVolume(soup: Soup): number {
  const P = soup.positions;
  let v = 0;
  for (let i = 0; i + 8 < P.length; i += 9) {
    const ax = P[i];
    const ay = P[i + 1];
    const az = P[i + 2];
    const bx = P[i + 3];
    const by = P[i + 4];
    const bz = P[i + 5];
    const cx = P[i + 6];
    const cy = P[i + 7];
    const cz = P[i + 8];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

/** Axis-aligned bounds of soup: [minX, minY, minZ, maxX, maxY, maxZ]. */
export function soupBounds(soup: Soup, out = new Float32Array(6)): Float32Array {
  const P = soup.positions;
  out[0] = out[1] = out[2] = Infinity;
  out[3] = out[4] = out[5] = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = P[i + k];
      if (v < out[k]) out[k] = v;
      if (v > out[k + 3]) out[k + 3] = v;
    }
  }
  return out;
}

/** Copy soup, transforming positions by a column-major 4×4 (three's `Matrix4.elements`). */
export function transformSoup(soup: Soup, m: ArrayLike<number>): Soup {
  const P = soup.positions;
  const out = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i];
    const y = P[i + 1];
    const z = P[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return { positions: out, colors: soup.colors.slice(), parts: soup.parts.slice() };
}

/** Whole positions/colors arrays as one part (for geometry with no recorded parts). */
export function wholeSoup(positions: Float32Array, colors: Float32Array, parts?: Int32Array): Soup {
  return { positions, colors, parts: parts ?? Int32Array.from([0, positions.length / 3]) };
}
