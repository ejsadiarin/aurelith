import * as THREE from 'three';
import { hash1, hash3, TAU } from './noise';
import { CREASE, roundSoup, soften } from './softShade';

/* ------------------------------------------------------------------ */
/* Merging and face-painting                                           */
/* ------------------------------------------------------------------ */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _n = new THREE.Vector3();
const _center = new THREE.Vector3();
const _col = new THREE.Color();
const _base = new THREE.Color();

export type FacePainter = (
  color: THREE.Color,
  normal: THREE.Vector3,
  center: THREE.Vector3,
  random: number,
) => void;

export interface AddOptions {
  matrix?: THREE.Matrix4;
  /** Fractional brightness jitter, per face. */
  variation?: number;
  /** Multiply brightness by a normal-based baked light term. */
  bakeLight?: number;
  painter?: FacePainter;
  seed?: number;
  /** Physics (#5): false keeps a part out of the collision hulls (cloth, glyphs, moss). */
  solid?: boolean;
}

/** Max points kept per collision hull; dense parts are strided down. */
const HULL_POINTS = 160;

/**
 * Collects hand-coloured geometry and merges it into a single draw call.
 * Everything is baked in world space, which also makes wind shaders trivial.
 */
export class MeshBuilder {
  private parts: THREE.BufferGeometry[] = [];
  private seedCounter = 1;
  /** Collision hull points per solid part (#5), in builder space. */
  private readonly solids: Float32Array[] = [];
  /** Part index each solid came from (#21: a sliced object drops its own hulls). */
  private readonly solidParts: number[] = [];
  private readonly solidMin: number;
  private readonly crease: number;

  /**
   * `solids`: record each part whose bounding box reaches this size (m) as a
   * convex collision hull; `build()` hands them over in `userData.solids`.
   * `crease`: facets meeting at less than this angle melt together (`softShade`).
   */
  constructor(options: { solids?: number; crease?: number } = {}) {
    this.solidMin = options.solids ?? Infinity;
    this.crease = options.crease ?? CREASE.rock;
  }

  add(geometry: THREE.BufferGeometry, color: number, opts: AddOptions = {}): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (opts.matrix) g.applyMatrix4(opts.matrix);
    if (!g.getAttribute('position')) return;
    if (this.solidMin < Infinity && opts.solid !== false && this.recordSolid(g)) this.solidParts.push(this.parts.length);

    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const variation = opts.variation ?? 0.08;
    const bakeLight = opts.bakeLight ?? 0;
    const seed = (opts.seed ?? this.seedCounter++) * 7919;

    _base.setHex(color);
    for (let i = 0; i < count; i += 3) {
      _a.fromBufferAttribute(pos, i);
      _b.fromBufferAttribute(pos, i + 1);
      _c.fromBufferAttribute(pos, i + 2);
      _ab.subVectors(_b, _a);
      _ac.subVectors(_c, _a);
      _n.crossVectors(_ab, _ac);
      if (_n.lengthSq() < 1e-14) _n.set(0, 1, 0);
      else _n.normalize();
      _center.copy(_a).add(_b).add(_c).multiplyScalar(1 / 3);

      const rnd = hash3(_center.x, _center.y, _center.z, seed);
      _col.copy(_base);
      const shade = 1 + (rnd - 0.5) * variation;
      _col.multiplyScalar(shade);
      if (bakeLight !== 0) {
        _col.multiplyScalar(1 + Math.max(_n.y, 0) * bakeLight);
      }
      if (opts.painter) opts.painter(_col, _n, _center, rnd);

      for (let k = 0; k < 3; k++) {
        const o = (i + k) * 3;
        colors[o] = _col.r;
        colors[o + 1] = _col.g;
        colors[o + 2] = _col.b;
      }
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g.deleteAttribute('color1');
    this.parts.push(g);
  }

