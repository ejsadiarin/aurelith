import * as THREE from 'three';
import { PAL } from '../palette';
import { MeshBuilder, archBlockGeometry, drumGeometry, trs } from '../geometry';
import { CREASE } from '../softShade';
import { hash3, mulberry32, smoothstep, TAU } from '../noise';
import { addPropModel, propModel } from '../props/PropKit';
import type { Interior } from '../../destruction/SliceField';

/**
 * Emberwick's buildings and street props (#24), built procedurally from
 * closed parts: every wall course, post, roof panel, floor, chimney, door,
 * window and interior piece is one `MeshBuilder` part, so the support graph
 * of #22 sees real members and #21 can slice any of them. Local space: the
 * ground at y = 0, the front door facing +z.
 */

export type VillageKind =
  | 'cottage'
  | 'inn'
  | 'tower'
  | 'windmill'
  | 'chapel'
  | 'bridge'
  | 'well'
  | 'barrel'
  | 'crate'
  | 'cart'
  | 'stall'
  | 'lantern'
  | 'fence';

export interface Prefab {
  /** Stands as members (#22) instead of shattering whole. */
  building: boolean;
  build(scale: number, variant: number, seed: number): THREE.BufferGeometry;
  radius(variant: number): number;
  height(variant: number): number;
  hp: number;
  debris: number;
  dust: number;
  accent: number;
  interior: Interior;
  palette: number[];
  sound: 'wood' | 'stone' | 'thatch';
  /** A part that keeps moving while the building stands (the windmill's sails). */
  rotor?: { build(scale: number): THREE.BufferGeometry; at: [number, number, number] };
}

/* ---------------------------------------------------------------- colours */

const PLASTER = 0xfbeedb;
const PLASTER_WARM = 0xf7dfc0;
const TIMBER = 0x573530;
const THATCH = 0xe0ae52;
const TILE = 0xc4543c;
const TILE_DEEP = 0xa8443a;
const TILE_TEAL = 0x2f7f8c;
const PETALS = [0xff8fb0, 0xfff2f4, 0xffc94f, 0xc9a8ff];
const GLASS = 0xffcf7a;
const HEARTH = 0xff8a4a;
const CLOTH_RED = 0xb4553f;
const CLOTH_CREAM = 0xf0e2c2;
const CLOTH_TEAL = 0x3f8a83;

const _moss = new THREE.Color(PAL.moss);
const _soot = new THREE.Color(0x3a3029);

function stonePaint(c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3, rnd: number): void {
  const up = Math.max(0, n.y);
  const patch = smoothstep(0.5, 0.9, up * 0.6 + hash3(center.x, center.y, center.z, 23) * 0.5);
  c.lerp(_moss, patch * 0.22);
  c.multiplyScalar(0.92 + up * 0.1 + (rnd - 0.5) * 0.04);
}

function thatchPaint(c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3, rnd: number): void {
  c.multiplyScalar(0.9 + Math.max(0, n.y) * 0.16 + (rnd - 0.5) * 0.1);
  if (hash3(center.x * 2, center.y * 2, center.z * 2, 5) > 0.86) c.lerp(_moss, 0.25);
}

function sootPaint(c: THREE.Color, _n: THREE.Vector3, center: THREE.Vector3): void {
  c.lerp(_soot, smoothstep(0, 1, center.y * 0.05) * 0.25);
}

/* -------------------------------------------------------------- geometry */

/** A closed triangular prism: base `w` wide on y = 0, apex `h` up, `d` deep along z. */
export function prism(w: number, h: number, d: number): THREE.BufferGeometry {
  const x = w / 2;
  const z = d / 2;
  const v = [
    [-x, 0, -z], [x, 0, -z], [0, h, -z],
    [-x, 0, z], [x, 0, z], [0, h, z],
  ];
  const tris = [
    [0, 2, 1], [3, 4, 5], // gable ends
    [0, 1, 4], [0, 4, 3], // floor
    [1, 2, 5], [1, 5, 4], // right slope
    [0, 3, 5], [0, 5, 2], // left slope
  ];
  const out = new Float32Array(tris.length * 9);
  let k = 0;
  for (const t of tris) for (const i of t) for (const c of v[i]) out[k++] = c;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  return g;
}

/** Panes and embers are painted brighter than white, so they shine (anime/light.ts). */
const lit = (c: THREE.Color): void => void c.multiplyScalar(2.3);

/** Trim that comes away as one piece: many small boxes, each its own colour, in a single part. */
class Trim {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly colors: THREE.Color[] = [];

  add(geometry: THREE.BufferGeometry, color: number, matrix: THREE.Matrix4): void {
    const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(matrix);
    this.geometries.push(g);
    const c = new THREE.Color(color);
    for (let i = 0; i < g.getAttribute('position').count; i += 3) this.colors.push(c);
  }

  into(b: MeshBuilder): void {
    const total = this.geometries.reduce((n, g) => n + g.getAttribute('position').array.length, 0);
    const pos = new Float32Array(total);
    let o = 0;
    for (const g of this.geometries) {
      pos.set(g.getAttribute('position').array as Float32Array, o);
      o += g.getAttribute('position').array.length;
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    let face = 0;
    b.add(merged, 0xffffff, { variation: 0, solid: false, painter: (c, _n, _p, rnd) => void c.copy(this.colors[face++]).multiplyScalar(0.96 + rnd * 0.08) });
  }
}

/** A roof slab in overlapping rows: closed, `run` long down the slope (+x is the eave), `d` deep. */
function shingles(run: number, thick: number, d: number, rows: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const lip = thick * 0.55;
  shape.moveTo(-run / 2, -thick / 2);
  shape.lineTo(-run / 2, thick / 2);
  for (let i = 0; i < rows; i++) {
    const x = -run / 2 + (run * (i + 1)) / rows;
    shape.lineTo(x, thick / 2 + lip);
    shape.lineTo(x, i < rows - 1 ? thick / 2 : -thick / 2);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: Math.max(2, Math.round(d / 0.7)) }).translate(0, 0, -d / 2);
}

