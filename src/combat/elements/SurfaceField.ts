/**
 * Short-lived ground surfaces (#77): burning, wet and icy ground, and steam
 * hanging over it. A pure simulation on a coarse world grid (1 m cells), pooled
 * and capped: no Three.js, no clock, no randomness. Arts `paint` an element;
 * the cells convert (cold on wet = ice, fire on ice = water, water on fire =
 * steam, wind spreads fire and clears steam, void wipes everything).
 */
import type { ElementId, OwnerId, ReactionId, TeamId } from './types';

export type SurfaceKind = 'burning' | 'wet' | 'ice' | 'steam';
export const SURFACE_KINDS: readonly SurfaceKind[] = ['burning', 'wet', 'ice', 'steam'];

/** 0–1 of each kind at a point. */
export interface SurfaceSample {
  burning: number;
  wet: number;
  ice: number;
  steam: number;
}

/** What the views read (`surfaceView.ts`). */
export interface SurfaceSampler {
  /** Cell size of the grid (m): nothing varies faster than this. */
  readonly cell: number;
  /** Strength 0–1 per kind at a point, smooth between cells. Reuse `out` in loops. */
  sample(x: number, z: number, out?: SurfaceSample): SurfaceSample;
}

/** What the field needs to know about the ground. */
export interface SurfaceGround {
  /** 0 bare rock … 1 grass. */
  fuel(x: number, z: number): number;
  /** 0 dry … 1 in a stream, pond or lake. */
  water(x: number, z: number): number;
}

export const SURFACE = {
  cell: 1,
  maxCells: 3600,
  maxPatches: 20,
  /** Simulation step (s). */
  step: 0.1,
  /** Every surface fades over its last seconds. */
  fade: 1.4,
  /** Lifetimes (s). */
  burnGrass: 7,
  burnRock: 3.5,
  wet: 10,
  /** Puddle left by melted ice. */
  melt: 5,
  ice: 8,
  /** Rime: frost on dry ground. Too thin to slip on, gone soon. */
  rime: 4,
  rimeAmount: 0.4,
  steam: 4.5,
  /** At or above this a surface acts on whoever stands in it. */
  contact: 0.5,
} as const;

const NONE = 0;
const BURNING = 1;
const WET = 2;
const ICE = 3;
const GROUND: readonly (SurfaceKind | null)[] = [null, 'burning', 'wet', 'ice'];

export interface PaintSource {
  owner: OwnerId;
  team: TeamId;
  /** Fire's damage per second to whoever stands in it. */
  burn: number;
}

/** Cells each reaction touched in one paint, and where (centroid sums). */
export interface PaintResult {
  painted: number;
  steam: number;
  freeze: number;
  melt: number;
  spread: number;
  /** Wind took the steam. */
  disperse: number;
  /** Stone buried it. */
  smother: number;
  erase: number;
  /** The reaction with the most cells (≥ 3), or null. */
  reaction: ReactionId | null;
  x: number;
  z: number;
  radius: number;
}

export interface SurfaceContact {
  kind: SurfaceKind | null;
  amount: number;
  burn: number;
  owner: OwnerId;
  team: TeamId;
  /** A stream, pond or lake: nobody's. */
  natural: boolean;
}

interface Patch {
  id: number;
  kind: SurfaceKind;
  x: number;
  z: number;
  radius: number;
  cells: number;
  team: TeamId;
}

/** Dirty rectangles handed to the view, one per 8 m tile. */
const TILE = 8;
const MAX_DIRTY = 256;
const OFFSET = 4096;

const cellKey = (ix: number, iz: number): number => (iz + OFFSET) * 8192 + (ix + OFFSET);

/** How far beside its path a gale still clears steam (m). */
const STEAM_DRAG = 2.5;

