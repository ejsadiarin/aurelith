/**
 * The element rules at work (#77): owns the surfaces, the shots in flight, the
 * raised cover and everyone's statuses, and is the one object the casts, the
 * enemies and the views talk to.
 *
 * A cast makes one call at its release or impact:
 *  - `launch` / `at`: something flies; damage scheduled along it asks what is left
 *  - `beam`: an instant line; says where it was stopped
 *  - `blast`: something goes off: marks the ground, meets shots, strikes cover
 *  - `mark` / `markLine`: only the ground
 * `onHit` runs inside the one place every blow passes (`applyHit`).
 */
import { slashMeets, type Slash } from '../cleave';
import * as THREE from 'three';
import type { Enemy, EnemyManager, HitWeight } from '../../game/Enemies';
import type { SliceField } from '../../destruction/SliceField';
import type { Physics } from '../../physics/Physics';
import { ClashField, resolveClash, shotStrength, type BeamResult, type ClashSide, type ClashVerdict, type LaunchSpec, type Shot, type ShotKind } from './clash';
import { CoverBodies } from './CoverBodies';
import { FROST, glacierSpecs } from '../frost';
import { DUEL } from '../../game/fighter';
import { bastionArc, COVER, CoverField, type Cover, type CoverSegment, type RaiseOptions, type SegmentSpec } from './CoverField';
import { DebugSurfaceView } from './DebugSurfaceView';
import { BOSS, createEffects, createElementState, hasStatus, HERO_TRAITS, isHeld, NORMAL, STATUS, statusSlow, stepElements, STURDY, type ElementEvent, type ElementState, type ElementTraits } from './status';
import { StatusChips } from './StatusChips';
import { SURFACE, SurfaceField, type PaintResult, type PaintSource } from './SurfaceField';
import type { ReactionHow, SurfaceView } from './surfaceView';
import { REACTIONS } from './reactions';
import { attackOf, ECLIPSE_POWER, EDGES, ENEMY_ELEMENTS, powerOf, TAKES_EDGE, type EdgeElement, type ElementAttack, type EnemyAttackId } from './table';
import { HERO_OWNER, STATUS_IDS, type ElementId, type OwnerId, type ReactionId, type StatusId, type TeamId } from './types';

export interface ElementHost {
  readonly scene: THREE.Scene;
  readonly enemies: EnemyManager;
  readonly heroPos: THREE.Vector3;
  physics(): Physics;
  slices(): SliceField;
  heightAt(x: number, z: number): number;
  /** 0 bare rock … 1 grass. */
  fuel(x: number, z: number): number;
  /** 0 dry … 1 in water. */
  water(x: number, z: number): number;
  classId(): string;
  spellPower(): number;
  /** Seeded game randomness. */
  random(): number;
  /** One of the hero's reaction arcs lands. */
  strike(enemy: Enemy, amount: number, source: string, weight: HitWeight): void;
  /** Damage over time on an enemy (no feedback, no knockback). */
  burnEnemy(enemy: Enemy, amount: number): void;
  /** Damage over time on the hero, as a share of its vitality. Never kills. */
  burnHero(share: number): void;
  /** Run something a moment later on the combat timeline. */
  later(seconds: number, run: () => void): void;
  /** Callout over a target; null is the hero. */
  callout(enemy: Enemy | null, text: string): void;
  /** Something of the rules' own is heard: a wall going, ice breaking. */
  sound(kind: 'wall' | 'ice', x: number, y: number, z: number): void;
  /** #105: a reaction's own cue. */
  reactionSound(cue: string, x: number, y: number, z: number): void;
  /** Callout over a place. */
  calloutAt(x: number, y: number, z: number, text: string): void;
}

/** #104: the hero's standing defences, as shots and arts meet them (`WardArts`). */
export interface WardRules {
  /** A hostile shot moves on to `to`: may slow or turn it. False: it is stopped here. */
  shot(shot: Shot, to: { x: number; y: number; z: number }): boolean;
  /** An art of real strength runs from a to b, `radius` wide (a = b: a blast). */
  art(element: ElementId, ax: number, az: number, bx: number, bz: number, radius: number): void;
  /** #257: a Cleave goes from a to b: what stands in its way is cut down. */
  sever(ax: number, az: number, bx: number, bz: number, radius: number): void;
  /** The way round a barrier that holds this walker, or null. */
  detour(from: { x: number; y: number; z: number }, tx: number, tz: number, radius: number): { x: number; z: number } | null;
}

const HERO_CALLOUT: Readonly<Partial<Record<StatusId, string>>> = { burning: 'BURNING', soaked: 'SOAKED', chilled: 'CHILLED' };

export const ELEMENT_TUNING = {
  /** Burning ground's damage per second, in the caster's spellpower. */
  groundBurn: 0.045,
  /** Whoever stands in a surface feels it this often (s). */
  contactEvery: 0.2,
  /** Hero's fire: share of vitality per second, and its gentler slows. */
  heroBurn: 0.012,
  heroSoaked: 0.94,
  heroChilled: 0.88,
  /** The Warden's scorched ground, for enemies (damage per second). */
  hostileBurn: 4,
  /** The same callout rests this long (s). */
  calloutRest: 0.6,
  /** Bastion lifts whoever stands on it this far off, for this many spellpower. */
  bastionSP: 0.8,
  /** A ground telegraph can be answered by a blast from this progress on. */
  counterFrom: 0.5,
  /** Blasts weaker than this never answer one. */
  counterPower: 2.5,
  /** #101: a pool this large (cells) takes lightning, or cold, through all of it. */
  poolCells: 12,
  /** Lightning in a pool: damage to everyone standing in it (spellpower), and the wait for the next (s). */
  poolShock: 0.7,
  poolRest: 0.8,
  /** Cold runs through a pool this fast (m/s), and this far. */
  poolFreeze: 14,
  poolReach: 11,
} as const;

const _view = { x: 0, y: 0, z: 0 };
const _from = { x: 0, y: 0, z: 0 };
const _way = { x: 0, z: 0 };
const _wet = new Float32Array(400);
const _pool = new Float32Array(900);
const _surface = { burning: 0, wet: 0, ice: 0, steam: 0 };

/** #82: a second fighter's rules over the first one's ground, walls and shots. */
export interface ElementSide {
  /** Whose surfaces, cover, clashes and views are shared. */
  readonly system: ElementSystem;
  readonly owner: OwnerId;
  readonly team: TeamId;
}

export class ElementSystem {
  readonly surfaces: SurfaceField;
  readonly cover: CoverField;
  readonly clash: ClashField;
  readonly bodies: CoverBodies;
  readonly chips: StatusChips;
  readonly hero: ElementState = createElementState();
  readonly owner: OwnerId;
  readonly team: TeamId;
  /** #82: the other fighter's rules while a duel runs: their walls answer to them, their defences meet these shots. */
  foe: ElementSystem | null = null;
  /** #82: what a fighter's blow landing on this hero right now carries (their wards ask). */
  struckBy: ElementAttack | null = null;
  /** Movement multiplier of the hero's statuses. */
  heroSlow = 1;
  /** #104: set once the hero has a defence of that kind. */
  wards: WardRules | null = null;
  /** Reactions so far, by id (harness). */
  readonly counts: Record<string, number> = {};
  private ownView: SurfaceView;
  private readonly standIn: DebugSurfaceView;
  private readonly fx = createEffects();
  private readonly tickEvent: Extract<ElementEvent, { type: 'tick' }> = { type: 'tick', dt: 0 };
  private readonly touchEvent: Extract<ElementEvent, { type: 'touch' }> = { type: 'touch', surface: 'wet', burn: 0, owner: 0, team: 'dawn' };
  private readonly by: PaintSource;
  private readonly rain: Extract<ElementEvent, { type: 'touch' }>;
  private readonly verdict: ClashVerdict = { outcome: 'burst', reaction: null, a: 0, b: 0, power: 0 };
  private readonly side: ClashSide = { power: 0, element: 'aether' };
  private contactTimer = 0;
  private clock = 0;
  private readonly calloutAt = new Map<string, number>();
  private readonly heardAt = new Map<ReactionId, number>();
  private readonly how: ReactionHow = { element: 'aether', dx: 0, dz: 1, target: false, line: false, chained: false, fromX: 0, fromY: 0, fromZ: 0 };
  /** The enemy attack now landing on the hero: its element applies if it hurts. */
  private incoming: EnemyAttackId | null = null;
  private readonly flush = (minX: number, minZ: number, maxX: number, maxZ: number): void => this.view.onChanged(minX, minZ, maxX, maxZ, this.surfaces);

