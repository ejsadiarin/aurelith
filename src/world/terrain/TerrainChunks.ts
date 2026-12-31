import * as THREE from 'three';
import { FINE, type HeightStore } from './HeightStore';

/**
 * Chunked LOD terrain mesh (#18). A quadtree of square nodes, each a 64 × 64
 * cell grid: LOD 0 nodes are 32 m at 0.5 m spacing, LOD 4 roots are 512 m at
 * 8 m (small worlds stop at LOD 3). Nodes near the camera split; every node carries a skirt that hides the
 * cracks between neighbouring levels. All nodes share one index buffer and a
 * pool of geometries (LRU), so moving around never allocates. Edits rewrite
 * only the touched rows of the nodes currently drawn (`addUpdateRange`); other
 * cached nodes are marked dirty and rebuilt when they are next shown.
 */

const CELLS = 64;
const VERTS = CELLS + 1;
const GRID_VERTS = VERTS * VERTS;
const SKIRT_VERTS = VERTS * 4;
const TOTAL_VERTS = GRID_VERTS + SKIRT_VERTS;
const SCRATCH = VERTS + 2;
export const LOD_LEVELS = 5;
/** A node at `level` splits when the camera is closer than this (m). */
const SPLIT = [0, 42, 110, 236, 480];
/** Skirt drop per level (m): covers the worst LOD seam error. */
const SKIRT = [0.6, 1.4, 3.2, 7, 14];
const POOL = 280;
/** Half of the world before the kingdom was added to its west, metres. */
const OLD_EDGE = 1536;

interface ChunkNode {
  key: number;
  level: number;
  ix: number;
  iz: number;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  ready: boolean;
  dirty: boolean;
  /** Last frame it was wanted, and drawn. */
  frame: number;
  shown: number;
  minY: number;
  maxY: number;
}

export interface ChunkStats {
  drawn: number;
  /** Selected nodes inside the camera frustum: the terrain's draw calls. */
  inView: number;
  drawnPerLevel: number[];
  cached: number;
  builds: number;
  buildsThisFrame: number;
  buildMs: number;
  /** Bytes queued for upload by the last edit (positions + normals). */
  lastEditBytes: number;
  lastEditNodes: number;
  totalEditBytes: number;
}

const _scratch = new Float32Array(SCRATCH * SCRATCH);

function nodeKey(level: number, ix: number, iz: number): number {
  return (level * 4096 + iz) * 4096 + ix;
}

export class TerrainChunks {
  readonly group = new THREE.Group();
  readonly stats: ChunkStats = {
    drawn: 0,
    inView: 0,
    drawnPerLevel: new Array<number>(LOD_LEVELS).fill(0),
    cached: 0,
    builds: 0,
    buildsThisFrame: 0,
    buildMs: 0,
    lastEditBytes: 0,
    lastEditNodes: 0,
    totalEditBytes: 0,
  };
  private readonly nodes = new Map<number, ChunkNode>();
  private readonly pool: ChunkNode[] = [];
  private readonly drawn: ChunkNode[] = [];
  private readonly nextDrawn: ChunkNode[] = [];
  private readonly queue: number[] = [];
  private readonly index: THREE.BufferAttribute;
  private readonly roots: number;
  private readonly rootLevel: number;
  private frame = 0;
  private budgetLeft = 0;
  private camX = 0;
  private camZ = 0;
  private camH = 0;

  /** #280: how much lower than it is the land is drawn at (x, z), where a floor lies on it. */
  sunk: ((x: number, z: number, level: number) => number) | null = null;

  constructor(
    private readonly store: HeightStore,
    private readonly material: THREE.Material,
  ) {
    this.group.name = 'terrain-chunks';
    this.rootLevel = store.size > 1024 ? LOD_LEVELS - 1 : LOD_LEVELS - 2;
    this.roots = Math.max(1, Math.round(store.size / this.nodeMeters(this.rootLevel)));
    this.index = new THREE.BufferAttribute(buildIndex(), 1);
  }

  /** Node side in metres at a level. */
  nodeMeters(level: number): number {
    return CELLS * FINE * (1 << level);
  }

