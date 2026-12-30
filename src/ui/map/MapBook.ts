/**
 * The map's pages (#137, #265). The first is painted while the game loads, as ever; the kingdom's only once the hero
 * comes near it or somebody turns to it. A page nobody looks at gives its finer squares back.
 */
import { drawGroundLines, shapes } from './draw';
import { drawKingdom, kingdomArt, type KingdomArt } from './drawKingdom';
import { kingdomChart, WOOD_LOOKS, type HeightGrid, type KingdomChart } from './kingdomChart';
import { MapPainting } from './Painting';
import { GRID, type Fields } from './paint';
import { nearKingdom, SHEETS, type SheetId } from './sheets';
import type { WorldTree } from './woods';

/** The plan, laid out on another core; here, if there is none. */
function chartAhead(grid: HeightGrid): Promise<KingdomChart> {
  return new Promise((resolve) => {
    const alone = (): void => resolve(kingdomChart(grid));
    if (typeof Worker === 'undefined') return alone();
    try {
      const worker = new Worker(new URL('./kingdom.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<KingdomChart>) => {
        worker.terminate();
        resolve(event.data);
      };
      worker.onerror = () => {
        worker.terminate();
        alone();
      };
      worker.postMessage(grid);
    } catch {
      alone();
    }
  });
}

export class MapBook {
  readonly world: MapPainting;
  onPaint: () => void = () => undefined;
  private own: MapPainting | null = null;
  private art: KingdomArt | null = null;
  /** The trees that stand on the kingdom's page, kept until it is painted. */
  private trees: WorldTree[] = [];

  constructor() {
    const lines = shapes();
    this.world = new MapPainting(SHEETS.world, (ctx, s) => drawGroundLines(ctx, lines, s));
    this.world.onPaint = () => this.onPaint();
  }

  page(id: SheetId): MapPainting {
    return id === 'world' ? this.world : this.kingdom;
  }

  /** Is the kingdom's page begun? */
  get begun(): boolean {
    return this.own !== null;
  }

  private get kingdom(): MapPainting {
    if (this.own) return this.own;
    const page = new MapPainting(
      SHEETS.kingdom,
      (ctx, s, x0, z0, x1, z1) => this.art && drawKingdom(ctx, this.art, s, x0, z0, x1, z1),
      (fields) => void this.survey(page, fields),
    );
    this.own = page;
    page.onPaint = () => this.onPaint();
    page.warm();
    return page;
  }

  /** The land is sampled: lay the plan on it, then paint the page with all its trees. */
  private async survey(page: MapPainting, { height, n, rows, sheet }: Fields): Promise<void> {
    const chart = await chartAhead({ height, n, rows, step: GRID, x0: sheet.x0, z0: sheet.z0 });
    this.art = kingdomArt(chart);
    const trees = this.trees;
    for (let i = 0; i < chart.woods.length; i += 4) trees.push({ x: chart.woods[i], z: chart.woods[i + 1], look: WOOD_LOOKS[chart.woods[i + 3]], scale: chart.woods[i + 2] });
    page.setTrees(trees);
    this.trees = [];
    this.onPaint();
  }

  /** The world's trees are known: the first page is painted with them. */
  setTrees(trees: readonly WorldTree[]): void {
    const { x0, x1, z0, z1 } = SHEETS.kingdom;
    this.trees = trees.filter((t) => t.x < x1 && t.x > x0 && t.z > z0 && t.z < z1);
    this.world.setTrees(trees);
  }

  warm(): void {
    this.world.warm();
  }

  /** The hero is at (x, z): the kingdom's page is begun in good time. */
  approach(x: number, z: number): void {
    if (!this.own && nearKingdom(x, z)) void this.kingdom;
  }

  /** Every page but this one rests. */
  rest(but: SheetId): void {
    if (but !== 'world') this.world.rest();
    if (but !== 'kingdom') this.own?.rest();
  }

  get spent(): number {
    return this.world.spent + (this.own?.spent ?? 0);
  }

  get longestSlice(): number {
    return Math.max(this.world.longestSlice, this.own?.longestSlice ?? 0);
  }
}