  constructor(private readonly host: ElementHost, private readonly half: ElementSide | null = null) {
    this.owner = half?.owner ?? HERO_OWNER;
    this.team = half?.team ?? 'dawn';
    this.by = { owner: this.owner, team: this.team, burn: 0 };
    this.rain = { type: 'touch', surface: 'wet', burn: 0, owner: this.owner, team: this.team };
    if (half) {
      const { surfaces, cover, clash, bodies, chips, standIn } = half.system;
      this.surfaces = surfaces;
      this.cover = cover;
      this.clash = clash;
      this.bodies = bodies;
      this.chips = chips;
      this.standIn = this.ownView = standIn;
      host.enemies.elements = this;
      return;
    }
    this.cover = new CoverField();
    this.chips = new StatusChips();
    this.surfaces = new SurfaceField({ fuel: (x, z) => host.fuel(x, z), water: (x, z) => host.water(x, z) });
    this.bodies = new CoverBodies(this.cover, { physics: () => host.physics(), slices: () => host.slices() });
    this.standIn = new DebugSurfaceView(this.surfaces, (x, z) => host.heightAt(x, z));
    this.ownView = this.standIn;
    this.cover.onRaise = (cover) => {
      this.bodies.raise(cover);
      this.view.onCover('raise', cover);
    };
    this.cover.onLift = (cover) => {
      this.bodies.lift(cover);
      this.view.onCover('raise', cover);
    };
    this.cover.onHit = (cover) => this.view.onCover('hit', cover);
    this.cover.onBreak = (cover, segment, fromX, fromZ, power, quiet) => {
      if (!quiet && cover.kind === 'ice' && cover.by === 'solar') {
        this.raiserOf(cover).melted(segment);
        return;
      }
      // #101: stone goes through ice and drives the pieces on (Stonebreaker sees to its own).
      if (!quiet && cover.by === 'stone' && segment.look === 'glacier' && !this.bodies.push) this.raiserOf(cover).onIceBurst?.(segment, fromX, fromZ);
      this.bodies.break(segment, fromX, fromZ, power, quiet);
      this.view.onCover('break', cover);
      if (!quiet) host.sound(cover.kind === 'stone' ? 'wall' : 'ice', segment.x, segment.y + 1, segment.z);
    };
    this.clash = new ClashField(this.cover, {
      onClash: (v, x, y, z, a, b) => {
        this.view.onClash(v.outcome, put(x, y, z), a.element, b.element, v.power);
        // An elemental pair has its reaction's own sound.
        if (!v.reaction) host.reactionSound('skills:meet', x, y, z);
        if (v.reaction) this.react(v.reaction, x, y, z, 1.2 + v.power * 0.15, this.came(a.element, x, z));
        // Fire and water meeting in the air leave a cloud; ice falls as a puddle.
        if (v.reaction === 'steam') this.surfaces.cloud(x, z, 1.6 + v.power * 0.15, this.by);
      },
      onWall: (outcome, x, y, z, element, cover, _segment, power) => this.view.onClash(outcome, put(x, y, z), element, cover.kind === 'stone' ? 'stone' : 'iceWall', power),
    });
    this.clash.onBeamBroken = (owner) => host.enemies.breakEclipse(owner);
    host.scene.add(this.bodies.group, this.standIn.group, this.chips.mesh);
    host.enemies.elements = this;
  }

  private get view(): SurfaceView {
    return this.half ? this.half.system.view : this.ownView;
  }

  /** The one whose skill raised that wall. */
  private raiserOf(cover: Cover): ElementSystem {
    return this.foe && cover.owner === this.foe.owner ? this.foe : this;
  }

  /** #101: a block of Glacier burst under stone; the blow came from (fromX, fromZ). */
  onIceBurst: ((segment: CoverSegment, fromX: number, fromZ: number) => void) | null = null;
  /** #101: a block of ice went to water. */
  onIceMelt: ((segment: CoverSegment) => void) | null = null;

  /** Fire took a block of ice: water where it stood, steam over it. */
  private melted(s: CoverSegment): void {
    this.bodies.break(s, s.x, s.z, 0, true);
    this.host.later(0, () => {
      this.surfaces.paint('tide', s.x, s.z, 2, 1, this.heroPaint());
      this.surfaces.cloud(s.x, s.z, 1.6, this.heroPaint());
    });
    this.react('melt', s.x, s.y + 0.4, s.z, 1.6, this.came('solar', s.x, s.z));
    if (this.rested(REACTIONS.melt.callout)) this.host.calloutAt(s.x, s.y + s.height + 0.6, s.z, REACTIONS.melt.callout);
    this.onIceMelt?.(s);
  }

  /** #101 Glacier: a wall of ice across (dirX, dirZ), the ground glazed on both sides. */
  raiseGlacier(x: number, z: number, dirX: number, dirZ: number, width: number): Cover | null {
    const g = FROST.glacier;
    const cover = this.raiseIce(glacierSpecs(x, z, dirX, dirZ, width), { look: 'glacier', hp: g.hp, life: g.life });
    if (!cover) return null;
    // Standing water freezes with it, all of the pool; then its own glaze.
    this.mark('glacier', _p.set(x, 0, z), 1.4);
    this.glaze(cover);
    this.unseat(cover, this.host.spellPower() * g.damage, 'glacier');
    return cover;
  }

  glaze(cover: Cover): void {
    for (let i = 0; i < cover.used; i++) {
      const s = cover.segments[i];
      if (!s.standing) continue;
      for (const side of [-1, 1]) this.surfaces.glaze(s.x + s.sin * side * (s.halfThick + 0.6), s.z + s.cos * side * (s.halfThick + 0.6), FROST.glacier.glaze, this.heroPaint());
    }
  }

  /** Is there a standing Glacier within `reach` of (x, z)? */
  glacierNear(x: number, z: number, reach: number): Cover | null {
    const c = this.cover.near(x, z, reach);
    return c && c.segments[c.segment].look === 'glacier' ? c : null;
  }

  /**
   * Hand the looks over (#78). The stand-in view goes dark; frozen targets keep
   * their plain block of ice while `keepFrozen` is true.
   */
  setView(view: SurfaceView | null, keepFrozen = true): void {
    this.ownView = view ?? this.standIn;
    this.standIn.showTiles(view === null);
    this.keepFrozen = view === null || keepFrozen;
    // The new view starts from what is on the ground now.
    this.surfaces.touchAll();
  }

  private keepFrozen = true;

  /** What the stand-in view has drawn (harness). */
  get seen(): DebugSurfaceView['seen'] {
    return (this.view as Partial<Pick<DebugSurfaceView, 'seen'>>).seen ?? this.standIn.seen;
  }

  setCalm(on: boolean): void {
    this.standIn.calm = on;
  }

  /* The hero's casts ---------------------------------------------------- */

  /** #100: what the blade carries while its blow is resolved (`takeUp`); null is plain steel. */
  edge: EdgeElement | null = null;
  private readonly edged: ElementAttack = { element: 'aether', potency: 0, power: 0, ground: 0 };

  /** What `art` carries now, the edge on the blade included. The object is reused. */
  attack(art: string): ElementAttack | null {
    const a = attackOf(art, this.host.classId());
    if (!a || !this.edge || (a.element !== 'aether' && !TAKES_EDGE.has(art))) return a;
    return Object.assign(this.edged, a, { element: this.edge }, EDGES[this.edge]);
  }

