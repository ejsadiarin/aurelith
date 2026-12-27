/**
 * Terrain v2 height data (#18): the authoritative heightfield behind
 * `Terrain.heightAt`, physics tiles and the chunk meshes.
 *
 * The world is a square grid of fine samples (`FINE` m apart) split into
 * `TILE` × `TILE`-sample tiles (32 m). Tiles are generated lazily from the
 * analytic surface the first time anything reads them, so a 768 m world costs
 * nothing until someone walks there. Coarse chunk LODs read `peek`, which
 * uses a tile if it exists and otherwise evaluates the analytic surface, so
 * far-away mesh never forces tile generation. Edits (craters, cuts) write to
 * tiles; the first edit of a tile keeps a copy of its base for resets.
 */

/** Sample spacing in metres. */
export const FINE = 0.5;
/** Samples per tile side (a tile spans TILE × FINE = 32 m). */
export const TILE = 64;
const TILE_SHIFT = 6;
const TILE_MASK = TILE - 1;
export const TILE_METERS = TILE * FINE;

export type HeightFn = (x: number, z: number) => number;

/** Tiles of the valley worked out ahead by other threads (`heightsAhead`), taken as the valley asks for them. */
export const readyTiles = new Map<number, Float32Array>();

/** Samples between two points of the coarse grid (8 m): what far ground is drawn from. */
export const COARSE = 16;
/** The valley's untouched surface on that grid, row by row (`heightsAhead`); null until it is there. */
export const coarseGround: { rows: Array<Float32Array | null> } = { rows: [] };

export class HeightStore {
  /** World size and half size in metres. */
  readonly size: number;
  readonly half: number;
  /** Fine cells per side; samples run 0..cells inclusive. */
  readonly cells: number;
  /** Tiles per side (one extra so sample `cells` has a home). */
  readonly tilesPerSide: number;
  private readonly tiles: Array<Float32Array | null>;
  private readonly base: Array<Float32Array | null>;
  private readonly edited = new Set<number>();
  /** Tiles generated so far (debug/perf counter). */
  generated = 0;

  constructor(
    size: number,
    private readonly compute: HeightFn,
    private readonly ready: Map<number, Float32Array> | null = null,
  ) {
    this.size = size;
    this.half = size / 2;
    this.cells = Math.round(size / FINE);
    this.tilesPerSide = (this.cells >> TILE_SHIFT) + 1;
    this.tiles = new Array(this.tilesPerSide * this.tilesPerSide).fill(null);
    this.base = new Array(this.tilesPerSide * this.tilesPerSide).fill(null);
  }

  /** Which tiles exist (`scripts/boot-tiles.ts`). */
  get keys(): number[] {
    return this.tiles.flatMap((tile, key) => (tile ? [key] : []));
  }

  /** World x of fine column i. */
  xOf(i: number): number {
    return -this.half + i * FINE;
  }

  hasTile(ti: number, tj: number): boolean {
    return this.tiles[tj * this.tilesPerSide + ti] !== null;
  }

  /** The tile's samples (row-major by z, TILE × TILE), generating it if needed. */
  tile(ti: number, tj: number): Float32Array {
    const key = tj * this.tilesPerSide + ti;
    const existing = this.tiles[key];
    if (existing) return existing;
    const ahead = this.ready?.get(key);
    if (ahead) {
      this.ready!.delete(key);
      this.tiles[key] = ahead;
      this.generated++;
      return ahead;
    }
    const data = new Float32Array(TILE * TILE);
    const x0 = -this.half + ti * TILE * FINE;
    const z0 = -this.half + tj * TILE * FINE;
    for (let j = 0; j < TILE; j++) {
      const z = z0 + j * FINE;
      const row = j * TILE;
      for (let i = 0; i < TILE; i++) data[row + i] = this.compute(x0 + i * FINE, z);
    }
    this.tiles[key] = data;
    this.generated++;
    return data;
  }

  /** Exact sample (generates its tile). Indices are clamped to the grid. */
  sample(i: number, j: number): number {
    if (i < 0) i = 0;
    else if (i > this.cells) i = this.cells;
    if (j < 0) j = 0;
    else if (j > this.cells) j = this.cells;
    const tile = this.tile(i >> TILE_SHIFT, j >> TILE_SHIFT);
    return tile[((j & TILE_MASK) << TILE_SHIFT) + (i & TILE_MASK)];
  }