const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, n, 1);

/**
 * A wall of length `len` along x (centred on 0, base y0, height h, thickness
 * t) with openings `[centre, width, sill, top]`. Each solid stretch is its
 * own part, so a blown-out bay leaves the rest standing.
 */
function wall(
  b: MeshBuilder,
  m: THREE.Matrix4,
  len: number,
  y0: number,
  h: number,
  t: number,
  color: number,
  openings: Array<[number, number, number, number]>,
  paint?: (c: THREE.Color, n: THREE.Vector3, center: THREE.Vector3, rnd: number) => void,
  glass = true,
): void {
  const sorted = [...openings].sort((a, b2) => a[0] - b2[0]);
  let x = -len / 2;
  const put = (cx: number, cy: number, w: number, hh: number, c: number, solid = true): void => {
    if (w < 0.05 || hh < 0.05) return;
    b.add(box(w, hh, t), c, { matrix: m.clone().multiply(trs(cx, cy, 0)), variation: 0.07, painter: paint, solid });
  };
  for (const [c, w, sill, top] of sorted) {
    const a = c - w / 2;
    put((x + a) / 2, y0 + h / 2, a - x, h, color);
    // Below the sill and above the lintel.
    if (sill > 0.05) put(c, y0 + sill / 2, w, sill, color);
    if (top < h - 0.05) put(c, y0 + (top + h) / 2, w, h - top, color);
    if (sill > 0.05 && glass) {
      // A warm window pane, set back in the opening.
      const mid = y0 + (sill + top) / 2;
      const high = top - sill;
      const at = (dx: number, dy: number, dz: number): THREE.Matrix4 => m.clone().multiply(trs(c + dx, mid + dy, dz));
      b.add(box(w * 0.96, high * 0.96, t * 0.3), GLASS, { matrix: at(0, 0, 0), variation: 0.03, solid: false, painter: lit });
      // Frame, cross, sill and a box of flowers on the outside.
      const out = t / 2;
      const trim = new Trim();
      for (const side of [-1, 1]) trim.add(box(0.1, high + 0.16, 0.12), TIMBER, at((side * w) / 2, 0, out));
      trim.add(box(w + 0.26, 0.12, 0.18), TIMBER, at(0, high / 2 + 0.04, out));
      trim.add(box(0.06, high, 0.08), TIMBER, at(0, 0, t * 0.2));
      trim.add(box(w, 0.06, 0.08), TIMBER, at(0, high * 0.08, t * 0.2));
      trim.add(box(w + 0.2, 0.2, 0.3), PAL.barkLight, at(0, -high / 2 - 0.12, out + 0.12));
      const seed = Math.round((c + mid) * 37 + len * 11);
      for (let i = 0; i < 6; i++) {
        const h = hash3(i, seed, 2.3, 7);
        trim.add(new THREE.IcosahedronGeometry(0.1 + h * 0.05, 0), i % 3 === 0 ? 0x5fa83c : PETALS[(i + seed) & 3], at((i / 5 - 0.5) * w * 0.95, -high / 2 + 0.03 + h * 0.06, out + 0.12 + (h - 0.5) * 0.12));
      }
      trim.into(b);
      const p = new THREE.Vector3(c, mid, t / 2 + 0.9).applyMatrix4(m);
      b.mark('window', p.x, p.y, p.z);
    }
    x = c + w / 2;
  }
  put((x + len / 2) / 2, y0 + h / 2, len / 2 - x, h, color);
}

/** A pitched roof: two slabs and a ridge beam, gables filled with `gable`. */
function pitchedRoof(
  b: MeshBuilder,
  s: number,
  w: number,
  d: number,
  y: number,
  rise: number,
  over: number,
  color: number,
  gable: number,
  thatch: boolean,
): void {
  const half = w / 2 + over;
  const slope = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const thick = (thatch ? 0.32 : 0.18) * s;
  const paint = thatch ? thatchPaint : undefined;
  for (const side of [-1, 1]) {
    b.add(thatch ? box(slope, thick, d + over * 2) : shingles(slope, thick * 0.7, d + over * 2, Math.max(4, Math.round(slope / 0.5))), color, {
      matrix: trs((side * half) / 2, y + rise / 2 + thick * 0.4, 0, side < 0 ? Math.PI : 0, 0, -angle),
      variation: thatch ? 0.12 : 0.08,
      painter: paint,
    });
  }
  // Gable triangles (they sit on the end walls).
  for (const end of [-1, 1]) {
    b.add(prism(w * 0.98, rise * 0.96, 0.24 * s), gable, { matrix: trs(0, y, end * (d / 2 - 0.12 * s)), variation: 0.06 });
  }
  b.add(box(0.22 * s, 0.22 * s, d + over * 2.2), TIMBER, { matrix: trs(0, y + rise + thick * 0.55, 0), variation: 0.1 });
}

function chimney(b: MeshBuilder, s: number, x: number, z: number, y0: number, h: number): void {
  b.add(box(0.7 * s, h, 0.7 * s), PAL.stone, { matrix: trs(x, y0 + h / 2, z), variation: 0.1, painter: (c, n, ce, r) => { stonePaint(c, n, ce, r); sootPaint(c, n, ce); } });
  b.add(box(0.86 * s, 0.18 * s, 0.86 * s), PAL.stoneWarm, { matrix: trs(x, y0 + h + 0.09 * s, z), variation: 0.06 });
  b.mark('chimney', x, y0 + h + 0.3 * s, z);
}

