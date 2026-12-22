import { soupBounds, soupVolume, type Soup } from './Slicer';
import { addMember, buildSupportGraph, solve, type MemberBox, type SupportGraph } from './Structure';
import { interiorOf, type Interior, type Piece, type SliceField } from './SliceField';

/**
 * Buildings that come apart (#22). A hut stays one prop mesh until a blow
 * would break one of its members; then it is promoted into members (one
 * fixed piece per `MeshBuilder` part) held up by a support graph. Destroyed
 * members shatter; what loses its support creaks, sags and falls.
 */

export interface BuildingHooks {
  /** A joint gives (dust, creak); `big` for a roof or a whole wall. */
  creak?(x: number, y: number, z: number, big: boolean): void;
  /** First member broke: the prop is now pieces. */
  promoted?(): void;
}

interface Timer {
  node: number;
  t: number;
  kind: 'fall' | 'sag';
}

interface Building {
  index: number;
  hooks: BuildingHooks;
  parts: Soup[] | null;
  boxes: MemberBox[];
  interiors: Interior[];
  hp: number[];
  graph: SupportGraph | null;
  members: Array<Piece | null>;
  alive: boolean[];
  scheduled: boolean[];
  sagged: boolean[];
  timers: Timer[];
  cx: number;
  cz: number;
}

const DENSITY: Record<Interior, number> = { wood: 0.65, stone: 2.4, thatch: 0.3, foliage: 0.2, earth: 1.6, hollow: 1.1, ice: 0.9 };
const MEMBER_HP: Record<Interior, number> = { wood: 20, stone: 30, thatch: 26, foliage: 10, earth: 26, hollow: 10, ice: 10 };
/**
 * One blow counts at most this much against members: whatever a high-level
 * art deals, a Starfall blows out the side it lands on (≈2 m), not the hut.
 */
const BLOW_CAP = 70;
/** Seconds between losing support and falling (a creak), min + random span. */
const CREAK_MIN = 0.1;
const CREAK_SPAN = 0.3;
/** A sagging member hangs on this long before it goes. */
const SAG_HOLD = 0.55;
const SAG_ANGLE = 0.14;

function splitParts(world: Soup): Soup[] {
  const out: Soup[] = [];
  const P = world.parts;
  for (let i = 0; i < P.length; i += 2) {
    const start = P[i];
    const count = P[i + 1];
    if (count < 3) continue;
    out.push({
      positions: world.positions.slice(start * 3, (start + count) * 3),
      colors: world.colors.slice(start * 3, (start + count) * 3),
      parts: Int32Array.of(0, count),
    });
  }
  return out;
}

function meanColour(soup: Soup): [number, number, number] {
  const C = soup.colors;
  let r = 0;
  let g = 0;
  let b = 0;
  const n = C.length / 3 || 1;
  for (let i = 0; i < C.length; i += 3) {
    r += C[i];
    g += C[i + 1];
    b += C[i + 2];
  }
  return [r / n, g / n, b / n];
}

export class Structures {
  private readonly buildings = new Map<number, Building>();
  private readonly owner = new Map<Piece, { b: Building; node: number }>();
  private random = 0x2468ace;
  /** Timing (ms) of the last / worst blow (promotion + shatters). */
  readonly timing = { last: 0, max: 0, promote: 0 };

  constructor(
    private readonly field: SliceField,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    field.structural = (index) => this.membersOf(index);
    field.onSplit = (old, below, above) => this.split(old, below, above);
    field.onRemove = (piece) => this.removed(piece);
  }

  /** A slice source that is a building (`fallback` interior for unclear parts). */
  register(index: number, x: number, z: number, hooks: BuildingHooks = {}): void {
    this.buildings.set(index, {
      index,
      hooks,
      parts: null,
      boxes: [],
      interiors: [],
      hp: [],
      graph: null,
      members: [],
      alive: [],
      scheduled: [],
      sagged: [],
      timers: [],
      cx: x,
      cz: z,
    });
  }

  has(index: number): boolean {
    return this.buildings.has(index);
  }

