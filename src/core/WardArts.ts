import type { EffectChip } from '../ui/EffectRow';
import * as THREE from 'three';
import { hexSphere, hexWall } from '../combat/hexCells';
import { bastionArc } from '../combat/elements/CoverField';
import type { WardRules } from '../combat/elements/ElementSystem';
import type { Shot } from '../combat/elements/clash';
import { ENEMY_ELEMENTS, type EdgeElement } from '../combat/elements/table';
import type { ElementId } from '../combat/elements/types';
import { crossDome, crossWall, HexBarrier, isWardSkill, rimeAnswer, turnedAway, veilMeets, wallFace, WARDS, type Crossing, type WardSkillId } from '../combat/wards';
import type { Enemy } from '../game/Enemies';
import { wallPlan, type WallPlan } from '../game/aimShapes';
import type { SpellId } from '../game/types';
import {
  barrierRaise, barrierStruck, rimeEnd, rimeRaise, rimeStruck, shock, veilDrip, veilFall, veilFreeze, veilRaise, veilThrough, wheelCarries, wheelRaise, wheelSheds, wheelTurn, wheelTurned,
} from '../visuals/vfx/arts/wardArts';
import { HEX_WHITE } from '../visuals/vfx/HexLight';
import { distanceXZ } from './GameSupport';
import { GuardArts } from './GuardArts';

/**
 * The defences of #104: Halo Lattice and Cloister (hexagon barriers, broken
 * cell by cell), Rainveil, Rimeguard and Galewheel. What they do with shots and
 * with other arts goes through `ElementSystem.wards`; blows on the hero are met
 * in `onPlayerHit`. Numbers and rules: `combat/wards`.
 */
type BarrierId = 'lattice' | 'cloister';

interface Standing {
  id: BarrierId;
  cells: HexBarrier;
  panel: number;
  readonly pos: THREE.Vector3;
  yaw: number;
  life: number;
}

interface Veil {
  readonly pos: THREE.Vector3;
  yaw: number;
  life: number;
  drip: number;
}

interface Rime {
  at: number;
  sign: number;
}

interface Wheel {
  life: number;
  sweep: number;
  turn: number;
  beat: number;
  carry: EdgeElement | null;
}

const WALL_CELLS = hexWall(WARDS.lattice.width, WARDS.lattice.height, WARDS.lattice.spacing, WARDS.lattice.bend);
const DOME_CELLS = hexSphere(WARDS.cloister.radius, WARDS.cloister.lift);
const CHARGED = { tint: 0xffe25a, fill: 1.25 };
/** Hollow this heavy walk through a barrier and break it on the way. */
const SMASH = { every: 0.35, power: 4 };

const _cross: Crossing = { t: 0, x: 0, y: 0, z: 0 };
const _plan: WallPlan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _way = { x: 0, z: 0 };

export class WardArts extends GuardArts implements WardRules {
  protected readonly barriers: Standing[] = [];
  private veil: Veil | null = null;
  private veilCharge = 0;
  private rime: Rime | null = null;
  private wheel: Wheel | null = null;
  /** Per Hollow: when it was last shocked, soaked, brushed or broke a cell, and where it last stood. */
  private readonly touched = new Map<string, number>();
  private readonly waded = new Map<number, { x: number; z: number }>();
  private readonly wardTally = { stopped: 0, brokenCells: 0, blocked: 0, veiled: 0, turned: 0, chilled: 0, frozen: 0, shocked: 0, steam: 0, iced: 0, melted: 0 };