/** Table, stools, bed and a glowing hearth: what a blown-open wall reveals. */
function interior(b: MeshBuilder, s: number, w: number, d: number, y: number, rnd: () => number): void {
  const tx = (rnd() - 0.5) * w * 0.25;
  b.add(box(1.3 * s, 0.1 * s, 0.8 * s), PAL.barkLight, { matrix: trs(tx, y + 0.78 * s, 0.1 * d), variation: 0.06 });
  for (const [dx, dz] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]]) {
    b.add(box(0.09 * s, 0.74 * s, 0.09 * s), TIMBER, { matrix: trs(tx + dx * s, y + 0.37 * s, 0.1 * d + dz * s), variation: 0.06, solid: false });
  }
  b.add(box(0.4 * s, 0.45 * s, 0.4 * s), PAL.bark, { matrix: trs(tx + 1.0 * s, y + 0.22 * s, 0.1 * d), variation: 0.08, solid: false });
  // Bed against the back-left wall, a cream blanket.
  b.add(box(1.0 * s, 0.4 * s, 1.9 * s), TIMBER, { matrix: trs(-w / 2 + 0.75 * s, y + 0.2 * s, -d / 2 + 1.25 * s), variation: 0.06 });
  b.add(box(0.94 * s, 0.14 * s, 1.5 * s), CLOTH_CREAM, { matrix: trs(-w / 2 + 0.75 * s, y + 0.47 * s, -d / 2 + 1.45 * s), variation: 0.05, solid: false });
  // Hearth on the right wall: stone surround and embers.
  b.add(box(0.5 * s, 1.1 * s, 1.3 * s), PAL.stoneWarm, { matrix: trs(w / 2 - 0.45 * s, y + 0.55 * s, -d * 0.15), variation: 0.08 });
  b.add(box(0.2 * s, 0.32 * s, 0.7 * s), HEARTH, { matrix: trs(w / 2 - 0.72 * s, y + 0.2 * s, -d * 0.15), variation: 0.15, solid: false, painter: lit });
}

/* -------------------------------------------------------------- buildings */

interface HouseSpec {
  w: number;
  d: number;
  wallH: number;
  stone: boolean;
  thatch: boolean;
  wallColor: number;
  roofColor: number;
}

const COTTAGES: HouseSpec[] = [
  { w: 5.6, d: 4.4, wallH: 2.6, stone: false, thatch: false, wallColor: PLASTER, roofColor: TILE },
  { w: 5.2, d: 4.6, wallH: 2.5, stone: true, thatch: false, wallColor: 0xe6d6c0, roofColor: TILE_TEAL },
  { w: 7.6, d: 4.2, wallH: 2.4, stone: false, thatch: true, wallColor: PLASTER_WARM, roofColor: THATCH },
];

function house(b: MeshBuilder, s: number, spec: HouseSpec, rnd: () => number): void {
  const w = spec.w * s;
  const d = spec.d * s;
  const h = spec.wallH * s;
  const t = (spec.stone ? 0.42 : 0.3) * s;
  // Footing and floor.
  b.add(box(w + 0.5 * s, 0.32 * s, d + 0.5 * s), PAL.stone, { matrix: trs(0, 0.16 * s, 0), variation: 0.09, painter: stonePaint });
  b.add(box(w - t * 2, 0.06 * s, d - t * 2), PAL.barkLight, { matrix: trs(0, 0.35 * s, 0), variation: 0.05, solid: false });
  const y0 = 0.32 * s;
  const paint = spec.stone ? stonePaint : undefined;
  const door: [number, number, number, number] = [(rnd() - 0.5) * w * 0.2, 1.0 * s, 0, 2.0 * s];
  const win = (c: number): [number, number, number, number] => [c, 0.8 * s, 0.95 * s, 1.75 * s];
  // Front (+z) with the door and windows, back, sides.
  wall(b, trs(0, 0, d / 2 - t / 2), w, y0, h, t, spec.wallColor, [door, win(-w * 0.3), win(w * 0.3)], paint);
  wall(b, trs(0, 0, -d / 2 + t / 2), w, y0, h, t, spec.wallColor, [win(w * 0.15)], paint);
  wall(b, trs(-w / 2 + t / 2, 0, 0, Math.PI / 2), d - t * 2, y0, h, t, spec.wallColor, [win(0)], paint);
  wall(b, trs(w / 2 - t / 2, 0, 0, Math.PI / 2), d - t * 2, y0, h, t, spec.wallColor, [], paint);
  // Timber framing on plaster houses: corner posts and a mid rail.
  if (!spec.stone) {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      b.add(box(0.26 * s, h, 0.26 * s), TIMBER, { matrix: trs(x * (w / 2 - 0.1 * s), y0 + h / 2, z * (d / 2 - 0.1 * s)), variation: 0.08 });
    }
    b.add(box(w + 0.04, 0.16 * s, 0.08 * s), TIMBER, { matrix: trs(0, y0 + h * 0.55, d / 2 + 0.02), variation: 0.06, solid: false });
  }
  // The door leaf, ajar.
  b.add(box(0.95 * s, 1.95 * s, 0.1 * s), TIMBER, { matrix: trs(door[0] - 0.42 * s, y0 + 0.98 * s, d / 2 - 0.25 * s, -0.9), variation: 0.08, solid: false });
  b.add(box(w + 0.1 * s, 0.2 * s, d + 0.1 * s), TIMBER, { matrix: trs(0, y0 + h + 0.1 * s, 0), variation: 0.08 });
  pitchedRoof(b, s, w, d, y0 + h + 0.2 * s, (spec.thatch ? 2.8 : 3.1) * s, 0.55 * s, spec.roofColor, spec.wallColor, spec.thatch);
  chimney(b, s, w / 2 - 0.55 * s, -d * 0.15, y0 + h * 0.3, h * 0.7 + 3.5 * s);
  // A little roof over the door on two struts, and braces in the plaster.
  const porch = new Trim();
  porch.add(box(1.7 * s, 0.1 * s, 1.0 * s), spec.roofColor, trs(door[0], y0 + 2.3 * s, d / 2 + 0.42 * s, 0, 0.42));
  for (const side of [-1, 1]) porch.add(box(0.09 * s, 0.09 * s, 0.95 * s), TIMBER, trs(door[0] + side * 0.72 * s, y0 + 2.0 * s, d / 2 + 0.34 * s, 0, -0.75));
  porch.into(b);
  if (!spec.stone) {
    for (const [x, z, yaw] of [[0, d / 2 + 0.02, 0], [0, -d / 2 - 0.02, Math.PI], [w / 2 + 0.02, 0, Math.PI / 2], [-w / 2 - 0.02, 0, -Math.PI / 2]] as const) {
      const half = (yaw === 0 || yaw === Math.PI ? w : d) / 2;
      const m = trs(x, y0, z, yaw);
      const braces = new Trim();
      for (const side of [-1, 1]) {
        braces.add(box(0.13 * s, 1.25 * s, 0.07 * s), TIMBER, m.clone().multiply(trs(side * (half - 0.5 * s), h - 0.62 * s, 0, 0, 0, side * 0.62)));
        braces.add(box(0.12 * s, h, 0.06 * s), TIMBER, m.clone().multiply(trs(side * half * 0.18 + (yaw === 0 ? door[0] + side * 0.35 * s : 0), h / 2, 0)));
      }
      if (yaw !== 0) braces.add(box(half * 2, 0.14 * s, 0.07 * s), TIMBER, m.clone().multiply(trs(0, h * 0.34, 0)));
      braces.into(b);
    }
  }
  b.mark('window', door[0], y0 + 1.9 * s, d / 2 + 1.0 * s);
  interior(b, s, w - t * 2, d - t * 2, 0.38 * s, rnd);
}