export class SurfaceField implements SurfaceSampler {
  readonly cell = SURFACE.cell;
  private readonly slots = new Map<number, number>();
  private count = 0;
  private readonly ix = new Int16Array(SURFACE.maxCells);
  private readonly iz = new Int16Array(SURFACE.maxCells);
  private readonly kind = new Uint8Array(SURFACE.maxCells);
  private readonly amount = new Float32Array(SURFACE.maxCells);
  private readonly life = new Float32Array(SURFACE.maxCells);
  private readonly burn = new Float32Array(SURFACE.maxCells);
  private readonly steam = new Float32Array(SURFACE.maxCells);
  private readonly steamLife = new Float32Array(SURFACE.maxCells);
  private readonly owner = new Int32Array(SURFACE.maxCells);
  private readonly team = new Uint8Array(SURFACE.maxCells);
  private readonly patchOf = new Int32Array(SURFACE.maxCells);
  private readonly patches: Patch[] = [];
  private nextPatch = 1;
  /** A line is one patch, however many discs it takes to paint. */
  private inLine = false;
  private linePatch: Patch | null = null;
  private acc = 0;
  private readonly dirty = new Int32Array(MAX_DIRTY * 2);
  private dirtyCount = 0;
  private readonly result: PaintResult = { painted: 0, steam: 0, freeze: 0, melt: 0, spread: 0, disperse: 0, smother: 0, erase: 0, reaction: null, x: 0, z: 0, radius: 0 };
  private readonly at: SurfaceContact = { kind: null, amount: 0, burn: 0, owner: 0, team: 'dawn', natural: false };
  private readonly spreadList = new Int32Array(1024);
  /** Bumped on every visible change (views that rebuild whole buffers). */
  version = 0;

  constructor(private readonly ground: SurfaceGround) {}

  get cells(): number {
    return this.count;
  }

  /** Live patches (one per painted disc; repaints of the same kind merge). */
  get patchCount(): number {
    return this.patches.length;
  }

  patchInfo(): Array<{ kind: SurfaceKind; x: number; z: number; radius: number; cells: number; team: TeamId }> {
    return this.patches.map(({ kind, x, z, radius, cells, team }) => ({ kind, x, z, radius, cells, team }));
  }

  /** Paint one element on a disc. `strength` 0–1. The result object is reused. */
  paint(element: ElementId, x: number, z: number, radius: number, strength: number, by: PaintSource): PaintResult {
    const r = this.result;
    r.painted = r.steam = r.freeze = r.melt = r.spread = r.disperse = r.smother = r.erase = 0;
    r.reaction = null;
    r.x = x;
    r.z = z;
    r.radius = radius;
    if (!(strength > 0) || !(radius > 0) || !Number.isFinite(x + z)) return r;
    if (element === 'gale') this.blow(x, z, radius, by);
    else if (element === 'void' || element === 'stone') this.wipe(x, z, radius, element === 'void');
    else if (element === 'solar' || element === 'tide' || element === 'frost') this.lay(element, x, z, radius, strength, by);
    let best = 2;
    if (r.steam > best) (r.reaction = 'steam'), (best = r.steam);
    if (r.freeze > best) (r.reaction = 'freeze'), (best = r.freeze);
    if (r.melt > best) (r.reaction = 'melt'), (best = r.melt);
    if (r.spread > best) (r.reaction = 'spread'), (best = r.spread);
    if (r.disperse > best) (r.reaction = 'disperse'), (best = r.disperse);
    if (r.smother > best) (r.reaction = 'smother'), (best = r.smother);
    if (r.erase > best) (r.reaction = 'erase'), (best = r.erase);
    if (r.reaction) r.radius = Math.max(1, Math.sqrt(best / Math.PI) * this.cell);
    return r;
  }

