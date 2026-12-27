import { DUEL } from '../game/fighter';
import { releaseAfter } from '../game/builds';
import * as THREE from 'three';
import { TIDE, laneAt, laneRuns, laneYaw, lanePoint, prisonAnswer, prisonDamage, running, tideWave, type PrisonEnd, type TideWave } from '../combat/waters';
import { FROST, iceShardDamage, spearSeat } from '../combat/frost';
import { attackOf } from '../combat/elements/table';
import { isHeavy, type ElementId } from '../combat/elements/types';
import type { Shot } from '../combat/elements/clash';
import type { Cover, CoverSegment } from '../combat/elements/CoverField';
import { pathPointAt } from '../game/aimPath';
import { wallPlan, type PathPoint, type WallPlan } from '../game/aimShapes';
import type { Enemy, HitWeight } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { frostBurst, frostRow, glacierBurst, glacierMelt, glacierRise, slideDust, spearForm, spearStick, spearThrow, spearWake } from '../visuals/vfx/arts/frostArts';
import type { HeldCrystal } from '../visuals/vfx/matter/Crystals';
import { prisonBurst, prisonDrip, prisonFreeze, prisonGather, prisonShatter, prisonShock, rainCloud, rainMist, riptideCrash, riptideFall, riptideGather, riptideRun } from '../visuals/vfx/arts/tideArts';
import { WAVE_COLUMNS, type DrivenWave, type WaterBall } from '../visuals/vfx/matter/Water';
import { damp } from '../visuals/characters/ProceduralKit';
import { COVER } from '../combat/elements/CoverField';
import type { GameOptions } from './GameSupport';
import { StoneArts } from './StoneArts';

/**
 * Tide and Frost magic (#101), a layer between `StoneArts` and `BladeArts`.
 * Wet ground, soaking, freezing and lightning in a pool are the element rules'
 * (`ElementSystem`); this layer moves the water and holds who is caught in it.
 * Numbers and rules: `combat/waters`.
 */
export type WaterSkillId = 'riptide' | 'waterprison' | 'rainfall' | 'icespears' | 'frostbreak' | 'glacier';

interface Riptide {
  wave: TideWave;
  t: number;
  /** Seconds since it began to fall apart, or −1. */
  fall: number;
  body: number;
  back: number;
  look: DrivenWave;
  next: number;
  foam: number;
  struck: Set<number>;
  carried: Map<number, number>;
}

interface Prison {
  t: number;
  beat: number;
  phase: 'gather' | 'hold' | 'ice';
  x: number;
  z: number;
  enemy: Enemy | null;
  ball: WaterBall | null;
  drown: number;
  /** A blow has ended it: dealt with in the next step, outside that blow. */
  end: PrisonEnd | null;
}

interface Rain {
  t: number;
  x: number;
  z: number;
  tick: number;
  puff: number;
  drops: number;
}

interface Spear {
  phase: 'seat' | 'fly' | 'stuck';
  /** Its place in the volley. */
  i: number;
  t: number;
  ice: HeldCrystal | null;
  /** Its tip. */
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  end: THREE.Vector3;
  left: number;
  shot: Shot | null;
  enemy: Enemy | null;
  off: THREE.Vector3;
}

interface Volley {
  t: number;
  /** Seconds since the first was thrown, or −1. */
  thrown: number;
  spears: Spear[];
}

/** Frostbreak: the ice running out, standing, or bursting along its length. */
interface Breaking {
  phase: 'run' | 'stand' | 'burst';
  x: number;
  z: number;
  yaw: number;
  t: number;
  /** Rows up (or burst), and how many there are. */
  done: number;
  rows: number;
  shot: Shot | null;
  struck: Set<number>;
}

export interface WaterRecord {
  id: WaterSkillId;
  hits: number;
  /** Riptide: how many it carried. Water Prison: 1 when it closed on someone. */
  held: number;
  /** Riptide: strips a wall stopped. Ice Spears: stuck in the ground or a wall. Glacier: blocks raised. */
  stopped: number;
  /** Glacier: blocks melted, and burst into shards. */
  melted: number;
  burst: number;
  /** Water Prison: how it ended. */
  end: PrisonEnd | null;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _out = { d: 0 };
const _at = { x: 0, z: 0 };
const _seat = { right: 0, up: 0, back: 0 };
const _pt: PathPoint = { x: 0, y: 0, z: 0 };
const _plan: WallPlan = { x: 0, z: 0, dirX: 0, dirZ: 1, width: 0 };
const SPEAR = 1.75;

export class WaterArts extends StoneArts {
  private readonly riptides: Riptide[] = [];
  private readonly prisons: Prison[] = [];
  private readonly rains: Rain[] = [];
  /** Balls of water that are coming apart. */
  private readonly loose: WaterBall[] = [];
  private readonly volleys: Volley[] = [];
  private readonly breaks: Breaking[] = [];
  private readonly burstIce = { x: 0, y: 0, z: 0, dx: 0, dz: 0, n: 0 };
  private sliding = false;
  private slideBeat = 0;
  private glazeIn = 0;
  private lastWater: WaterRecord | null = null;

  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    this.vfx.matter.group.add(this.vfx.matter.crystals.adopt(this.elements.bodies.glacier));
    this.elements.onIceBurst = (s, x, z) => this.iceBroke(s, x, z);
    this.elements.onIceMelt = (s) => {
      if (s.look !== 'glacier') return;
      glacierMelt(this.vfx.matter, s.x, s.y, s.z, s.height);
      if (this.lastWater?.id === 'glacier') this.lastWater.melted++;
    };
    this.disposers.push(this.events.on('hit', (hit) => this.prisonStruck(hit.target, hit.source, hit.weight)));
  }