function buildCottage(scale: number, variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  house(b, scale, COTTAGES[variant % COTTAGES.length], mulberry32(seed));
  return b.build();
}

/** Two storeys: a stone ground floor, a jettied timber-and-plaster upper floor, a sign. */
function buildInn(s: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const rnd = mulberry32(seed);
  const w = 9 * s;
  const d = 6.4 * s;
  const h1 = 2.8 * s;
  const h2 = 2.6 * s;
  const t = 0.42 * s;
  b.add(box(w + 0.6 * s, 0.35 * s, d + 0.6 * s), PAL.stone, { matrix: trs(0, 0.17 * s, 0), variation: 0.09, painter: stonePaint });
  const y0 = 0.35 * s;
  const win = (c: number, sill = 0.9, top = 1.9): [number, number, number, number] => [c, 0.9 * s, sill * s, top * s];
  wall(b, trs(0, 0, d / 2 - t / 2), w, y0, h1, t, PAL.stoneWarm, [[0, 1.4 * s, 0, 2.2 * s], win(-w * 0.3), win(w * 0.3)], stonePaint);
  wall(b, trs(0, 0, -d / 2 + t / 2), w, y0, h1, t, PAL.stoneWarm, [win(-w * 0.2), win(w * 0.25)], stonePaint);
  wall(b, trs(-w / 2 + t / 2, 0, 0, Math.PI / 2), d - t * 2, y0, h1, t, PAL.stoneWarm, [win(0)], stonePaint);
  wall(b, trs(w / 2 - t / 2, 0, 0, Math.PI / 2), d - t * 2, y0, h1, t, PAL.stoneWarm, [], stonePaint);
  // Upper floor joists and boards, jettied 0.4 m over the street.
  const y1 = y0 + h1;
  b.add(box(w + 0.8 * s, 0.24 * s, d + 0.8 * s), TIMBER, { matrix: trs(0, y1 + 0.12 * s, 0.2 * s), variation: 0.08 });
  const y2 = y1 + 0.24 * s;
  const t2 = 0.3 * s;
  const w2 = w + 0.6 * s;
  const d2 = d + 0.6 * s;
  wall(b, trs(0, 0, d2 / 2 - t2 / 2 + 0.2 * s), w2, y2, h2, t2, PLASTER, [win(-w2 * 0.32, 0.8, 1.8), win(0, 0.8, 1.8), win(w2 * 0.32, 0.8, 1.8)]);
  wall(b, trs(0, 0, -d2 / 2 + t2 / 2 + 0.2 * s), w2, y2, h2, t2, PLASTER, [win(-w2 * 0.2, 0.8, 1.8), win(w2 * 0.2, 0.8, 1.8)]);
  wall(b, trs(-w2 / 2 + t2 / 2, 0, 0.2 * s, Math.PI / 2), d2 - t2 * 2, y2, h2, t2, PLASTER, [win(0, 0.8, 1.8)]);
  wall(b, trs(w2 / 2 - t2 / 2, 0, 0.2 * s, Math.PI / 2), d2 - t2 * 2, y2, h2, t2, PLASTER, [win(0, 0.8, 1.8)]);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.add(box(0.28 * s, h2, 0.28 * s), TIMBER, { matrix: trs(x * (w2 / 2 - 0.12 * s), y2 + h2 / 2, 0.2 * s + z * (d2 / 2 - 0.12 * s)), variation: 0.08 });
  }
  b.add(box(w2 + 0.1, 0.2 * s, d2 + 0.1), TIMBER, { matrix: trs(0, y2 + h2 + 0.1 * s, 0.2 * s), variation: 0.08 });
  pitchedRoof(b, s, w2, d2, y2 + h2 + 0.2 * s, 3.6 * s, 0.6 * s, TILE_DEEP, PLASTER, false);
  chimney(b, s, -w / 2 + 0.7 * s, -d * 0.2, y0, h1 + h2 + 4.4 * s);
  chimney(b, s, w / 2 - 0.7 * s, -d * 0.2, y0, h1 + h2 + 4.0 * s);
  // Hanging sign on a bracket by the door.
  b.add(box(0.12 * s, 0.12 * s, 1.2 * s), TIMBER, { matrix: trs(1.4 * s, y0 + 2.5 * s, d / 2 + 0.6 * s), variation: 0.06, solid: false });
  b.add(box(0.9 * s, 0.6 * s, 0.08 * s), PAL.gold, { matrix: trs(1.4 * s, y0 + 2.05 * s, d / 2 + 1.05 * s, Math.PI / 2), variation: 0.1, solid: false });
  // Tables and benches inside, a long bar, a hearth.
  interior(b, s, w - t * 2, d - t * 2, y0 + 0.03 * s, rnd);
  b.add(box(3.2 * s, 1.0 * s, 0.6 * s), TIMBER, { matrix: trs(w * 0.18, y0 + 0.5 * s, -d * 0.3), variation: 0.06 });
  for (const x of [-2.4, 2.2]) {
    b.add(box(1.6 * s, 0.1 * s, 0.9 * s), PAL.barkLight, { matrix: trs(x * s, y2 + 0.78 * s, 0.6 * s), variation: 0.06 });
    b.add(box(0.9 * s, 0.4 * s, 1.8 * s), TIMBER, { matrix: trs(x * s, y2 + 0.2 * s, -1.6 * s), variation: 0.06 });
  }
  return b.build();
}