  // ---- casting ---------------------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (!isWardSkill(spell)) {
      this.endRime(false);
      super.castSpell(spell);
      return;
    }
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead) return;
    if (spell === 'rime' && pilgrim.abilityUnlocked(spell)) {
      if (this.rime) return;
      if (this.blade || this.mage.rootLocked) {
        this.audio.ui();
        return;
      }
      if (this.flight.active || this.airborne) {
        this.audio.ui();
        this.showPlayerStatus('NEEDS FOOTING');
        return;
      }
    }
    const target = this.getAimTarget(spell);
    const x = target.x;
    const z = target.z;
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return;
    this.elements.wards = this;
    if (spell === 'rime') this.raiseRime();
    else this.performAbility(spell, () => this.raiseWard(spell, x, z));
  }

  private raiseWard(spell: Exclude<WardSkillId, 'rime'>, x: number, z: number): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    const p = this.playerPos;
    if (spell === 'cloister') this.raiseBarrier('cloister', p.x, p.y, p.z, this.playerFacing);
    else if (spell === 'galewheel') this.raiseWheel();
    else {
      if (Math.hypot(x - p.x, z - p.z) < 0.1) {
        x = p.x + Math.sin(this.playerFacing) * 3;
        z = p.z + Math.cos(this.playerFacing) * 3;
      }
      const w = wallPlan(p.x, p.z, x, z, null, _plan, spell);
      const y = this.world.heightAt(w.x, w.z);
      if (spell === 'lattice') this.raiseBarrier('lattice', w.x, y, w.z, Math.atan2(w.dirX, w.dirZ));
      else this.raiseVeil(w.x, y, w.z, Math.atan2(w.dirX, w.dirZ));
    }
  }

  private raiseBarrier(id: BarrierId, x: number, y: number, z: number, yaw: number): void {
    const old = this.barriers.find((b) => b.id === id);
    if (old) this.dropBarrier(old);
    const wall = id === 'lattice';
    const seats = wall ? WALL_CELLS : DOME_CELLS;
    const pos = new THREE.Vector3(x, y, z);
    const panel = this.vfx.hex.raise(seats, pos, yaw, { tint: HEX_WHITE, edge: wall ? 0.95 : 0.4, fill: wall ? 0.6 : 0.08, from: wall ? [0, 0, 0] : [0, WARDS.cloister.lift, WARDS.cloister.radius], speed: 13 });
    this.barriers.push({ id, cells: wall ? new HexBarrier(seats, WARDS.lattice.cell) : new HexBarrier(seats, WARDS.cloister.cell * (this.pilgrim?.hasSkill('cloister') ? WARDS.cloister.kindled : 1), WARDS.cloister.least), panel, pos, yaw, life: wall ? WARDS.lattice.life : WARDS.cloister.life });
    barrierRaise(this.vfx, x, y, z);
    if (!wall) this.openCloister();
    this.audio.cue('ward_rise', { at: pos });
    this.fireHint(id, wall ? 'Halo Lattice. Your own arts pass through it. Stone shatters it.' : 'Cloister. It goes where you go. Each cell breaks by itself, so mind the holes.', 5000);
  }

  /** The circle round the hero lights up, and whoever stood that near is pushed out to its edge. */
  private openCloister(): void {
    const p = this.playerPos;
    const { radius, hold } = WARDS.cloister;
    this.vfx.setWard(true, p, radius);
    this.shake(0.12, 0.24);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dying || enemy.isBoss || enemy.kind === 'golem') continue;
      const d = distanceXZ(enemy.pos, p);
      if (d >= hold || Math.abs(enemy.pos.y - p.y) > radius) continue;
      _a.set(enemy.pos.x - p.x, 0, enemy.pos.z - p.z);
      if (d < 0.05) _a.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
      // A push of 1 carries about two metres.
      this.enemies.react(enemy, _a.normalize(), (hold + 0.4 - d) / 1.9, 0, 0.2);
    }
  }

  private dropBarrier(b: Standing, from: THREE.Vector3 | null = null): void {
    const i = this.barriers.indexOf(b);
    if (i >= 0) this.barriers.splice(i, 1);
    this.vfx.hex.end(b.panel, from, 11);
    if (b.id === 'cloister') this.vfx.wardBreak(this.playerPos);
    this.audio.cue('ward_break', { at: b.pos });
  }

  private raiseVeil(x: number, y: number, z: number, yaw: number): void {
    if (this.veil) this.dropVeil();
    this.veil = { pos: new THREE.Vector3(x, y, z), yaw, life: WARDS.veil.life, drip: 0 };
    this.veilCharge = 0;
    this.vfx.veil.raise(x, y, z, yaw);
    veilRaise(this.vfx, x, y, z, yaw, WARDS.veil.width);
    const c = Math.cos(yaw) * WARDS.veil.width * 0.46;
    const s = Math.sin(yaw) * WARDS.veil.width * 0.46;
    this.elements.markLine('veil', _a.set(x - c, y, z + s), _b.set(x + c, y, z - s), 0.9);
    this.audio.cue('veil_rise', { at: this.veil.pos });
    this.fireHint('veil', 'Rainveil. Shots come out of it slow and weak. Storm electrifies it, frost makes it a wall, fire boils it away.', 5600);
  }

  private dropVeil(quiet = false): void {
    const v = this.veil;
    if (!v) return;
    this.veil = null;
    this.veilCharge = 0;
    this.waded.clear();
    this.vfx.veil.end(quiet);
    if (!quiet) veilFall(this.vfx, v.pos.x, v.pos.y, v.pos.z, v.yaw, WARDS.veil.width);
  }

  private raiseRime(): void {
    const p = this.playerPos;
    this.stopChase('cast');
    this.moveTarget = null;
    this.mage.setFacing(this.playerFacing, true);
    this.mage.perform('rime');
    this.rime = { at: this.elapsed, sign: rimeRaise(this.vfx, p, this.playerFacing) };
    this.elements.mark('rime', p, WARDS.rime.ground);
    this.combatTimer = Math.max(this.combatTimer, 3);
    this.fireHint('rime', 'Rimeguard. Whoever strikes you is chilled; met as it goes up, frozen. Shots pass it and fire melts it.', 5200);
  }

  private endRime(melted: boolean): void {
    const r = this.rime;
    if (!r) return;
    this.rime = null;
    rimeEnd(this.vfx, r.sign, this.playerPos, melted);
    if (this.mage.action.id === 'rime') this.mage.abortActions();
    if (melted) {
      this.wardTally.melted++;
      this.elements.wardMeets('melt', 'solar', this.playerPos, 1.4);
      this.audio.cue('veil_through', { at: this.playerPos });
      this.showPlayerStatus('MELTED');
    }
  }

  private raiseWheel(): void {
    this.wheel = { life: WARDS.galewheel.life, sweep: 0, turn: 0, beat: 0, carry: null };
    wheelRaise(this.vfx, this.playerPos);
    this.fireHint('galewheel', 'Galewheel. It turns shots away and sweeps up what lies on the ground: fire, water or ice goes round with it.', 5200);
  }

  // ---- places ------------------------------------------------------------------------

  /** A world point in the frame of something standing at `pos`, turned by `yaw`. */
  private local(pos: THREE.Vector3, yaw: number, p: { x: number; y: number; z: number }, out: THREE.Vector3): THREE.Vector3 {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const dx = p.x - pos.x;
    const dz = p.z - pos.z;
    return out.set(dx * c - dz * s, p.y - pos.y, dx * s + dz * c);
  }

  private world3(pos: THREE.Vector3, yaw: number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return out.set(pos.x + x * c + z * s, pos.y + y, pos.z - x * s + z * c);
  }

  private crossing(b: Standing, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): Crossing | null {
    const a = this.local(b.pos, b.yaw, from, _a);
    const c = this.local(b.pos, b.yaw, to, _b);
    if (b.id === 'cloister') {
      const { radius, lift } = WARDS.cloister;
      const met = crossDome(a.x, a.y - lift, a.z, c.x, c.y - lift, c.z, radius, _cross);
      if (met) met.y += lift;
      return met;
    }
    const { width, height, bend } = WARDS.lattice;
    return crossWall(a.x, a.y, a.z, c.x, c.y, c.z, width, height, bend, _cross);
  }

  private due(key: string, every: number): boolean {
    if (this.elapsed - (this.touched.get(key) ?? -Infinity) < every) return false;
    this.touched.set(key, this.elapsed);
    return true;
  }

  // ---- barriers ------------------------------------------------------------------------

  /** Something meets a barrier at a point of its own frame. Returns the share of it that goes on. */
  private strikeBarrier(b: Standing, x: number, y: number, z: number, power: number, element: ElementId): number {
    const cell = b.cells.at(x, y, z);
    if (cell < 0) return 1;
    const left = b.cells.hit(cell, power, element);
    const seat = b.cells.seats[cell];
    this.world3(b.pos, b.yaw, seat.x, seat.y, seat.z, _hit);
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const broke = b.cells.broken.length;
    this.vfx.hex.strike(b.panel, _hit.x, _hit.y, _hit.z, 0.85 + Math.min(0.9, power * 0.12));
    for (const i of b.cells.broken) this.vfx.hex.breakCell(b.panel, i, element === 'stone' ? 2.6 : 1.5);
    for (const i of [cell, ...seat.near]) if (b.cells.hp[i] > 0) this.vfx.hex.wear(b.panel, i, 1 - b.cells.hp[i] / b.cells.full);
    barrierStruck(this.vfx, _hit.x, _hit.y, _hit.z, seat.nx * c + seat.nz * s, -seat.nx * s + seat.nz * c, broke);
    this.wardTally.brokenCells += broke;
    this.audio.cue(broke > 0 ? 'ward_crack' : 'ward_hit', { at: _hit, gain: broke > 3 ? 1.3 : 1 });
    if (element === 'stone' && broke > 1) this.elements.wardMeets('splinter', 'stone', _hit, 1.6);
    if (b.cells.spent) this.dropBarrier(b, _hit.clone());
    return left;
  }

  /** #257: a Cleave comes through: barriers and the veil in its way fall as a whole. */
  sever(ax: number, az: number, bx: number, bz: number, radius: number): void {
    for (const b of [...this.barriers]) {
      const wall = b.id === 'lattice';
      if (!this.inWay(b.pos, b.yaw, wall ? WARDS.lattice.width / 2 : WARDS.cloister.radius, wall ? WARDS.lattice.bend : 0, ax, az, bx, bz, radius)) continue;
      this.dropBarrier(b, _hit.set(bx, b.pos.y + 1.1, bz).clone());
      this.showPlayerStatus('BROKEN');
    }
    const v = this.veil;
    if (v && this.inWay(v.pos, v.yaw, WARDS.veil.width / 2, WARDS.veil.bend, ax, az, bx, bz, radius)) this.dropVeil();
  }

  protected override loseGuard(): boolean {
    const had = this.barriers.length > 0 || this.rime !== null || this.wheel !== null;
    for (const b of [...this.barriers]) this.dropBarrier(b);
    if (this.rime) this.endRime(false);
    this.wheel = null;
    return super.loseGuard() || had;
  }

  /** #220: a barrier of this hero's across the way from a to b. */
  protected barrierAcross(ax: number, az: number, bx: number, bz: number, radius: number): boolean {
    return this.barriers.some((b) => this.inWay(b.pos, b.yaw, b.id === 'lattice' ? WARDS.lattice.width / 2 : WARDS.cloister.radius, b.id === 'lattice' ? WARDS.lattice.bend : 0, ax, az, bx, bz, radius));
  }

  /** #82: the skill whose blow is landing on this hero (`DuelBody`). */
  protected strikingArt: string | null = null;
  private tornAt = -1;

  /** The last blow had a shield to go through first: it hurts, it does not stun. */
  protected get wasShielded(): boolean {
    return this.elapsed - this.tornAt < 0.05;
  }

  /** #214: a blade came at it with the whole body behind: a hole to follow through, and the storm in the cells goes with them. */
  private tearBarrier(b: Standing, x: number, y: number, z: number, share: number): void {
    b.cells.tear(x, y, z, share);
    this.tornAt = this.elapsed;
    if (b.cells.charged > 0) {
      b.cells.charged = 0;
      this.vfx.hex.recolor(b.panel, { tint: HEX_WHITE, fill: b.id === 'lattice' ? 0.6 : 0.08 });
    }
    this.world3(b.pos, b.yaw, x, y, z, _hit);
    for (const i of b.cells.broken) this.vfx.hex.breakCell(b.panel, i, 2.6);
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const l = Math.hypot(x, z) || 1;
    barrierStruck(this.vfx, _hit.x, _hit.y, _hit.z, (x * c + z * s) / l, (z * c - x * s) / l, b.cells.broken.length);
    this.wardTally.brokenCells += b.cells.broken.length;
    this.audio.cue('ward_crack', { at: _hit, gain: 1.4 });
    this.shake(0.3, 0.3);
    if (b.cells.spent) this.dropBarrier(b, _hit.clone());
  }

  /** Storm left in a barrier or a veil jumps into whoever touches it. */
  private shockBy(enemy: Enemy, from: THREE.Vector3): void {
    if (!enemy.alive || !this.pilgrim || !this.due(`shock${enemy.id}`, WARDS.barrier.shockEvery)) return;
    this.wardTally.shocked++;
    _to.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
    shock(this.vfx, from, _to);
    this.audio.cue('ward_shock', { at: _to });
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * WARDS.barrier.shock);
    this.applyHit(enemy, rolled.damage, rolled.crit, 'wardshock', 'medium');
    if (enemy.alive) this.enemies.react(enemy, _a.copy(enemy.pos).sub(from).setY(0).normalize(), 0.4, 0, 0.35);
  }

  /** Bodies are held at the light; the heaviest break through it. */
  private holdBodies(b: Standing): void {
    const wall = b.id === 'lattice';
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dying) continue;
      const at = this.local(b.pos, b.yaw, enemy.pos, _a);
      if (at.y > (wall ? WARDS.lattice.height : WARDS.cloister.radius) || at.y < (wall ? -2 : -WARDS.cloister.radius)) continue;
      let nx = 0;
      let nz: number;
      let depth: number;
      let cell: number;
      if (wall) {
        if (Math.abs(at.x) > WARDS.lattice.width / 2) continue;
        const f = at.z - wallFace(at.x, WARDS.lattice.bend);
        const reach = enemy.radius * 0.7 + 0.12;
        if (Math.abs(f) > reach) continue;
        nz = f >= 0 ? 1 : -1;
        depth = reach - Math.abs(f);
        cell = b.cells.at(at.x, 1.1, at.z - f);
      } else {
        const d = Math.hypot(at.x, at.z);
        const { hold, radius, lift } = WARDS.cloister;
        // Whoever is already well inside is inside.
        if (d > hold || d < hold - 0.7) continue;
        nx = at.x / d;
        nz = at.z / d;
        depth = hold - d;
        const k = Math.sqrt(radius ** 2 - (0.7 - lift) ** 2);
        cell = b.cells.at(nx * k, 0.7, nz * k);
      }
      if (cell < 0) continue;
      const seat = b.cells.seats[cell];
      if (b.cells.charged > 0) this.shockBy(enemy, this.world3(b.pos, b.yaw, seat.x, seat.y, seat.z, _from));
      if (enemy.kind === 'golem' || enemy.isBoss) {
        if (this.due(`smash${enemy.id}`, SMASH.every)) this.strikeBarrier(b, seat.x, seat.y, seat.z, SMASH.power, 'stone');
        if (!this.barriers.includes(b)) return;
        continue;
      }
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      enemy.pos.x += (nx * c + nz * s) * depth;
      enemy.pos.z += (-nx * s + nz * c) * depth;
    }
  }

  // ---- what the element rules ask (`WardRules`) ---------------------------------------------

  shot(shot: Shot, to: { x: number; y: number; z: number }): boolean {
    if (this.stillCuts(to)) return false;
    for (const b of [...this.barriers]) {
      const met = this.crossing(b, shot, to);
      if (!met) continue;
      const left = this.strikeBarrier(b, met.x, met.y, met.z, shot.power, shot.element);
      shot.power *= left;
      if (left > 0) continue;
      this.wardTally.stopped++;
      return false;
    }
    const v = this.veil;
    if (v && shot.pace === 1) {
      const a = this.local(v.pos, v.yaw, shot, _a);
      const c = this.local(v.pos, v.yaw, to, _b);
      const { width, height, bend, pace, power } = WARDS.veil;
      const met = crossWall(a.x, a.y, a.z, c.x, c.y, c.z, width, height, bend, _cross);
      if (met) {
        shot.pace = pace;
        shot.power *= power;
        this.wardTally.veiled++;
        this.vfx.veil.strike(met.x, met.y, 1.2);
        this.world3(v.pos, v.yaw, met.x, met.y, met.z, _hit);
        const l = Math.hypot(to.x - shot.x, to.z - shot.z) || 1;
        veilThrough(this.vfx, _hit.x, _hit.y, _hit.z, (to.x - shot.x) / l, (to.z - shot.z) / l);
        this.audio.cue('veil_through', { at: _hit });
      }
    }
    const w = this.wheel;
    if (w && !shot.turned && shot.full <= WARDS.galewheel.heaviest) {
      const p = this.playerPos;
      const ox = to.x - p.x;
      const oz = to.z - p.z;
      const dx = to.x - shot.x;
      const dz = to.z - shot.z;
      if (Math.hypot(ox, oz) < WARDS.galewheel.radius && Math.abs(to.y - p.y - 1.1) < 1.8 && ox * dx + oz * dz < 0) {
        const away = turnedAway(ox, oz, dx, dz);
        this.wardTally.turned++;
        wheelTurned(this.vfx, to.x, to.y, to.z, away.x, away.z);
        this.audio.cue('wheel_turn', { at: _hit.set(to.x, to.y, to.z) });
        this.showPlayerStatus('TURNED');
        // A bolt that cannot be steered is simply blown out.
        if (shot.art !== 'archer') return false;
        shot.turned = { x: away.x, y: 0.22, z: away.z };
      }
    }
    return true;
  }

  /** An art of real strength runs from a to b, `radius` wide: what stands there takes it up. */
  art(element: ElementId, ax: number, az: number, bx: number, bz: number, radius: number): void {
    if (element === 'storm' && this.elapsed - this.tornAt > 0.5) {
      for (const b of this.barriers) {
        if (!this.inWay(b.pos, b.yaw, b.id === 'lattice' ? WARDS.lattice.width / 2 : WARDS.cloister.radius, b.id === 'lattice' ? WARDS.lattice.bend : 0, ax, az, bx, bz, radius)) continue;
        if (b.cells.charged <= 0) this.elements.wardMeets('electrify', 'storm', b.pos, 2.4);
        b.cells.charged = WARDS.barrier.charge;
        this.vfx.hex.recolor(b.panel, CHARGED);
      }
    }
    const v = this.veil;
    const meets = veilMeets(element);
    if (!v || !meets || !this.inWay(v.pos, v.yaw, WARDS.veil.width / 2, WARDS.veil.bend, ax, az, bx, bz, radius)) return;
    const { x, y, z } = v.pos;
    const along = { x: Math.cos(v.yaw), z: -Math.sin(v.yaw) };
    if (meets === 'conduct') {
      if (this.veilCharge <= 0) this.elements.wardMeets('electrify', 'storm', v.pos, 2.8);
      this.veilCharge = WARDS.barrier.charge;
      return;
    }
    if (meets === 'steam') {
      this.wardTally.steam++;
      this.dropVeil(true);
      for (const u of [-0.33, 0, 0.33]) this.elements.wardCloud(x + along.x * u * WARDS.veil.width, z + along.z * u * WARDS.veil.width, 1.9);
      this.elements.wardMeets('steam', 'solar', _hit.set(x, y + 1, z), 2.8);
      return;
    }
    this.wardTally.iced++;
    this.dropVeil(true);
    veilFreeze(this.vfx, x, y, z, v.yaw, WARDS.veil.width);
    const { hp, life, blocks } = WARDS.veil.ice;
    const specs = bastionArc(x, z, Math.sin(v.yaw), Math.cos(v.yaw), WARDS.veil.width, 0.95, blocks);
    for (const s of specs) {
      s.halfWidth *= 1.25;
      s.halfThick = 0.55;
    }
    this.elements.wardIce(specs, { hp, life });
    this.elements.wardMeets('freeze', 'frost', _hit.set(x, y + 1, z), 2.8);
  }

  /** Does a line (or a disc: a = b) of this radius touch something standing `half` to each side? */
  private inWay(pos: THREE.Vector3, yaw: number, half: number, bend: number, ax: number, az: number, bx: number, bz: number, radius: number): boolean {
    const a = this.local(pos, yaw, _from.set(ax, pos.y, az), _a);
    const b = this.local(pos, yaw, _to.set(bx, pos.y, bz), _b);
    const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 0.5));
    for (let i = 0; i <= steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / steps;
      const z = a.z + ((b.z - a.z) * i) / steps;
      if (bend === 0) {
        if (Math.hypot(x, z) < half + radius) return true;
      } else if (Math.abs(x) < half + radius * 0.6 && Math.abs(z - wallFace(x, bend)) < radius + 0.3) return true;
    }
    return false;
  }

  /** The way round a standing Lattice, for whoever it holds. */
  detour(from: { x: number; y: number; z: number }, tx: number, tz: number, radius: number): { x: number; z: number } | null {
    // The heaviest walk straight at it and break it (`holdBodies`).
    if (radius > 1) return null;
    for (const b of this.barriers) {
      if (b.id !== 'lattice') continue;
      _from.set(from.x, b.pos.y + 0.9, from.z);
      const met = this.crossing(b, _from, _to.set(tx, b.pos.y + 0.9, tz));
      if (!met || b.cells.at(met.x, met.y, met.z) < 0) continue;
      const at = this.local(b.pos, b.yaw, _from, _a);
      if (Math.abs(at.z) > 9) continue;
      const end = (met.x >= 0 ? 1 : -1) * (WARDS.lattice.width / 2 + radius + 0.7);
      this.world3(b.pos, b.yaw, end, 0, at.z > 0 ? 0.3 : -0.9, _hit);
      _way.x = _hit.x;
      _way.z = _hit.z;
      return _way;
    }
    return null;
  }

  // ---- what reaches the hero --------------------------------------------------------------

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    if (this.pilgrim && this.mode === 'playing') {
      const id = this.elements.landing;
      const attack = id ? ENEMY_ELEMENTS[id] : this.elements.struckBy;
      const element = attack?.element ?? 'aether';
      const shot = this.enemies.shooter !== null;
      // #82: between fighters a skill is met here, however it came.
      if ((!shot || this.elements.struckBy) && this.barriers.length > 0) {
        // A shot was met in the air; a blow is met on its way in.
        const by = attacker?.pos ?? source;
        _from.set(by.x, this.playerPos.y + 1.1, by.z);
        const from = _from.clone();
        // Cloister is all round the hero: a blow from within its edge meets the cell on that side just the same.
        const near = distanceXZ(from, this.playerPos);
        if (near < WARDS.cloister.radius + 0.1 && this.barriers.some((b) => b.id === 'cloister')) {
          const k = (WARDS.cloister.radius + 0.1) / Math.max(near, 1e-3);
          if (near < 1e-3) from.z += WARDS.cloister.radius + 0.1;
          else from.set(this.playerPos.x + (from.x - this.playerPos.x) * k, from.y, this.playerPos.z + (from.z - this.playerPos.z) * k);
        }
        const to = this.playerPos.clone().setY(this.playerPos.y + 1.1);
        for (const b of [...this.barriers]) {
          const met = this.crossing(b, from, to);
          if (!met) continue;
          const tear = b.id === 'cloister' && this.strikingArt ? WARDS.cloister.tears[this.strikingArt] : undefined;
          if (tear !== undefined && b.cells.at(met.x, met.y, met.z) >= 0) {
            this.tearBarrier(b, met.x, met.y, met.z, tear);
            this.wardTally.blocked++;
            this.showPlayerStatus(this.barriers.includes(b) ? 'TORN' : 'BROKEN');
            // The rest of it comes through the hole it made.
            amount *= WARDS.cloister.follows;
            continue;
          }
          const charged = b.cells.charged > 0;
          const left = this.strikeBarrier(b, met.x, met.y, met.z, attack?.power ?? (heavy ? 4 : 1.5), element);
          if (charged && attacker && left < 1) this.shockBy(attacker, _hit.clone());
          amount *= left;
          if (left > 0) continue;
          this.wardTally.blocked++;
          this.combatTimer = Math.max(this.combatTimer, 3);
          this.showPlayerStatus('BLOCKED');
          return;
        }
      }
      const r = this.rime;
      if (r) {
        const answer = rimeAnswer(this.elapsed - r.at, !shot && attacker !== undefined, element);
        if (answer.kind === 'melt') this.endRime(true);
        else if (answer.kind !== 'through' && attacker) {
          this.rimeTake(attacker, answer.kind === 'freeze');
          amount *= answer.leak;
          if (amount <= 0) return;
        }
      }
    }
    super.onPlayerHit(amount, heavy, source, attacker);
  }

  private rimeTake(attacker: Enemy, freeze: boolean): void {
    const pilgrim = this.pilgrim!;
    const p = this.playerPos;
    _a.set(attacker.pos.x - p.x, 0, attacker.pos.z - p.z);
    if (_a.lengthSq() < 1e-6) _a.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    const dir = _a.normalize().clone();
    this.playerFacing = Math.atan2(dir.x, dir.z);
    rimeStruck(this.vfx, this.rime!.sign, p, dir.x, dir.z, freeze);
    this.audio.cue('rime_hit', { at: p });
    this.shake(freeze ? 0.24 : 0.14, 0.26);
    const rolled = this.rollDamage(pilgrim.stats.spellPower * WARDS.rime.damage);
    this.applyHit(attacker, rolled.damage, rolled.crit, 'rime', 'medium');
    if (freeze) {
      this.wardTally.frozen++;
      if (attacker.alive) this.elements.give(attacker, 'frozen');
      this.showEnemyStatus(attacker, 'FROZEN');
      pilgrim.invuln = Math.max(pilgrim.invuln, 0.2);
    } else {
      this.wardTally.chilled++;
      this.showPlayerStatus('BLOCKED');
    }
  }

  // ---- time --------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    for (const b of [...this.barriers]) {
      if (b.id === 'cloister') {
        this.vfx.hex.place(b.panel, b.pos.copy(this.playerPos));
        this.vfx.setWard(true, this.playerPos, WARDS.cloister.radius);
      }
      b.life -= dt;
      if (b.cells.charged > 0) {
        b.cells.charged -= dt;
        if (b.cells.charged <= 0) this.vfx.hex.recolor(b.panel, { tint: HEX_WHITE, fill: b.id === 'lattice' ? 0.6 : 0.08 });
      }
      if (b.life <= 0) this.dropBarrier(b);
      else this.holdBodies(b);
    }
    this.updateVeil(dt);
    this.updateRime();
    this.updateWheel(dt);
    if (this.touched.size > 200) this.touched.clear();
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    const b = this.barriers.find((x) => x.id === 'cloister');
    if (b) {
      const { least, life } = WARDS.cloister;
      const whole = (b.cells.standing / b.cells.seats.length - least) / (1 - least);
      out.push({ id: 'cloister', ring: b.life / life, text: `${Math.ceil(b.life)}`, low: whole < 0.4 });
    }
    if (this.wheel) out.push({ id: 'galewheel', ring: this.wheel.life / WARDS.galewheel.life, text: `${Math.ceil(this.wheel.life)}` });
  }

  private updateVeil(dt: number): void {
    const v = this.veil;
    if (!v) return;
    v.life -= dt;
    this.veilCharge = Math.max(0, this.veilCharge - dt);
    this.vfx.veil.charge(Math.min(1, this.veilCharge * 2));
    if (v.life <= 0) {
      this.dropVeil();
      return;
    }
    v.drip -= dt;
    if (v.drip <= 0) {
      v.drip = 0.07;
      veilDrip(this.vfx, v.pos.x, v.pos.y, v.pos.z, v.yaw, WARDS.veil.width);
    }
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dying) continue;
      const at = this.local(v.pos, v.yaw, enemy.pos, _a);
      const inside = Math.abs(at.x) < WARDS.veil.width / 2 && Math.abs(at.z - wallFace(at.x, WARDS.veil.bend)) < 0.5 + enemy.radius && at.y < WARDS.veil.height && at.y > -2;
      const last = this.waded.get(enemy.id);
      if (!inside) {
        if (last) this.waded.delete(enemy.id);
        continue;
      }
      const x = at.x;
      if (last) {
        // The water drags at them.
        enemy.pos.x = last.x + (enemy.pos.x - last.x) * WARDS.veil.wade;
        enemy.pos.z = last.z + (enemy.pos.z - last.z) * WARDS.veil.wade;
        last.x = enemy.pos.x;
        last.z = enemy.pos.z;
      } else {
        this.waded.set(enemy.id, { x: enemy.pos.x, z: enemy.pos.z });
      }
      if (this.due(`wet${enemy.id}`, WARDS.veil.every)) {
        this.vfx.veil.strike(x, 1, 0.8);
        this.elements.onHit(enemy, 1, 'veil', 'light');
      }
      if (this.veilCharge > 0) this.shockBy(enemy, _from.set(enemy.pos.x, v.pos.y + 2.2, enemy.pos.z).clone());
    }
  }

  private updateRime(): void {
    const r = this.rime;
    if (!r) return;
    const p = this.playerPos;
    if (this.mage.rootLocked || this.flight.active) {
      this.endRime(false);
      return;
    }
    if (this.elements.takeUp(p.x, p.z, p.x, p.z) === 'solar') {
      this.endRime(true);
      return;
    }
    if (this.elapsed - r.at >= WARDS.rime.hold) {
      this.endRime(false);
      return;
    }
    if (this.mage.action.id !== 'rime') this.mage.perform('rime');
    this.vfx.sign.place(r.sign, p.x + Math.sin(this.playerFacing) * 1.05, p.y + 1.25, p.z + Math.cos(this.playerFacing) * 1.05, this.playerFacing);
    this.vfx.aura.place(p);
    this.combatTimer = Math.max(this.combatTimer, 2);
  }

  private updateWheel(dt: number): void {
    const w = this.wheel;
    if (!w) return;
    const p = this.playerPos;
    const { radius, damage, every, push, sweep } = WARDS.galewheel;
    w.life -= dt;
    this.vfx.wheel.place(p);
    if (w.life <= 0) {
      this.wheel = null;
      this.vfx.wheel.end();
      return;
    }
    w.beat -= dt;
    if (w.beat <= 0) {
      w.beat = 0.05;
      w.turn++;
      wheelTurn(this.vfx, p, w.turn, radius);
      if (w.carry) wheelSheds(this.vfx, p, w.turn, radius, w.carry);
    }
    w.sweep -= dt;
    if (w.sweep <= 0 && !this.flight.active) {
      w.sweep = sweep;
      const taken = this.elements.takeUp(p.x - 1.4, p.z, p.x + 1.4, p.z) ?? this.elements.takeUp(p.x, p.z - 1.4, p.x, p.z + 1.4);
      if (taken && !w.carry) {
        w.carry = taken;
        wheelCarries(this.vfx, p, taken);
        this.elements.wardMeets('gather', taken, p, 1.9);
      }
      this.elements.sweepGround(p.x, p.z, radius);
    }
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.dying || distanceXZ(enemy.pos, p) > radius + enemy.radius || Math.abs(enemy.pos.y - p.y) > 2.5) continue;
      if (!this.due(`wheel${enemy.id}`, every)) continue;
      const rolled = this.rollDamage(this.pilgrim!.stats.spellPower * damage);
      this.elements.edge = w.carry;
      this.applyHit(enemy, rolled.damage, rolled.crit, 'galewheel', 'light');
      this.elements.edge = null;
      if (enemy.alive) this.enemies.react(enemy, _a.set(enemy.pos.x - p.x, 0, enemy.pos.z - p.z).normalize(), push, 0, 0.1);
    }
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.barriers.length = 0;
    this.veil = null;
    this.veilCharge = 0;
    this.rime = null;
    this.wheel = null;
    this.touched.clear();
    this.waded.clear();
  }

  // ---- the hero meanwhile ---------------------------------------------------------------------

  protected override speedScale(): number {
    return super.speedScale() * (this.rime ? WARDS.rime.speed : 1);
  }

  protected override tryBasicAttack(): boolean {
    this.endRime(false);
    return super.tryBasicAttack();
  }

  protected override freeAttack(): boolean {
    this.endRime(false);
    return super.freeAttack();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    const gone = super.performEvade(dirX, dirZ);
    if (gone) this.endRime(false);
    return gone;
  }

  protected override jump(): void {
    this.endRime(false);
    super.jump();
  }

  protected override castUltimate(): void {
    this.endRime(false);
    super.castUltimate();
  }

  /** Harness surface (`__aurelith.wards`). */
  debugWards(): {
    state: () => {
      barriers: Array<{ id: string; cells: number; standing: number; charged: number; life: number; x: number; y: number; z: number }>;
      veil: { life: number; charge: number; x: number; z: number } | null;
      rime: number | null;
      wheel: { life: number; carry: string | null } | null;
      tally: WardArts['wardTally'];
    };
    /** A blow from (x, z) on whatever barrier stands before the hero. */
    strike: (x: number, z: number, power: number, element: ElementId, y?: number) => number;
  } {
    return {
      state: () => ({
        barriers: this.barriers.map((b) => ({ id: b.id, cells: b.cells.seats.length, standing: b.cells.standing, charged: Math.max(0, b.cells.charged), life: b.life, x: b.pos.x, y: b.pos.y, z: b.pos.z })),
        veil: this.veil ? { life: this.veil.life, charge: this.veilCharge, x: this.veil.pos.x, z: this.veil.pos.z } : null,
        rime: this.rime ? this.elapsed - this.rime.at : null,
        wheel: this.wheel ? { life: this.wheel.life, carry: this.wheel.carry } : null,
        tally: { ...this.wardTally },
      }),
      strike: (x, z, power, element, y = 1.2) => {
        const from = new THREE.Vector3(x, this.playerPos.y + y, z);
        const to = this.playerPos.clone().setY(this.playerPos.y + y);
        let left = 1;
        for (const b of [...this.barriers]) {
          const met = this.crossing(b, from, to);
          if (met) left *= this.strikeBarrier(b, met.x, met.y, met.z, power, element);
        }
        return left;
      },
    };
  }
}