  private recordWater(id: WaterSkillId): WaterRecord {
    return (this.lastWater = { id, hits: 0, held: 0, stopped: 0, melted: 0, burst: 0, end: null });
  }

  private waterHit(enemy: Enemy, power: number, weight: HitWeight, id: WaterSkillId): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
    if (this.lastWater?.id === id) this.lastWater.hits++;
  }

  /** Hurt without a blow (rain, drowning): no flash, no number. */
  private seep(enemy: Enemy, power: number): void {
    const dealt = this.enemies.burn(enemy, (this.pilgrim?.stats.spellPower ?? 0) * power, 'seep');
    if (dealt > 0) this.events.emit('statusDamage', { target: enemy, amount: dealt, status: 'soaked' });
  }

  private readonly ground = (x: number, z: number): number => this.world.heightAt(x, z);

  // ---- Riptide -----------------------------------------------------------------------

  protected override castRiptide(target: THREE.Vector3): void {
    const p = this.playerPos;
    const yaw = Math.hypot(target.x - p.x, target.z - p.z) > 0.3 ? Math.atan2(target.x - p.x, target.z - p.z) : this.playerFacing;
    const { water } = this.vfx.matter;
    const wave = tideWave(p.x, p.z, yaw);
    this.recordWater('riptide');
    this.riptides.push({
      wave, t: 0, fall: -1, body: water.hold(TIDE.riptide.height), back: water.hold(TIDE.riptide.height), next: wave.d, foam: 0, struck: new Set(), carried: new Map(),
      look: { x: wave.x, z: wave.z, yaw, span: TIDE.riptide.half * 2.2, r: 0, height: 0, lean: 0.3, fade: 0, keep: new Float32Array(WAVE_COLUMNS).fill(1) },
    });
    riptideGather(this.vfx.matter, p.x + Math.sin(yaw) * wave.d, p.z + Math.cos(yaw) * wave.d, yaw, this.ground, 2.6);
    this.audio.cue('riptide_run', { at: p });
    this.shake(0.2, 0.7);
    this.combatKick(2.4);
    this.fireHint('riptide', 'Riptide. It carries whoever it catches and leaves the ground wet: freeze it, or send lightning through it.', 5000);
  }

  private updateRiptides(dt: number): void {
    for (let i = this.riptides.length - 1; i >= 0; i--) {
      const r = this.riptides[i];
      if (!this.runRiptide(r, dt)) continue;
      this.vfx.matter.water.letGo(r.body);
      this.vfx.matter.water.letGo(r.back);
      this.riptides.splice(i, 1);
    }
  }

  private runRiptide(r: Riptide, dt: number): boolean {
    const k = TIDE.riptide;
    const w = r.wave;
    r.t += dt;
    if (r.fall < 0 && r.t > k.rise) {
      const from = w.d;
      w.d = Math.min(k.length, w.d + k.speed * dt);
      this.stopLanes(r, from);
      this.sweepUp(r, dt);
      this.wetBehind(r);
      if (w.d >= k.length || running(w) === 0) {
        r.fall = 0;
        for (const id of r.carried.keys()) this.letOff(id, r, false);
        r.carried.clear();
        for (let i = 0; i < k.lanes; i += 2) {
          if (!laneRuns(w, i)) continue;
          lanePoint(w, i, w.d, _at);
          const a = laneYaw(w, i);
          riptideFall(this.vfx.matter, _at.x, this.ground(_at.x, _at.z), _at.z, Math.sin(a), Math.cos(a));
        }
        this.audio.cue('riptide_break', { at: _a.set(_at.x, this.playerPos.y, _at.z) });
      }
    } else if (r.fall >= 0) r.fall += dt;
    this.drawRiptide(r, dt);
    return r.fall >= k.fall;
  }

  /** Raised cover in a strip's way ends that strip, and takes its share of the blow. */
  private stopLanes(r: Riptide, from: number): void {
    const k = TIDE.riptide;
    const w = r.wave;
    for (let i = 0; i < k.lanes; i++) {
      if (!laneRuns(w, i)) continue;
      lanePoint(w, i, from - 0.2, _at);
      const { x, z } = _at;
      lanePoint(w, i, w.d + 0.4, _at);
      const met = this.elements.cover.sweep(x, this.ground(x, z) + 0.7, z, _at.x, this.ground(_at.x, _at.z) + 0.7, _at.z, 0.05);
      if (!met) continue;
      w.stop[i] = w.d;
      if (this.lastWater?.id === 'riptide') this.lastWater.stopped++;
      this.elements.cover.strike(met.cover, met.segment, k.power / k.lanes, 'tide', x, z);
      const a = laneYaw(w, i);
      riptideCrash(this.vfx.matter, _at.x, this.ground(_at.x, _at.z), _at.z, Math.sin(a), Math.cos(a), k.height);
      this.audio.cue('riptide_crash', { at: _a.set(_at.x, this.playerPos.y, _at.z) });
      for (const [id, off] of r.carried) if (Math.abs(off - (a - w.yaw)) < k.half / k.lanes + 0.01) this.letOff(id, r, true);
    }
  }

  /** Whoever the crest reaches is struck, and goes along if light enough. */
  private sweepUp(r: Riptide, dt: number): void {
    const k = TIDE.riptide;
    const w = r.wave;
    lanePoint(w, k.lanes >> 1, w.d, _at);
    _a.set(_at.x, this.ground(_at.x, _at.z) + 1, _at.z);
    // Arrows in its way are swallowed.
    this.elements.intercept('riptide', _a, 2.6);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.airHeight > 2.4) continue;
      const off = r.carried.get(enemy.id);
      if (off !== undefined) {
        const a = w.yaw + off;
        const at = k.back + w.d + 0.35;
        enemy.airVelocity = 0;
        enemy.airHeight = damp(enemy.airHeight, 0.55, 6, dt);
        if (!this.enemies.carry(enemy, w.x + Math.sin(a) * at, w.z + Math.cos(a) * at)) this.letOff(enemy.id, r, true);
        continue;
      }
      if (r.struck.has(enemy.id)) continue;
      const lane = laneAt(w, enemy.pos.x, enemy.pos.z, _out);
      if (lane < 0 || !laneRuns(w, lane) || _out.d > w.d + 0.7 + enemy.radius || _out.d < w.d - 1.6) continue;
      r.struck.add(enemy.id);
      this.waterHit(enemy, k.damage, 'medium', 'riptide');
      if (!enemy.alive) continue;
      if (this.enemies.resistOf(enemy) < k.carry || enemy.isBoss || enemy.frozen) {
        this.enemies.react(enemy, _dir.set(Math.sin(w.yaw), 0, Math.cos(w.yaw)), 0.5, 0, 0.4);
        continue;
      }
      r.carried.set(enemy.id, Math.atan2(enemy.pos.x - w.x, enemy.pos.z - w.z) - w.yaw);
      if (this.lastWater?.id === 'riptide') this.lastWater.held++;
    }
  }

  /** The water lets go of someone; into a wall it hurts again. */
  private letOff(id: number, r: Riptide, wall: boolean): void {
    r.carried.delete(id);
    const enemy = this.enemies.all.find((e) => e.id === id);
    if (!enemy?.alive) return;
    if (wall) this.waterHit(enemy, TIDE.riptide.slam, 'medium', 'riptide');
    const a = r.wave.yaw;
    const back = wall ? -0.4 : 1;
    if (enemy.alive) this.enemies.react(enemy, _dir.set(Math.sin(a) * back, 0, Math.cos(a) * back), 0.8, wall ? 0 : 3, wall ? 0.9 : 0.5);
  }

  /** Every metre the ground behind it is left wet, and fires go out. */
  private wetBehind(r: Riptide): void {
    const k = TIDE.riptide;
    const w = r.wave;
    if (w.d < r.next) return;
    r.next += 1.2;
    let first = -1;
    for (let i = 0; i <= k.lanes; i++) {
      const on = i < k.lanes && laneRuns(w, i);
      if (on && first < 0) first = i;
      if (on || first < 0) continue;
      lanePoint(w, first, w.d - 0.4, _at);
      _a.set(_at.x, 0, _at.z);
      lanePoint(w, i - 1, w.d - 0.4, _at);
      _b.set(_at.x, 0, _at.z);
      this.elements.markLine('riptide', _a, _b, 1.15);
      first = -1;
    }
  }

  private drawRiptide(r: Riptide, dt: number): void {
    const k = TIDE.riptide;
    const w = r.wave;
    const o = r.look;
    const { water } = this.vfx.matter;
    const up = Math.min(1, r.t / k.rise);
    const gone = r.fall < 0 ? 0 : Math.min(1, r.fall / k.fall);
    // Out of the shaken ground, over its own height, then down to size.
    const rise = up < 1 ? 1.12 * (1 - (1 - up) * (1 - up)) : 1 + 0.12 * Math.exp(-(r.t - k.rise) * 5);
    o.r = k.back + w.d + (r.fall > 0 ? r.fall * 5 : 0) - (1 - up) * 0.8;
    o.height = k.height * rise * (1 - gone * gone * 0.8);
    o.lean = 0.3 + 0.75 * Math.min(1, Math.max(0, r.t - 0.12) / 0.5);
    o.fade = gone;
    // A stopped strip sinks; its neighbours close in a little.
    for (let i = 0; i < WAVE_COLUMNS; i++) {
      const lane = Math.min(k.lanes - 1, Math.floor((i / WAVE_COLUMNS) * k.lanes));
      o.keep[i] = damp(o.keep[i], laneRuns(w, lane) ? 1 : 0, 11, dt);
    }
    water.drive(r.body, o);
    // The body of water behind the crest.
    const { height, r: crest, lean } = o;
    o.r = crest - 1.7;
    o.height = height * 0.66;
    o.lean = 0.45;
    water.drive(r.back, o);
    o.r = crest;
    o.height = height;
    o.lean = lean;
    r.foam += dt * (r.fall < 0 ? 55 : 0);
    while (r.foam >= 1) {
      r.foam--;
      const lane = Math.floor(Math.random() * k.lanes);
      if (!laneRuns(w, lane)) continue;
      const a = laneYaw(w, lane) + (Math.random() - 0.5) * (k.half / k.lanes) * 2;
      const x = w.x + Math.sin(a) * crest;
      const z = w.z + Math.cos(a) * crest;
      riptideRun(this.vfx.matter, x, this.ground(x, z), z, Math.sin(a), Math.cos(a), height);
    }
  }

  // ---- Water Prison ---------------------------------------------------------------------

  protected override castWaterPrison(target: THREE.Vector3): void {
    this.recordWater('waterprison');
    this.prisons.push({ t: 0, beat: 0, phase: 'gather', x: target.x, z: target.z, enemy: null, ball: null, drown: 0, end: null });
    this.audio.cue('prison_gather', { at: target });
    this.fireHint('waterprison', 'Water Prison. A strong blow breaks it, lightning hurts far more, and cold turns it to ice that falls and shatters.', 5200);
  }

  /** `hit` bus: is this a blow on someone held? */
  private prisonStruck(target: Enemy, source: string, weight: HitWeight): void {
    if (source === 'waterprison' || source.startsWith('reaction:')) return;
    for (const p of this.prisons) {
      if (p.enemy !== target || p.end) continue;
      const element: ElementId | null = attackOf(source, this.pilgrim?.classId)?.element ?? null;
      // Ice only waits for something hard enough.
      p.end = p.phase === 'ice' ? (isHeavy(weight) ? 'ice' : null) : prisonAnswer(element, isHeavy(weight));
    }
  }

  private updatePrisons(dt: number): void {
    for (let i = this.prisons.length - 1; i >= 0; i--) if (this.runPrison(this.prisons[i], dt)) this.prisons.splice(i, 1);
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const ball = this.loose[i];
      ball.fade = Math.min(1, ball.fade + dt / 0.22);
      ball.r += dt * 4.5;
      if (ball.fade >= 1) this.loose.splice(i, 1);
    }
  }

  private runPrison(p: Prison, dt: number): boolean {
    const k = TIDE.prison;
    const m = this.vfx.matter;
    p.t += dt;
    if (p.phase === 'gather') {
      const y = this.ground(p.x, p.z);
      while (p.beat < 4 && p.t >= (p.beat * k.tell) / 4) prisonGather(m, p.x, y, p.z, k.radius, p.beat++ / 3);
      return p.t >= k.tell && !this.closePrison(p, y);
    }
    const enemy = p.enemy!;
    const ball = p.ball;
    if (!enemy.alive) {
      this.openPrison(p, 'time', false);
      return true;
    }
    const half = enemy.model.height * 0.5;
    const size = Math.max(1.15, half + 0.38);
    if (p.phase === 'hold') {
      // Chilled before the water shut: it freezes at once.
      if (enemy.frozen) p.end = 'ice';
      if (p.end === 'ice') {
        p.phase = 'ice';
        p.end = null;
        p.t = 0;
        this.elements.chill(enemy);
        prisonFreeze(m, enemy.pos.x, enemy.pos.y + half, enemy.pos.z, size);
        this.audio.cue('prison_freeze', { at: enemy.pos });
      } else if (p.end || p.t >= (enemy.fighter ? DUEL.heldMost : k.hold * this.style.control)) {
        this.openPrison(p, p.end ?? 'time', true);
        return true;
      } else {
        p.drown += dt;
        if (p.drown >= k.every) {
          p.drown -= k.every;
          this.seep(enemy, k.drown);
          if (!enemy.alive) return false;
        }
        enemy.knockVX = enemy.knockVZ = enemy.knockTimer = 0;
        enemy.pos.x = damp(enemy.pos.x, p.x, 6, dt);
        enemy.pos.z = damp(enemy.pos.z, p.z, 6, dt);
        enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.3);
        prisonDrip(m, enemy.pos.x, enemy.pos.y + half, enemy.pos.z, size * (Math.random() < 0.3 ? 1 : 0));
      }
    }
    if (p.phase === 'hold' || p.t < k.hang) {
      enemy.airVelocity = 0;
      enemy.airHeight = damp(enemy.airHeight, k.lift + Math.sin(this.elapsed * 2.1) * 0.12, 7, dt);
    } else if (p.end || enemy.airHeight <= 0.05 || p.t > 2) {
      this.openPrison(p, 'ice', true);
      return true;
    }
    if (ball) {
      ball.x = enemy.pos.x;
      ball.z = enemy.pos.z;
      ball.y = this.ground(ball.x, ball.z) + enemy.airHeight + half;
      ball.r = damp(ball.r, size, 11, dt);
      ball.ice = damp(ball.ice, p.phase === 'ice' ? 1 : 0, 16, dt);
    }
    return false;
  }

  /** The water shuts on whoever is nearest its middle. False: nobody it can hold. */
  private closePrison(p: Prison, y: number): boolean {
    const k = TIDE.prison;
    const at = _a.set(p.x, y, p.z);
    let best: Enemy | null = null;
    let least = Infinity;
    for (const e of this.enemies.enemiesInRadius(at, k.radius)) {
      const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (d >= least || e.airHeight > 3) continue;
      least = d;
      best = e;
    }
    const heavy = best !== null && (this.enemies.resistOf(best) < k.carry || best.isBoss);
    if (best) this.waterHit(best, k.close, 'light', 'waterprison');
    this.elements.mark('waterprison', at, k.radius);
    const held = best !== null && !heavy && best.alive && !best.frozen && !this.prisons.some((o) => o.enemy === best);
    if (!best || !held) {
      this.vfx.matter.splash(p.x, y, p.z, 1.5);
      this.audio.cue('prison_burst', { at, gain: 0.6 });
      if (best && heavy) this.showEnemyStatus(best, 'TOO HEAVY');
      return false;
    }
    p.phase = 'hold';
    p.t = 0;
    p.enemy = best;
    p.ball = this.vfx.matter.water.ball(best.pos.x, best.pos.y + 0.6, best.pos.z);
    if (this.lastWater?.id === 'waterprison') this.lastWater.held = 1;
    // #210: a hero is held as long as anything may hold them; the same one again half as long.
    if (best.fighter) this.enemies.stun(best, DUEL.heldMost);
    else this.enemies.onFrozen(best);
    this.audio.cue('prison_close', { at });
    return true;
  }

  private openPrison(p: Prison, end: PrisonEnd, strike: boolean): void {
    const enemy = p.enemy!;
    const { matter, kit } = this.vfx;
    const half = enemy.model.height * 0.5;
    const { x, z } = enemy.pos;
    const y = enemy.pos.y + half;
    const size = p.ball?.r ?? half + 0.4;
    // Out of the list first: the blow below must not find it again.
    p.enemy = null;
    if (this.lastWater?.id === 'waterprison') this.lastWater.end = end;
    if (end === 'ice') {
      if (p.ball) p.ball.fade = 1;
      prisonShatter(matter, kit, x, y, z, size);
      this.audio.cue('prison_shatter', { at: enemy.pos });
    } else {
      if (p.ball) this.loose.push(p.ball);
      if (end === 'storm') prisonShock(matter, kit, x, y, z, size);
      prisonBurst(matter, kit, x, y, z, size, this.ground(x, z));
      this.audio.cue(end === 'storm' ? 'prison_shock' : 'prison_burst', { at: enemy.pos });
      this.elements.mark('waterprison', _a.set(x, 0, z), 2.2);
    }
    this.shake(end === 'time' ? 0.12 : 0.34, 0.3);
    if (!strike || !enemy.alive) return;
    this.waterHit(enemy, prisonDamage(end), end === 'time' ? 'medium' : 'heavy', 'waterprison');
    if (enemy.alive && end !== 'time') this.showEnemyStatus(enemy, end === 'storm' ? 'ELECTROCUTED' : end === 'ice' ? 'SHATTERED' : 'BURST');
  }

  // ---- Rainfall ----------------------------------------------------------------------------

  protected override castRainfall(target: THREE.Vector3): void {
    this.recordWater('rainfall');
    this.rains.push({ t: 0, x: target.x, z: target.z, tick: 0, puff: 0, drops: 0 });
    const k = TIDE.rainfall;
    rainCloud(this.vfx.matter, target.x, this.ground(target.x, target.z) + k.top + 0.6, target.z, k.radius, 16, k.seconds + k.tell + 0.6);
    this.audio.cue('rainfall_fall', { at: _a.set(target.x, this.ground(target.x, target.z) + 3, target.z) });
    this.fireHint('rainfall', 'Rainfall. Everyone under it is soaked, you too, and fires go out. Lightning runs through the whole pool; cold freezes it.', 5200);
  }

  private updateRains(dt: number): void {
    const k = TIDE.rainfall;
    const m = this.vfx.matter;
    for (let i = this.rains.length - 1; i >= 0; i--) {
      const r = this.rains[i];
      r.t += dt;
      const t = r.t - k.tell;
      if (t < 0) continue;
      if (t > k.seconds) {
        this.rains.splice(i, 1);
        continue;
      }
      // Heavier as it sets in, thin at the end.
      r.drops += dt * 1500 * Math.min(1, t / 0.4, (k.seconds - t) / 0.7);
      const n = Math.floor(r.drops);
      r.drops -= n;
      m.water.rain(r.x, r.z, k.radius, k.top, n);
      r.puff -= dt;
      if (r.puff <= 0) {
        r.puff = 0.09;
        rainMist(m, r.x, r.z, k.radius, this.ground);
      }
      // The first drops are still on their way down.
      if (t < k.lands) continue;
      r.tick -= dt;
      if (r.tick > 0) continue;
      r.tick += k.every;
      const at = _a.set(r.x, this.ground(r.x, r.z), r.z);
      this.elements.mark('rainfall', at, k.radius * 0.96);
      for (const enemy of this.enemies.enemiesInRadius(at, k.radius)) {
        this.elements.soak(enemy);
        this.seep(enemy, k.damage);
        if (this.lastWater?.id === 'rainfall') this.lastWater.hits++;
      }
      if (Math.hypot(this.playerPos.x - r.x, this.playerPos.z - r.z) < k.radius) this.elements.soakHero();
    }
  }

  // ---- Ice Spears ---------------------------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const before = this.pilgrim?.cooldowns.icespears ?? 0;
    super.castSpell(spell);
    if (spell === 'icespears' && before <= 0 && (this.pilgrim?.cooldowns.icespears ?? 0) > 0) this.formSpears();
  }

  /** From the press: one after another they freeze out of the air over the shoulders. */
  private formSpears(): void {
    this.recordWater('icespears');
    this.volleys.push({
      t: 0, thrown: -1,
      spears: Array.from({ length: FROST.icespears.count }, (_, i): Spear => ({ phase: 'seat', i, t: 0, ice: null, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), end: new THREE.Vector3(), left: 0, shot: null, enemy: null, off: new THREE.Vector3() })),
    });
    this.fireHint('icespears', 'Ice Spears. Soak them first, with rain or a wave, and the first spear freezes them solid.', 4800);
  }

  protected override castIceSpears(target: THREE.Vector3): void {
    const volley = this.volleys.find((v) => v.thrown < 0);
    if (!volley) return;
    const path = this.shotPath ?? this.buildShot('icespears', 0, this.aimPoint ? this.shotAim(null) : target);
    this.lastShot = { spell: 'icespears', path };
    const e = pathPointAt(path, path.length, _pt);
    const p = this.playerPos;
    // Aimed at someone's feet, they go for the body.
    for (const foe of this.enemies.all) {
      if (!foe.alive || Math.hypot(foe.pos.x - e.x, foe.pos.z - e.z) > foe.radius + 0.7 || e.y > foe.pos.y + foe.model.height * 0.3) continue;
      e.x = foe.pos.x;
      e.z = foe.pos.z;
      e.y = foe.pos.y + foe.model.height * 0.55;
      break;
    }
    if (Math.hypot(e.x - p.x, e.z - p.z) > 0.3) this.playerFacing = Math.atan2(e.x - p.x, e.z - p.z);
    const f = this.playerFacing;
    for (const s of volley.spears) {
      const u = s.i - (volley.spears.length - 1) / 2;
      const k = FROST.icespears.spread;
      s.end.set(e.x + Math.cos(f) * -u * k, e.y + (s.i % 2 ? 0.5 : -0.4) * k, e.z + Math.sin(f) * u * k);
    }
    volley.thrown = 0;
    this.combatKick(2);
  }

  private updateVolleys(dt: number): void {
    const k = FROST.icespears;
    for (let i = this.volleys.length - 1; i >= 0; i--) {
      const v = this.volleys[i];
      v.t += dt;
      if (v.thrown >= 0) v.thrown += dt;
      else if (v.t > releaseAfter(this.mage.casting, 'icespears', k.windup) + 0.15 || this.mage.action.id !== 'icespears') {
        // Stopped before the throw: they fall to pieces.
        for (const s of v.spears) this.breakSpear(s);
        this.volleys.splice(i, 1);
        continue;
      }
      let live = 0;
      for (const s of v.spears) if (this.runSpear(v, s, dt)) live++;
      if (live === 0) this.volleys.splice(i, 1);
    }
  }

  private breakSpear(s: Spear): void {
    this.elements.end(s.shot);
    if (!s.ice) return;
    this.vfx.matter.crystals.letGo(s.ice, -10);
    this.vfx.matter.crystals.shards(s.pos.x, s.pos.y, s.pos.z, 5, 2.5, 0.14);
    s.ice = null;
  }

  /** Root of the ice so that its tip is at `pos`. */
  private placeSpear(s: Spear, sunk: number): void {
    if (!s.ice) return;
    const back = SPEAR - sunk;
    s.ice.x = s.pos.x - s.dir.x * back;
    s.ice.y = s.pos.y - s.dir.y * back;
    s.ice.z = s.pos.z - s.dir.z * back;
    this.vfx.matter.crystals.point(s.ice, s.dir.x, s.dir.y, s.dir.z);
  }

  private runSpear(v: Volley, s: Spear, dt: number): boolean {
    const k = FROST.icespears;
    const m = this.vfx.matter;
    if (s.phase === 'stuck') {
      s.t += dt;
      const e = s.enemy;
      if (!s.ice?.active || !e) return false;
      if (!e.alive || s.t > k.stand) {
        this.breakSpear(s);
        return false;
      }
      s.pos.copy(e.pos).add(s.off);
      this.placeSpear(s, 0.45);
      return true;
    }
    if (s.phase === 'seat') {
      if (v.t < s.i * k.form) return true;
      const p = this.playerPos;
      const f = this.playerFacing;
      spearSeat(s.i, _seat);
      const bob = Math.sin(this.elapsed * 6 + s.i) * 0.03;
      s.pos.set(p.x - Math.cos(f) * _seat.right - Math.sin(f) * (_seat.back - SPEAR * 0.5), p.y + _seat.up + bob, p.z + Math.sin(f) * _seat.right - Math.cos(f) * (_seat.back - SPEAR * 0.5));
      if (v.thrown >= 0) s.dir.subVectors(s.end, s.pos).normalize();
      else s.dir.set(Math.sin(f), 0.12, Math.cos(f)).normalize();
      if (!s.ice) {
        s.ice = m.crystals.hold(s.pos.x, s.pos.y, s.pos.z, SPEAR, 0.3);
        spearForm(m, s.pos.x, s.pos.y, s.pos.z);
        this.audio.cue('icespears_form', { at: s.pos });
      }
      this.placeSpear(s, 0);
      if (v.thrown < s.i * k.gap) return true;
      s.phase = 'fly';
      s.left = s.pos.distanceTo(s.end) + k.past;
      s.shot = this.elements.follow('icespears', s.pos, k.radius);
      spearThrow(m, s.pos.x, s.pos.y, s.pos.z, s.dir.x, s.dir.y, s.dir.z);
      this.audio.cue('icespears_throw', { at: s.pos });
      return true;
    }
    return this.flySpear(s, dt);
  }

  /** One step of the flight; false when the ice is left to melt where it is. */
  private flySpear(s: Spear, dt: number): boolean {
    const k = FROST.icespears;
    const m = this.vfx.matter;
    // Short steps, so nothing thin is flown through.
    let way = Math.min(k.speed * dt, s.left);
    s.left -= way;
    while (way > 0) {
      const d = Math.min(way, 0.4);
      way -= d;
      _b.copy(s.pos).addScaledVector(s.dir, d);
      if (!this.elements.carry(s.shot, _b)) {
        // A wall holds it, or something met it in the air.
        if (s.shot?.stopped === 'clash') this.breakSpear(s);
        else this.stickSpear(s, 0.3, false);
        return false;
      }
      s.pos.copy(_b);
      for (const e of this.enemies.all) {
        if (!e.alive || Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z) > e.radius + k.radius) continue;
        const y = s.pos.y - e.pos.y;
        if (y < -0.2 || y > e.model.height + 0.25) continue;
        this.elements.end(s.shot);
        this.waterHit(e, k.damage, 'light', 'icespears');
        if (e.alive) this.enemies.react(e, _dir.set(s.dir.x, 0, s.dir.z), 0.12, 0, 0.12);
        spearStick(m, s.pos.x, s.pos.y, s.pos.z, s.dir.x, s.dir.z, false);
        this.audio.cue('icespears_stick', { at: s.pos });
        s.phase = 'stuck';
        s.t = 0;
        s.enemy = e;
        s.off.copy(s.pos).sub(e.pos);
        this.placeSpear(s, 0.45);
        return true;
      }
      if (s.pos.y <= this.ground(s.pos.x, s.pos.z)) {
        this.stickSpear(s, 0.35, true);
        return false;
      }
    }
    if (s.left <= 0) {
      this.breakSpear(s);
      return false;
    }
    this.placeSpear(s, 0);
    spearWake(m, s.pos.x, s.pos.y, s.pos.z, s.dir.x, s.dir.y, s.dir.z);
    return true;
  }

  private stickSpear(s: Spear, sunk: number, ground: boolean): void {
    this.elements.end(s.shot);
    // It drives in and stands up out of the ground, however flat it came.
    if (ground && s.dir.y > -0.62) {
      s.dir.y = -0.62 - s.i * 0.05;
      s.dir.normalize();
    }
    this.placeSpear(s, sunk);
    if (s.ice) this.vfx.matter.crystals.letGo(s.ice, FROST.icespears.stand);
    spearStick(this.vfx.matter, s.pos.x, s.pos.y, s.pos.z, s.dir.x, s.dir.z, ground);
    this.audio.cue('icespears_stick', { at: s.pos });
    if (ground) this.elements.mark('icespears', s.pos, 1.2);
    if (this.lastWater?.id === 'icespears') this.lastWater.stopped++;
  }

  // ---- Frostbreak ------------------------------------------------------------------------------

  protected override castFrostbreak(target: THREE.Vector3): void {
    const f = FROST.frostbreak;
    const p = this.playerPos;
    const up = this.breaks.find((b) => b.phase !== 'burst');
    if (up && this.pilgrim?.repeatsLeft('frostbreak') === 0) {
      up.phase = 'burst';
      this.elements.end(up.shot);
      up.shot = null;
      up.rows = up.done;
      up.t = up.done = 0;
      up.struck.clear();
      this.audio.cue('frostbreak_burst', { at: _a.set(up.x + Math.sin(up.yaw) * 6, p.y, up.z + Math.cos(up.yaw) * 6) });
      this.shake(0.4, 0.4);
      this.combatKick(4);
      return;
    }
    const yaw = Math.hypot(target.x - p.x, target.z - p.z) > 0.3 ? Math.atan2(target.x - p.x, target.z - p.z) : this.playerFacing;
    const ux = Math.sin(yaw);
    const uz = Math.cos(yaw);
    this.recordWater('frostbreak');
    _a.set(p.x + ux, this.ground(p.x + ux, p.z + uz) + 0.8, p.z + uz);
    _b.set(p.x + ux * f.length, this.ground(p.x + ux * f.length, p.z + uz * f.length) + 0.8, p.z + uz * f.length);
    const shot = this.elements.launch('frostbreak', _a, _b, (f.length - 1) / f.speed, f.halfWidth * 0.6, 0, 'wave');
    this.breaks.push({ phase: 'run', x: p.x, z: p.z, yaw, t: 0, done: 0, rows: Math.round((f.length - 1) / f.row), shot, struck: new Set() });
    this.audio.cue('frostbreak', { at: p, part: 'release' });
    this.shake(0.26, 0.4);
    this.combatKick(2.8);
    this.fireHint('frostbreak', `Frostbreak. ${this.artKeyOf('frostbreak')} again bursts the ice. Soak them first (Rainfall) and they freeze in it.`, 5200);
  }

  /** Its rows, one after another, as they come up or burst. True: it is over. */
  private runBreak(b: Breaking, dt: number): boolean {
    const f = FROST.frostbreak;
    b.t += dt;
    if (b.phase === 'stand') return b.t > f.stand;
    const burst = b.phase === 'burst';
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    while (b.done < b.rows && b.t * (burst ? f.burstSpeed : f.speed) >= b.done * f.row) {
      const d = 1.4 + b.done * f.row;
      // Raised stone ends it there.
      if (!burst && this.elements.at(b.shot, d - 1) <= 0) {
        b.rows = b.done;
        break;
      }
      const x = b.x + ux * d;
      const z = b.z + uz * d;
      const y = this.ground(x, z);
      if (burst) {
        frostBurst(this.vfx.matter, this.vfx.kit, x, y, z, ux, uz, f.halfWidth);
        this.world.damageDestruction(_a.set(x, y + 0.5, z), f.halfWidth, (this.pilgrim?.stats.spellPower ?? 0) * f.burst * 0.5, { heavy: true, color: 0xbfe4f5, craterRadius: 0, spare: this.footing() });
      } else {
        frostRow(this.vfx.matter, x, z, ux, uz, f.halfWidth, b.done / b.rows, this.ground, f.stand);
        this.elements.mark('frostbreak', _a.set(x, y, z), f.halfWidth);
      }
      _a.set(x - ux * f.row, 0, z - uz * f.row);
      _b.set(x + ux * 0.4, 0, z + uz * 0.4);
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, f.halfWidth)) {
        if (b.struck.has(enemy.id) || enemy.airHeight > 2.6) continue;
        b.struck.add(enemy.id);
        this.waterHit(enemy, burst ? f.burst : f.damage, burst ? 'heavy' : 'medium', 'frostbreak');
        if (burst && enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.5, 4, 0.7);
      }
      b.done++;
    }
    if (b.done < b.rows) return false;
    if (burst) return true;
    this.elements.end(b.shot);
    b.shot = null;
    b.phase = 'stand';
    b.t = 0;
    return false;
  }

  // ---- Glacier ------------------------------------------------------------------------------

  protected override castGlacier(target: THREE.Vector3): void {
    const p = this.playerPos;
    if (Math.hypot(target.x - p.x, target.z - p.z) < 0.1) target = _a.set(p.x + Math.sin(this.playerFacing) * 6, 0, p.z + Math.cos(this.playerFacing) * 6);
    const { x, z, dirX, dirZ, width } = wallPlan(p.x, p.z, target.x, target.z, this.wallLine, _plan, 'glacier');
    const last = this.recordWater('glacier');
    const cover = this.elements.raiseGlacier(x, z, dirX, dirZ, width);
    if (!cover) {
      this.showPlayerStatus('NO ROOM');
      return;
    }
    last.stopped = cover.used;
    for (let i = 0; i < cover.used; i++) {
      const s = cover.segments[i];
      glacierRise(this.vfx.matter, s.x, s.z, s.yaw, s.halfWidth, s.halfThick, this.ground, i * 1.6 * COVER.ripple);
    }
    this.audio.cue('glacier_rise', { at: _a.set(x, cover.y, z) });
    this.shake(0.32, 0.5);
    this.combatKick(2.8);
    this.fireHint('glacier', 'Glacier. Run along its foot, or double jump onto it and run on top: you slide. Fire melts it, stone bursts it.', 5200);
  }

  /** Stone broke a block: what goes in the same blow is one volley of shards. */
  private iceBroke(s: CoverSegment, fromX: number, fromZ: number): void {
    const b = this.burstIce;
    b.x += s.x;
    b.y += s.y;
    b.z += s.z;
    const l = Math.hypot(s.x - fromX, s.z - fromZ) || 1;
    b.dx += (s.x - fromX) / l;
    b.dz += (s.z - fromZ) / l;
    b.n++;
  }

  private updateIce(dt: number): void {
    const g = FROST.glacier;
    const b = this.burstIce;
    if (b.n > 0) {
      const l = Math.hypot(b.dx, b.dz) || 1;
      const ux = b.dx / l;
      const uz = b.dz / l;
      const at = _a.set(b.x / b.n, b.y / b.n, b.z / b.n);
      glacierBurst(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, ux, uz, b.n, g.shards);
      this.audio.cue('glacier_burst', { at });
      const power = iceShardDamage(b.n);
      if (this.lastWater?.id === 'glacier') this.lastWater.burst += b.n;
      for (const enemy of this.enemies.enemiesAlongLine(at, _b.set(at.x + ux * g.shards, at.y, at.z + uz * g.shards), g.halfWidth)) {
        if (enemy.airHeight > 2.5) continue;
        this.waterHit(enemy, power, 'medium', 'glacier');
        if (enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.8, 0, 0.5);
      }
      b.x = b.y = b.z = b.dx = b.dz = b.n = 0;
    }
    this.glazeIn -= dt;
    if (this.glazeIn <= 0) {
      this.glazeIn = g.every;
      for (const c of this.elements.cover.covers) if (c.active && !c.sinking && c.segments[0].look === 'glacier') this.elements.glaze(c);
    }
    this.sliding = !this.airborne && !this.flight.active && this.slidesOn() !== null;
    if (!this.sliding || this.loco.speed < 4) return;
    this.slideBeat -= dt;
    if (this.slideBeat > 0) return;
    this.slideBeat = 0.05;
    slideDust(this.vfx.matter, this.playerPos.x, this.playerPos.y, this.playerPos.z, this.loco.vx, this.loco.vz);
  }

  /** The Glacier whose top or glazed foot the hero runs on. */
  private slidesOn(): Cover | null {
    return this.elements.glacierNear(this.playerPos.x, this.playerPos.z, FROST.glacier.glaze + 0.5);
  }

  /** Its own top is always in reach of a double jump. */
  protected override mantleHeight(dirX: number, dirZ: number): number {
    const own = this.elements.glacierNear(this.playerPos.x + dirX, this.playerPos.z + dirZ, 1) !== null;
    return Math.max(super.mantleHeight(dirX, dirZ), own ? FROST.glacier.height + 0.4 : 0);
  }

  protected override speedScale(): number {
    return super.speedScale() * (this.sliding ? FROST.glacier.speed : 1);
  }

  protected override grip(): number {
    return this.sliding ? FROST.glacier.slide : super.grip();
  }

  // ---- time -----------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    this.updateRiptides(dt);
    this.updatePrisons(dt);
    this.updateRains(dt);
    this.updateVolleys(dt);
    for (let i = this.breaks.length - 1; i >= 0; i--) if (this.runBreak(this.breaks[i], dt)) this.breaks.splice(i, 1);
    this.updateIce(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    for (const r of this.riptides) {
      this.vfx.matter.water.letGo(r.body);
      this.vfx.matter.water.letGo(r.back);
    }
    for (const p of this.prisons) if (p.ball) p.ball.fade = 1;
    for (const ball of this.loose) ball.fade = 1;
    for (const v of this.volleys) for (const s of v.spears) this.breakSpear(s);
    this.volleys.length = 0;
    this.breaks.length = 0;
    this.burstIce.n = 0;
    this.sliding = false;
    this.riptides.length = this.prisons.length = this.rains.length = this.loose.length = 0;
  }

  /** Harness surface (`__aurelith.waters`). */
  debugWaters(): { state: () => { last: WaterRecord | null; waves: Array<{ d: number; running: number; carried: number }>; prisons: Array<{ phase: string; enemy: number | null; height: number }>; rains: number; spears: string[]; sliding: boolean } } {
    return {
      state: () => ({
        last: this.lastWater ? { ...this.lastWater } : null,
        waves: this.riptides.map((r) => ({ d: r.wave.d, running: running(r.wave), carried: r.carried.size })),
        prisons: this.prisons.map((p) => ({ phase: p.phase, enemy: p.enemy?.id ?? null, height: p.enemy?.airHeight ?? 0 })),
        rains: this.rains.length,
        spears: this.volleys.flatMap((v) => v.spears.map((s) => s.phase)),
        sliding: this.sliding,
      }),
    };
  }
}