/** A square stone watchtower in courses (tall: made for cutting in half). */
function buildTower(s: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const rnd = mulberry32(seed);
  const w = 4.4 * s;
  const t = 0.6 * s;
  const course = 2.6 * s;
  const levels = 5;
  b.add(box(w + 0.8 * s, 0.5 * s, w + 0.8 * s), PAL.stone, { matrix: trs(0, 0.25 * s, 0), variation: 0.08, painter: stonePaint });
  for (let i = 0; i < levels; i++) {
    const y0 = 0.5 * s + i * course;
    const colour = i % 2 ? PAL.stoneWarm : 0xc8b494;
    const slit: [number, number, number, number] = [(rnd() - 0.5) * 0.6 * s, 0.32 * s, 0.9 * s, 1.9 * s];
    const door: [number, number, number, number] = [0, 1.1 * s, 0, 2.1 * s];
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const m = new THREE.Matrix4().makeRotationY(a).multiply(trs(0, 0, w / 2 - t / 2));
      const len = k % 2 ? w - t * 2 : w;
      wall(b, m, len, y0, course, t, colour, i === 0 && k === 0 ? [door] : i > 0 && (k + i) % 2 === 0 ? [slit] : [], stonePaint, false);
    }
    // A timber floor every course.
    b.add(box(w - t * 2, 0.16 * s, w - t * 2), TIMBER, { matrix: trs(0, y0 + course - 0.08 * s, 0), variation: 0.07 });
  }
  const top = 0.5 * s + levels * course;
  // Corbelled parapet and merlons.
  b.add(box(w + 0.7 * s, 0.4 * s, w + 0.7 * s), PAL.stoneLight, { matrix: trs(0, top + 0.2 * s, 0), variation: 0.06, painter: stonePaint });
  for (let k = 0; k < 4; k++) {
    for (let j = -1; j <= 1; j++) {
      const a = (k * Math.PI) / 2;
      const m = new THREE.Matrix4().makeRotationY(a).multiply(trs(j * 1.6 * s, top + 0.4 * s + 0.45 * s, (w + 0.5 * s) / 2));
      b.add(box(0.75 * s, 0.9 * s, 0.4 * s), PAL.stoneWarm, { matrix: m, variation: 0.08, painter: stonePaint });
    }
  }
  // A small pyramid roof on four posts, with a pennant.
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.add(box(0.18 * s, 2.0 * s, 0.18 * s), TIMBER, { matrix: trs(x * 1.4 * s, top + 1.4 * s, z * 1.4 * s), variation: 0.08 });
  }
  b.add(new THREE.ConeGeometry(2.6 * s, 2.0 * s, 4, 1), TILE, { matrix: trs(0, top + 3.4 * s, 0, Math.PI / 4), variation: 0.08 });
  b.add(box(0.08 * s, 1.6 * s, 0.08 * s), TIMBER, { matrix: trs(0, top + 5.0 * s, 0), variation: 0.05, solid: false });
  b.add(prism(0.5 * s, 1.1 * s, 0.04 * s), CLOTH_RED, { matrix: trs(0.55 * s, top + 5.5 * s, 0, 0, 0, -Math.PI / 2), variation: 0.06, solid: false });
  return b.build();
}

/** A round stone windmill: three drums, a cap and the sails (a rotor). */
function buildWindmill(s: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  b.add(box(6.4 * s, 0.4 * s, 6.4 * s), PAL.stone, { matrix: trs(0, 0.2 * s, 0), variation: 0.08, painter: stonePaint });
  const radii = [2.6, 2.3, 2.0, 1.75];
  let y = 0.4 * s;
  for (let i = 0; i < 3; i++) {
    const h = 2.6 * s;
    // Whole drums: lose the bottom course and everything above it comes down.
    b.add(new THREE.CylinderGeometry(radii[i + 1] * s, radii[i] * s, h, 12, 1), i % 2 ? PLASTER : PLASTER_WARM, { matrix: trs(0, y + h / 2, 0), variation: 0.06, painter: sootPaint });
    b.add(cyl(radii[i + 1] * s * 0.95, radii[i + 1] * s * 0.95, 0.18 * s, 12), TIMBER, { matrix: trs(0, y + h - 0.09 * s, 0), variation: 0.06 });
    y += h;
  }
  // Door and two windows.
  b.add(box(1.1 * s, 2.0 * s, 0.3 * s), TIMBER, { matrix: trs(0, 1.4 * s, 2.45 * s), variation: 0.06, solid: false });
  b.add(box(0.6 * s, 0.8 * s, 0.25 * s), GLASS, { matrix: trs(0, 4.4 * s, 2.18 * s), variation: 0.03, solid: false });
  b.add(box(0.25 * s, 0.8 * s, 0.6 * s), GLASS, { matrix: trs(2.0 * s, 6.6 * s, 0), variation: 0.03, solid: false });
  // Boat-shaped cap and the axle housing.
  b.add(new THREE.ConeGeometry(2.25 * s, 2.4 * s, 10, 1), THATCH, { matrix: trs(0, y + 1.2 * s, 0), variation: 0.1, painter: thatchPaint });
  b.add(box(0.7 * s, 0.7 * s, 1.6 * s), TIMBER, { matrix: trs(0, y + 0.3 * s, 1.9 * s), variation: 0.06 });
  void seed;
  return b.build();
}