  /** #100: what steel drawn from (ax, az) to (bx, bz) picks up from the ground: the most of fire, water or ice there. */
  takeUp(ax: number, az: number, bx: number, bz: number): EdgeElement | null {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    let fire = 0;
    let water = 0;
    let ice = 0;
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const z = az + ((bz - az) * i) / n;
      const s = this.surfaces.sample(x, z, _surface);
      fire = Math.max(fire, s.burning);
      water = Math.max(water, s.wet, this.host.water(x, z));
      ice = Math.max(ice, s.ice);
    }
    const most = Math.max(fire, water, ice);
    if (most < SURFACE.contact) return null;
    return most === fire ? 'solar' : most === ice ? 'frost' : 'tide';
  }

  /** #100: a blade's blow meets what stands or flies there: walls, ice, hostile shots, ground telegraphs. */
  steel(art: string, at: THREE.Vector3, radius: number): void {
    const a = this.attack(art);
    if (!a) return;
    this.clash.blast(this.spec(art, a, 'wave', radius, 0), at.x, at.y + 0.9, at.z, radius);
    this.cover.blast(at.x, at.z, radius, a.power, a.element);
    this.pass(a, at.x, at.z, at.x, at.z, radius);
    if (a.power >= ELEMENT_TUNING.counterPower) this.answer(at, radius, a.power, a.element);
    this.mark(art, at, radius * 0.7);
  }

  private heroPaint(): PaintSource {
    this.by.owner = this.owner;
    this.by.team = this.team;
    this.by.burn = this.host.spellPower() * ELEMENT_TUNING.groundBurn;
    return this.by;
  }

  private spec(art: string, a: ElementAttack, kind: ShotKind, radius: number, charge: number): LaunchSpec {
    return { art, kind, element: a.element, team: this.team, owner: this.owner, power: Math.max(0.1, powerOf(a, charge)), radius };
  }

  /** Something flies straight from `from` to `to` in `seconds`. Null for arts without an element. */
  launch(art: string, from: THREE.Vector3, to: THREE.Vector3, seconds: number, radius: number, charge = 0, kind: ShotKind = 'orb'): Shot | null {
    const a = this.attack(art);
    if (!a) return null;
    this.pass(a, from.x, from.z, to.x, to.z, radius);
    return this.clash.launch(this.spec(art, a, kind, radius, charge), from.x, from.y, from.z, to.x, to.y, to.z, seconds);
  }

  /** The same for something the cast moves itself: `carry` it every frame, `end` it. */
  follow(art: string, at: THREE.Vector3, radius: number, charge = 0): Shot | null {
    const a = this.attack(art);
    if (!a) return null;
    return this.clash.follow(this.spec(art, a, 'orb', radius, charge), at.x, at.y, at.z);
  }

  /** False when a wall or another skill stopped it. */
  carry(shot: Shot | null, to: THREE.Vector3): boolean {
    if (!shot) return true;
    const wards = shot.team !== this.team ? this.wards : (this.foe?.wards ?? null);
    if (wards && !shot.dead && !wards.shot(shot, to)) {
      shot.dead = true;
      return false;
    }
    return this.clash.moveTo(shot, to.x, to.y, to.z);
  }

  /** #257: a Cleave moved on by `step`: raised rock and ice in its way, whoever's, and the other side's barriers are cut down. */
  sever(at: { x: number; y: number; z: number; yaw: number; half: number }, slash: Slash, step: number): void {
    const fx = Math.sin(at.yaw);
    const fz = Math.cos(at.yaw);
    for (const cover of this.cover.covers) {
      if (!cover.active) continue;
      for (let i = 0; i < cover.used; i++) {
        const s = cover.segments[i];
        if (!s.standing) continue;
        const dx = s.x - at.x;
        const dz = s.z - at.z;
        const along = dx * fx + dz * fz;
        if (along > s.halfWidth || along < -step - s.halfWidth) continue;
        if (slashMeets(slash, dz * fx - dx * fz, s.halfWidth, s.y - at.y, s.y + s.height - at.y)) this.cover.strike(cover, s, 999, 'aether', at.x - fx * 3, at.z - fz * 3);
      }
    }
    const wide = Math.max(0.3, Math.abs(Math.cos(slash.roll)) * slash.half);
    this.foe?.wards?.sever(at.x - fx * step, at.z - fz * step, at.x, at.z, wide);
  }

  /** #222: hostile shots flying by themselves within `r` of (x, z). */
  cutFlying(x: number, z: number, r: number, by: (shot: Shot) => boolean): void {
    this.clash.cut(this.team, x, z, r, by);
  }

  end(shot: Shot | null): void {
    this.clash.end(shot);
  }

  /** Share of its damage a shot still carries `distance` metres along (0: stopped before). */
  at(shot: Shot | null | undefined, distance = Infinity): number {
    return shot ? this.clash.at(shot, distance) : 1;
  }

  /**
   * An instant beam. When something stops it, `to` is pulled back to that point
   * (and a little further, so the blow doesn't reach through the wall). Returns
   * how far it got and what is left of it.
   */
  beam(art: string, from: THREE.Vector3, to: THREE.Vector3, radius: number, charge = 0): BeamResult {
    const a = this.attack(art);
    if (!a) return { t: 1, strength: 1 };
    const r = this.clash.beam(this.spec(art, a, 'beam', radius, charge), from.x, from.y, from.z, to.x, to.y, to.z);
    const out = { t: r.t, strength: r.t < 1 ? 1 : r.strength };
    if (r.t < 1) {
      const length = from.distanceTo(to);
      to.sub(from).multiplyScalar(Math.max(0, r.t - 0.5 / Math.max(0.5, length))).add(from);
    }
    this.pass(a, from.x, from.z, to.x, to.z, radius);
    // The Solar Cannon only burns where it touches down (it marks that itself).
    if (a.ground > 0 && art !== 'cannon') this.markLine(art, from, to, Math.min(1.8, Math.max(0.9, radius)));
    return out;
  }

  /* #104: standing defences ---------------------------------------------- */

  /** A light touch of an element (a basic bolt) changes nothing that stands. */
  private pass(a: ElementAttack, ax: number, az: number, bx: number, bz: number, radius: number): void {
    if (a.potency < 1) return;
    this.wards?.art(a.element, ax, az, bx, bz, radius);
    this.foe?.wards?.art(a.element, ax, az, bx, bz, radius);
  }

  /** A defence met an element: counted and shown like any other reaction. */
  wardMeets(kind: ReactionId, element: ElementId, at: { x: number; y: number; z: number }, radius: number): void {
    const { x, y, z } = at;
    this.react(kind, x, y, z, radius, this.came(element, x, z));
    if (this.rested(REACTIONS[kind].callout)) this.host.calloutAt(x, y + 1.8, z, REACTIONS[kind].callout);
  }

  wardCloud(x: number, z: number, radius: number): void {
    this.surfaces.cloud(x, z, radius, this.heroPaint());
  }

  /** A veil that froze stands on as ice, with every rule raised ice has. */
  wardIce(specs: readonly SegmentSpec[], own: RaiseOptions): Cover | null {
    const cover = this.cover.raise('ice', specs.filter((s) => this.roomFor(s)), this.owner, this.team, (px, pz) => this.host.heightAt(px, pz), own);
    if (cover) this.unseat(cover, 0);
    return cover;
  }

  /** Whatever lies on the ground or hangs over it here is swept off. */
  sweepGround(x: number, z: number, radius: number): void {
    const steam = this.surfaces.sample(x, z, _surface).steam > 0.1;
    this.surfaces.paint('void', x, z, radius, 1, this.heroPaint());
    if (steam) this.wardMeets('disperse', 'gale', { x, y: this.host.heightAt(x, z) + 0.3, z }, radius);
  }

  /** Something goes off at a point: the ground, hostile shots, telegraphs and cover in reach. */
  blast(art: string, center: THREE.Vector3, radius: number, charge = 0): void {
    const a = this.attack(art);
    if (!a) return;
    const power = powerOf(a, charge);
    if (power > 0) {
      this.clash.blast(this.spec(art, a, 'wave', radius, charge), center.x, center.y + 0.6, center.z, radius);
      this.cover.blast(center.x, center.z, radius, power, a.element);
      if (power >= ELEMENT_TUNING.counterPower) this.answer(center, radius, power, a.element);
    }
    this.pass(a, center.x, center.z, center.x, center.z, radius);
    if (a.element === 'frost') this.raiseSpikes(center.x, center.z, radius);
    this.mark(art, center, radius * 0.92);
  }

  /** #83: a shield held before the hero meets hostile shots within `radius` of (x, y, z). Returns how many. */
  intercept(art: string, at: THREE.Vector3, radius: number): number {
    const a = this.attack(art);
    return a ? this.clash.blast(this.spec(art, a, 'wave', radius, 0), at.x, at.y, at.z, radius) : 0;
  }

  /** #83: a body driven from `from` to `to` meets raised cover: the block takes the art's power. */
  ram(art: string, from: THREE.Vector3, to: THREE.Vector3): boolean {
    const a = this.attack(art);
    const met = this.cover.sweep(from.x, from.y + 1, from.z, to.x, to.y + 1, to.z, 0.3);
    if (!a || !met) return false;
    this.cover.strike(met.cover, met.segment, a.power, a.element, from.x, from.z);
    return true;
  }

  /** #101: a reaction a skill brings about itself: fire on steel put out by water, a standing spike melted by fire. */
  bring(kind: 'steam' | 'melt', at: THREE.Vector3, radius: number): void {
    if (kind === 'steam') this.surfaces.cloud(at.x, at.z, radius, this.heroPaint());
    this.react(kind, at.x, at.y + 0.6, at.z, radius, this.came(kind === 'steam' ? 'tide' : 'solar', at.x, at.z, true));
    if (this.rested(REACTIONS[kind].callout)) this.host.calloutAt(at.x, at.y + 2, at.z, REACTIONS[kind].callout);
  }

  /** Only the ground. */
  mark(art: string, center: THREE.Vector3, radius: number): void {
    const a = this.attack(art);
    if (!a || a.ground <= 0) return;
    if (a.element === 'gale' && this.onWind) {
      const { dx, dz } = this.came('gale', center.x, center.z);
      this.onWind(center.x, center.z, dx, dz, radius);
    }
    this.report(this.surfaces.paint(a.element, center.x, center.z, radius, a.ground, this.heroPaint()), a.element);
    if (a.element === 'storm' || a.element === 'frost') this.throughPool(a.element, center.x, center.z, radius);
  }

  markLine(art: string, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
    const a = this.attack(art);
    if (!a || a.ground <= 0) return;
    this.line(a, from.x, from.z, to.x, to.z, radius);
  }

  private line(a: ElementAttack, ax: number, az: number, bx: number, bz: number, radius: number): void {
    if (a.element === 'gale') this.onWind?.((ax + bx) / 2, (az + bz) / 2, bx - ax, bz - az, radius + Math.hypot(bx - ax, bz - az) / 2);
    this.report(this.surfaces.paintLine(a.element, ax, az, bx, bz, radius, a.ground, this.heroPaint()), a.element, bx - ax, bz - az);
  }

  /** #105: the same for something that takes `seconds` to get there: the ground answers as `shot` passes over it, and not past where it was stopped. */
  sweepLine(art: string, shot: Shot | null, from: THREE.Vector3, to: THREE.Vector3, radius: number, seconds: number): void {
    const a = this.attack(art);
    if (!a || a.ground <= 0) return;
    const { x, z } = from;
    const dx = to.x - x;
    const dz = to.z - z;
    const length = from.distanceTo(to);
    const n = Math.max(1, Math.ceil(length / 5));
    const run = (k: number): void => {
      if (this.at(shot, (length * k) / n) <= 0) return;
      this.line(a, x + (dx * k) / n, z + (dz * k) / n, x + (dx * (k + 1)) / n, z + (dz * (k + 1)) / n, radius);
    };
    run(0);
    for (let k = 1; k < n; k++) this.host.later((seconds * k) / n, () => run(k));
  }

  /** A frontal wave: marks a fan of ground and meets what is in it. */
  cone(art: string, origin: THREE.Vector3, facing: number, radius: number): void {
    const a = this.attack(art);
    if (!a) return;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    // Two growing discs along the wave's axis.
    for (const [d, r] of CONE) {
      const p = _p.set(origin.x + fx * radius * d, origin.y, origin.z + fz * radius * d);
      this.clash.blast(this.spec(art, a, 'wave', radius * r, 0), p.x, p.y + 0.9, p.z, radius * r);
      this.cover.blast(p.x, p.z, radius * r, a.power * 0.7, a.element);
      this.pass(a, p.x, p.z, p.x, p.z, radius * r);
      this.mark(art, p, radius * r);
    }
  }

  /** #101: a gale skill's wind went over (x, z) along (dx, dz): Wildfire runs before it. */
  onWind: ((x: number, z: number, dx: number, dz: number, radius: number) => void) | null = null;

  /** #101: a gale skill that lays its own wind on the ground (`mark` takes the way from the hero). */
  gust(art: string, center: THREE.Vector3, dx: number, dz: number, radius: number): void {
    const a = this.attack(art);
    if (!a || a.ground <= 0) return;
    this.report(this.surfaces.paint(a.element, center.x, center.z, radius, a.ground, this.heroPaint()), a.element, dx, dz);
    if (a.element === 'gale') this.onWind?.(center.x, center.z, dx, dz, radius);
    // A fire storm or a waterspout is wind too.
    else if (this.surfaces.clearSteam(center.x, center.z, radius + 2.5) > 2) this.announce('disperse', 'gale', center.x, center.z, radius, dx, dz);
  }

  /** Fire along a line goes with the wind that passes over it: the ground is left dark. How many cells burned. */
  liftFire(ax: number, az: number, bx: number, bz: number, radius: number): number {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / radius));
    let taken = 0;
    for (let i = 0; i <= n; i++) taken += this.surfaces.liftFire(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, radius);
    return taken;
  }

  /** #101: set one patch of ground alight without a word: fire going on by itself. `burn`: damage per second, in spell power. */
  kindle(x: number, z: number, radius: number, burn: number): void {
    const by = this.heroPaint();
    by.burn = this.host.spellPower() * burn;
    this.surfaces.paint('solar', x, z, radius, 1, by);
  }

  /** #101: standing water, a stream or wet ground here. */
  isWet(x: number, z: number): boolean {
    return this.host.water(x, z) > 0.5 || this.surfaces.sample(x, z, _surface).wet >= 0.3;
  }

  /** #101: a skill of the hero's changed what it is made of: seen, heard and named like any reaction. */
  announce(kind: ReactionId, element: ElementId, x: number, z: number, radius: number, dx: number, dz: number): void {
    const y = this.host.heightAt(x, z);
    const how = this.came(element, x, z);
    how.dx = dx;
    how.dz = dz;
    this.react(kind, x, y + 0.3, z, radius, how);
    if (this.rested(REACTIONS[kind].callout)) this.host.calloutAt(x, y + 2.6, z, REACTIONS[kind].callout);
  }

  /**
   * #111: lightning along a line (or at a point) bursts every block and sheet of
   * ice within `radius` into water. `out` gets where, as x, z pairs. The pool is
   * there for the bolt that follows.
   */
  burstIce(ax: number, az: number, bx: number, bz: number, radius: number, out: number[]): number {
    out.length = 0;
    const len = Math.hypot(bx - ax, bz - az);
    const ux = len > 0.01 ? (bx - ax) / len : 0;
    const uz = len > 0.01 ? (bz - az) / len : 0;
    for (const c of this.cover.covers) {
      if (!c.active || c.kind !== 'ice') continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const d = Math.min(len, Math.max(0, (s.x - ax) * ux + (s.z - az) * uz));
        if (Math.hypot(s.x - ax - ux * d, s.z - az - uz * d) > radius + s.halfWidth) continue;
        this.cover.strike(c, s, 99, 'storm', ax, az);
        this.surfaces.paint('tide', s.x, s.z, 2.6, 1, this.heroPaint());
        this.surfaces.thaw(s.x, s.z, 2.6, this.heroPaint());
        out.push(s.x, s.z);
      }
    }
    for (let d = 0, n = 0; d <= len; d += Math.max(1, radius), n++) {
      const cells = this.surfaces.thaw(ax + ux * d, az + uz * d, radius, this.heroPaint());
      if (cells > 6 && n % 2 === 0) out.push(ax + ux * d, az + uz * d);
    }
    if (out.length > 0 && this.rested('LIVE POOL')) this.host.calloutAt(out[0], this.host.heightAt(out[0], out[1]) + 2.6, out[1], 'LIVE POOL');
    return out.length / 2;
  }

  /** #110: is the ground alight here? */
  isBurning(x: number, z: number): boolean {
    return this.surfaces.sample(x, z, _surface).burning >= SURFACE.contact;
  }

  /** #101: lightning goes into the ground at (x, z), and through the pool there if it is one. */
  shock(x: number, z: number): void {
    this.throughPool('storm', x, z, 0.4);
  }

  private poolRested = 0;

  /** #101: what meets a pool at one point goes through all of it: lightning at once, cold running outward. */
  private throughPool(element: 'storm' | 'frost', x: number, z: number, radius: number): void {
    if (element === 'storm' && this.clock < this.poolRested) return;
    const n = this.surfaces.pool(x, z, radius + 1.2, _pool);
    if (n < ELEMENT_TUNING.poolCells) return;
    if (element === 'storm') this.shockPool(x, z, n);
    else this.freezePool(x, z, n);
  }

  private shockPool(x: number, z: number, n: number): void {
    this.poolRested = this.clock + ELEMENT_TUNING.poolRest;
    const struck: Enemy[] = [];
    for (const e of this.host.enemies.all) {
      if (!e.alive || e.airHeight > 0.8) continue;
      for (let i = 0; i < n; i++) {
        if (Math.hypot(e.pos.x - _pool[i * 2], e.pos.z - _pool[i * 2 + 1]) > e.radius + 0.6) continue;
        struck.push(e);
        break;
      }
    }
    this.announce('shock', 'storm', x, z, Math.sqrt(n / Math.PI), 0, 1);
    const amount = this.host.spellPower() * ELEMENT_TUNING.poolShock;
    for (const e of struck) {
      // It runs outward: the far end feels it a moment later.
      this.host.later(0.04 + Math.hypot(e.pos.x - x, e.pos.z - z) * 0.016, () => {
        if (!e.alive) return;
        this.host.strike(e, amount, 'reaction:shock', 'light');
        this.host.enemies.react(e, _p.set(0, 0, 1), 0, 0, 0.35);
        if (e.elements.frozen.t > 0) return;
        e.elements.conductLock = STATUS.lock;
        stepElements(e.elements, { type: 'hit', attack: ARC, weight: 'light', amount: 0, owner: this.owner, team: this.team }, this.traits(e), this.fx);
      });
    }
  }

  /** Water the cold is on its way to: a second blow into the same pool does not freeze it (and show it) once more. Cell → when it gets there. */
  private readonly freezing = new Map<number, number>();

  private freezePool(x: number, z: number, n: number): void {
    const { poolFreeze, poolReach } = ELEMENT_TUNING;
    for (const [key, at] of this.freezing) if (at <= this.clock) this.freezing.delete(key);
    const rings = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const px = _pool[i * 2];
      const pz = _pool[i * 2 + 1];
      const d = Math.hypot(px - x, pz - z);
      if (d > poolReach) continue;
      const key = Math.round(px * 2) * 65536 + Math.round(pz * 2);
      if (this.freezing.has(key)) continue;
      this.freezing.set(key, this.clock + Math.floor(d) / poolFreeze + 0.15);
      const ring = rings.get(Math.floor(d));
      if (ring) ring.push(px, pz);
      else rings.set(Math.floor(d), [px, pz]);
    }
    for (const [d, cells] of rings) {
      this.host.later(d / poolFreeze, () => {
        for (let i = 0; i < cells.length; i += 2) this.surfaces.paint('frost', cells[i], cells[i + 1], 0.72, 1, this.heroPaint());
        // It is seen running out: a patch of spikes here and there on the front.
        const every = Math.max(1, Math.round(cells.length / 2 / 3));
        if (d % 2 === 1) for (let i = 0; i < cells.length; i += every * 2) this.react('freeze', cells[i], this.host.heightAt(cells[i], cells[i + 1]) + 0.3, cells[i + 1], 1.5, this.came('frost', cells[i], cells[i + 1]));
        for (const e of this.host.enemies.all) {
          // Whoever stands soaked in it is caught as it passes.
          if (!e.alive || e.airHeight > 0.5 || e.elements.soaked.t <= 0) continue;
          const away = Math.hypot(e.pos.x - x, e.pos.z - z);
          if (away < d - 0.2 || away > d + 1.2) continue;
          this.chill(e);
        }
      });
    }
  }

  /** #101: cold takes hold of someone without a blow. */
  chill(enemy: Enemy): void {
    const state = enemy.elements;
    const wasHeld = isHeld(state);
    const fx = stepElements(state, { type: 'hit', attack: COLD, weight: 'light', amount: 0, owner: this.owner, team: this.team }, this.traits(enemy), this.fx);
    if (fx.reaction) {
      const { x, z } = enemy.pos;
      this.react(fx.reaction, x, enemy.pos.y + enemy.model.height * 0.55, z, Math.max(1, enemy.radius * 2), this.came('frost', x, z, true));
      this.say(enemy, state.brittle ? 'BRITTLE' : REACTIONS[fx.reaction].callout);
    }
    enemy.frozen = isHeld(state);
    if (enemy.frozen && !wasHeld) this.host.enemies.onFrozen(enemy);
  }

  /** #101: water comes down on someone without a blow: it soaks, and puts fire out. */
  soak(enemy: Enemy): void {
    const state = enemy.elements;
    if (state.frozen.t > 0) return;
    const fx = stepElements(state, this.rain, this.traits(enemy), this.fx);
    if (fx.reaction !== 'steam') return;
    const { x, z } = enemy.pos;
    this.react('steam', x, enemy.pos.y + 0.8, z, 1.2, this.came('tide', x, z, true));
  }

  /** The same for the hero: a fire on them goes out. */
  soakHero(): void {
    this.heroEvent(this.rain);
  }

  /** `dx, dz`: the way a line ran; without them something went off there, thrown from the hero. */
  private report(r: PaintResult, element: ElementId, dx = 0, dz = 0): void {
    const kind = r.reaction;
    if (!kind) return;
    const how = this.came(element, r.x, r.z);
    const length = Math.hypot(dx, dz);
    if (length > 1e-3) {
      how.dx = dx / length;
      how.dz = dz / length;
      how.line = true;
    }
    const y = this.host.heightAt(r.x, r.z);
    const { x, z } = r;
    this.react(kind, x, y + 0.3, z, r.radius, how);
    if (this.rested(REACTIONS[kind].callout)) this.host.calloutAt(x, y + 2, z, REACTIONS[kind].callout);
  }

  /** How it came to (x, z): from the hero, unless the caller knows better. */
  private came(element: ElementId, x: number, z: number, target = false): ReactionHow {
    const how = this.how;
    const dx = x - this.host.heroPos.x;
    const dz = z - this.host.heroPos.z;
    const d = Math.hypot(dx, dz);
    how.element = element;
    how.dx = d > 0.01 ? dx / d : 0;
    how.dz = d > 0.01 ? dz / d : 1;
    how.target = target;
    how.line = how.chained = false;
    return how;
  }

  private react(kind: ReactionId, x: number, y: number, z: number, radius: number, how: ReactionHow): void {
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
    this.view.onReaction(kind, put(x, y, z), radius, how);
    const { cue, rest } = REACTIONS[kind];
    if (this.clock - (this.heardAt.get(kind) ?? -Infinity) < rest) return;
    this.heardAt.set(kind, this.clock);
    this.host.reactionSound(cue, x, y, z);
  }

  /** May this callout be shown again? Takes its turn if so. */
  private rested(text: string): boolean {
    if (!text || this.clock - (this.calloutAt.get(text) ?? -Infinity) < ELEMENT_TUNING.calloutRest) return false;
    this.calloutAt.set(text, this.clock);
    return true;
  }

  private say(enemy: Enemy | null, text: string): void {
    if (this.rested(text)) this.host.callout(enemy, text);
  }

  /* Blows --------------------------------------------------------------- */

  /** #120: how long what the hero lays on them lasts (×). */
  grip = 1;
  private readonly held: ElementTraits = { ...NORMAL };

  private traits(enemy: Enemy): ElementTraits {
    const kind = enemy.isBoss || enemy.kind === 'warden' ? BOSS : enemy.kind === 'golem' || enemy.elite || enemy.dummy?.type === 'colossus' ? STURDY : NORMAL;
    if (this.grip === 1) return kind;
    // #120: the wand's holds last.
    return Object.assign(this.held, kind, { hold: kind.hold * this.grip });
  }

  /**
   * A blow of the hero's lands: apply its element, resolve the reaction and
   * return the damage it really does.
   */
  onHit(enemy: Enemy, amount: number, source: string, weight: HitWeight): number {
    const attack = this.attack(source);
    if (!attack || !enemy.alive || amount <= 0) return amount;
    const state = enemy.elements;
    const wasHeld = isHeld(state);
    const fx = stepElements(state, { type: 'hit', attack, weight, amount, owner: this.owner, team: this.team }, this.traits(enemy), this.fx);
    const x = enemy.pos.x;
    const y = enemy.pos.y + enemy.model.height * 0.55;
    const z = enemy.pos.z;
    const { reaction, mult, arcs, arcShare, arcRadius, spreadPool, spreadRadius, discharge } = fx;
    if (reaction) {
      const size = reaction === 'spread' ? spreadRadius : reaction === 'steam' ? 2.4 : Math.max(1, enemy.radius * 2);
      this.react(reaction, x, y, z, size, this.came(attack.element, x, z, true));
      this.say(enemy, reaction === 'freeze' && state.brittle ? 'BRITTLE' : REACTIONS[reaction].callout);
    }
    if (reaction === 'steam') this.surfaces.cloud(x, z, 2.4, this.heroPaint());
    if (reaction === 'spread') this.spread(enemy, spreadPool, spreadRadius);
    if (arcs > 0) {
      const chain = reaction === 'conduct' ? 'conduct' : 'discharge';
      const sent = this.arc(enemy, amount * arcShare, arcs, arcRadius, chain);
      if (discharge && sent > 0) this.say(enemy, REACTIONS.discharge.callout);
    }
    const held = isHeld(state);
    if (held && !wasHeld) this.host.enemies.onFrozen(enemy);
    enemy.frozen = held;
    return amount * mult;
  }

  /** Lightning jumps to the nearest targets around: soaked ones only for `conduct`. */
  private arc(from: Enemy, amount: number, max: number, radius: number, chain: 'conduct' | 'discharge'): number {
    let sent = 0;
    const taken: number[] = [from.id];
    for (let k = 0; k < max; k++) {
      let best: Enemy | null = null;
      let bestD = radius;
      for (const e of this.host.enemies.all) {
        if (!e.alive || taken.includes(e.id)) continue;
        if (chain === 'conduct' && e.elements.soaked.t <= 0) continue;
        const d = Math.hypot(e.pos.x - from.pos.x, e.pos.z - from.pos.z) - e.radius;
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;
      const target = best;
      taken.push(target.id);
      sent++;
      this.host.later(0.05 + k * 0.05, () => {
        if (!target.alive) return;
        const how = this.came('storm', target.pos.x, target.pos.z, true);
        how.chained = true;
        how.fromX = from.pos.x;
        how.fromY = from.pos.y + from.model.height * 0.55;
        how.fromZ = from.pos.z;
        this.react(chain, target.pos.x, target.pos.y + target.model.height * 0.55, target.pos.z, 1, how);
        this.host.strike(target, amount, `reaction:${chain}`, 'light');
        // The arc charges what it hits, but doesn't jump on from there.
        if (target.elements.frozen.t <= 0) {
          target.elements.conductLock = STATUS.lock;
          stepElements(target.elements, { type: 'hit', attack: ARC, weight: 'light', amount: 0, owner: this.owner, team: this.team }, this.traits(target), this.fx);
        }
      });
    }
    return sent;
  }

  private spread(from: Enemy, pool: number, radius: number): void {
    for (const e of this.host.enemies.all) {
      if (!e.alive || e === from || Math.hypot(e.pos.x - from.pos.x, e.pos.z - from.pos.z) > radius + e.radius) continue;
      const fx = stepElements(e.elements, { type: 'ignite', pool, owner: this.owner, team: this.team }, this.traits(e), this.fx);
      if (!fx.gained) continue;
      // The fire crosses from the one that burned to this one.
      const how = this.came('gale', e.pos.x, e.pos.z, true);
      how.chained = true;
      how.fromX = from.pos.x;
      how.fromY = from.pos.y + from.model.height * 0.4;
      how.fromZ = from.pos.z;
      this.react('spread', e.pos.x, e.pos.y + e.model.height * 0.4, e.pos.z, 0.9, how);
    }
  }

  /** A strong blast against the ground telegraphs under it: cancels or weakens the slam. */
  private answer(center: THREE.Vector3, radius: number, power: number, element: ElementId): void {
    this.host.enemies.eachHazard((hazard, attackId) => {
      if (hazard.timer < hazard.duration * ELEMENT_TUNING.counterFrom) return true;
      if (Math.hypot(hazard.pos.x - center.x, hazard.pos.z - center.z) > radius + hazard.radius * 0.4) return true;
      const foe = ENEMY_ELEMENTS[attackId];
      const v = resolveClash({ power, element }, foe, this.verdict);
      this.view.onClash(v.outcome, put(hazard.pos.x, hazard.pos.y + 0.6, hazard.pos.z), element, foe.element, v.power);
      this.clash.met++;
      if (v.b <= 0.08) return false;
      hazard.damage *= v.b;
      return true;
    });
  }

  /* Cover --------------------------------------------------------------- */

  /**
   * Bastion: a curved wall centred on (x, z) facing (dirX, dirZ). Blocks that
   * would rise under the hero are left out. Returns the wall, or null.
   */
  raiseBastion(x: number, z: number, dirX: number, dirZ: number, width: number = COVER.stone.width, team: TeamId = this.team, owner: OwnerId = this.owner): Cover | null {
    const n = Math.max(3, Math.min(COVER.stone.segments, Math.round(width / (COVER.stone.width / COVER.stone.segments))));
    const specs = bastionArc(x, z, dirX, dirZ, width, (COVER.stone.bow * width) / COVER.stone.width, n).filter((s) => this.roomFor(s));
    const cover = this.cover.raise('stone', specs, owner, team, (px, pz) => this.host.heightAt(px, pz));
    if (!cover) return null;
    for (const s of specs) this.report(this.surfaces.paint('stone', s.x, s.z, s.halfWidth + 0.3, 1, this.by), 'stone');
    this.unseat(cover, owner === this.owner ? this.host.spellPower() * ELEMENT_TUNING.bastionSP : 0);
    return cover;
  }

  /** #101: raise rock of another shape. `under`: also where the hero stands. Whoever is struck by it is the caller's business. */
  raiseRock(specs: readonly SegmentSpec[], own: RaiseOptions, under = false): Cover | null {
    const cover = this.cover.raise('stone', under ? specs : specs.filter((s) => this.roomFor(s)), this.owner, this.team, (px, pz) => this.host.heightAt(px, pz), own);
    if (cover) for (let i = 0; i < cover.used; i++) this.report(this.surfaces.paint('stone', cover.segments[i].x, cover.segments[i].z, cover.segments[i].halfWidth + 0.3, 1, this.heroPaint()), 'stone');
    return cover;
  }

  /** #101: ice of a skill's own (Icicle): stands like Nova's spikes. */
  raiseIce(specs: readonly SegmentSpec[], own: RaiseOptions): Cover | null {
    return this.cover.raise('ice', specs.filter((s) => this.roomFor(s)), this.owner, this.team, (px, pz) => this.host.heightAt(px, pz), own);
  }

  /** #101: the block of raised stone nearest the hero within `reach`; `segment` says which. */
  blockWithin(reach: number): Cover | null {
    const p = this.host.heroPos;
    let best: Cover | null = null;
    let least = reach;
    for (const c of this.cover.covers) {
      if (!c.active || c.kind !== 'stone') continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        const d = Math.hypot(s.x - p.x, s.z - p.z) - s.halfWidth * 0.5;
        // Not the one under the hero's own feet.
        if (!s.standing || d >= least || p.y > s.y + s.height - 0.4) continue;
        least = d;
        best = c;
        c.segment = i;
      }
    }
    return best;
  }

  /** #101: that block comes out of its wall, whole. False: none there. */
  takeBlock(reach: number, out: THREE.Vector3): boolean {
    const wall = this.blockWithin(reach);
    if (!wall) return false;
    const s = wall.segments[wall.segment];
    out.set(s.x, s.y + s.height * 0.5, s.z);
    // It goes into the hand, so it leaves a gap and no heap of its own.
    this.cover.taken(s.index);
    return true;
  }

  /** #101: every block standing within `reach` ahead of `from` bursts. `out` is where they stood on average. */
  burst(from: THREE.Vector3, yaw: number, reach: number, out: THREE.Vector3): { blocks: number; ice: boolean } {
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    let blocks = 0;
    let ice = 0;
    this.bodies.push = { x: ux * 15, y: 3.4, z: uz * 15 };
    out.set(0, 0, 0);
    for (const c of this.cover.covers) {
      if (!c.active) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const dx = s.x - from.x;
        const dz = s.z - from.z;
        const ahead = dx * ux + dz * uz;
        if (ahead < 0.2 || ahead > reach + s.halfThick || Math.abs(dx * uz - dz * ux) > 1.5 + s.halfWidth) continue;
        blocks++;
        if (c.kind === 'ice') ice++;
        out.x += s.x;
        out.y += s.y;
        out.z += s.z;
        this.cover.strike(c, s, 1e3, 'stone', from.x, from.z);
      }
    }
    this.bodies.push = null;
    if (blocks > 0) out.divideScalar(blocks);
    return { blocks, ice: ice * 2 > blocks };
  }

  private roomFor(s: SegmentSpec): boolean {
    const p = this.host.heroPos;
    return Math.hypot(p.x - s.x, p.z - s.z) > s.halfWidth + 0.55;
  }

  /** Whoever stood where the stone came up is thrown clear of it. */
  private unseat(cover: Cover, damage: number, source = 'bastion'): void {
    for (const e of this.host.enemies.all) {
      if (!e.alive) continue;
      const x = e.pos.x;
      const z = e.pos.z;
      if (!this.cover.pushOut(e.pos, e.radius)) continue;
      _p.set(e.pos.x - x, 0, e.pos.z - z);
      if (_p.lengthSq() < 1e-6) _p.set(cover.x - x, 0, cover.z - z);
      _p.normalize();
      if (damage > 0) this.host.strike(e, damage, source, 'medium');
      if (e.alive) this.host.enemies.react(e, _p, 0.9, 5, 0.6);
    }
  }

  /** Frost over water: up to six spikes out of the wettest ground around the caster. */
  private raiseSpikes(x: number, z: number, radius: number): void {
    const n = this.surfaces.wetCells(x, z, radius, _wet);
    if (n < 4) return;
    const specs: SegmentSpec[] = [];
    const cfg = COVER.ice;
    for (let tries = 0; tries < 40 && specs.length < cfg.segments; tries++) {
      const i = Math.min(n - 1, Math.floor(this.host.random() * n));
      const sx = _wet[i * 2];
      const sz = _wet[i * 2 + 1];
      const out = Math.hypot(sx - x, sz - z);
      // Clear of the caster, and not on top of each other.
      if (out < 1.9 || specs.some((s) => Math.hypot(s.x - sx, s.z - sz) < 1.5)) continue;
      const size = 0.8 + this.host.random() * 0.4;
      const spec: SegmentSpec = { x: sx, z: sz, yaw: Math.atan2(sx - x, sz - z), halfWidth: cfg.radius * size, halfThick: cfg.radius * size, height: cfg.height * size, order: out * 0.6 };
      if (this.roomFor(spec)) specs.push(spec);
    }
    if (specs.length === 0) return;
    const cover = this.cover.raise('ice', specs, this.owner, this.team, (px, pz) => this.host.heightAt(px, pz));
    if (cover) this.unseat(cover, 0);
  }

  /* Enemy attacks -------------------------------------------------------- */

  /** An enemy bolt: move it with `carryHostile`, end it with `end`. */
  launchHostile(id: EnemyAttackId, owner: OwnerId, from: THREE.Vector3, radius = 0.25): Shot {
    const a = ENEMY_ELEMENTS[id];
    return this.clash.follow({ art: id, kind: 'bolt', element: a.element, team: 'hollow', owner, power: a.power, radius }, from.x, from.y, from.z);
  }

  /** Is a wall between these two points? The blow lands on it instead. */
  sheltered(from: THREE.Vector3, to: THREE.Vector3, id: EnemyAttackId, strike = true): boolean {
    const met = this.cover.sweep(from.x, from.y + 1, from.z, to.x, to.y + 1, to.z, 0.1);
    if (!met) return false;
    if (strike) {
      const a = ENEMY_ELEMENTS[id];
      const { t, cover, segment } = met;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + 1 + (to.y - from.y) * t;
      const z = from.z + (to.z - from.z) * t;
      const left = this.cover.strike(cover, segment, a.power, a.element, from.x, from.z);
      this.view.onClash(left > 0 ? 'breach' : 'blocked', put(x, y, z), a.element, cover.kind === 'stone' ? 'stone' : 'iceWall', a.power);
    }
    return true;
  }

  /** A slam goes off: walls in reach take it, the ground is marked. */
  slam(id: EnemyAttackId, owner: OwnerId, pos: THREE.Vector3, radius: number): void {
    const a = ENEMY_ELEMENTS[id];
    this.cover.blast(pos.x, pos.z, radius, a.power, a.element);
    this.pass(a, pos.x, pos.z, pos.x, pos.z, radius);
    if (a.ground <= 0) return;
    this.by.owner = owner;
    this.by.team = 'hollow';
    this.by.burn = ELEMENT_TUNING.hostileBurn;
    this.report(this.surfaces.paint(a.element, pos.x, pos.z, radius * 0.8, a.ground, this.by), a.element);
  }

  /**
   * The Warden's eclipse beam this frame. Returns its reach: walls hold it up,
   * and `tick` burns into them. Other beams and orbs can meet it.
   */
  eclipse(owner: OwnerId, from: THREE.Vector3, yaw: number, range: number, halfWidth: number, y: number, tick: boolean): number {
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    // Down from the Warden's chest to a hero's.
    const groundY = this.host.heroPos.y + 1.2;
    const met = this.cover.sweep(from.x, y, from.z, from.x + ux * range, groundY, from.z + uz * range, 0.3);
    const reach = met ? met.t * range : range;
    if (met && tick) {
      const { cover, segment } = met;
      const a = ENEMY_ELEMENTS.eclipse;
      this.cover.strike(cover, segment, a.power, a.element, from.x, from.z);
      this.view.onClash('blocked', put(from.x + ux * reach, groundY, from.z + uz * reach), a.element, cover.kind === 'stone' ? 'stone' : 'iceWall', a.power);
    }
    this.clash.setStanding(owner, 'hollow', ENEMY_ELEMENTS.eclipse.element, ECLIPSE_POWER, from.x, y, from.z, from.x + ux * reach, groundY, from.z + uz * reach, halfWidth);
    return reach;
  }

  /** Remember what is about to hit the hero; `heroHurt` applies it if it lands. */
  incomingAttack(id: EnemyAttackId | null): void {
    this.incoming = id;
  }

  /** #104: the enemy attack landing on the hero right now, while its blow is resolved. */
  get landing(): EnemyAttackId | null {
    return this.incoming;
  }

  heroHurt(amount: number): void {
    const id = this.incoming;
    this.incoming = null;
    if (!id) return;
    this.heroEvent({ type: 'hit', attack: ENEMY_ELEMENTS[id], weight: 'light', amount, owner: 1, team: 'hollow' });
  }

  private heroEvent(event: ElementEvent): void {
    const state = this.hero;
    const fx = stepElements(state, event, HERO_TRAITS, this.fx);
    // Never held, never a chain on the hero: it reads as a deeper chill.
    if (fx.reaction === 'steam') {
      this.surfaces.cloud(this.host.heroPos.x, this.host.heroPos.z, 1.5, this.heroPaint());
      this.react('steam', this.host.heroPos.x, this.host.heroPos.y + 1, this.host.heroPos.z, 1.5, this.came('tide', this.host.heroPos.x, this.host.heroPos.z, true));
    }
    if (fx.gained) {
      const text = HERO_CALLOUT[fx.gained];
      if (text) this.say(null, text);
    }
  }

  /* Enemy senses ---------------------------------------------------------- */

  sightBlocked(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return this.surfaces.sightBlocked(from.x, from.z, to.x, to.z);
  }

  /** A wall stands between them (without striking it). */
  walled(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return this.cover.activeCount > 0 && this.cover.blocks(from.x, from.y + 1.1, from.z, to.x, to.y + 1.1, to.z);
  }

  /** Where to walk first when a wall is in the way, or null. The result object is reused. */
  detour(from: THREE.Vector3, tx: number, tz: number, radius: number): { x: number; z: number } | null {
    const held = this.wards?.detour(from, tx, tz, radius);
    if (held) return held;
    if (this.cover.activeCount === 0) return null;
    return this.cover.detour(from.x, from.z, tx, tz, radius, 9, this.host.heightAt(from.x, from.z), _way) ? _way : null;
  }

  /* Time ------------------------------------------------------------------- */

  /** `dt` is the hero's time, `worldDt` everyone else's (witch time). */
  update(dt: number, worldDt: number, elapsed: number): void {
    this.clock += dt;
    if (this.half) {
      // #82: ground, walls and shots are the first fighter's to move on; here only the one this one fights.
      this.contactTimer -= worldDt;
      const contact = this.contactTimer <= 0;
      if (contact) this.contactTimer += ELEMENT_TUNING.contactEvery;
      for (const enemy of this.host.enemies.all) if (enemy.alive) this.updateEnemy(enemy, worldDt, contact);
      this.updateHero(dt, contact);
      return;
    }
    this.clash.advance(dt);
    this.clash.resolve();
    this.wakes();
    this.surfaces.update(worldDt);
    this.cover.update(worldDt);
    this.bodies.update();
    this.contactTimer -= worldDt;
    const contact = this.contactTimer <= 0;
    if (contact) this.contactTimer += ELEMENT_TUNING.contactEvery;
    if (contact && this.cover.activeCount > 0) this.settleCover();
    this.standIn.beginFrozen();
    for (const enemy of this.host.enemies.all) if (enemy.alive) this.updateEnemy(enemy, worldDt, contact);
    this.standIn.endFrozen();
    this.updateHero(dt, contact);
    this.surfaces.flushDirty(this.flush);
    this.standIn.update(dt, elapsed);
  }

  /** #105: wind and void take along what hangs in the air where they fly. */
  private wakes(): void {
    for (const s of this.clash.shots) {
      if (s.element !== 'gale' && s.element !== 'void') continue;
      if (Math.abs(s.x - s.wx) + Math.abs(s.y - s.wy) + Math.abs(s.z - s.wz) < 1e-3) continue;
      _from.x = s.wx;
      _from.y = s.wy;
      _from.z = s.wz;
      if (s.element === 'gale') {
        this.onWind?.(s.x, s.z, s.x - s.wx, s.z - s.wz, s.radius + 1);
        this.foe?.onWind?.(s.x, s.z, s.x - s.wx, s.z - s.wz, s.radius + 1);
      }
      this.view.onPass?.(s.element, s.id, _from, s, s.radius, s.kind === 'wave' ? 'slit' : 'bore');
      s.wx = s.x;
      s.wy = s.y;
      s.wz = s.z;
    }
  }

  /** Blocks follow ground that was dug from under them. */
  private settleCover(): void {
    for (const c of this.cover.covers) {
      if (!c.active) continue;
      for (let i = 0; i < c.used; i++) {
        const s = c.segments[i];
        if (!s.standing) continue;
        const ground = this.host.heightAt(s.x, s.z);
        if (ground < s.y - 0.12) this.bodies.reseat(c, s, ground);
        if (s.look !== 'glacier') continue;
        // Fire at its foot eats it away.
        const out = s.halfThick + 0.5;
        const hot = Math.max(this.surfaces.sample(s.x + s.sin * out, s.z + s.cos * out, _surface).burning, this.surfaces.sample(s.x - s.sin * out, s.z - s.cos * out, _surface).burning);
        if (hot < 0.3) continue;
        if (s.hp > FROST.glacier.thaw) s.hp -= FROST.glacier.thaw;
        else this.cover.strike(c, s, 1, 'solar', s.x, s.z);
      }
    }
  }

  private updateEnemy(enemy: Enemy, dt: number, contact: boolean): void {
    const state = enemy.elements;
    const grounded = enemy.airHeight < 0.3;
    if (contact) {
      enemy.onIce = false;
      const at = grounded ? this.surfaces.contact(enemy.pos.x, enemy.pos.z) : null;
      // A team's own fire doesn't burn it; water and ice don't care whose they are.
      if (at?.kind && at.kind !== 'steam' && !(at.kind === 'burning' && at.team !== this.team)) {
        enemy.onIce = at.kind === 'ice';
        const e = this.touchEvent;
        e.surface = at.kind;
        // #82: ground fire is written for the health of the Hollow too.
        e.burn = this.foe ? at.burn * DUEL.damage : at.burn;
        e.owner = at.owner;
        e.team = at.team;
        const fx = stepElements(state, e, this.traits(enemy), this.fx);
        if (fx.reaction === 'steam') {
          this.surfaces.cloud(enemy.pos.x, enemy.pos.z, 1.2, this.by);
          this.react('steam', enemy.pos.x, enemy.pos.y + 0.6, enemy.pos.z, 1.2, this.came('tide', enemy.pos.x, enemy.pos.z, true));
        }
      }
    }
    if (hasStatus(state) || state.thaw > 0 || state.build > 0) {
      this.tickEvent.dt = dt;
      const fx = stepElements(state, this.tickEvent, this.traits(enemy), this.fx);
      if (fx.dot > 0) this.host.burnEnemy(enemy, fx.dot);
    }
    if (!enemy.alive) return;
    enemy.statusSlow = statusSlow(state);
    enemy.frozen = isHeld(state);
    if (enemy.frozen && this.keepFrozen) this.standIn.frozen(enemy.pos.x, enemy.pos.y, enemy.pos.z, enemy.radius, enemy.model.height);
  }

  private updateHero(dt: number, contact: boolean): void {
    const state = this.hero;
    if (this.foe) {
      // #82: in a duel `hero` is the very state the other one's rules work on: they tick it, and slow the body.
      this.heroSlow = 1;
      return;
    }
    const p = this.host.heroPos;
    if (contact && p.y - this.host.heightAt(p.x, p.z) < 0.4) {
      const at = this.surfaces.contact(p.x, p.z);
      // The hero's own fire, water and ice spare the hero; streams wet everyone.
      if (at.kind && at.kind !== 'steam' && (at.natural || at.team === 'hollow')) {
        const e = this.touchEvent;
        e.surface = at.kind;
        e.burn = 1;
        e.owner = at.owner;
        e.team = at.team;
        this.heroEvent(e);
      }
    }
    if (hasStatus(state)) {
      const burning = state.burning.t > 0;
      this.tickEvent.dt = dt;
      const fx = stepElements(state, this.tickEvent, HERO_TRAITS, this.fx);
      if (burning && fx.dot > 0) this.host.burnHero(ELEMENT_TUNING.heroBurn * STATUS.burning.tick);
    }
    this.heroSlow = state.chilled.t > 0 || state.frozen.t > 0 ? ELEMENT_TUNING.heroChilled : state.soaked.t > 0 ? ELEMENT_TUNING.heroSoaked : 1;
  }

  /* Harness and housekeeping ------------------------------------------------ */

  /** Put a status on a target by hand (debug, tests). */
  give(enemy: Enemy, status: StatusId): void {
    const slot = enemy.elements[status];
    slot.t = STATUS[status].duration;
    slot.stacks = 1;
    if (status === 'burning') enemy.elements.burnPool = Math.max(enemy.elements.burnPool, this.host.spellPower() * 0.3);
    if (status === 'frozen') {
      enemy.elements.brittle = !this.traits(enemy).freezes;
      if (isHeld(enemy.elements)) this.host.enemies.onFrozen(enemy);
      enemy.frozen = isHeld(enemy.elements);
    }
  }

  statusesOf(state: ElementState): Record<string, number> {
    const out: Record<string, number> = {};
    for (const id of STATUS_IDS) if (state[id].t > 0) out[id] = Math.round(state[id].t * 100) / 100;
    return out;
  }

  /** Strength a shot still has (UI, harness). */
  strengthOf(shot: Shot | null): number {
    return shotStrength(shot);
  }

  clear(): void {
    this.freezing.clear();
    if (!this.half) {
      this.surfaces.clear();
      this.clash.clear();
      this.cover.clear();
      this.bodies.update();
    }
    stepElements(this.hero, { type: 'clear' }, HERO_TRAITS, this.fx);
    this.heroSlow = 1;
    this.incoming = null;
    for (const enemy of this.host.enemies.all) {
      stepElements(enemy.elements, { type: 'clear' }, NORMAL, this.fx);
      enemy.statusSlow = 1;
      enemy.frozen = false;
      enemy.onIce = false;
    }
    if (!this.half) this.surfaces.flushDirty(this.flush);
  }

  dispose(): void {
    if (this.half) return;
    this.cover.clear();
    this.bodies.dispose();
    this.standIn.dispose();
    this.chips.dispose();
  }
}

const _p = new THREE.Vector3();
/** A wave's two discs: distance and radius, as shares of its reach. */
const CONE: ReadonlyArray<readonly [number, number]> = [
  [0.36, 0.3],
  [0.72, 0.36],
];
/** What a jumped arc carries: a charge, no power. */
const ARC: ElementAttack = { element: 'storm', potency: 1, power: 0, ground: 0 };
const COLD: ElementAttack = { element: 'frost', potency: 1, power: 0, ground: 0 };

function put(x: number, y: number, z: number): typeof _view {
  _view.x = x;
  _view.y = y;
  _view.z = z;
  return _view;
}

export { SURFACE };