  /**
   * Choose the nodes for this camera. Missing nodes cost at most
   * `budgetMs` per frame (the parent keeps showing until its children are
   * ready); `force` builds everything now (boot, teleports, captures).
   */
  /** `west`: is the kingdom's land wanted (#274)? Beyond the old world's edge nothing else is worth a draw. */
  select(camera: THREE.Vector3, groundY: number, budgetMs = 4, force = false, frustum?: THREE.Frustum, west = true): void {
    this.frame++;
    this.camX = camera.x;
    this.camZ = camera.z;
    this.camH = Math.max(0, camera.y - groundY);
    this.budgetLeft = force ? Infinity : budgetMs;
    this.stats.buildsThisFrame = 0;
    this.queue.length = 0;
    this.nextDrawn.length = 0;
    for (let iz = 0; iz < this.roots; iz++) {
      for (let ix = 0; ix < this.roots; ix++) if (this.within(ix, iz) || (west && ix * this.nodeMeters(this.rootLevel) < this.store.half)) this.visit(this.rootLevel, ix, iz);
    }
    // Hide what dropped out of the selection.
    for (const node of this.drawn) {
      if (node.shown !== this.frame) node.mesh.visible = false;
    }
    this.drawn.length = 0;
    const perLevel = this.stats.drawnPerLevel;
    perLevel.fill(0);
    for (const node of this.nextDrawn) {
      this.drawn.push(node);
      perLevel[node.level]++;
    }
    this.stats.drawn = this.drawn.length;
    if (frustum) {
      let inView = 0;
      for (const node of this.drawn) if (frustum.intersectsBox(node.geometry.boundingBox!)) inView++;
      this.stats.inView = inView;
    }
    // Spend what is left of the budget on nodes we'd like next.
    for (const key of this.queue) {
      if (this.budgetLeft <= 0) break;
      const node = this.acquire(key);
      if (!node.ready || node.dirty) this.build(node, true);
    }
    this.stats.cached = this.nodes.size;
  }

  /** Does this root touch the ±`OLD_EDGE` everybody knows? */
  private within(ix: number, iz: number): boolean {
    const size = this.nodeMeters(this.rootLevel);
    const [x, z] = [ix * size - this.store.half, iz * size - this.store.half];
    return x < OLD_EDGE && x + size > -OLD_EDGE && z < OLD_EDGE && z + size > -OLD_EDGE;
  }

  private distanceTo(level: number, ix: number, iz: number): number {
    const size = this.nodeMeters(level);
    const x0 = -this.store.half + ix * size;
    const z0 = -this.store.half + iz * size;
    const dx = Math.max(x0 - this.camX, 0, this.camX - (x0 + size));
    const dz = Math.max(z0 - this.camZ, 0, this.camZ - (z0 + size));
    return Math.sqrt(dx * dx + dz * dz + this.camH * this.camH);
  }

  private visit(level: number, ix: number, iz: number): void {
    const key = nodeKey(level, ix, iz);
    if (level > 0 && this.distanceTo(level, ix, iz) < SPLIT[level]) {
      const cl = level - 1;
      let ready = true;
      for (let k = 0; k < 4; k++) {
        const ck = nodeKey(cl, ix * 2 + (k & 1), iz * 2 + (k >> 1));
        const child = this.nodes.get(ck);
        if (child) child.frame = this.frame;
        if (!child || !child.ready) {
          // Build within budget now; otherwise ask for it and keep the parent.
          if (this.budgetLeft > 0) this.build(this.acquire(ck), false);
          else {
            this.queue.push(ck);
            ready = false;
          }
        }
      }
      const self = this.nodes.get(key);
      if (ready || !self || !self.ready) {
        for (let k = 0; k < 4; k++) this.visit(cl, ix * 2 + (k & 1), iz * 2 + (k >> 1));
        return;
      }
      this.show(self);
      return;
    }
    const node = this.acquire(key);
    // Something must cover this area: build it even past the budget.
    if (!node.ready || node.dirty) this.build(node, false);
    this.show(node);
  }

  private show(node: ChunkNode): void {
    if (node.dirty) this.build(node, false);
    node.frame = node.shown = this.frame;
    node.mesh.visible = true;
    this.nextDrawn.push(node);
  }

  private acquire(key: number): ChunkNode {
    const found = this.nodes.get(key);
    if (found) {
      found.frame = this.frame;
      return found;
    }
    let node: ChunkNode | undefined;
    if (this.pool.length < POOL) {
      node = this.createNode();
      this.pool.push(node);
    } else {
      // Recycle the least recently shown node that isn't on screen.
      let oldest: ChunkNode | null = null;
      for (const candidate of this.pool) {
        if (candidate.frame === this.frame || candidate.mesh.visible) continue;
        if (!oldest || candidate.frame < oldest.frame) oldest = candidate;
      }
      node = oldest ?? this.createNode();
      if (!oldest) this.pool.push(node);
      this.nodes.delete(node.key);
    }
    node.key = key;
    node.level = Math.floor(key / (4096 * 4096));
    node.iz = Math.floor(key / 4096) % 4096;
    node.ix = key % 4096;
    // Wanted now: the next one in need of a place must not take this one's.
    node.frame = this.frame;
    node.ready = false;
    node.dirty = false;
    node.mesh.castShadow = node.level <= 1;
    this.nodes.set(key, node);
    return node;
  }