function buildSails(s: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ crease: CREASE.built });
  b.add(box(0.5 * s, 0.5 * s, 0.6 * s), TIMBER, { variation: 0.06 });
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU;
    const m = new THREE.Matrix4().makeRotationZ(a);
    b.add(box(0.18 * s, 6.4 * s, 0.14 * s), TIMBER, { matrix: m.clone().multiply(trs(0, 3.4 * s, 0)), variation: 0.06 });
    b.add(box(1.25 * s, 4.8 * s, 0.05 * s), CLOTH_CREAM, { matrix: m.clone().multiply(trs(0.72 * s, 4.0 * s, 0.05 * s)), variation: 0.05 });
  }
  return b.build();
}

/** A stone chapel: a nave with a tile roof and a bell tower whose bell can fall. */
function buildChapel(s: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const rnd = mulberry32(seed);
  const w = 6 * s;
  const d = 10 * s;
  const h = 4.2 * s;
  const t = 0.5 * s;
  b.add(box(w + 0.6 * s, 0.4 * s, d + 0.6 * s), PAL.stone, { matrix: trs(0, 0.2 * s, -1.0 * s), variation: 0.08, painter: stonePaint });
  const y0 = 0.4 * s;
  const tall = (c: number): [number, number, number, number] => [c, 0.8 * s, 1.4 * s, 3.4 * s];
  wall(b, trs(0, 0, -1.0 * s + d / 2 - t / 2), w, y0, h, t, PAL.stoneLight, [[0, 1.5 * s, 0, 2.8 * s]], stonePaint);
  wall(b, trs(0, 0, -1.0 * s - d / 2 + t / 2), w, y0, h, t, PAL.stoneLight, [tall(0)], stonePaint);
  for (const side of [-1, 1]) {
    wall(b, trs(side * (w / 2 - t / 2), 0, -1.0 * s, Math.PI / 2), d - t * 2, y0, h, t, PAL.stoneLight, [tall(-2.6 * s), tall(0), tall(2.6 * s)], stonePaint);
  }
  pitchedRoof(b, s, w, d, y0 + h, 2.8 * s, 0.4 * s, TILE_DEEP, PAL.stoneLight, false);
  // Pews and an altar.
  for (let i = 0; i < 4; i++) b.add(box(3.4 * s, 0.5 * s, 0.4 * s), TIMBER, { matrix: trs(0, y0 + 0.25 * s, (1.8 - i * 1.4) * s), variation: 0.06 });
  b.add(box(1.6 * s, 1.0 * s, 0.8 * s), PAL.stoneWarm, { matrix: trs(0, y0 + 0.5 * s, -4.9 * s), variation: 0.05 });
  b.add(box(0.5 * s, 0.7 * s, 0.1 * s), PAL.gold, { matrix: trs(0, y0 + 1.45 * s, -4.9 * s), variation: 0.05, solid: false });
  // Bell tower over the door: four stone courses, an open belfry, the bell, a spire.
  const tx = 0;
  const tz = -1.0 * s + d / 2 + 1.4 * s;
  const tw = 2.8 * s;
  let y = y0;
  for (let i = 0; i < 4; i++) {
    const c = 2.2 * s;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const m = trs(tx, 0, tz).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(trs(0, 0, tw / 2 - 0.25 * s));
      const open: Array<[number, number, number, number]> = i === 0 && k === 0 ? [[0, 1.2 * s, 0, 2.0 * s]] : i === 3 ? [[0, 1.3 * s, 0.4 * s, 1.9 * s]] : [];
      wall(b, m, k % 2 ? tw - 0.5 * s : tw, y, c, 0.5 * s, i % 2 ? PAL.stoneWarm : PAL.stoneLight, open, stonePaint, false);
    }
    b.add(box(tw - 0.5 * s, 0.14 * s, tw - 0.5 * s), TIMBER, { matrix: trs(tx, y + c - 0.07 * s, tz), variation: 0.06 });
    y += c;
  }
  // The bell hangs from a beam inside the belfry.
  b.add(box(tw - 0.5 * s, 0.2 * s, 0.2 * s), TIMBER, { matrix: trs(tx, y - 0.45 * s, tz), variation: 0.06 });
  b.add(new THREE.CylinderGeometry(0.28 * s, 0.62 * s, 0.9 * s, 10, 1), PAL.goldDeep, { matrix: trs(tx, y - 1.05 * s, tz), variation: 0.06 });
  b.add(new THREE.ConeGeometry(2.2 * s, 3.6 * s, 4, 1), TILE_DEEP, { matrix: trs(tx, y + 1.8 * s, tz, Math.PI / 4), variation: 0.08 });
  void rnd;
  return b.build();
}

/** A stone arch bridge along z: piers, voussoirs, deck and parapets. */
function buildBridge(s: number, _variant: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const span = 7 * s;
  const width = 3.4 * s;
  const rise = 2.4 * s;
  const R = (span / 2 / Math.sin(1.1)) * 1;
  const cy = rise - R;
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI / 2 - 1.1 + (i / n) * 2.2;
    const a1 = Math.PI / 2 - 1.1 + ((i + 1) / n) * 2.2;
    b.add(archBlockGeometry(R, R + 0.75 * s, a0, a1, width, seed + i), i % 2 ? PAL.stoneWarm : PAL.stone, {
      matrix: trs(0, cy, 0, Math.PI / 2),
      variation: 0.08,
      painter: stonePaint,
    });
  }
  // Abutments and ramps.
  for (const end of [-1, 1]) {
    b.add(box(width, rise + 0.9 * s, 3.2 * s), PAL.stone, { matrix: trs(0, (rise + 0.9 * s) / 2 - 0.6 * s, end * (span / 2 + 1.2 * s)), variation: 0.08, painter: stonePaint });
    b.add(box(width, 0.4 * s, 3.6 * s), PAL.stoneWarm, { matrix: trs(0, rise * 0.45, end * (span / 2 + 3.6 * s), 0, end * 0.32), variation: 0.07, painter: stonePaint });
  }
  // Deck in three slabs, parapets in six.
  for (let k = -1; k <= 1; k++) {
    b.add(box(width, 0.3 * s, span / 3 + 0.2 * s), PAL.stoneLight, { matrix: trs(0, rise + 0.75 * s, (k * span) / 3), variation: 0.05, painter: stonePaint });
    for (const side of [-1, 1]) {
      b.add(box(0.36 * s, 0.75 * s, span / 3 + 0.1 * s), PAL.stoneWarm, { matrix: trs(side * (width / 2 - 0.18 * s), rise + 1.27 * s, (k * span) / 3), variation: 0.07, painter: stonePaint });
    }
  }
  return b.build();
}

