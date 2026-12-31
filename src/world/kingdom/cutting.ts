import * as THREE from 'three';

/** One side of a convex body: what lies in it has n · p ≤ d. */
type Side = readonly [nx: number, ny: number, nz: number, d: number];

export interface Body {
  sides: readonly Side[];
  /** The box round it, for a quick no. */
  box: THREE.Box3;
}

export function boxBody(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Body {
  return {
    sides: [[1, 0, 0, x1], [-1, 0, 0, -x0], [0, 1, 0, y1], [0, -1, 0, -y0], [0, 0, 1, z1], [0, 0, -1, -z0]],
    box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)),
  };
}

/** What stands on a convex outline in x and y, from `z0` to `z1`. The outline runs against the clock, seen from +z. */
export function prism(outline: ReadonlyArray<readonly [number, number]>, z0: number, z1: number): Body {
  const sides: Side[] = [[0, 0, 1, z1], [0, 0, -1, -z0]];
  const box = new THREE.Box3();
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    const long = Math.hypot(bx - ax, by - ay);
    box.expandByPoint(new THREE.Vector3(ax, ay, z0)).expandByPoint(new THREE.Vector3(ax, ay, z1));
    if (long < 1e-6) return;
    const [nx, ny] = [(by - ay) / long, -(bx - ax) / long];
    sides.push([nx, ny, 0, nx * ax + ny * ay]);
  });
  return { sides, box };
}

const NAMES = ['position', 'normal', 'color'] as const;

/** A corner with everything it carries: place, normal, colour. */
type Corner = number[];

const over = (s: Side, c: Corner): number => c[0] * s[0] + c[1] * s[1] + c[2] * s[2] - s[3];

/** The part of a convex polygon on one side of a plane; `sign` 1: outside, -1: inside. */
function clip(polygon: readonly Corner[], s: Side, sign: 1 | -1): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const [a, b] = [polygon[i], polygon[(i + 1) % polygon.length]];
    const [da, db] = [over(s, a) * sign, over(s, b) * sign];
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const k = da / (da - db);
      out.push(a.map((v, n) => v + (b[n] - v) * k));
    }
  }
  return out;
}

function area(polygon: readonly Corner[]): number {
  let [x, y, z] = [0, 0, 0];
  const [o] = polygon;
  for (let i = 1; i + 1 < polygon.length; i++) {
    const [a, b] = [polygon[i], polygon[i + 1]];
    const [ax, ay, az, bx, by, bz] = [a[0] - o[0], a[1] - o[1], a[2] - o[2], b[0] - o[0], b[1] - o[1], b[2] - o[2]];
    x += ay * bz - az * by;
    y += az * bx - ax * bz;
    z += ax * by - ay * bx;
  }
  return Math.hypot(x, y, z) / 2;
}

/**
 * Cuts a body out of a model (#286): what is left of it, and what lay in the body. So a house that was built shut gets its
 * doorway, and the very door one has always seen there swings open. Triangles the body does not touch keep their points.
 */
export function carve(g: THREE.BufferGeometry, body: Body): { left: THREE.BufferGeometry; taken: THREE.BufferGeometry | null } {
  const from = NAMES.map((name) => g.getAttribute(name)).filter(Boolean) as THREE.BufferAttribute[];
  const size = from.reduce((sum, a) => sum + a.itemSize, 0);
  const count = g.index ? g.index.count : from[0].count;
  const extra: number[] = [];
  const kept: number[] = [];
  const taken: number[] = [];
  const corner = (i: number): Corner => {
    const c: Corner = [];
    for (const a of from) for (let k = 0; k < a.itemSize; k++) c.push(a.getComponent(i, k));
    return c;
  };
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let t = 0; t < count; t += 3) {
    const v = [0, 1, 2].map((k) => (g.index ? g.index.getX(t + k) : t + k));
    box.makeEmpty();
    for (const i of v) box.expandByPoint(p.fromBufferAttribute(from[0], i));
    let inner: Corner[] = [];
    if (box.intersectsBox(body.box)) {
      inner = v.map(corner);
      for (const s of body.sides) if ((inner = clip(inner, s, -1)).length < 3) break;
    }
    if (inner.length < 3 || area(inner) < 1e-7) {
      kept.push(...v);
      continue;
    }
    for (let k = 1; k + 1 < inner.length; k++) taken.push(...inner[0], ...inner[k], ...inner[k + 1]);
    // What stands over each side in turn, of what the sides before have let through.
    let rest = v.map(corner);
    for (const s of body.sides) {
      // A face that lies in the side itself belongs to the body.
      const out = rest.some((c) => over(s, c) > 1e-6) ? clip(rest, s, 1) : [];
      if (out.length >= 3 && area(out) > 1e-7) {
        const first = from[0].count + extra.length / size;
        for (const c of out) extra.push(...c);
        for (let k = 1; k + 1 < out.length; k++) kept.push(first, first + k, first + k + 1);
      }
      rest = clip(rest, s, -1);
      if (rest.length < 3) break;
    }
  }
  const left = new THREE.BufferGeometry();
  const many = extra.length / size;
  let at = 0;
  NAMES.filter((name) => g.getAttribute(name)).forEach((name, n) => {
    const a = from[n];
    const data = new Float32Array((a.count + many) * a.itemSize);
    data.set(a.array as Float32Array);
    for (let i = 0; i < many; i++) for (let k = 0; k < a.itemSize; k++) data[(a.count + i) * a.itemSize + k] = extra[i * size + at + k];
    left.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
    at += a.itemSize;
  });
  left.setIndex(new THREE.BufferAttribute(Uint32Array.from(kept), 1));
  left.computeBoundingSphere();
  left.computeBoundingBox();
  if (taken.length === 0) return { left, taken: null };
  const own = new THREE.BufferGeometry();
  at = 0;
  NAMES.filter((name) => g.getAttribute(name)).forEach((name, n) => {
    const { itemSize } = from[n];
    const data = new Float32Array((taken.length / size) * itemSize);
    for (let i = 0; i < taken.length / size; i++) for (let k = 0; k < itemSize; k++) data[i * itemSize + k] = taken[i * size + at + k];
    own.setAttribute(name, new THREE.BufferAttribute(data, itemSize));
    at += itemSize;
  });
  return { left, taken: own };
}

/** A door seen from both sides: its front as it is, and the same again on its back, `thick` behind; its place from the hinge on. */
export function leafOf(front: THREE.BufferGeometry, hinge: number, back: number, thick: number): THREE.BufferGeometry {
  const count = front.getAttribute('position').count;
  const g = new THREE.BufferGeometry();
  for (const name of NAMES) {
    const a = front.getAttribute(name);
    if (!a) continue;
    const data = new Float32Array(count * 2 * a.itemSize);
    for (let i = 0; i < count; i++) {
      // The second triangle runs the other way round.
      const j = count + i - (i % 3) + [0, 2, 1][i % 3];
      for (let k = 0; k < a.itemSize; k++) {
        const v = a.getComponent(i, k);
        const flip = name === 'color' || k !== 2 ? 1 : -1;
        data[i * a.itemSize + k] = name === 'position' ? v - (k === 0 ? hinge : k === 2 ? back : 0) : v;
        data[j * a.itemSize + k] = name === 'position' ? (k === 2 ? -(v - back) - thick : v - (k === 0 ? hinge : 0)) : v * flip;
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  g.computeBoundingSphere();
  return g;
}