  private createNode(): ChunkNode {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(TOTAL_VERTS * 3), 3);
    const normal = new THREE.BufferAttribute(new Float32Array(TOTAL_VERTS * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    normal.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setIndex(this.index);
    geometry.boundingSphere = new THREE.Sphere();
    geometry.boundingBox = new THREE.Box3();
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'terrain-chunk';
    // #240: the dearest shader of all goes after what stands on it, and before the contact shadows (1).
    mesh.renderOrder = 0.5;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.group.add(mesh);
    return {
      key: -1,
      level: 0,
      ix: 0,
      iz: 0,
      mesh,
      geometry,
      position,
      normal,
      ready: false,
      dirty: false,
      frame: 0,
      shown: 0,
      minY: 0,
      maxY: 0,
    };
  }

  /** Fill the scratch heights for rows j0-1..j1+1 (node-local, all columns). */
  private sampleRows(node: ChunkNode, j0: number, j1: number): void {
    const store = this.store;
    const s = 1 << node.level;
    const gi0 = node.ix * CELLS * s;
    const gj0 = node.iz * CELLS * s;
    for (let j = j0 - 1; j <= j1 + 1; j++) {
      const row = (j + 1) * SCRATCH;
      const gj = gj0 + j * s;
      for (let i = -1; i <= VERTS; i++) _scratch[row + i + 1] = store.peek(gi0 + i * s, gj);
    }
  }

  /** Write positions + normals for rows j0..j1 from the scratch. */
  private writeRows(node: ChunkNode, j0: number, j1: number): void {
    const s = 1 << node.level;
    const spacing = FINE * s;
    const half = this.store.half;
    const x0 = -half + node.ix * CELLS * spacing;
    const z0 = -half + node.iz * CELLS * spacing;
    const pos = node.position.array as Float32Array;
    const nor = node.normal.array as Float32Array;
    const inv = 1 / (2 * spacing);
    const { sunk } = this;
    for (let j = j0; j <= j1; j++) {
      const row = (j + 1) * SCRATCH;
      const z = z0 + j * spacing;
      for (let i = 0; i < VERTS; i++) {
        const h = _scratch[row + i + 1];
        const o = (j * VERTS + i) * 3;
        const x = x0 + i * spacing;
        pos[o] = x;
        pos[o + 1] = sunk ? h - sunk(x, z, node.level) : h;
        pos[o + 2] = z;
        const nx = (_scratch[row + i] - _scratch[row + i + 2]) * inv;
        const nz = (_scratch[row - SCRATCH + i + 1] - _scratch[row + SCRATCH + i + 1]) * inv;
        const len = Math.sqrt(nx * nx + 1 + nz * nz);
        nor[o] = nx / len;
        nor[o + 1] = 1 / len;
        nor[o + 2] = nz / len;
        if (h < node.minY) node.minY = h;
        if (h > node.maxY) node.maxY = h;
      }
    }
  }

  /** Skirt vertices: copies of the four edges, dropped by the level's skirt. */
  private writeSkirts(node: ChunkNode): void {
    const pos = node.position.array as Float32Array;
    const nor = node.normal.array as Float32Array;
    const drop = SKIRT[node.level];
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < VERTS; k++) {
        const src = edgeVertex(side, k);
        const o = (GRID_VERTS + side * VERTS + k) * 3;
        const so = src * 3;
        pos[o] = pos[so];
        pos[o + 1] = pos[so + 1] - drop;
        pos[o + 2] = pos[so + 2];
        nor[o] = nor[so];
        nor[o + 1] = nor[so + 1];
        nor[o + 2] = nor[so + 2];
      }
    }
  }

  private updateBounds(node: ChunkNode): void {
    const size = this.nodeMeters(node.level);
    const x0 = -this.store.half + node.ix * size;
    const z0 = -this.store.half + node.iz * size;
    const minY = node.minY - SKIRT[node.level];
    node.geometry.boundingBox!.min.set(x0, minY, z0);
    node.geometry.boundingBox!.max.set(x0 + size, node.maxY, z0 + size);
    node.geometry.boundingBox!.getBoundingSphere(node.geometry.boundingSphere!);
  }

  private build(node: ChunkNode, budgeted: boolean): void {
    const t0 = performance.now();
    if (node.level === 0) {
      // LOD 0 sits where gameplay happens: materialise its tile for heightAt.
      const tileI = node.ix;
      const tileJ = node.iz;
      if (!this.store.hasTile(tileI, tileJ)) this.store.tile(tileI, tileJ);
    }
    node.minY = Infinity;
    node.maxY = -Infinity;
    this.sampleRows(node, 0, CELLS);
    this.writeRows(node, 0, CELLS);
    this.writeSkirts(node);
    this.updateBounds(node);
    node.position.clearUpdateRanges();
    node.normal.clearUpdateRanges();
    node.position.needsUpdate = true;
    node.normal.needsUpdate = true;
    node.ready = true;
    node.dirty = false;
    const ms = performance.now() - t0;
    this.stats.builds++;
    this.stats.buildsThisFrame++;
    this.stats.buildMs = ms;
    if (budgeted || this.budgetLeft !== Infinity) this.budgetLeft -= ms;
  }

  /**
   * Heights changed inside a world rectangle. Nodes on screen get their
   * touched rows re-uploaded now; cached ones rebuild when next shown.
   */
  invalidate(minX: number, minZ: number, maxX: number, maxZ: number): void {
    let bytes = 0;
    let touched = 0;
    for (const node of this.nodes.values()) {
      if (!node.ready) continue;
      const size = this.nodeMeters(node.level);
      const spacing = size / CELLS;
      const x0 = -this.store.half + node.ix * size;
      const z0 = -this.store.half + node.iz * size;
      // One cell of margin: normals read the neighbouring samples.
      if (maxX < x0 - spacing || minX > x0 + size + spacing || maxZ < z0 - spacing || minZ > z0 + size + spacing) continue;
      if (!node.mesh.visible) {
        node.dirty = true;
        continue;
      }
      const j0 = Math.max(0, Math.floor((minZ - z0) / spacing) - 1);
      const j1 = Math.min(CELLS, Math.ceil((maxZ - z0) / spacing) + 1);
      this.sampleRows(node, j0, j1);
      this.writeRows(node, j0, j1);
      this.writeSkirts(node);
      this.updateBounds(node);
      const start = j0 * VERTS * 3;
      const count = (j1 - j0 + 1) * VERTS * 3;
      node.position.addUpdateRange(start, count);
      node.normal.addUpdateRange(start, count);
      node.position.addUpdateRange(GRID_VERTS * 3, SKIRT_VERTS * 3);
      node.normal.addUpdateRange(GRID_VERTS * 3, SKIRT_VERTS * 3);
      node.position.needsUpdate = true;
      node.normal.needsUpdate = true;
      bytes += (count + SKIRT_VERTS * 3) * 4 * 2;
      touched++;
    }
    this.stats.lastEditBytes = bytes;
    this.stats.lastEditNodes = touched;
    this.stats.totalEditBytes += bytes;
  }

  /** Every cached node is stale (reset, layout swap). */
  invalidateAll(): void {
    for (const node of this.nodes.values()) node.dirty = true;
  }

  get drawnMeshes(): readonly THREE.Mesh[] {
    return this.drawn.map((node) => node.mesh);
  }

  dispose(): void {
    for (const node of this.pool) {
      // The shared index is released once, below.
      node.geometry.setIndex(null);
      node.geometry.dispose();
      this.group.remove(node.mesh);
    }
    this.pool.length = 0;
    this.nodes.clear();
    this.drawn.length = 0;
    const holder = new THREE.BufferGeometry();
    holder.setIndex(this.index);
    holder.dispose();
  }
}