  private recordSolid(g: THREE.BufferGeometry): boolean {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    g.computeBoundingBox();
    const box = g.boundingBox;
    if (!box) return false;
    const size = box.getSize(_ab);
    if (Math.max(size.x, size.y, size.z) < this.solidMin) return false;
    // Non-indexed parts repeat every corner; dedupe at 1 cm before striding.
    const seen = new Set<string>();
    const unique: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(x, y, z);
    }
    const n = unique.length / 3;
    const stride = Math.max(1, Math.ceil(n / HULL_POINTS));
    const out = new Float32Array(Math.ceil(n / stride) * 3);
    let k = 0;
    for (let i = 0; i < n; i += stride) {
      out[k++] = unique[i * 3];
      out[k++] = unique[i * 3 + 1];
      out[k++] = unique[i * 3 + 2];
    }
    this.solids.push(out);
    return true;
  }

  /** Points of note (a chimney's mouth, a lit window), kept in `userData.marks` as kind, x, y, z. */
  mark(kind: string, x: number, y: number, z: number): void {
    this.marks.push([kind, x, y, z]);
  }

  private readonly marks: Array<[string, number, number, number]> = [];

  /** Parts added so far: bracket an object's `add` calls to find its parts after `build` (#21). */
  get partCount(): number {
    return this.parts.length;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): THREE.BufferGeometry {
    let total = 0;
    for (const p of this.parts) {
      const attr = p.getAttribute('position');
      if (attr) total += attr.count;
    }
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    let offset = 0;
    // Each primitive's vertex range (#21): closed, near-convex slices for the Slicer.
    const ranges = new Int32Array(this.parts.length * 2);
    let r = 0;
    for (const p of this.parts) {
      const pa = p.getAttribute('position') as THREE.BufferAttribute;
      const ca = p.getAttribute('color') as THREE.BufferAttribute;
      positions.set(pa.array as Float32Array, offset * 3);
      colors.set(ca.array as Float32Array, offset * 3);
      ranges[r++] = offset;
      ranges[r++] = pa.count;
      offset += pa.count;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    if (this.solids.length > 0) {
      merged.userData.solids = this.solids.splice(0);
      merged.userData.solidParts = Int32Array.from(this.solidParts.splice(0));
    }
    merged.userData.parts = ranges;
    soften(merged, { crease: this.crease, colors });
    if (this.marks.length > 0) merged.userData.marks = this.marks.splice(0);
    return merged;
  }
}

