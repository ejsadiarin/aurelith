/**
 * The painted world (#137), shared by the world map and the minimap: the whole
 * chart once, finer squares as they are asked for, and the washes of the margin.
 * All of it is painted in idle slices and kept, so it never costs a frame.
 */
import { shapes, type Shapes } from './draw';
import { MARGIN_X, MARGIN_Z, marginArt, paintMargin, type MarginArt } from './margin';
import { EXTENT, makeFields, paintGround, paintStamps, sampleWorld, type Fields, type Woods } from './paint';
import { LEVELS_OF_WOOD, thin, type WorldTree } from './woods';

/** The whole painting, pixels a side. */
const BASE = 1536;
export const BASE_PPM = BASE / (EXTENT * 2);
/** Finer squares: canvas pixels a metre of each level. */
export const LEVELS = [1.25, 2.5, 5] as const;
const TILE = 256;
const TILES_KEPT = 56;

interface Job {
  key: string;
  steps: Generator<void, void>;
  done(): void;
  /** The minimap waits on it: a busy game must not starve it. */
  eager?: boolean;
}

const canvasOf = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
};

export class MapPainting {
  readonly base: HTMLCanvasElement;
  readonly margin: HTMLCanvasElement;
  readonly art: MarginArt = marginArt();
  readonly lines: Shapes = shapes();
  /** The whole chart is painted. */
  ready = false;
  /** Counts up whenever there is more to see. */
  version = 0;
  /** The longest the painter has held the thread at once (ms), and in all. */
  longestSlice = 0;
  spent = 0;
  trees = 0;
  /** The world map is waiting: the painter may take more of a frame. */
  urgent = false;
  onPaint: () => void = () => undefined;

  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly marginCtx: CanvasRenderingContext2D;
  private readonly fields: Fields = makeFields();
  private woods: Woods = [[], [], []];
  private readonly jobs: Job[] = [];
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  private running = false;
  private started = false;

  constructor() {
    [this.base, this.baseCtx] = canvasOf(BASE, BASE);
    [this.margin, this.marginCtx] = canvasOf(80 * MARGIN_X * 2, 80 * MARGIN_Z * 2);
  }

  /** The trees the world holds: the chart is painted with them (again, if it was painted without). */
  setTrees(trees: readonly WorldTree[]): void {
    const [far, near, nearest] = LEVELS_OF_WOOD.map((l) => thin(trees, l.cell, l.least, l.crown));
    this.woods = [far, near, nearest];
    this.trees = trees.length;
    this.warm();
    this.tiles.clear();
    for (let i = this.jobs.length - 1; i >= 0; i--) if (this.jobs[i].key !== 'fields' && this.jobs[i].key !== 'margin') this.jobs.splice(i, 1);
    this.queueBase();
  }

  /** Sample the world ahead of any painting (idle time while the game loads). */
  warm(): void {
    if (this.started) return;
    this.started = true;
    this.enqueue({ key: 'fields', steps: sampleWorld(this.fields), done: () => undefined, eager: true });
    this.enqueue({ key: 'margin', steps: paintMargin(this.marginCtx), done: () => undefined });
  }

  /** See that the whole chart is painted or on its way; safe to call again. */
  prepare(): void {
    this.warm();
    if (!this.ready && !this.jobs.some((j) => j.key === 'base')) this.queueBase();
  }

  private queueBase(): void {
    this.ready = false;
    this.enqueue({ key: 'base', steps: this.paintBase(), done: () => (this.ready = true) });
  }

  /**
   * The finer square (i, j) of a level, if painted; asks for it otherwise.
   * `first` puts it ahead of the whole chart (the minimap's own ground).
   */
  tile(level: number, i: number, j: number, first = false): HTMLCanvasElement | null {
    const key = `tile:${level}:${i}:${j}`;
    const tile = this.tiles.get(key);
    if (tile) {
      this.tiles.delete(key);
      this.tiles.set(key, tile);
      return tile.dataset.painted ? tile : null;
    }
    const span = TILE / level;
    const [canvas, ctx] = canvasOf(TILE, TILE);
    this.tiles.set(key, canvas);
    const job: Job = { key, steps: this.paintTile(ctx, -EXTENT + i * span, -EXTENT + j * span, 1 / level), done: () => (canvas.dataset.painted = '1'), eager: first };
    this.enqueue(job, first);
    this.evict();
    return null;
  }