/** Grid vertex index of the k-th vertex along a node edge (S, N, W, E). */
function edgeVertex(side: number, k: number): number {
  switch (side) {
    case 0:
      return k;
    case 1:
      return CELLS * VERTS + k;
    case 2:
      return k * VERTS;
    default:
      return k * VERTS + CELLS;
  }
}

function buildIndex(): Uint16Array {
  const grid = CELLS * CELLS * 6;
  const skirts = 4 * CELLS * 12;
  const out = new Uint16Array(grid + skirts);
  let o = 0;
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const a = j * VERTS + i;
      const b = a + VERTS;
      const c = a + 1;
      const d = b + 1;
      // Split along v10–v01 like HeightStore.heightAt; counter-clockwise from above.
      out[o++] = a;
      out[o++] = b;
      out[o++] = c;
      out[o++] = c;
      out[o++] = b;
      out[o++] = d;
    }
  }
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < CELLS; k++) {
      const top0 = edgeVertex(side, k);
      const top1 = edgeVertex(side, k + 1);
      const bot0 = GRID_VERTS + side * VERTS + k;
      const bot1 = bot0 + 1;
      // Both windings: the skirt is seen from either side of a seam.
      out[o++] = top0;
      out[o++] = bot0;
      out[o++] = top1;
      out[o++] = top1;
      out[o++] = bot0;
      out[o++] = bot1;
      out[o++] = top0;
      out[o++] = top1;
      out[o++] = bot0;
      out[o++] = top1;
      out[o++] = bot1;
      out[o++] = bot0;
    }
  }
  return out;
}
