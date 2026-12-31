/**
 * One painted page (#137), shared by the world map and the minimap: the whole
 * chart once, finer squares as they are asked for, and the washes of the margin.
 * All of it is painted in idle slices and kept, so it never costs a frame.
 * Which page: `sheets.ts`; who holds them: `MapBook.ts`.
 */
import { marginArt, paintMargin, type MarginArt } from './margin';
import { makeFields, paintGround, paintStamps, sampleWorld, type Fields, type Woods } from './paint';
import { sizeOf, type Sheet } from './sheets';
import { LEVELS_OF_WOOD, thin, type WorldTree } from './woods';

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

/** What lies over the painted ground, drawn live: context in world metres, `s` px a metre, the box in view. */
export type DrawLines = (ctx: CanvasRenderingContext2D, s: number, x0: number, z0: number, x1: number, z1: number) => void;

export class MapPainting {
  readonly base: HTMLCanvasElement;
  readonly margin: HTMLCanvasElement;
  readonly art: MarginArt;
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
  private readonly fields: Fields;
  private woods: Woods = [[], [], []];
  private readonly jobs: Job[] = [];
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  private running = false;
  private started = false;
  /** The whole chart's ground as another core painted it (RGBA), until it is on the canvas. */
  ground: Uint8ClampedArray<ArrayBuffer> | null = null;
  /** That ground lies on the canvas: the minimap needs no squares of its own meanwhile. */
  private grounded = false;

  /** `survey`: fills the fields itself, off this thread, for a page that waits for more before it can be painted (`setTrees` then begins it). */
  constructor(
    readonly sheet: Sheet,
    readonly drawLines: DrawLines,
    private readonly survey?: (fields: Fields) => void,
  ) {
    const { margin } = sheet;
    [this.base, this.baseCtx] = canvasOf(...sizeOf(sheet));
    [this.margin, this.marginCtx] = canvasOf(margin.w, margin.h);
    this.art = marginArt(sheet);
    this.fields = makeFields(sheet);
  }

  /** The washes, the painting and the finer squares over a box of the world (context in world metres, `s` px a metre). Returns the squares in view. */
  drawGround(ctx: CanvasRenderingContext2D, s: number, needed: number, x0: number, z0: number, x1: number, z1: number, eager = false): Set<string> | null {
    const { sheet } = this;
    const { margin } = sheet;
    if (x0 < sheet.x0 || z0 < sheet.z0 || x1 > sheet.x1 || z1 > sheet.z1) ctx.drawImage(this.margin, margin.x0, margin.z0, margin.x1 - margin.x0, margin.z1 - margin.z0);
    ctx.drawImage(this.base, sheet.x0, sheet.z0, sheet.x1 - sheet.x0, sheet.z1 - sheet.z0);
    if (this.waiting) return null;
    // The minimap wants its own ground before the whole chart is done; the big map waits for that first.
    const fine = needed > sheet.ppm * 1.3;
    if (eager ? !fine && (this.ready || this.grounded) : !fine || !this.ready) return null;
    const level = eager ? LEVELS[0] : (LEVELS.find((ppm) => ppm >= needed * 0.75) ?? LEVELS[LEVELS.length - 1]);
    return this.drawTiles(ctx, level, s, x0, z0, x1, z1, eager);
  }

  /** The trees the world holds: the chart is painted with them (again, if it was painted without). */
  setTrees(trees: readonly WorldTree[]): void {
    const [far, near, nearest] = LEVELS_OF_WOOD.map((l) => thin(trees, l.cell, Math.min(l.least, this.sheet.lone ?? l.least), l.crown));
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
    if (this.survey) this.survey(this.fields);
    else this.enqueue({ key: 'fields', steps: sampleWorld(this.fields), done: () => undefined, eager: true });
    this.enqueue({ key: 'margin', steps: paintMargin(this.sheet, this.marginCtx), done: () => undefined });
  }

  /** Without its land and trees a page that waits is not begun. */
  private get waiting(): boolean {
    return this.survey !== undefined && this.trees === 0;
  }

  /** See that the whole chart is painted or on its way; safe to call again. */
  prepare(): void {
    this.warm();
    if (this.waiting) return;
    if (!this.ready && !this.jobs.some((j) => j.key === 'base')) this.queueBase();
  }

  private queueBase(): void {
    this.ready = false;
    // Its ground came painted: a moment's work, before the washes of the margin.
    const first = this.ground !== null;
    this.enqueue({ key: 'base', steps: this.paintBase(), done: () => (this.ready = true), eager: first }, first);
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
    const job: Job = { key, steps: this.paintTile(ctx, this.sheet.x0 + i * span, this.sheet.z0 + j * span, 1 / level), done: () => (canvas.dataset.painted = '1'), eager: first };
    this.enqueue(job, first);
    this.evict();
    return null;
  }

  /**
   * Draw the finer squares of `level` over a box of the world (context in world
   * metres, `s` px a metre). Returns the keys in view.
   */
  private drawTiles(ctx: CanvasRenderingContext2D, level: number, s: number, x0: number, z0: number, x1: number, z1: number, first = false): Set<string> {
    const span = TILE / level;
    const wanted = new Set<string>();
    const { x0: left, z0: top, x1: right, z1: bottom } = this.sheet;
    const lastJ = Math.min(Math.ceil((bottom - top) / span) - 1, Math.floor((z1 - top) / span));
    const lastI = Math.min(Math.ceil((right - left) / span) - 1, Math.floor((x1 - left) / span));
    for (let j = Math.max(0, Math.floor((z0 - top) / span)); j <= lastJ; j++) {
      for (let i = Math.max(0, Math.floor((x0 - left) / span)); i <= lastI; i++) {
        wanted.add(`tile:${level}:${i}:${j}`);
        const tile = this.tile(level, i, j, first);
        // A hair over, so no seam shows between neighbours.
        if (tile) ctx.drawImage(tile, left + i * span, top + j * span, span + 0.6 / s, span + 0.6 / s);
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

  /** Nobody looks at this page now: its finer squares are given back. */
  rest(): void {
    this.urgent = false;
    this.drop();
    for (const [key, tile] of this.tiles) if (tile.dataset.painted) this.tiles.delete(key);
  }

  /** What the page holds in memory, MB. */
  get megabytes(): number {
    const px = this.base.width * this.base.height + this.margin.width * this.margin.height + this.tiles.size * TILE * TILE;
    const { height, coast, tint } = this.fields;
    return (px * 4 + height.byteLength + coast.byteLength + tint.byteLength) / 1048576;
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
    const { x0, z0, ppm } = this.sheet;
    const { width, height } = this.base;
    const mpp = 1 / ppm;
    if (this.ground) {
      this.baseCtx.putImageData(new ImageData(this.ground, width, height), 0, 0);
      this.ground = null;
      this.grounded = true;
      this.version++;
      this.onPaint();
      yield;
    }
    const image = this.grounded ? null : this.baseCtx.createImageData(width, strip);
    for (let top = 0; image && top < height; top += strip) {
      const rows = Math.min(strip, height - top);
      yield* paintGround(this.fields, image.data, width, rows, x0, z0 + top * mpp, mpp);
      this.baseCtx.putImageData(image, 0, top, 0, 0, width, rows);
      this.version++;
      this.onPaint();
      yield;
    }
    yield* paintStamps(this.fields, this.woods, this.baseCtx, width, height, x0, z0, mpp);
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