  /**
   * Draw the finer squares of `level` over a box of the world (context in world
   * metres, `s` px a metre). Returns the keys in view.
   */
  drawTiles(ctx: CanvasRenderingContext2D, level: number, s: number, x0: number, z0: number, x1: number, z1: number, first = false): Set<string> {
    const span = TILE / level;
    const wanted = new Set<string>();
    const last = Math.ceil((EXTENT * 2) / span) - 1;
    const from = (v: number): number => Math.max(0, Math.floor((v + EXTENT) / span));
    const to = (v: number): number => Math.min(last, Math.floor((v + EXTENT) / span));
    for (let j = from(z0); j <= to(z1); j++) {
      for (let i = from(x0); i <= to(x1); i++) {
        wanted.add(`tile:${level}:${i}:${j}`);
        const tile = this.tile(level, i, j, first);
        // A hair over, so no seam shows between neighbours.
        if (tile) ctx.drawImage(tile, -EXTENT + i * span, -EXTENT + j * span, span + 0.6 / s, span + 0.6 / s);
      }
    }
    return wanted;
  }

  /** Squares still waiting that are not in `keep` make way (the one being painted finishes). */
  drop(keep?: ReadonlySet<string>): void {
    for (let i = this.jobs.length - 1; i >= (keep ? 1 : 0); i--) {
      const { key } = this.jobs[i];
      if (!key.startsWith('tile:') || keep?.has(key)) continue;
      this.tiles.delete(key);
      this.jobs.splice(i, 1);
    }
    // What was given up is asked for again by whoever still wants it.
    if (!keep) this.version++;
  }

  get painted(): number {
    let n = 0;
    for (const tile of this.tiles.values()) if (tile.dataset.painted) n++;
    return n;
  }

  private evict(): void {
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= TILES_KEPT) break;
      if (tile.dataset.painted) this.tiles.delete(key);
    }
  }

  private *paintBase(): Generator<void, void> {
    const strip = 96;
    const mpp = (EXTENT * 2) / BASE;
    const image = this.baseCtx.createImageData(BASE, strip);
    for (let top = 0; top < BASE; top += strip) {
      const rows = Math.min(strip, BASE - top);
      yield* paintGround(this.fields, image.data, BASE, rows, -EXTENT, -EXTENT + top * mpp, mpp);
      this.baseCtx.putImageData(image, 0, top, 0, 0, BASE, rows);
      this.version++;
      this.onPaint();
      yield;
    }
    yield* paintStamps(this.fields, this.woods, this.baseCtx, BASE, BASE, -EXTENT, -EXTENT, mpp);
  }

  private *paintTile(ctx: CanvasRenderingContext2D, x0: number, z0: number, mpp: number): Generator<void, void> {
    const image = ctx.createImageData(TILE, TILE);
    yield* paintGround(this.fields, image.data, TILE, TILE, x0, z0, mpp);
    ctx.putImageData(image, 0, 0);
    yield;
    yield* paintStamps(this.fields, this.woods, ctx, TILE, TILE, x0, z0, mpp);
  }

  private enqueue(job: Job, first = false): void {
    // Nothing goes ahead of the sampling: everything is painted from it.
    const at = first ? this.jobs.findIndex((j) => j.key !== 'fields' && !j.key.startsWith('tile:')) : -1;
    if (at >= 0) this.jobs.splice(at, 0, job);
    else this.jobs.push(job);
    this.run();
  }

  private run(): void {
    if (this.running || this.jobs.length === 0) return;
    this.running = true;
    const slice = (deadline?: IdleDeadline): void => {
      this.running = false;
      const start = performance.now();
      // Open and waiting, it may take more of the frame: the world stands still behind it.
      const budget = this.urgent ? 9 : Math.max(1.5, Math.min(4, deadline?.timeRemaining() ?? 4));
      while (this.jobs.length > 0 && performance.now() - start < budget) {
        const job = this.jobs[0];
        if (job.steps.next().done) {
          this.jobs.splice(this.jobs.indexOf(job), 1);
          job.done();
          this.version++;
          this.onPaint();
        }
      }
      const took = performance.now() - start;
      this.spent += took;
      this.longestSlice = Math.max(this.longestSlice, took);
      this.run();
    };
    if (this.urgent || typeof requestIdleCallback !== 'function') window.setTimeout(slice, this.urgent ? 4 : 30);
    else requestIdleCallback(slice, { timeout: this.jobs[0].eager ? 60 : 250 });
  }
}