  /**
   * A blow at `impact` (falloff over `reach` m). Members whose hp runs out
   * shatter (thatch bursts to dust); the rest of the building re-solves.
   * Returns the members destroyed.
   */
  damage(index: number, impact: { x: number; y: number; z: number }, reach: number, amount: number, force: number): number {
    const b = this.buildings.get(index);
    const t0 = performance.now();
    if (!b || !this.prepare(b)) return 0;
    const dead: number[] = [];
    amount = Math.min(amount, BLOW_CAP);
    for (let k = 0; k < b.boxes.length; k++) {
      if (!b.alive[k] || b.scheduled[k]) continue;
      const box = b.boxes[k];
      const piece = b.members[k];
      if (piece) {
        const bounds = this.field.pieceBounds(piece);
        box.min[0] = bounds[0];
        box.min[1] = bounds[1];
        box.min[2] = bounds[2];
        box.max[0] = bounds[3];
        box.max[1] = bounds[4];
        box.max[2] = bounds[5];
      }
      const dx = Math.max(box.min[0] - impact.x, 0, impact.x - box.max[0]);
      const dy = Math.max(box.min[1] - impact.y, 0, impact.y - box.max[1]);
      const dz = Math.max(box.min[2] - impact.z, 0, impact.z - box.max[2]);
      const d = Math.hypot(dx, dy, dz);
      const range = reach + 0.8;
      if (d >= range) continue;
      // Big members (a whole roof, the footing) shrug off a local blow.
      const extent = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]);
      const dmg = amount * Math.pow(1 - d / range, 1.3) * Math.min(1, 1.8 / Math.max(1.8, extent));
      b.hp[k] -= dmg;
      if (b.hp[k] <= 0) dead.push(k);
    }
    if (dead.length === 0) return 0;
    const t1 = performance.now();
    if (!b.graph) this.promote(b);
    this.timing.promote = performance.now() - t1;
    for (const k of dead) this.destroy(b, k, impact, force);
    this.evaluate(b);
    this.timing.last = performance.now() - t0;
    this.timing.max = Math.max(this.timing.max, this.timing.last);
    return dead.length;
  }

  update(dt: number): void {
    for (const b of this.buildings.values()) {
      if (b.timers.length === 0) continue;
      for (let i = b.timers.length - 1; i >= 0; i--) {
        const timer = b.timers[i];
        timer.t -= dt;
        if (timer.t > 0) continue;
        b.timers.splice(i, 1);
        if (timer.kind === 'sag') this.sag(b, timer.node);
        else this.fall(b, timer.node);
      }
    }
  }

  /** Reset world: every building whole and unpromoted (the field restores the props). */
  reset(): void {
    this.owner.clear();
    for (const b of this.buildings.values()) {
      b.graph = null;
      b.members = [];
      b.alive = [];
      b.scheduled = [];
      b.sagged = [];
      b.timers.length = 0;
      // Re-read from the restored prop on the next blow.
      b.parts = null;
      b.boxes = [];
      b.interiors = [];
      b.hp = [];
    }
  }

  /** Forget one building's members (#24 region restore); its prop stands again. */
  resetOne(index: number): void {
    const b = this.buildings.get(index);
    if (!b) return;
    for (const [piece, o] of this.owner) if (o.b === b) this.owner.delete(piece);
    b.graph = null;
    b.members = [];
    b.alive = [];
    b.scheduled = [];
    b.sagged = [];
    b.timers.length = 0;
    b.parts = null;
    b.boxes = [];
    b.interiors = [];
    b.hp = [];
  }

  /** Debug view: members per building. */
  info(): Array<{ index: number; x: number; z: number; promoted: boolean; members: number; standing: number; falling: number; top: number; tops: number[] }> {
    const out: Array<{ index: number; x: number; z: number; promoted: boolean; members: number; standing: number; falling: number; top: number; tops: number[] }> = [];
    for (const b of this.buildings.values()) {
      let standing = 0;
      // Height of the highest standing member above the ground (the roof line).
      let top = -1;
      const tops: number[] = [];
      const ground = this.groundAt(b.cx, b.cz);
      for (let k = 0; k < b.alive.length; k++) {
        const m = b.members[k];
        if (!b.alive[k] || !m) continue;
        standing++;
        const t = this.field.pieceBounds(m)[4] - ground;
        top = Math.max(top, t);
        tops.push(Math.round(t * 100) / 100);
      }
      out.push({ index: b.index, x: b.cx, z: b.cz, promoted: b.graph !== null, members: b.alive.length, standing, falling: b.timers.length, top: Math.round(top * 100) / 100, tops: tops.sort((a, c) => c - a).slice(0, 5) });
    }
    return out;
  }

  /* ---------------------------------------------------------------- */

  private next(): number {
    let t = (this.random = (this.random + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private maxHp(b: Building, k: number): number {
    const box = b.boxes[k];
    const volume = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]);
    return MEMBER_HP[b.interiors[k]] * Math.min(1.6, Math.max(0.5, Math.cbrt(volume)));
  }

  /** Parts, boxes and hp from the standing prop (once). */
  private prepare(b: Building): boolean {
    if (b.parts) return true;
    if (this.field.isPromoted(b.index)) return false;
    const world = this.field.sourceSoup(b.index);
    if (!world) return false;
    b.parts = splitParts(world);
    b.boxes = b.parts.map((soup) => {
      const bounds = soupBounds(soup);
      return {
        min: [bounds[0], bounds[1], bounds[2]] as [number, number, number],
        max: [bounds[3], bounds[4], bounds[5]] as [number, number, number],
        mass: Math.abs(soupVolume(soup)),
      };
    });
    b.interiors = b.parts.map((soup) => {
      const [r, g, bl] = meanColour(soup);
      return interiorOf(r, g, bl, 'wood');
    });
    b.boxes.forEach((box, k) => (box.mass *= DENSITY[b.interiors[k]]));
    b.hp = b.boxes.map((_, k) => this.maxHp(b, k));
    b.alive = b.boxes.map(() => true);
    b.scheduled = b.boxes.map(() => false);
    b.sagged = b.boxes.map(() => false);
    b.members = b.boxes.map(() => null);
    return true;
  }

  private promote(b: Building): void {
    if (!b.parts) return;
    this.field.promoteSource(b.index);
    b.members = [];
    b.alive = [];
    b.scheduled = [];
    b.sagged = [];
    for (let k = 0; k < b.parts.length; k++) {
      const p = b.parts[k];
      const piece = this.field.addMember({ positions: p.positions.slice(), colors: p.colors.slice(), parts: p.parts }, b.interiors[k]);
      b.members.push(piece);
      b.alive.push(piece !== null);
      b.scheduled.push(false);
      b.sagged.push(false);
      if (piece) this.owner.set(piece, { b, node: k });
    }
    b.graph = buildSupportGraph(b.boxes, this.groundAt(b.cx, b.cz));
    b.hooks.promoted?.();
  }

  private membersOf(index: number): Piece[] | null {
    const b = this.buildings.get(index);
    if (!b) return null;
    if (!b.graph) {
      if (!this.prepare(b)) return null;
      this.promote(b);
    }
    const out: Piece[] = [];
    for (let k = 0; k < b.members.length; k++) {
      const m = b.members[k];
      if (m && b.alive[k]) out.push(m);
    }
    return out;
  }

  private destroy(b: Building, k: number, impact: { x: number; y: number; z: number }, force: number): void {
    const piece = b.members[k];
    b.alive[k] = false;
    b.members[k] = null;
    if (!piece) return;
    this.owner.delete(piece);
    if (piece.interior === 'thatch' || piece.interior === 'foliage' || piece.volume < 0.06) this.field.dropPiece(piece, true);
    else this.field.queueShatter(piece, impact, force);
  }

  private evaluate(b: Building): void {
    const graph = b.graph;
    if (!graph) return;
    const verdict = solve(graph, b.alive);
    for (const k of verdict.unsupported) {
      if (b.scheduled[k]) continue;
      b.scheduled[k] = true;
      // Severed tops (no supports of their own) go at once; the rest creak first.
      const t = graph.initialSupports[k] === 0 && !graph.anchored[k] ? 0.02 : CREAK_MIN + this.next() * CREAK_SPAN;
      b.timers.push({ node: k, t, kind: 'fall' });
    }
    for (const list of [verdict.overloaded, verdict.sagging]) {
      for (const k of list) {
        if (b.scheduled[k]) continue;
        b.scheduled[k] = true;
        b.timers.push({ node: k, t: 0.05 + this.next() * 0.1, kind: 'sag' });
      }
    }
  }

  /** Tilt toward the lost supports (with everything resting on it), then let go. */
  private sag(b: Building, k: number): void {
    const graph = b.graph;
    const piece = b.members[k];
    if (!graph || !piece || !b.alive[k]) return;
    if (!b.sagged[k]) {
      b.sagged[k] = true;
      const bounds = this.field.pieceBounds(piece);
      const mx = (bounds[0] + bounds[3]) * 0.5;
      const mz = (bounds[2] + bounds[5]) * 0.5;
      // Where it is still held: the centre of its live supports (or below itself).
      let sx = 0;
      let sz = 0;
      let n = 0;
      for (const j of graph.supports[k]) {
        const m = b.members[j];
        if (!m || !b.alive[j]) continue;
        sx += m.mesh.position.x;
        sz += m.mesh.position.z;
        n++;
      }
      let dx = n > 0 ? mx - sx / n : mx - b.cx;
      let dz = n > 0 ? mz - sz / n : mz - b.cz;
      const l = Math.hypot(dx, dz);
      if (l < 1e-3) {
        dx = 1;
        dz = 0;
      } else {
        dx /= l;
        dz /= l;
      }
      // Pivot on the held side, at its underside; the far side drops.
      const half = Math.max(bounds[3] - bounds[0], bounds[5] - bounds[2]) * 0.5;
      const px = mx - dx * half;
      const pz = mz - dz * half;
      const py = bounds[1];
      const carried = this.dependents(b, k);
      for (const j of [k, ...carried]) {
        const m = b.members[j];
        if (m && b.alive[j]) this.field.tilt(m, px, py, pz, dz, 0, -dx, SAG_ANGLE);
      }
      b.hooks.creak?.(px, py, pz, true);
    }
    b.timers.push({ node: k, t: SAG_HOLD + this.next() * 0.3, kind: 'fall' });
  }

  /** Members resting on k, transitively. */
  private dependents(b: Building, k: number): number[] {
    const graph = b.graph;
    if (!graph) return [];
    const out: number[] = [];
    const seen = new Set<number>([k]);
    const queue = [k];
    while (queue.length > 0) {
      const j = queue.shift()!;
      for (let i = 0; i < graph.supports.length; i++) {
        if (seen.has(i) || !b.alive[i] || !graph.supports[i].includes(j)) continue;
        seen.add(i);
        out.push(i);
        queue.push(i);
      }
    }
    return out;
  }

  private fall(b: Building, k: number): void {
    const piece = b.members[k];
    if (!piece || !b.alive[k]) return;
    b.alive[k] = false;
    b.members[k] = null;
    this.owner.delete(piece);
    const p = piece.mesh.position;
    // A nudge outward from the building and a slow turn: it caves, not explodes.
    let ox = p.x - b.cx;
    let oz = p.z - b.cz;
    const l = Math.hypot(ox, oz) || 1;
    ox /= l;
    oz /= l;
    const push = 0.4 + this.next() * 0.6;
    this.field.release(piece, ox * push, 0, oz * push, (this.next() - 0.5) * 0.8, (this.next() - 0.5) * 0.4, (this.next() - 0.5) * 0.8);
    b.hooks.creak?.(p.x, p.y - piece.height * 0.5, p.z, piece.volume > 1.5);
    this.evaluate(b);
  }

  private split(old: Piece, below: Piece | null, above: Piece | null): void {
    const o = this.owner.get(old);
    if (!o) {
      // Not a building member (anymore): halves are loose.
      for (const half of [below, above]) if (half) this.field.release(half, 0, 0, 0, 0, 0, 0);
      return;
    }
    const { b, node } = o;
    const graph = b.graph;
    this.owner.delete(old);
    if (!graph) return;
    if (below) {
      b.members[node] = below;
      this.owner.set(below, { b, node });
    } else {
      b.alive[node] = false;
      b.members[node] = null;
    }
    if (above) {
      const total = (below?.volume ?? 0) + above.volume || 1;
      const mass = graph.mass[node] * (above.volume / total);
      const bottom = above.mesh.position.y - above.height * 0.5;
      const top = addMember(graph, mass, bottom, [], false, mass * 2);
      b.members.push(above);
      b.alive.push(true);
      b.scheduled.push(false);
      b.sagged.push(false);
      b.hp.push(MEMBER_HP[above.interior]);
      b.boxes.push({ min: [0, 0, 0], max: [0, 0, 0], mass });
      this.owner.set(above, { b, node: top });
      // What rested on the old member's top now rests on the severed half.
      for (let i = 0; i < graph.supports.length; i++) {
        if (i === top) continue;
        const list = graph.supports[i];
        const at = list.indexOf(node);
        if (at >= 0 && graph.bottom[i] >= bottom - 0.3) list[at] = top;
      }
    }
    this.evaluate(b);
  }

  private removed(piece: Piece): void {
    const o = this.owner.get(piece);
    if (!o) return;
    this.owner.delete(piece);
    o.b.alive[o.node] = false;
    o.b.members[o.node] = null;
    this.evaluate(o.b);
  }
}