  /** A line of paint (beams, slashes): discs along the segment. Reactions add up. */
  paintLine(element: ElementId, ax: number, az: number, bx: number, bz: number, radius: number, strength: number, by: PaintSource): PaintResult {
    const length = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(length / Math.max(0.8, radius * 1.4)));
    let steam = 0;
    let freeze = 0;
    let melt = 0;
    let spread = 0;
    let disperse = 0;
    let smother = 0;
    let erase = 0;
    let painted = 0;
    let reaction: ReactionId | null = null;
    let rx = (ax + bx) / 2;
    let rz = (az + bz) / 2;
    let rr = radius;
    let most = 0;
    this.inLine = true;
    this.linePatch = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = this.paint(element, ax + (bx - ax) * t, az + (bz - az) * t, radius, strength, by);
      painted += r.painted;
      steam += r.steam;
      freeze += r.freeze;
      melt += r.melt;
      spread += r.spread;
      disperse += r.disperse;
      smother += r.smother;
      erase += r.erase;
      const cells = r.steam + r.freeze + r.melt + r.spread + r.disperse + r.smother + r.erase;
      if (r.reaction && cells > most) {
        most = cells;
        reaction = r.reaction;
        rx = r.x;
        rz = r.z;
        rr = r.radius;
      }
    }
    this.inLine = false;
    const line = this.linePatch as Patch | null;
    if (line) {
      line.x = (ax + bx) / 2;
      line.z = (az + bz) / 2;
      line.radius = Math.min(16, length / 2 + radius);
      if (line.cells === 0) this.dropPatch(line);
    }
    const r = this.result;
    r.painted = painted;
    r.steam = steam;
    r.freeze = freeze;
    r.melt = melt;
    r.spread = spread;
    r.disperse = disperse;
    r.smother = smother;
    r.erase = erase;
    r.reaction = reaction;
    r.x = rx;
    r.z = rz;
    r.radius = rr;
    return r;
  }

  /** A steam cloud (a reaction in the air or on a target). */
  cloud(x: number, z: number, radius: number, by: PaintSource): void {
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slotAt(ix, iz);
      if (i >= 0) this.addSteam(i, by);
    });
  }

  /** #101: wind of any kind takes the steam in a disc. Returns how many cells it cleared. */
  clearSteam(x: number, z: number, radius: number): number {
    let cleared = 0;
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined || this.steam[i] <= 0) return;
      this.steam[i] = this.steamLife[i] = 0;
      cleared++;
      this.touchTile(ix, iz);
    });
    return cleared;
  }

  /** Wind that carries fire off takes it out of the ground in a disc. Returns how many cells burned there. */
  liftFire(x: number, z: number, radius: number): number {
    let taken = 0;
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined || this.kind[i] !== BURNING) return;
      this.leavePatch(i);
      this.kind[i] = NONE;
      this.amount[i] = 0;
      this.life[i] = 0;
      taken++;
      this.touchTile(ix, iz);
    });
    return taken;
  }

  private eachCell(x: number, z: number, radius: number, visit: (ix: number, iz: number, edge: number) => void): void {
    const c = this.cell;
    const x0 = Math.floor((x - radius) / c);
    const x1 = Math.floor((x + radius) / c);
    const z0 = Math.floor((z - radius) / c);
    const z1 = Math.floor((z + radius) / c);
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const d = Math.hypot((ix + 0.5) * c - x, (iz + 0.5) * c - z);
        if (d <= radius) visit(ix, iz, d / radius);
      }
    }
  }

  private lay(element: 'solar' | 'tide' | 'frost', x: number, z: number, radius: number, strength: number, by: PaintSource): void {
    const r = this.result;
    const kind: SurfaceKind = element === 'solar' ? 'burning' : element === 'tide' ? 'wet' : 'ice';
    const patch = this.patchFor(kind, x, z, radius, by.team);
    this.eachCell(x, z, radius, (ix, iz, edge) => {
      const cx = (ix + 0.5) * this.cell;
      const cz = (iz + 0.5) * this.cell;
      const water = this.ground.water(cx, cz) > 0.5;
      const known = this.slots.get(cellKey(ix, iz));
      const now = known !== undefined ? this.kind[known] : NONE;
      // The rim is ragged and weaker than the middle.
      const amount = Math.min(1, strength * (1.15 - edge * edge * 0.55));
      if (element === 'solar') {
        if (now === ICE) {
          // Rime just goes; real ice becomes water.
          const thick = this.amount[known!] >= SURFACE.contact;
          if (thick) r.melt++;
          if (thick && !water) this.set(known!, WET, Math.max(0.7, this.amount[known!]), SURFACE.melt, 0, by, patch);
          else this.set(known!, NONE, 0, 0, 0, by, patch);
          return;
        }
        if (now === WET || water) {
          const i = this.slotAt(ix, iz);
          if (i < 0) return;
          r.steam++;
          this.set(i, NONE, 0, 0, 0, by, patch);
          this.addSteam(i, by);
          return;
        }
        const i = this.slotAt(ix, iz);
        if (i < 0) return;
        const life = SURFACE.burnRock + (SURFACE.burnGrass - SURFACE.burnRock) * this.ground.fuel(cx, cz);
        this.set(i, BURNING, amount, life * (1 - edge * 0.25), by.burn, by, patch);
        r.painted++;
        return;
      }
      if (element === 'tide') {
        if (now === BURNING) {
          r.steam++;
          this.set(known!, WET, amount * 0.6, SURFACE.wet * 0.4, 0, by, patch);
          this.addSteam(known!, by);
          return;
        }
        // Water on ice freezes onto it; open water has nothing to add.
        if (now === ICE) {
          if (this.amount[known!] < SURFACE.contact) this.set(known!, ICE, amount, SURFACE.ice, 0, by, patch);
          return;
        }
        if (water) return;
        const i = this.slotAt(ix, iz);
        if (i < 0) return;
        this.set(i, WET, amount, SURFACE.wet * (1 - edge * 0.25), 0, by, patch);
        r.painted++;
        return;
      }
      // Frost.
      if (now === BURNING) {
        this.set(known!, WET, 0.5, SURFACE.melt * 0.5, 0, by, patch);
        return;
      }
      const i = this.slotAt(ix, iz);
      if (i < 0) return;
      if (now === WET || water) {
        if (now !== ICE) r.freeze++;
        this.set(i, ICE, Math.max(0.8, amount), SURFACE.ice * (1 - edge * 0.2), 0, by, patch);
      } else if (now === ICE) {
        this.life[i] = Math.max(this.life[i], this.amount[i] >= SURFACE.contact ? SURFACE.ice : SURFACE.rime);
        this.touchTile(ix, iz);
      } else this.set(i, ICE, SURFACE.rimeAmount * amount, SURFACE.rime, 0, by, patch);
      r.painted++;
    });
    if (patch.cells === 0) this.dropPatch(patch);
  }

  /** #111: lightning bursts the ice in a disc: water where it lay. Returns how many cells. */
  thaw(x: number, z: number, radius: number, by: PaintSource): number {
    let n = 0;
    let patch: Patch | null = null;
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined || this.kind[i] !== ICE || this.amount[i] < SURFACE.contact) return;
      patch ??= this.patchFor('wet', x, z, radius, by.team);
      this.set(i, WET, 1, SURFACE.wet * 0.7, 0, by, patch);
      n++;
    });
    return n;
  }

  /** #101: ice laid straight onto the ground, water or no water (Glacier's foot). Fire there keeps burning. */
  glaze(x: number, z: number, radius: number, by: PaintSource): void {
    const patch = this.patchFor('ice', x, z, radius, by.team);
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slotAt(ix, iz);
      if (i >= 0 && this.kind[i] !== BURNING) this.set(i, ICE, 1, SURFACE.ice, 0, by, patch);
    });
    if (patch.cells === 0) this.dropPatch(patch);
  }

  /** Wind: clears steam in the disc and carries fire one ring further out. */
  private blow(x: number, z: number, radius: number, by: PaintSource): void {
    const r = this.result;
    let n = 0;
    let sx = 0;
    let sz = 0;
    let cleared = 0;
    // A cloud is light: wind drags the steam around its path along too.
    this.eachCell(x, z, radius + STEAM_DRAG, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined || this.steam[i] <= 0) return;
      this.steam[i] = 0;
      this.steamLife[i] = 0;
      cleared++;
      this.touchTile(ix, iz);
    });
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined) return;
      if (this.kind[i] === BURNING && n + 1 < this.spreadList.length) {
        this.spreadList[n++] = ix;
        this.spreadList[n++] = iz;
        sx += ix + 0.5;
        sz += iz + 0.5;
      }
    });
    r.disperse += cleared;
    if (n === 0) return;
    const cells = n / 2;
    const cx = (sx / cells) * this.cell;
    const cz = (sz / cells) * this.cell;
    const patch = this.patchFor('burning', cx, cz, radius, by.team);
    for (let k = 0; k < n; k += 2) {
      const from = this.slots.get(cellKey(this.spreadList[k], this.spreadList[k + 1]));
      if (from === undefined || this.kind[from] !== BURNING) continue;
      const heat = this.burn[from];
      // Fanned: the source burns a little longer too.
      this.life[from] = Math.max(this.life[from], SURFACE.burnRock);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const reach = dx * dx + dz * dz;
          if (reach === 0 || reach > 4) continue;
          const ix = this.spreadList[k] + dx;
          const iz = this.spreadList[k + 1] + dz;
          const wx = (ix + 0.5) * this.cell;
          const wz = (iz + 0.5) * this.cell;
          const known = this.slots.get(cellKey(ix, iz));
          if (known !== undefined && this.kind[known] !== NONE) continue;
          if (this.ground.water(wx, wz) > 0.5) continue;
          const i = this.slotAt(ix, iz);
          if (i < 0) continue;
          const life = SURFACE.burnRock + (SURFACE.burnGrass - SURFACE.burnRock) * this.ground.fuel(wx, wz);
          this.set(i, BURNING, reach <= 2 ? 0.9 : 0.65, life * 0.6, heat, by, patch);
          r.spread++;
        }
      }
    }
    r.x = cx;
    r.z = cz;
    if (patch.cells === 0) this.dropPatch(patch);
  }

  /** Void leaves bare ground; raised stone smothers what it stands on. */
  private wipe(x: number, z: number, radius: number, steam: boolean): void {
    const r = this.result;
    let gone = 0;
    this.eachCell(x, z, radius, (ix, iz) => {
      const i = this.slots.get(cellKey(ix, iz));
      if (i === undefined) return;
      if (this.kind[i] !== NONE || (steam && this.steam[i] > 0)) gone++;
      this.leavePatch(i);
      this.kind[i] = NONE;
      this.amount[i] = 0;
      this.life[i] = 0;
      if (steam) this.steam[i] = this.steamLife[i] = 0;
      this.touchTile(ix, iz);
    });
    if (steam) r.erase += gone;
    else r.smother += gone;
  }

  private addSteam(i: number, by: PaintSource): void {
    this.steam[i] = 1;
    this.steamLife[i] = SURFACE.steam;
    if (this.kind[i] === NONE) {
      this.owner[i] = by.owner;
      this.team[i] = by.team === 'dawn' ? 0 : 1;
    }
    this.touchTile(this.ix[i], this.iz[i]);
  }

  private set(i: number, kind: number, amount: number, life: number, burn: number, by: PaintSource, patch: Patch): void {
    const same = this.kind[i] === kind;
    this.kind[i] = kind;
    this.amount[i] = same ? Math.max(this.amount[i], amount) : amount;
    this.life[i] = same ? Math.max(this.life[i], life) : life;
    this.burn[i] = burn;
    this.owner[i] = by.owner;
    this.team[i] = by.team === 'dawn' ? 0 : 1;
    if (this.patchOf[i] !== patch.id) {
      this.leavePatch(i);
      if (kind !== NONE && GROUND[kind] === patch.kind) {
        this.patchOf[i] = patch.id;
        patch.cells++;
      }
    } else if (GROUND[kind] !== patch.kind) this.leavePatch(i);
    this.touchTile(this.ix[i], this.iz[i]);
  }

  /** The pool slot of a cell, making one if there is room (−1 when full). */
  private slotAt(ix: number, iz: number): number {
    const key = cellKey(ix, iz);
    const known = this.slots.get(key);
    if (known !== undefined) return known;
    if (this.count >= SURFACE.maxCells || Math.abs(ix) >= OFFSET || Math.abs(iz) >= OFFSET) return -1;
    const i = this.count++;
    this.slots.set(key, i);
    this.ix[i] = ix;
    this.iz[i] = iz;
    this.kind[i] = NONE;
    this.amount[i] = this.life[i] = this.burn[i] = this.steam[i] = this.steamLife[i] = 0;
    this.patchOf[i] = 0;
    return i;
  }

  private free(i: number): void {
    this.leavePatch(i);
    this.slots.delete(cellKey(this.ix[i], this.iz[i]));
    const last = --this.count;
    if (i === last) return;
    this.ix[i] = this.ix[last];
    this.iz[i] = this.iz[last];
    this.kind[i] = this.kind[last];
    this.amount[i] = this.amount[last];
    this.life[i] = this.life[last];
    this.burn[i] = this.burn[last];
    this.steam[i] = this.steam[last];
    this.steamLife[i] = this.steamLife[last];
    this.owner[i] = this.owner[last];
    this.team[i] = this.team[last];
    this.patchOf[i] = this.patchOf[last];
    this.slots.set(cellKey(this.ix[i], this.iz[i]), i);
  }

  /* Patches ------------------------------------------------------------ */

  private patchFor(kind: SurfaceKind, x: number, z: number, radius: number, team: TeamId): Patch {
    if (this.inLine && this.linePatch?.kind === kind) return this.linePatch;
    for (const p of this.patches) {
      if (this.inLine) break; // A line keeps its own patch.
      if (p.kind !== kind || p.team !== team || Math.hypot(p.x - x, p.z - z) > Math.max(p.radius, radius)) continue;
      p.radius = Math.min(16, Math.max(p.radius, radius, Math.hypot(p.x - x, p.z - z) + radius * 0.5));
      return p;
    }
    if (this.patches.length >= SURFACE.maxPatches) {
      // The oldest patch starts fading to make room.
      const oldest = this.patches[0];
      for (let i = 0; i < this.count; i++) {
        if (this.patchOf[i] !== oldest.id) continue;
        this.life[i] = Math.min(this.life[i], SURFACE.fade * 0.6);
        this.patchOf[i] = 0;
      }
      this.patches.shift();
    }
    const patch: Patch = { id: this.nextPatch++, kind, x, z, radius, cells: 0, team };
    this.patches.push(patch);
    if (this.inLine) this.linePatch = patch;
    return patch;
  }

  private leavePatch(i: number): void {
    const id = this.patchOf[i];
    if (id === 0) return;
    this.patchOf[i] = 0;
    for (let k = 0; k < this.patches.length; k++) {
      const p = this.patches[k];
      if (p.id !== id) continue;
      if (--p.cells <= 0) this.patches.splice(k, 1);
      return;
    }
  }

  private dropPatch(patch: Patch): void {
    if (this.inLine) return;
    const k = this.patches.indexOf(patch);
    if (k >= 0) this.patches.splice(k, 1);
  }

  /* Time --------------------------------------------------------------- */

  /** Advance; fixed steps of `SURFACE.step`. */
  update(dt: number): void {
    this.acc += Math.max(0, Math.min(dt, 0.5));
    while (this.acc >= SURFACE.step - 1e-9) {
      this.acc -= SURFACE.step;
      this.advance(SURFACE.step);
    }
  }

  private advance(step: number): void {
    for (let i = this.count - 1; i >= 0; i--) {
      if (this.steamLife[i] > 0) {
        this.steamLife[i] -= step;
        if (this.steamLife[i] < SURFACE.fade) this.touchTile(this.ix[i], this.iz[i]);
        if (this.steamLife[i] <= 0) this.steam[i] = this.steamLife[i] = 0;
      }
      if (this.kind[i] !== NONE) {
        this.life[i] -= step;
        if (this.life[i] < SURFACE.fade) this.touchTile(this.ix[i], this.iz[i]);
        if (this.life[i] <= 0) {
          const wasIce = this.kind[i] === ICE && this.amount[i] >= SURFACE.contact;
          this.leavePatch(i);
          if (wasIce && this.ground.water((this.ix[i] + 0.5) * this.cell, (this.iz[i] + 0.5) * this.cell) <= 0.5) {
            // Thawing ice leaves a thin, short puddle.
            this.kind[i] = WET;
            this.amount[i] = 0.6;
            this.life[i] = SURFACE.melt * 0.6;
          } else {
            this.kind[i] = NONE;
            this.amount[i] = this.life[i] = 0;
          }
        }
      }
      if (this.kind[i] === NONE && this.steam[i] <= 0) this.free(i);
    }
  }

  private touchTile(ix: number, iz: number): void {
    this.version++;
    const tx = Math.floor((ix * this.cell) / TILE);
    const tz = Math.floor((iz * this.cell) / TILE);
    for (let k = this.dirtyCount - 1; k >= 0; k--) if (this.dirty[k * 2] === tx && this.dirty[k * 2 + 1] === tz) return;
    if (this.dirtyCount >= MAX_DIRTY) return;
    this.dirty[this.dirtyCount * 2] = tx;
    this.dirty[this.dirtyCount * 2 + 1] = tz;
    this.dirtyCount++;
  }

  /** Report every live tile again (a view just took over). */
  touchAll(): void {
    for (let i = 0; i < this.count; i++) this.touchTile(this.ix[i], this.iz[i]);
  }

  /** Hand every changed 8 m tile to `visit` (grown by a cell: samples are smooth) and forget them. */
  flushDirty(visit: (minX: number, minZ: number, maxX: number, maxZ: number) => void): number {
    const n = this.dirtyCount;
    this.dirtyCount = 0;
    const m = this.cell;
    for (let k = 0; k < n; k++) {
      const x = this.dirty[k * 2] * TILE;
      const z = this.dirty[k * 2 + 1] * TILE;
      visit(x - m, z - m, x + TILE + m, z + TILE + m);
    }
    return n;
  }

  /* Queries ------------------------------------------------------------ */

  private shown(i: number): number {
    const l = this.life[i];
    return l >= SURFACE.fade ? this.amount[i] : (this.amount[i] * l) / SURFACE.fade;
  }

  private shownSteam(i: number): number {
    const l = this.steamLife[i];
    return l >= SURFACE.fade ? this.steam[i] : (this.steam[i] * l) / SURFACE.fade;
  }

  sample(x: number, z: number, out: SurfaceSample = { burning: 0, wet: 0, ice: 0, steam: 0 }): SurfaceSample {
    out.burning = out.wet = out.ice = out.steam = 0;
    if (this.count === 0) return out;
    const fx = x / this.cell - 0.5;
    const fz = z / this.cell - 0.5;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    for (let k = 0; k < 4; k++) {
      const i = this.slots.get(cellKey(ix + (k & 1), iz + (k >> 1)));
      if (i === undefined) continue;
      const w = ((k & 1) === 0 ? 1 - u : u) * (k >> 1 === 0 ? 1 - v : v);
      const kind = this.kind[i];
      if (kind === BURNING) out.burning += this.shown(i) * w;
      else if (kind === WET) out.wet += this.shown(i) * w;
      else if (kind === ICE) out.ice += this.shown(i) * w;
      if (this.steam[i] > 0) out.steam += this.shownSteam(i) * w;
    }
    return out;
  }

  /**
   * The ground surface acting on someone standing at (x, z), or `kind: null`.
   * Streams, ponds and the lake count as wet. The result object is reused.
   */
  contact(x: number, z: number): SurfaceContact {
    const at = this.at;
    at.kind = null;
    at.amount = 0;
    at.burn = 0;
    at.owner = 0;
    at.team = 'dawn';
    at.natural = false;
    const i = this.slots.get(cellKey(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (i !== undefined && this.kind[i] !== NONE) {
      const amount = this.shown(i);
      if (amount >= SURFACE.contact * 0.98) {
        at.kind = GROUND[this.kind[i]];
        at.amount = amount;
        at.burn = this.burn[i];
        at.owner = this.owner[i];
        at.team = this.team[i] === 0 ? 'dawn' : 'hollow';
        return at;
      }
    }
    if (this.ground.water(x, z) > 0.5) {
      at.kind = 'wet';
      at.amount = 1;
      at.natural = true;
    }
    return at;
  }

  steamAt(x: number, z: number): number {
    const i = this.slots.get(cellKey(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    return i === undefined || this.steam[i] <= 0 ? 0 : this.shownSteam(i);
  }

  /** Is there enough steam between two points to lose sight of someone? */
  sightBlocked(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.count === 0) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / this.cell));
    let depth = 0;
    for (let i = 0; i <= n; i++) {
      depth += this.steamAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
      if (depth >= 1.6) return true;
    }
    return false;
  }

  /** Wet cells inside a disc, for ice spikes. Writes centres (x, z) into `out`; returns how many. */
  wetCells(x: number, z: number, radius: number, out: Float32Array): number {
    let n = 0;
    this.eachCell(x, z, radius, (ix, iz) => {
      if (n * 2 + 1 >= out.length) return;
      const cx = (ix + 0.5) * this.cell;
      const cz = (iz + 0.5) * this.cell;
      const i = this.slots.get(cellKey(ix, iz));
      const wet = i !== undefined && this.kind[i] === WET && this.shown(i) >= 0.3;
      if (!wet && !(this.ground.water(cx, cz) > 0.5 && (i === undefined || this.kind[i] === NONE))) return;
      out[n * 2] = cx;
      out[n * 2 + 1] = cz;
      n++;
    });
    return n;
  }

  /**
   * #101: the pool of water that reaches within `reach` of (x, z): every wet cell
   * joined to it (diagonals too), nearest first by steps. Painted water only: a
   * lake is nobody's pool. Writes centres into `out`; returns how many.
   */
  pool(x: number, z: number, reach: number, out: Float32Array): number {
    const seen = new Set<number>();
    let n = 0;
    const take = (ix: number, iz: number): void => {
      const key = cellKey(ix, iz);
      if (n * 2 + 1 >= out.length || seen.has(key)) return;
      const i = this.slots.get(key);
      if (i === undefined || this.kind[i] !== WET || this.shown(i) < 0.3) return;
      seen.add(key);
      out[n * 2] = (ix + 0.5) * this.cell;
      out[n * 2 + 1] = (iz + 0.5) * this.cell;
      n++;
    };
    this.eachCell(x, z, Math.max(reach, this.cell), take);
    for (let k = 0; k < n; k++) {
      const ix = Math.floor(out[k * 2] / this.cell);
      const iz = Math.floor(out[k * 2 + 1] / this.cell);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) take(ix + dx, iz + dz);
    }
    return n;
  }

  /** Every live cell (stand-in views, tests). */
  forEachCell(visit: (x: number, z: number, kind: SurfaceKind | null, amount: number, steam: number) => void): void {
    for (let i = 0; i < this.count; i++) {
      visit((this.ix[i] + 0.5) * this.cell, (this.iz[i] + 0.5) * this.cell, GROUND[this.kind[i]], this.kind[i] === NONE ? 0 : this.shown(i), this.steam[i] > 0 ? this.shownSteam(i) : 0);
    }
  }

  clear(): void {
    for (let i = 0; i < this.count; i++) this.touchTile(this.ix[i], this.iz[i]);
    this.slots.clear();
    this.count = 0;
    this.patches.length = 0;
    this.acc = 0;
    this.version++;
  }
}