/** The village well: a stone ring, two posts, a roof and a bucket. */
function buildWell(s: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  b.add(drumGeometry(1.1 * s, 0.9 * s, 41, 12), PAL.stoneWarm, { variation: 0.08, painter: stonePaint });
  b.add(cyl(0.85 * s, 0.85 * s, 0.05 * s, 12), PAL.waterMid, { matrix: trs(0, 0.6 * s, 0), variation: 0.04, solid: false });
  for (const x of [-1, 1]) b.add(box(0.18 * s, 2.3 * s, 0.18 * s), TIMBER, { matrix: trs(x * 0.95 * s, 1.15 * s, 0), variation: 0.06 });
  b.add(box(2.2 * s, 0.14 * s, 0.14 * s), TIMBER, { matrix: trs(0, 1.85 * s, 0), variation: 0.06 });
  pitchedRoofSmall(b, s, 2.4, 1.6, 2.3, 0.8, TILE);
  b.add(cyl(0.18 * s, 0.15 * s, 0.3 * s, 8), PAL.bark, { matrix: trs(0.2 * s, 1.35 * s, 0), variation: 0.06, solid: false });
  return b.build();
}

function pitchedRoofSmall(b: MeshBuilder, s: number, w: number, d: number, y: number, rise: number, color: number): void {
  const half = (w / 2) * s;
  const angle = Math.atan2(rise * s, half);
  for (const side of [-1, 1]) {
    b.add(box(Math.hypot(half, rise * s), 0.12 * s, d * s), color, { matrix: trs((side * half) / 2, y * s + (rise * s) / 2, 0, 0, 0, -side * angle), variation: 0.07 });
  }
}

/* ---------------------------------------------------------- street props */

function buildBarrel(s: number, _v: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  b.add(new THREE.CylinderGeometry(0.4 * s, 0.4 * s, 1.0 * s, 10, 2), PAL.barkLight, { matrix: trs(0, 0.5 * s, 0, seed), variation: 0.1 });
  for (const y of [0.18, 0.82]) b.add(cyl(0.43 * s, 0.43 * s, 0.07 * s, 10), 0x4b4540, { matrix: trs(0, y * s, 0), variation: 0.05, solid: false });
  return b.build();
}

function buildCrate(s: number, _v: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const rnd = mulberry32(seed);
  const stacked = rnd() > 0.5;
  const model = propModel('crate');
  if (model) {
    addPropModel(b, model, trs(0, 0, 0, 0, 0, 0, s, s, s));
    if (stacked) addPropModel(b, model, trs(0.06 * s, 0.92 * s, -0.04 * s, 0.5, 0, 0, 0.74 * s, 0.74 * s, 0.74 * s));
    return b.build();
  }
  b.add(box(0.9 * s, 0.9 * s, 0.9 * s), PAL.barkLight, { matrix: trs(0, 0.45 * s, 0), variation: 0.1 });
  b.add(box(0.95 * s, 0.12 * s, 0.95 * s), PAL.bark, { matrix: trs(0, 0.86 * s, 0), variation: 0.06, solid: false });
  if (stacked) b.add(box(0.7 * s, 0.7 * s, 0.7 * s), 0xc19a68, { matrix: trs(0.08 * s, 1.25 * s, -0.05 * s, 0.5), variation: 0.1 });
  return b.build();
}

function buildCart(s: number, _v: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  b.add(box(1.5 * s, 0.14 * s, 2.4 * s), PAL.barkLight, { matrix: trs(0, 0.9 * s, 0), variation: 0.08 });
  for (const side of [-1, 1]) {
    b.add(box(0.1 * s, 0.5 * s, 2.4 * s), PAL.bark, { matrix: trs(side * 0.72 * s, 1.2 * s, 0), variation: 0.08 });
    // Wheels: each its own part, so they break off.
    b.add(new THREE.CylinderGeometry(0.62 * s, 0.62 * s, 0.14 * s, 10, 1), TIMBER, { matrix: trs(side * 0.88 * s, 0.62 * s, 0.1 * s, 0, 0, Math.PI / 2), variation: 0.08 });
    b.add(box(0.08 * s, 0.08 * s, 2.0 * s), TIMBER, { matrix: trs(side * 0.4 * s, 0.8 * s, 1.9 * s, 0, 0.18), variation: 0.06, solid: false });
  }
  b.add(box(1.2 * s, 0.4 * s, 1.0 * s), THATCH, { matrix: trs(0, 1.2 * s, -0.3 * s), variation: 0.12, painter: thatchPaint });
  void seed;
  return b.build();
}

function buildStall(s: number, variant: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.3, crease: CREASE.built });
  const cloth = [CLOTH_RED, CLOTH_TEAL, PAL.gold][variant % 3];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.add(box(0.12 * s, z < 0 ? 2.5 * s : 2.2 * s, 0.12 * s), TIMBER, { matrix: trs(x * 1.2 * s, (z < 0 ? 1.25 : 1.1) * s, z * 0.7 * s), variation: 0.06 });
  }
  b.add(box(2.5 * s, 0.9 * s, 0.7 * s), PAL.barkLight, { matrix: trs(0, 0.45 * s, 0.55 * s), variation: 0.08 });
  b.add(box(2.8 * s, 0.06 * s, 1.9 * s), cloth, { matrix: trs(0, 2.35 * s, 0, 0, -0.16), variation: 0.06 });
  // Wares: fruit and loaves on the counter.
  for (let i = 0; i < 5; i++) {
    b.add(new THREE.IcosahedronGeometry(0.13 * s, 0), i % 2 ? PAL.ember : PAL.leafGold, { matrix: trs((-0.9 + i * 0.45) * s, 0.98 * s, 0.6 * s), variation: 0.1, solid: false });
  }
  return b.build();
}