/** Collision hulls a builder recorded, transformed to world space by `matrix`. */
export function takeSolids(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): Float32Array[] {
  const solids = geometry.userData.solids as Float32Array[] | undefined;
  if (!solids) return [];
  delete geometry.userData.solids;
  const out: Float32Array[] = [];
  for (const points of solids) {
    const copy = new Float32Array(points);
    for (let i = 0; i < copy.length; i += 3) {
      _a.fromArray(copy, i).applyMatrix4(matrix).toArray(copy, i);
    }
    out.push(copy);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Matrix / transform helpers                                          */
/* ------------------------------------------------------------------ */

const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();

export function trs(
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  _p.set(x, y, z);
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

export function faceMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  castShadow = false,
  receiveShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/* ------------------------------------------------------------------ */
/* Primitive world geometry                                           */
/* ------------------------------------------------------------------ */

/** `rockGeometry` weathered round: four times the triangles, for rocks that stand large or close. */
export function wornRock(seed: number, detail = 1, lumpiness = 0.32, bulge = 0.4): THREE.BufferGeometry {
  const rough = rockGeometry(seed, detail, lumpiness);
  const flat = rough.index ? rough.toNonIndexed() : rough;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(roundSoup((flat.getAttribute('position') as THREE.BufferAttribute).array as Float32Array, bulge).positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A faceted, watertight boulder. Vertex displacement is hashed by position. */
export function rockGeometry(seed: number, detail = 1, lumpiness = 0.32): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const h = hash3(x, y, z, seed);
    const h2 = hash3(x + 2.1, y - 1.7, z + 0.4, seed + 9);
    const radial = 1 + (h - 0.5) * lumpiness * 2 + (h2 - 0.5) * lumpiness * 0.6;
    p.setXYZ(i, x * radial, y * radial * 0.82, z * radial);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ancient fluted drum. Slight per-angle flute depth and chipped rims make it
 * read as carved stone rather than a cylinder.
 */
export function drumGeometry(
  radius: number,
  height: number,
  seed: number,
  radial = 12,
  broken = false,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const rings = 3;
  const topJag = new Float32Array(radial);
  for (let k = 0; k < radial; k++) {
    topJag[k] = broken ? height * (0.78 + hash1(seed * 31 + k) * 0.2) : height;
  }

  const ringY = (r: number, k: number): number => {
    const f = r / rings;
    if (r === rings) return topJag[k];
    return height * f;
  };

  const radiusAt = (r: number, k: number): number => {
    const a = (k / radial) * TAU;
    const flute = 1 + Math.cos(a * radial) * 0.045 + Math.cos(a * 3 + seed) * 0.015;
    const taper = 1 - (r / rings) * 0.045;
    const chip = 1 + (hash3(k * 0.37, r * 0.73, seed) - 0.5) * 0.035;
    return radius * flute * taper * chip;
  };

  const push = (r: number, k: number, inward = 0): void => {
    const a = (k / radial) * TAU;
    const rr = radiusAt(r, k) - inward;
    positions.push(Math.cos(a) * rr, ringY(r, k), Math.sin(a) * rr);
  };

  for (let r = 0; r < rings; r++) {
    for (let k = 0; k < radial; k++) {
      const k2 = (k + 1) % radial;
      // outward faces
      push(r, k);
      push(r + 1, k);
      push(r, k2);
      push(r, k2);
      push(r + 1, k);
      push(r + 1, k2);
    }
  }

  // Recessed top / bottom caps
  const capTopY = broken ? height * 0.76 : height;
  for (let k = 0; k < radial; k++) {
    const k2 = (k + 1) % radial;
    const a = (k / radial) * TAU;
    const a2 = (k2 / radial) * TAU;
    positions.push(0, capTopY, 0);
    positions.push(Math.cos(a) * radius * 0.92, capTopY, Math.sin(a) * radius * 0.92);
    positions.push(Math.cos(a2) * radius * 0.92, capTopY, Math.sin(a2) * radius * 0.92);
    positions.push(0, 0.012, 0);
    positions.push(Math.cos(a2) * radius * 0.92, 0.012, Math.sin(a2) * radius * 0.92);
    positions.push(Math.cos(a) * radius * 0.92, 0.012, Math.sin(a) * radius * 0.92);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A solid voussoir (arch wedge) in the local XY plane, extruded in Z. */
export function archBlockGeometry(
  innerR: number,
  outerR: number,
  angle0: number,
  angle1: number,
  depth: number,
  seed: number,
): THREE.BufferGeometry {
  const z0 = -depth / 2;
  const z1 = depth / 2;
  const corners: THREE.Vector3[] = [];
  for (const zz of [z0, z1]) {
    for (const [a, r] of [
      [angle0, innerR],
      [angle1, innerR],
      [angle1, outerR],
      [angle0, outerR],
    ] as const) {
      const chip = 1 + (hash3(Math.cos(a) * r, Math.sin(a) * r, zz, seed) - 0.5) * 0.018;
      corners.push(new THREE.Vector3(Math.cos(a) * r * chip, Math.sin(a) * r * chip, zz));
    }
  }
  // 0..3 back, 4..7 front
  const idx = [
    [0, 1, 2], [0, 2, 3], // back
    [4, 6, 5], [4, 7, 6], // front
    [0, 4, 5], [0, 5, 1], // inner
    [3, 2, 6], [3, 6, 7], // outer
    [1, 5, 6], [1, 6, 2], // end
    [0, 3, 7], [0, 7, 4], // end
  ];
  const positions: number[] = [];
  for (const [i0, i1, i2] of idx) {
    const a = corners[i0];
    const b = corners[i1];
    const c = corners[i2];
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Curved tapered limb: a TubeGeometry remapped to a radius profile. */
export function taperedLimbGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  radiusStart: number,
  radiusEnd: number,
  tubular = 10,
  radial = 7,
  taperPower = 0.85,
): THREE.BufferGeometry {
  const tube = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const p = tube.getAttribute('position') as THREE.BufferAttribute;
  const point = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let j = 0; j <= tubular; j++) {
    const f = j / tubular;
    curve.getPointAt(f, point);
    curve.getTangentAt(f, dir);
    const radius = radiusStart + (radiusEnd - radiusStart) * Math.pow(f, taperPower);
    for (let k = 0; k <= radial; k++) {
      const i = j * (radial + 1) + k;
      v.set(p.getX(i), p.getY(i), p.getZ(i)).sub(point);
      const len = v.length();
      if (len > 1e-6) v.multiplyScalar(radius / len);
      p.setXYZ(i, point.x + v.x, point.y + v.y, point.z + v.z);
    }
  }
  tube.computeVertexNormals();
  return tube;
}

export function spiralPoints(
  out: THREE.Vector3[],
  radius: number,
  turns: number,
  height: number,
  segments: number,
): THREE.Vector3[] {
  out.length = 0;
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const a = f * TAU * turns;
    const r = radius * (0.16 + f * 0.84);
    out.push(new THREE.Vector3(Math.cos(a) * r, height * f, Math.sin(a) * r));
  }
  return out;
}

export function tubeFromPoints(
  points: THREE.Vector3[],
  radius: number,
  tubular = 48,
  radial = 4,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, tubular, radius, radial, false);
}

/** A single hanging cloth ribbon for the cloth batch. */
export interface RibbonSpec {
  x: number;
  y: number;
  z: number;
  /** Direction the ribbon faces / its width axis, in radians. */
  yaw: number;
  width: number;
  length: number;
  top: number;
  bottom: number;
  phase: number;
}

export function ribbonStrip(spec: RibbonSpec, segments = 7): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const phases: number[] = [];
  const top = new THREE.Color(spec.top);
  const bottom = new THREE.Color(spec.bottom);
  const c = new THREE.Color();
  const cos = Math.cos(spec.yaw);
  const sin = Math.sin(spec.yaw);
  for (let i = 0; i < segments; i++) {
    const f0 = i / segments;
    const f1 = (i + 1) / segments;
    const y0 = -spec.length * f0;
    const y1 = -spec.length * f1;
    const taper0 = spec.width * (1 - f0 * 0.34) * 0.5;
    const taper1 = spec.width * (1 - f1 * 0.34) * 0.5;
    const bend0 = Math.sin(f0 * 2.4 + spec.phase) * spec.length * 0.055;
    const bend1 = Math.sin(f1 * 2.4 + spec.phase) * spec.length * 0.055;
    const ax = spec.x - cos * taper0 + sin * bend0;
    const az = spec.z + sin * taper0 + cos * bend0;
    const bx = spec.x + cos * taper0 + sin * bend0;
    const bz = spec.z - sin * taper0 + cos * bend0;
    const cx = spec.x - cos * taper1 + sin * bend1;
    const cz = spec.z + sin * taper1 + cos * bend1;
    const dx = spec.x + cos * taper1 + sin * bend1;
    const dz = spec.z - sin * taper1 + cos * bend1;
    // verts a,b,c then b,d,c
    positions.push(ax, spec.y + y0, az, bx, spec.y + y0, bz, cx, spec.y + y1, cz);
    positions.push(bx, spec.y + y0, bz, dx, spec.y + y1, dz, cx, spec.y + y1, cz);
    uvs.push(0, 1 - f0, 1, 1 - f0, 0, 1 - f1);
    uvs.push(1, 1 - f0, 1, 1 - f1, 0, 1 - f1);
    for (let k = 0; k < 6; k++) {
      const f = k === 0 || k === 1 || k === 3 ? f0 : f1;
      c.copy(top).lerp(bottom, Math.pow(f, 0.75));
      colors.push(c.r, c.g, c.b);
      phases.push(spec.phase);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  return g;
}

/** Merge a list of geometries that all have position + color (+ extra attributes). */
export function mergeRibbonGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let total = 0;
  for (const p of parts) total += (p.getAttribute('position') as THREE.BufferAttribute).count;
  const pos = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  const phase = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    const pa = p.getAttribute('position') as THREE.BufferAttribute;
    const ua = p.getAttribute('uv') as THREE.BufferAttribute;
    const ca = p.getAttribute('color') as THREE.BufferAttribute;
    const ph = p.getAttribute('aPhase') as THREE.BufferAttribute;
    pos.set(pa.array as Float32Array, o * 3);
    uv.set(ua.array as Float32Array, o * 2);
    col.set(ca.array as Float32Array, o * 3);
    phase.set(ph.array as Float32Array, o);
    o += pa.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.computeBoundingSphere();
  return g;
}

/** A flat, slightly cupped leaf triangle. */
export function leafTriangleGeometry(size: number, seed: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const h = hash1(seed);
  const dir = h * TAU;
  const dx = Math.cos(dir) * size;
  const dz = Math.sin(dir) * size;
  const px = -dz * 0.45;
  const pz = dx * 0.45;
  positions.push(-dx * 0.5, 0, -dz * 0.5);
  positions.push(dx * 0.5, 0.01, dz * 0.5);
  positions.push(px, 0.015, pz);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}
