import * as THREE from 'three';
import { coastZ, inland } from '../atlas';
import { patchUniforms, waterMaterial } from './WaterPass';

/** The coast is followed this far each way; beyond it the sea is open. */
const REACH = 1760;
const OPEN = 5200;
/** Rows of the sheet, metres out from the waterline; the first lies under the sand. */
const ROWS = [-60, ...Array.from({ length: 82 }, (_, i) => -44 + i * 1.3), 70, 80, 95, 115, 160, 260, 420];

/**
 * The sea (#136): one flat sheet from under the sand to beyond the horizon,
 * at height 0. Where it is shallow and where it breaks is read from the land
 * under it in the frame, so it needs no map of its own: islands and river
 * mouths get their surf for free.
 */
export function buildSea(): THREE.Mesh {
  const xs = [-OPEN, -3000, -2200];
  // Finer where the beach is.
  for (let x = -REACH; x <= REACH; x += Math.abs(x) < 640 || (x < 0 && x > -740) ? 2 : 5) xs.push(x);
  xs.push(2200, 3000, OPEN);
  const pos: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  const wide = ROWS.length + 1;
  xs.forEach((x, i) => {
    const edge = coastZ(x);
    for (let j = 0; j < wide; j++) {
      const out = ROWS[j];
      const z = j < ROWS.length ? edge + out : OPEN;
      pos.push(x, 0, z);
      // Drift toward the shore; z: metres out from the true waterline, bays and islands and all; ripple size.
      flow.push(0.35, -0.94, j < ROWS.length ? Math.min(400, -inland(x, z)) : 400, 2.6);
      if (i === 0 || j === 0) continue;
      const [a, b, c, d] = [(i - 1) * wide + j - 1, i * wide + j - 1, (i - 1) * wide + j, i * wide + j];
      index.push(a, c, b, b, c, d);
    }
  });
  // The way to the shore, from how the distance changes between neighbours.
  const shore = new Float32Array((flow.length / 4) * 2);
  const out = (i: number, j: number): number => flow[(i * wide + j) * 4 + 2];
  for (let i = 0; i < xs.length; i++) {
    for (let j = 0; j < wide; j++) {
      const [i0, i1, j0, j1] = [Math.max(0, i - 1), Math.min(xs.length - 1, i + 1), Math.max(0, j - 1), Math.min(wide - 1, j + 1)];
      const zs = (n: number): number => pos[(i * wide + n) * 3 + 2];
      const gz = (out(i, j1) - out(i, j0)) / (zs(j1) - zs(j0));
      // Neighbouring columns start at other heights of the map: take that out again.
      const gx = (out(i1, j) - out(i0, j) - gz * (pos[(i1 * wide + j) * 3 + 2] - pos[(i0 * wide + j) * 3 + 2])) / (xs[i1] - xs[i0]);
      const l = Math.hypot(gx, gz) || 1;
      shore[(i * wide + j) * 2] = -gx / l;
      shore[(i * wide + j) * 2 + 1] = gx === 0 && gz === 0 ? -1 : -gz / l;
    }
  }
  // #239: the arm of the sea at Highbell, from its head down to the sheet's first row.
  const way = Array.from(shore);
  const e = 1.5;
  const rows = 170;
  const arm = xs.filter((x) => x > -700 && x < -510);
  const first = pos.length / 3;
  arm.forEach((x, i) => {
    const end = coastZ(x) + ROWS[0];
    for (let j = 0; j <= rows; j++) {
      const z = 440 + ((end - 440) * j) / rows;
      pos.push(x, 0, z);
      flow.push(0.35, -0.94, Math.min(400, -inland(x, z)), 2.6);
      const gx = inland(x + e, z) - inland(x - e, z);
      const gz = inland(x, z + e) - inland(x, z - e);
      const l = Math.hypot(gx, gz) || 1;
      way.push(gx / l, gz / l);
      if (i === 0 || j === 0) continue;
      const n = rows + 1;
      const [a, b, c, d] = [first + (i - 1) * n + j - 1, first + i * n + j - 1, first + (i - 1) * n + j, first + i * n + j];
      index.push(a, c, b, b, c, d);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(way, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, waterMaterial('sea'));
  mesh.name = 'the-sea';
  // Under rivers and ponds where they meet.
  mesh.renderOrder = -1;
  return mesh;
}

/** Half the width of the finer sheet, m, and quads along a side. */
const HALF = 36;
const QUADS = 176;
/** Its map of the coast: cells along a side, metres each. */
const CELLS = 28;
const CELL = 4;
/** The sheet moves in steps of this, so its points stand still under the waves. */
const SNAP = 0.5;

/** Columns along the crest and rows over its profile; the vertex shader puts them in place (`curlAt`). */
function curlStrip(): THREE.BufferGeometry {
  const columns = 170;
  // Close together at the tip of the lip and in the hollow.
  const rows = [0, 0.05, 0.1, 0.15, 0.2, 0.23];
  for (let i = 0; i <= 24; i++) rows.push(0.25 + i * 0.01);
  rows.push(0.495, 0.5, 0.505);
  for (let i = 1; i <= 22; i++) rows.push(0.5 + i * 0.01);
  for (let i = 1; i <= 16; i++) rows.push(0.72 + i * 0.01);
  rows.push(0.9, 0.93, 0.96, 1);
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= columns; i++) {
    rows.forEach((v, j) => {
      pos.push((i / columns) * 68 - 34, 0, v);
      if (i === 0 || j === 0) return;
      const [a, b, c, d] = [(i - 1) * rows.length + j - 1, i * rows.length + j - 1, (i - 1) * rows.length + j, i * rows.length + j];
      index.push(a, c, b, b, c, d);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 4), 4));
  g.setIndex(index);
  return g;
}

/**
 * The sea round the hero (#153), fine enough for a lip that curls and for the
 * waves a body makes: it lies in place of the big sheet there. How far out each
 * place is comes from a small map, drawn anew every few metres.
 */
export class SeaPatch {
  readonly mesh: THREE.Mesh;
  /** The crest that breaks here, a strip folded over itself. */
  private readonly curl: THREE.Mesh;
  private readonly data = new Uint16Array(CELLS * CELLS * 4);
  private readonly map = new THREE.DataTexture(this.data, CELLS, CELLS, THREE.RGBAFormat, THREE.HalfFloatType);
  private readonly far = new Float32Array((CELLS + 2) * (CELLS + 2));
  private mapX = Infinity;
  private mapZ = Infinity;

  constructor() {
    const pos: number[] = [];
    const flow: number[] = [];
    const index: number[] = [];
    // Close together in the middle.
    const at = (i: number): number => {
      const u = (i / QUADS) * 2 - 1;
      return u * (0.42 + 0.58 * u * u);
    };
    for (let i = 0; i <= QUADS; i++) {
      for (let j = 0; j <= QUADS; j++) {
        pos.push(at(i), 0, at(j));
        flow.push(0.35, -0.94, 0, 2.6);
        if (i === 0 || j === 0) continue;
        const [a, b, c, d] = [(i - 1) * (QUADS + 1) + j - 1, i * (QUADS + 1) + j - 1, (i - 1) * (QUADS + 1) + j, i * (QUADS + 1) + j];
        index.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), HALF * 1.5);
    this.mesh = new THREE.Mesh(g, waterMaterial('patch'));
    this.mesh.name = 'the-sea';
    this.mesh.renderOrder = -1;
    this.mesh.visible = false;
    this.curl = new THREE.Mesh(curlStrip(), waterMaterial('curl'));
    this.curl.name = 'the-sea';
    this.curl.renderOrder = -1;
    this.curl.frustumCulled = false;
    this.mesh.add(this.curl);
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
    patchUniforms.uCoast.value = this.map;
  }

  /** Lie round the hero; nowhere, when they are far from the sea. */
  update(x: number, z: number, on: boolean): void {
    const near = on && z > 400 && inland(x, z) < HALF + 24;
    this.mesh.visible = near;
    const at = patchUniforms.uPatch.value;
    if (!near) {
      at.z = 0;
      return;
    }
    const mx = Math.round(x / SNAP) * SNAP;
    const mz = Math.round(z / SNAP) * SNAP;
    if (Math.abs(mx - this.mapX) > 7 || Math.abs(mz - this.mapZ) > 7) this.draw(Math.round(mx / CELL) * CELL, Math.round(mz / CELL) * CELL);
    at.set(mx, mz, HALF, (CELLS * CELL) / 2);
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uCoastAt.value.set(this.mapX, this.mapZ);
    this.mesh.position.set(mx, 0, mz);
  }

  private draw(x: number, z: number): void {
    this.mapX = x;
    this.mapZ = z;
    const wide = CELLS + 2;
    for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) this.far[j * wide + i] = Math.min(400, -inland(x + (i - wide / 2 + 0.5) * CELL, z + (j - wide / 2 + 0.5) * CELL));
    for (let j = 0; j < CELLS; j++) {
      for (let i = 0; i < CELLS; i++) {
        const k = (j + 1) * wide + i + 1;
        const gx = this.far[k + 1] - this.far[k - 1];
        const gz = this.far[k + wide] - this.far[k - wide];
        const l = Math.hypot(gx, gz) || 1;
        const o = (j * CELLS + i) * 4;
        this.data[o] = THREE.DataUtils.toHalfFloat(this.far[k]);
        this.data[o + 1] = THREE.DataUtils.toHalfFloat(-gx / l);
        this.data[o + 2] = THREE.DataUtils.toHalfFloat(-gz / l);
      }
    }
    this.map.needsUpdate = true;
  }
}