function buildLantern(s: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.2, crease: CREASE.built });
  b.add(box(0.14 * s, 2.6 * s, 0.14 * s), TIMBER, { matrix: trs(0, 1.3 * s, 0), variation: 0.06 });
  b.add(box(0.5 * s, 0.08 * s, 0.08 * s), TIMBER, { matrix: trs(0.22 * s, 2.5 * s, 0), variation: 0.05, solid: false });
  b.add(box(0.28 * s, 0.36 * s, 0.28 * s), GLASS, { matrix: trs(0.4 * s, 2.24 * s, 0), variation: 0.02, solid: false });
  b.add(new THREE.ConeGeometry(0.24 * s, 0.18 * s, 4, 1), 0x3d342c, { matrix: trs(0.4 * s, 2.51 * s, 0, Math.PI / 4), variation: 0.04, solid: false });
  return b.build();
}

function buildFence(s: number, _v: number, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder({ solids: 0.2, crease: CREASE.built });
  const rnd = mulberry32(seed);
  const len = 4 * s;
  for (let i = 0; i <= 2; i++) {
    b.add(box(0.14 * s, 1.1 * s, 0.14 * s), TIMBER, { matrix: trs(-len / 2 + (i * len) / 2, 0.55 * s, 0, rnd() * 0.3), variation: 0.08 });
  }
  for (const y of [0.45, 0.85]) b.add(box(len, 0.1 * s, 0.07 * s), PAL.bark, { matrix: trs(0, y * s, 0, 0, 0, (rnd() - 0.5) * 0.04), variation: 0.08 });
  return b.build();
}

/* ---------------------------------------------------------------- table */

const WOOD_PALETTE = [PAL.bark, PAL.barkDeep, PAL.barkLight, 0xc19a68, 0x7c6240];
const HOUSE_PALETTE = [PLASTER, TIMBER, PAL.stone, THATCH, TILE, PAL.barkLight];
const STONE_PALETTE = [PAL.stone, PAL.stoneLight, PAL.stoneWarm, PAL.stoneShadow, TILE];

export const PREFABS: Record<VillageKind, Prefab> = {
  cottage: {
    building: true,
    build: buildCottage,
    radius: (v) => (v === 2 ? 4.6 : 3.6),
    height: (v) => (COTTAGES[v % 3].wallH + 2.6),
    hp: 110,
    debris: 104,
    dust: 0xaa8b63,
    accent: 0xf0c98d,
    interior: 'wood',
    palette: HOUSE_PALETTE,
    sound: 'thatch',
  },
  inn: {
    building: true,
    build: buildInn,
    radius: () => 5.8,
    height: () => 9.2,
    hp: 180,
    debris: 130,
    dust: 0xaa8b63,
    accent: 0xf0c98d,
    interior: 'wood',
    palette: HOUSE_PALETTE,
    sound: 'wood',
  },
  tower: {
    building: true,
    build: buildTower,
    radius: () => 3.2,
    height: () => 19,
    hp: 220,
    debris: 120,
    dust: 0xb7ab93,
    accent: 0xe0d0ad,
    interior: 'stone',
    palette: STONE_PALETTE,
    sound: 'stone',
  },
  windmill: {
    building: true,
    build: buildWindmill,
    radius: () => 3.6,
    height: () => 10.8,
    hp: 160,
    debris: 110,
    dust: 0xb7ab93,
    accent: 0xf0c98d,
    interior: 'stone',
    palette: STONE_PALETTE,
    sound: 'stone',
    rotor: { build: buildSails, at: [0, 8.5, 2.85] },
  },
  chapel: {
    building: true,
    build: buildChapel,
    radius: () => 6.2,
    height: () => 14,
    hp: 200,
    debris: 120,
    dust: 0xb7ab93,
    accent: 0xffdd8e,
    interior: 'stone',
    palette: STONE_PALETTE,
    sound: 'stone',
  },
  bridge: {
    building: true,
    build: buildBridge,
    radius: () => 6.5,
    height: () => 4.2,
    hp: 200,
    debris: 90,
    dust: 0xb7ab93,
    accent: 0xe0d0ad,
    interior: 'stone',
    palette: STONE_PALETTE,
    sound: 'stone',
  },
  well: {
    building: true,
    build: (s) => buildWell(s),
    radius: () => 1.5,
    height: () => 3.2,
    hp: 70,
    debris: 50,
    dust: 0xb7ab93,
    accent: 0xe0d0ad,
    interior: 'stone',
    palette: STONE_PALETTE,
    sound: 'stone',
  },
  barrel: { building: false, build: buildBarrel, radius: () => 0.5, height: () => 1.0, hp: 14, debris: 22, dust: 0x9a7a52, accent: 0xd9b07a, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
  crate: { building: false, build: buildCrate, radius: () => 0.65, height: () => 1.4, hp: 14, debris: 24, dust: 0x9a7a52, accent: 0xd9b07a, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
  cart: { building: true, build: buildCart, radius: () => 1.5, height: () => 1.6, hp: 30, debris: 30, dust: 0x9a7a52, accent: 0xd9b07a, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
  stall: { building: true, build: (s, v) => buildStall(s, v), radius: () => 1.6, height: () => 2.5, hp: 30, debris: 30, dust: 0x9a7a52, accent: 0xd9b07a, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
  lantern: { building: false, build: (s) => buildLantern(s), radius: () => 0.4, height: () => 2.6, hp: 10, debris: 14, dust: 0x9a7a52, accent: GLASS, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
  fence: { building: true, build: buildFence, radius: () => 2.1, height: () => 1.1, hp: 16, debris: 16, dust: 0x9a7a52, accent: 0xd9b07a, interior: 'wood', palette: WOOD_PALETTE, sound: 'wood' },
};

export function isVillageKind(kind: string): kind is VillageKind {
  return kind in PREFABS;
}