  /** Sample without generating: an existing tile, else the analytic surface. */
  peek(i: number, j: number): number {
    if (i < 0) i = 0;
    else if (i > this.cells) i = this.cells;
    if (j < 0) j = 0;
    else if (j > this.cells) j = this.cells;
    const tile = this.tiles[(j >> TILE_SHIFT) * this.tilesPerSide + (i >> TILE_SHIFT)];
    if (tile) return tile[((j & TILE_MASK) << TILE_SHIFT) + (i & TILE_MASK)];
    if (this.ready && i % COARSE === 0 && j % COARSE === 0) {
      const row = coarseGround.rows[j / COARSE];
      if (row) return row[i / COARSE];
    }
    return this.compute(this.xOf(i), this.xOf(j));
  }

  /** Untouched analytic surface at a sample (ignores edits). */
  baseAt(i: number, j: number): number {
    const key = (j >> TILE_SHIFT) * this.tilesPerSide + (i >> TILE_SHIFT);
    const base = this.base[key];
    if (base) return base[((j & TILE_MASK) << TILE_SHIFT) + (i & TILE_MASK)];
    return this.compute(this.xOf(i), this.xOf(j));
  }

  /** Add `delta` to one sample (edits). Keeps the tile's base for resets. */
  add(i: number, j: number, delta: number): void {
    if (i < 0 || j < 0 || i > this.cells || j > this.cells) return;
    const ti = i >> TILE_SHIFT;
    const tj = j >> TILE_SHIFT;
    const key = tj * this.tilesPerSide + ti;
    const tile = this.tile(ti, tj);
    if (!this.base[key]) {
      this.base[key] = tile.slice();
      this.edited.add(key);
    }
    tile[((j & TILE_MASK) << TILE_SHIFT) + (i & TILE_MASK)] += delta;
  }

  get editedTiles(): number {
    return this.edited.size;
  }

  /**
   * Restore every edited tile. Returns the touched world rectangle
   * (minX, minZ, maxX, maxZ) or null when nothing was edited.
   */
  reset(): [number, number, number, number] | null {
    if (this.edited.size === 0) return null;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const key of this.edited) {
      const base = this.base[key];
      const tile = this.tiles[key];
      if (base && tile) tile.set(base);
      this.base[key] = null;
      const ti = key % this.tilesPerSide;
      const tj = Math.floor(key / this.tilesPerSide);
      const x0 = -this.half + ti * TILE_METERS;
      const z0 = -this.half + tj * TILE_METERS;
      minX = Math.min(minX, x0);
      minZ = Math.min(minZ, z0);
      maxX = Math.max(maxX, x0 + TILE_METERS);
      maxZ = Math.max(maxZ, z0 + TILE_METERS);
    }
    this.edited.clear();
    return [minX, minZ, maxX, maxZ];
  }

  /**
   * Exact height of the rendered LOD 0 surface: two triangles per cell split
   * along the v10–v01 diagonal (matches the chunk index buffer).
   */
  heightAt(x: number, z: number): number {
    return this.interpolate(x, z, false);
  }

  /** `heightAt` without generating tiles (#20): untouched tiles read the analytic surface. */
  peekHeightAt(x: number, z: number): number {
    return this.interpolate(x, z, true);
  }

  private interpolate(x: number, z: number, peek: boolean): number {
    const half = this.half;
    if (x < -half) x = -half;
    else if (x > half - 1e-4) x = half - 1e-4;
    if (z < -half) z = -half;
    else if (z > half - 1e-4) z = half - 1e-4;
    let gx = (x + half) / FINE;
    let gz = (z + half) / FINE;
    let i = Math.floor(gx);
    let j = Math.floor(gz);
    if (i > this.cells - 1) i = this.cells - 1;
    if (j > this.cells - 1) j = this.cells - 1;
    gx -= i;
    gz -= j;
    const h00 = peek ? this.peek(i, j) : this.sample(i, j);
    const h10 = peek ? this.peek(i + 1, j) : this.sample(i + 1, j);
    const h01 = peek ? this.peek(i, j + 1) : this.sample(i, j + 1);
    const h11 = peek ? this.peek(i + 1, j + 1) : this.sample(i + 1, j + 1);
    if (gx + gz <= 1) return h00 + (h10 - h00) * gx + (h01 - h00) * gz;
    return h11 * (gx + gz - 1) + h10 * (1 - gz) + h01 * (1 - gx);
  }

  /**
   * Physics tile: (TILE + 1)² samples row-major by z, sharing its far row and
   * column with the neighbouring tiles.
   */
  physicsTile(ti: number, tj: number, out: Float32Array): void {
    const i0 = ti * TILE;
    const j0 = tj * TILE;
    const dim = TILE + 1;
    const own = this.tile(ti, tj);
    for (let j = 0; j < dim; j++) {
      for (let i = 0; i < dim; i++) {
        out[j * dim + i] = i < TILE && j < TILE ? own[j * TILE + i] : this.sample(i0 + i, j0 + j);
      }
    }
  }
}
