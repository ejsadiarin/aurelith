import type { EffectChip } from '../ui/EffectRow';
import { AIR, SKYWARD, fromAir, skywardDrift, strikesFromAir } from '../combat/air';
import { EARNING, LAST_STEP, ON_THE_WAY, STEERED, WALKS, lastStep, type StepTarget } from '../combat/lastStep';
import * as THREE from 'three';
import { BLADES, SKILL_BUFFER, HeldGuard, ReedFlurry, fromFront, oathDamage, petalLanding, reedRoll, stillwaterDamage, type BladeSkillId } from '../combat/blades';
import type { ActionId } from '../combat/abilityAnims';
import { enemiesInCone } from '../combat/HitResolver';
import { LAYER, WAY_POINTS } from '../physics/Physics';
import type { Shot } from '../combat/elements/clash';
import type { EdgeElement } from '../combat/elements/table';
import type { Enemy, HitWeight } from '../game/Enemies';
import { slotActionFor } from '../game/loadout';
import type { SpellId } from '../game/types';
import {
  boltCut, edgeCarried, edgeTaken, flashLine, flashOpen, flashTell, oathPlant, oathStrike, oathTake, petalLand, petalLeap, petalMark, petalTrail, rallyGain, rallyGleam, rallyRise, reedCut, reedLast,
  rushSlam, rushWake, shieldBlock, stillwaterCalm, stillwaterCut, sunderBreak, sunderHeave,
} from '../visuals/vfx/arts/bladeArts';
import { bladeGlint, oathHeld, oathStand, rushBrace, rushFurrow, steelBite, stillSteel } from '../visuals/vfx/arts/steelArts';
import { PLAYER_BOUNDS, distanceXZ, type GameOptions } from './GameSupport';
import { gustTrail } from '../visuals/vfx/arts/windArts';
import { airStrike, flashGale, flashGust, skywardGo, skywardRide, skywardTop } from '../visuals/vfx/arts/stormBladeArts';
import type { StoneSkillId } from './StoneArts';
import { ArcaneArts } from './ArcaneArts';
import { STONE } from '../combat/stone';

/**
 * Blade skills (#83): Flashcut, Stillwater, Falling Petal and Reed Storm for the
 * katana; Shield Rush, Oath's Answer, Sunder and Rallying Light for the
 * longsword; the swing of Faultline (greataxe) and Stonebreaker (longsword),
 * whose stone is `StoneArts`' (#101). Cost, cooldown and the aim go through the shared cast path; this
 * layer runs what follows, one skill at a time. Numbers and rules: `combat/blades`.
 */

export type Phase = 'tell' | 'move' | 'hold' | 'end';

export interface Running {
  id: BladeSkillId;
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  /** The way it goes; the body keeps to it. */
  yaw: number;
}

export interface BladeRecord {
  id: BladeSkillId;
  /** Enemies it cut, and the damage it was thrown with, in spell power. */
  hits: number;
  power: number;
  /** Seconds from the press to its blow (−1: none). */
  blowAt: number;
  /** Flashcut: nothing was there. Shield Rush: rammed into something. */
  missed: boolean;
  slammed: boolean;
  /** Blows and shots it took or stopped. */
  taken: number;
  shield: boolean;
  /** Metres covered. */
  travelled: number;
  interrupted: boolean;
}

const _way = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _steel = new THREE.Vector3();
const _land = { x: 0, z: 0 };

const SKILLS: ReadonlySet<string> = new Set<BladeSkillId>([
  'flashcut', 'stillwater', 'petal', 'reed', 'shieldrush', 'oath', 'sunder', 'rally', 'faultline', 'stonebreaker',
  'undertow', 'icicle', 'skybolt', 'heron', 'windshear', 'emberbrand', 'thunderstep', 'crescendo', 'sunfall', 'eclipsecut', 'noon', 'winteredge',
  'sunrend', 'cinderquake', 'dayarc', 'unbowed', 'galedraw', 'skyclap', 'stormlance',
  'ebb', 'skyward', 'silence', 'stormpoints', 'swallow', 'wake', 'hallow', 'verdict',
  'longshot', 'fivefold', 'arrowfall', 'partingshot', 'homeward', 'tailwind', 'featherstep', 'sunwheel', 'toll', 'breakwater',
]);
const isBladeSkill = (id: string): id is BladeSkillId => SKILLS.has(id);

/** Stances a Cleave breaks (#257). */
const HOLDS_OFF: ReadonlySet<string> = new Set(['stillwater', 'oath', 'breakwater', 'unbowed']);

export class BladeArts extends ArcaneArts {
  protected blade: Running | null = null;
  private readonly still = new HeldGuard(BLADES.stillwater.window);
  private readonly oath = new HeldGuard(BLADES.oath.window);
  private readonly flurry = new ReedFlurry();
  /** Harness: Reed Storm from a debug cast is held this long. */
  protected reedHeld = 0;
  protected readonly from = new THREE.Vector3();
  protected readonly spot = new THREE.Vector3();
  protected carried: Enemy | null = null;
  /** What the running skill's steel came through (#100). */
  protected edge: EdgeElement | null = null;
  protected beat = 0;
  protected stalled = 0;
  protected emit = 0;
  /** Enemies the running charge or split has already struck. */
  protected readonly struck = new Set<number>();
  private split: { t: number; done: number; yaw: number; x: number; z: number; shot: Shot | null } | null = null;
  private rallyTimer = 0;
  private readonly queued: { spell: BladeSkillId | null; left: number; aimed: boolean; at: THREE.Vector3 } = { spell: null, left: 0, aimed: false, at: new THREE.Vector3() };
  protected lastBlade: BladeRecord | null = null;
  protected pressedAt = 0;

  protected override initBase(container: HTMLElement, options: GameOptions = {}): void {
    super.initBase(container, options);
    this.disposers.push(this.events.on('playerHurt', () => this.shaken()));
  }

  // ---- casting ---------------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    const running = this.blade;
    if (running) {
      // Oath's Answer again: strike now. Anything else waits until the hands are free.
      if (spell === 'oath' && running.id === 'oath' && running.phase === 'hold') this.answerOath();
      else if (isBladeSkill(spell)) this.queueSkill(spell);
      else this.audio.ui();
      return;
    }
    if (!pilgrim || !isBladeSkill(spell)) {
      super.castSpell(spell);
      return;
    }
    if (this.flight.active || !this.airAllows(spell)) {
      this.audio.ui();
      this.showPlayerStatus(strikesFromAir(spell) && !this.flight.active ? 'LAND FIRST' : 'NEEDS FOOTING');
      return;
    }
    if (this.mage.rootLocked || !this.mage.tryCancelAction()) {
      this.queueSkill(spell);
      return;
    }
    const aim = this.getAimTarget(spell, this.skillRange(spell)).clone();
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return; // refused (cost, lock, tide…)
    this.stopChase('cast');
    this.moveTarget = null;
    this.startBlade(spell, aim);
  }

  // ---- from the air (#216) ----------------------------------------------------------

  /** Strikes since the feet were last on the ground, and whether Skyward was used since then. */
  private airStrikes = 0;
  private risen = false;
  /** Skyward's own time in the air: rising, then hanging at the top for so long yet (s). */
  private wind: { rising: boolean; hold: number; emit: number } | null = null;
  /** The running skill was begun off the ground; how far its dash goes from there (m). */
  protected struckDown = false;
  protected airReach = Infinity;

  /** Can it be begun where the hero is now? On the ground everything can. */
  protected airAllows(art: SpellId): boolean {
    return !this.airborne || !isBladeSkill(art) || fromAir(art, this.airStrikes, this.risen);
  }

  /** Caught in the air: the hero hangs where they are until the blow goes. */
  private beginFromAir(id: BladeSkillId, yaw: number): void {
    this.struckDown = this.airborne && id !== 'skyward';
    this.airReach = Infinity;
    if (!this.struckDown) return;
    this.airStrikes++;
    this.wind = null;
    this.leap = null;
    this.dash = null;
    this.endGlide();
    this.airFlip = -1;
    this.jumpCut = true;
    this.hang = this.airY;
    this.airReach = this.airStop(id, yaw);
  }

  /** How far a dash begun in the air goes: down at the one it was aimed at and just past them, not over their head. */
  protected airStop(id: SpellId, yaw: number): number {
    const goes = STEERED[id];
    let reach = Infinity;
    if (goes === undefined) return reach;
    const p = this.playerPos;
    _b.set(p.x + Math.sin(yaw) * goes, 0, p.z + Math.cos(yaw) * goes);
    for (const enemy of this.enemies.enemiesAlongLine(p, _b, AIR.beside, true)) reach = Math.min(reach, Math.max(AIR.least, distanceXZ(enemy.pos, p) + AIR.past));
    return reach;
  }

  private updateSkyward(b: Running): void {
    if (b.t < SKYWARD.tell) return;
    const p = this.playerPos;
    const intent = this.readMoveIntent();
    const lean = Math.hypot(intent.dirX, intent.dirZ) > 0.1 ? skywardDrift() : 0;
    skywardGo(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, intent.dirX * lean, intent.dirZ * lean, SKYWARD.height, SKYWARD.rise);
    this.loco.halt();
    if (!this.airborne) this.airY = p.y;
    this.airborne = true;
    this.airFlip = -1;
    this.jumpWindup = 0;
    this.jumpCut = true;
    this.jumpFromY = this.airY;
    this.risen = true;
    this.hang = null;
    this.leap = { t: 0, dur: SKYWARD.rise, height: SKYWARD.height / 4, from: this.airY, to: this.airY + SKYWARD.height };
    if (lean > 0) this.dash = { from: p.clone(), to: new THREE.Vector3(p.x + intent.dirX * lean, 0, p.z + intent.dirZ * lean), t: 0, dur: SKYWARD.rise, keepFacing: true, quiet: true, skill: true };
    this.wind = { rising: true, hold: SKYWARD.hold, emit: 0 };
    this.fovKick = Math.min(9, this.fovKick + 3);
    this.fireHint('skyward', 'Skyward. Strike down from here: two skills before you land.', 4600);
    this.endBlade();
  }

  /** What carries the hero after Skyward, with or without a skill of theirs. */
  private rideWind(dt: number): void {
    if (!this.airborne) {
      this.wind = null;
      if (!this.blade) {
        this.airStrikes = 0;
        this.risen = false;
      }
      return;
    }
    const w = this.wind;
    if (!w) return;
    const p = this.playerPos;
    w.emit -= dt;
    if (w.emit <= 0) {
      w.emit = 0.03;
      skywardRide(this.vfx.matter, p.x, p.y, p.z, w.rising);
    }
    if (w.rising) {
      if (this.leap) return;
      w.rising = false;
      this.hang = this.airY;
      skywardTop(this.vfx.matter, p.x, p.y, p.z);
      return;
    }
    w.hold -= dt;
    if (w.hold > 0) return;
    this.wind = null;
    this.hang = null;
    this.jumpVelocity = 0;
  }

  /** How far from the hero an aimed point may lie (m). */
  protected skillRange(spell: BladeSkillId): number {
    return spell === 'petal' ? BLADES.petal.range : 22;
  }

  /** Pressed a moment early: it comes out as soon as the hero is free, where it was aimed. */
  private queueSkill(spell: BladeSkillId): void {
    const q = this.queued;
    q.spell = spell;
    q.left = SKILL_BUFFER;
    q.aimed = this.skillShotPoint !== null;
    if (this.skillShotPoint) q.at.copy(this.skillShotPoint);
  }

  private updateQueue(dt: number): void {
    const q = this.queued;
    if (!q.spell) return;
    q.left -= dt;
    if (q.left <= 0) {
      q.spell = null;
      this.audio.ui();
      return;
    }
    if (this.blade || this.mage.rootLocked || !this.mage.action.cancelable) return;
    const spell = q.spell;
    q.spell = null;
    this.skillShotPoint = q.aimed ? q.at : null;
    this.castSpell(spell);
    this.skillShotPoint = null;
  }

  private startBlade(id: BladeSkillId, aim: THREE.Vector3): void {
    const p = this.playerPos;
    const dx = aim.x - p.x;
    const dz = aim.z - p.z;
    let yaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : this.playerFacing;
    const goes = STEERED[id];
    if (goes !== undefined) {
      const aimed = yaw;
      yaw = lastStep(p.x, p.z, aimed, goes, this.steppable(ON_THE_WAY[id] ?? 0));
      const far = Math.hypot(dx, dz);
      if (yaw !== aimed) aim.set(p.x + Math.sin(yaw) * far, aim.y, p.z + Math.cos(yaw) * far);
    }
    // #222: back from where the hero looks, whatever the cursor points at.
    if (id === 'ebb' || id === 'featherstep') yaw = this.playerFacing;
    if (id !== 'ebb') {
      this.ebbPower = this.elapsed <= this.ebbUntil ? BLADES.ebb.harder : 1;
      if (this.ebbPower > 1) this.showPlayerStatus('FLOW');
      this.ebbUntil = -Infinity;
    }
    this.playerFacing = yaw;
    this.beginFromAir(id, yaw);
    this.pressedAt = this.elapsed;
    this.lastBlade = { id, hits: 0, power: 0, blowAt: -1, missed: false, slammed: false, taken: 0, shield: false, travelled: 0, interrupted: false };
    this.struck.clear();
    this.carried = null;
    this.beat = 0;
    this.stalled = 0;
    this.emit = 0;
    this.from.copy(p);
    this.takeUp(p);
    if (id === 'rally') {
      this.performAbility('rally', () => this.rallyUp());
      return;
    }
    this.blade = { id, phase: id === 'stillwater' || id === 'oath' ? 'hold' : 'tell', t: 0, yaw };
    if (id !== 'reed') this.mage.perform((id === 'skyclap' && this.struckDown ? 'skyclap_air' : id) as ActionId, {}, this.poseAim(id, aim));
    if (id === 'flashcut') {
      this.mage.root.updateMatrixWorld(true);
      flashTell(this.vfx.matter, this.hilt(_a), p.x, p.y, p.z, yaw);
    } else if (id === 'stillwater') {
      this.still.raise(this.elapsed);
      stillwaterCalm(this.vfx.matter, p.x, p.y, p.z, this.vfx.kit, BLADES.stillwater.zone);
      stillSteel(this.vfx.matter, this.hilt(_a), p.x, p.y, p.z, yaw);
      this.fireHint('stillwater', 'Stillwater. The blade is home. Let them strike first.', 4600);
    } else if (id === 'oath') {
      this.oath.raise(this.elapsed);
      oathPlant(this.vfx.matter, p.x, p.y, p.z);
      oathStand(this.vfx.matter, p.x, p.y, p.z, yaw);
      this.fireHint('oath', 'Hold. What you take now, you give back.', 4600);
    } else if (id === 'petal') this.aimPetal(aim);
    else if (id === 'reed') {
      this.flurry.start();
      this.mage.perform('reed_a');
    } else this.beginSkill(id, aim);
  }

  /** What the body is turned up or down to (world); undefined: level. */
  protected poseAim(id: BladeSkillId, aim: THREE.Vector3): THREE.Vector3 | undefined {
    void id;
    void aim;
    return undefined;
  }

  /** How everyone about has been walking lately (m/s). */
  private readonly walks = new Map<Enemy, { x: number; z: number; vx: number; vz: number; /** Just now, dashes included (m/s). */ now: number }>();

  private watchWalks(dt: number): void {
    if (dt <= 0) return;
    const { walks } = this;
    for (const enemy of walks.keys()) if (!enemy.alive) walks.delete(enemy);
    const k = 1 - Math.exp(-dt * 12);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const w = walks.get(enemy);
      if (!w) {
        walks.set(enemy, { x: enemy.pos.x, z: enemy.pos.z, vx: 0, vz: 0, now: 0 });
        continue;
      }
      const vx = (enemy.pos.x - w.x) / dt;
      const vz = (enemy.pos.z - w.z) / dt;
      w.now = Math.hypot(vx, vz);
      // A dash, a throw or a teleport is no way of walking.
      if (vx * vx + vz * vz < WALKS * WALKS * 1.7) {
        w.vx += (vx - w.vx) * k;
        w.vz += (vz - w.vz) * k;
      }
      w.x = enemy.pos.x;
      w.z = enemy.pos.z;
    }
  }

  /** Where somebody will be in so many seconds if they walk on as they do. */
  protected ahead(enemy: Enemy, seconds: number, out: THREE.Vector3): THREE.Vector3 {
    const w = this.walks.get(enemy);
    return out.set(enemy.pos.x + (w?.vx ?? 0) * seconds, enemy.pos.y, enemy.pos.z + (w?.vz ?? 0) * seconds);
  }

  /** On Skyward's wind: the hands are free all the way. */
  protected get riding(): boolean {
    return this.wind !== null;
  }

  private *steppable(ahead: number): Generator<StepTarget> {
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const w = this.walks.get(enemy);
      yield { x: enemy.pos.x + (w?.vx ?? 0) * ahead, z: enemy.pos.z + (w?.vz ?? 0) * ahead, radius: enemy.radius };
    }
  }

  /** The skills of `FamilyArts` (#83, #101), built on this layer: the press, and every step while one runs. */
  protected beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    void id;
    void aim;
  }

  protected updateSkill(b: Running, dt: number): void {
    void b;
    void dt;
  }

  protected hilt(out: THREE.Vector3): THREE.Vector3 {
    const tip = this.mage.rig?.tip;
    return tip?.parent ? tip.parent.getWorldPosition(out) : out.copy(this.playerPos).setY(this.playerPos.y + 1);
  }

  // ---- shared -------------------------------------------------------------------

  protected phase(phase: Phase): void {
    if (!this.blade) return;
    this.blade.phase = phase;
    this.blade.t = 0;
  }

  protected cutDown(enemy: Enemy, power: number, weight: HitWeight, id: BladeSkillId): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power * this.ebbPower);
    this.bite(enemy, weight, id);
    this.elements.edge = this.edge;
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
    this.elements.edge = null;
    if (this.edge && weight !== 'light') edgeCarried(this.vfx.matter, this.edge, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.5, enemy.pos.z, this.playerFacing);
    if (this.lastBlade) this.lastBlade.hits++;
  }

  /** #109: the steel seen going through them. */
  private bite(enemy: Enemy, weight: HitWeight, id: string): void {
    const p = this.playerPos;
    const dx = enemy.pos.x - p.x;
    const dz = enemy.pos.z - p.z;
    // From where the hero stands; right on top of them, the way they face.
    const yaw = dx * dx + dz * dz > 0.04 ? Math.atan2(dx, dz) : this.playerFacing;
    steelBite(this.vfx.matter, id, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, enemy.radius, yaw, weight !== 'light', this.bites++);
  }
  private bites = 0;

  /** #100: fire, water or ice on the ground between here and `from` goes with the blade. */
  protected takeUp(from: THREE.Vector3): void {
    this.edge = this.elements.takeUp(from.x, from.z, this.playerPos.x, this.playerPos.z);
  }

  /** #105: it is seen going with the steel, from the pool to where the blade is now. */
  private drawEdge(from: THREE.Vector3, height: number): void {
    const edge = this.edge;
    if (edge) edgeTaken(this.vfx.matter, edge, from, this.playerPos, height, (x, z) => this.elements.takeUp(x, z, x, z) === edge);
  }

  /** The blow meets walls, ice and shots `ahead` metres in front. */
  protected strikeCover(id: BladeSkillId, yaw: number, ahead: number, radius: number): void {
    const p = this.playerPos;
    this.elements.edge = this.edge;
    this.elements.steel(id, _steel.set(p.x + Math.sin(yaw) * ahead, p.y, p.z + Math.cos(yaw) * ahead), radius);
    this.elements.edge = null;
  }

  protected blow(power: number): void {
    const last = this.lastBlade;
    if (!last) return;
    if (last.blowAt < 0) last.blowAt = this.elapsed - this.pressedAt;
    last.power = power;
  }

  private readonly dashWay = new Float32Array(WAY_POINTS * 2);

  /** Straight ahead at one speed; walls stop it. */
  protected rush(length: number, seconds: number, yaw: number): void {
    const p = this.playerPos;
    length = Math.min(length, this.airReach);
    const x = THREE.MathUtils.clamp(p.x + Math.sin(yaw) * length, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    const z = THREE.MathUtils.clamp(p.z + Math.cos(yaw) * length, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    this.from.copy(p);
    this.dash = { from: p.clone(), to: new THREE.Vector3(x, 0, z), t: 0, dur: seconds, keepFacing: true, quiet: true, skill: true, through: true };
    if (!this.struckDown) {
      if (this.airborne || this.flight.active) return;
      this.world.playerMover.trace(p, x - p.x, z - p.z, (gx, gz, gy) => this.world.groundAt(gx, gz, gy), _way, this.dashWay);
      this.dash.way = this.dashWay;
      return;
    }
    this.hang = null;
    this.jumpFromY = -Infinity;
    this.leap = { t: 0, dur: seconds, height: 0, from: this.airY, to: this.world.groundAt(x, z, p.y + 0.6) };
    airStrike(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, x, this.leap.to, z);
    this.audio.cue('skyward_strike', { at: p });
  }

  /** Loose timber and stone along a cut or a charge; the ground is left alone. */
  protected clip(at: THREE.Vector3, radius: number, power: number): void {
    this.world.damageDestruction(at, radius, (this.pilgrim?.stats.spellPower ?? 0) * power, { heavy: true, color: 0xdfe9f2, craterRadius: 0, spare: this.footing() });
  }

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    this.updateRally(dt);
    this.updateSplit(dt);
    this.updateQueue(dt);
    this.rideWind(dt);
    this.watchWalks(dt);
    const b = this.blade;
    if (!b) return;
    const pilgrim = this.pilgrim;
    // Knocked down, drowned, back at the title: nothing is left hanging.
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.mage.action.id === null) {
      this.dropBlade();
      return;
    }
    if (this.heroFreeze > 0 && b.phase === 'move') return;
    dt = this.bodyTime(dt);
    b.t += dt;
    switch (b.id) {
      case 'flashcut': this.updateFlashcut(b); break;
      case 'stillwater': this.updateStill(b); break;
      case 'ebb': this.updateEbb(b); break;
      case 'petal': this.updatePetal(b, dt); break;
      case 'reed': this.updateReed(b, dt); break;
      case 'shieldrush': this.updateRush(b, dt); break;
      case 'oath': if (b.phase === 'hold' && !this.oath.up(this.elapsed)) this.answerOath(); break;
      case 'sunder': this.updateSunder(b); break;
      case 'faultline': this.updateFaultline(b); break;
      case 'stonebreaker': this.updateStonebreaker(b); break;
      case 'rally': break;
      case 'skyward': this.updateSkyward(b); break;
      default: this.updateSkill(b, dt);
    }
  }

  protected endBlade(): void {
    // #178: a dash that landed is ready again soon; one that missed rests in full.
    const last = this.lastBlade;
    if (last && this.pilgrim && this.blade?.id === last.id && EARNING.has(last.id)) this.pilgrim.landed(last.id, last.hits > 0, LAST_STEP.earned);
    this.still.lower();
    this.oath.lower();
    this.blade = null;
    this.carried = null;
    // Whatever held them up there for the blow lets go.
    if (this.struckDown && !this.wind) this.hang = null;
    this.struckDown = false;
    this.airReach = Infinity;
  }

  protected dropBlade(): void {
    if (this.dash?.skill) this.dash = null;
    this.leap = null;
    if (this.wind) this.hang = null;
    this.wind = null;
    this.endBlade();
  }

  /** #258: a dash that is on its way has gone off, whether it has cut anybody or not: it costs its whole cooldown. */
  protected override stillBegins(spell: SpellId): boolean {
    const b = this.blade;
    if (!b || b.id !== spell) return super.stillBegins(spell);
    return b.phase === 'tell';
  }

  /** A blow got through: it breaks the start of a skill, unless the hero is rallied. */
  private shaken(): void {
    const b = this.blade;
    if (!b || this.steadyFooting() || (b.phase !== 'tell' && b.id !== 'reed')) return;
    if (this.lastBlade) this.lastBlade.interrupted = true;
    this.loseCast(() => {
      this.mage.abortActions();
      this.dropBlade();
    });
    this.tellTrouble('interrupted', 0, b.id);
  }

  // ---- Flashcut -------------------------------------------------------------------

  private updateFlashcut(b: Running): void {
    const { tell, dash, length, halfWidth, opens, damage } = BLADES.flashcut;
    const p = this.playerPos;
    if (b.phase === 'tell' && b.t >= tell) {
      // The line runs with the hero, as far as walls will let it.
      _dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      _a.copy(p).setY(p.y + 0.9);
      _b.copy(_a).addScaledVector(_dir, Math.min(length, this.airReach));
      const clear = this.world.physics.sphereCast(_a, _b, 0.4, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER, LAYER.DASH);
      _a.copy(p);
      _b.copy(p).addScaledVector(_dir, Math.min(length, this.airReach) * Math.min(1, clear));
      _b.y = this.world.heightAt(_b.x, _b.z);
      flashLine(this.vfx.matter, this.vfx.kit, _a, _b);
      flashGale(this.vfx.matter, this.vfx.kit, _a, _b);
      this.rush(length, dash, b.yaw);
      this.audio.cue('flashcut_dash', { at: p });
      this.fovKick = Math.min(9, this.fovKick + 4);
      this.phase('move');
    } else if (b.phase === 'move' && !this.dash) {
      if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
      this.takeUp(this.from);
      this.drawEdge(this.from, 0.9);
      flashGust(this.vfx.matter, p.x, p.y, p.z, b.yaw);
      // #111: it is wind: fire is fanned along its line, steam torn open.
      this.elements.markLine('flashcut', this.from, p, halfWidth + 0.4);
      for (let u = 0.25; u <= 1; u += 0.25) this.clip(_a.lerpVectors(this.from, p, u).setY(p.y + 0.9), 1, 0.5);
      _b.copy(p).addScaledVector(_dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)), 0.8);
      for (const enemy of this.enemies.enemiesAlongLine(this.from, _b, halfWidth)) this.struck.add(enemy.id);
      this.phase('hold');
    } else if (b.phase === 'hold' && b.t >= opens) {
      this.blow(damage);
      this.strikeCover('flashcut', b.yaw, 1, 1.6);
      let i = 0;
      for (const enemy of this.enemies.all) {
        if (!enemy.alive || !this.struck.has(enemy.id)) continue;
        flashOpen(this.vfx.matter, this.vfx.kit, enemy.pos.x, enemy.pos.y, enemy.pos.z, b.yaw, enemy.model.height, i++);
        this.cutDown(enemy, damage, 'heavy', 'flashcut');
      }
      if (i === 0) {
        // Nothing there: past the balance of it, and open.
        if (this.lastBlade) this.lastBlade.missed = true;
        this.mage.perform('flashcut_miss');
        this.vfx.matter.smokeTrail(p.x, p.y, p.z, Math.sin(b.yaw), Math.cos(b.yaw), 0.8);
      }
      this.endBlade();
    }
  }

  // ---- Stillwater --------------------------------------------------------------------

  /** #222: whoever comes rushing into the water is met before their blow is. */
  private updateStill(b: Running): void {
    if (b.phase !== 'hold') return;
    if (!this.still.up(this.elapsed)) {
      this.endBlade();
      return;
    }
    const { zone, rushing } = BLADES.stillwater;
    const p = this.playerPos;
    // A blade of wind flies by itself; whatever a cast carries along asks through `WardArts.shot`.
    this.elements.cutFlying(p.x, p.z, zone, (shot) => this.stillCuts(shot));
    for (const [enemy, w] of this.walks) {
      if (!enemy.alive || distanceXZ(enemy.pos, p) > zone || w.now < rushing) continue;
      this.still.take(0, this.elapsed);
      this.answerStill(enemy.pos.clone(), enemy);
      return;
    }
  }

  /** #222: a hostile shot comes to `to`: in the still water it is cut out of the air. */
  protected stillCuts(to: { x: number; y: number; z: number }): boolean {
    const b = this.blade;
    const p = this.playerPos;
    if (b?.id !== 'stillwater' || b.phase !== 'hold' || !this.still.up(this.elapsed)) return false;
    if (Math.hypot(to.x - p.x, to.z - p.z) > BLADES.stillwater.zone) return false;
    const yaw = Math.atan2(to.x - p.x, to.z - p.z);
    boltCut(this.vfx.matter, to.x, Math.max(to.y, p.y + 1), to.z, yaw);
    this.vfx.matter.edges.blade({ x: to.x, y: p.y + 1.2, z: to.z, yaw, roll: 0.5, size: 1.4, grow: 2.6, life: 0.28, sweep: 0.18, color: 0xdfeaf2, edge: 0.4 });
    this.audio.cue('still_cut', { at: _a.set(to.x, p.y + 1, to.z) });
    this.showPlayerStatus('CUT');
    return true;
  }

  // ---- Ebbstep (#222) ------------------------------------------------------------------

  /** The next skill begun until then hits harder; how much harder the running one does. */
  private ebbUntil = -Infinity;
  protected ebbPower = 1;

  private updateEbb(b: Running): void {
    const { tell, length, dash, untouched, flow } = BLADES.ebb;
    const p = this.playerPos;
    if (b.phase === 'tell' && b.t >= tell) {
      if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, untouched);
      this.rush(length, dash, b.yaw + Math.PI);
      this.vfx.matter.smokeTrail(p.x, p.y, p.z, -Math.sin(b.yaw), -Math.cos(b.yaw), 0.8);
      this.phase('move');
    } else if (b.phase === 'move' && !this.dash) {
      gustTrail(this.vfx.matter, this.vfx.kit, _a.copy(this.from), _b.copy(p), 0.7, 5);
      this.ebbUntil = this.elapsed + flow;
      this.fireHint('ebb', 'Ebbstep. The next skill hits harder: go back in.', 4200);
      this.endBlade();
    }
  }

  private answerStill(source: THREE.Vector3, attacker?: Enemy): void {
    const pilgrim = this.pilgrim!;
    const p = this.playerPos;
    const { reach, halfWidth, step } = BLADES.stillwater;
    const perfect = this.still.perfect;
    this.still.lower();
    pilgrim.invuln = Math.max(pilgrim.invuln, 0.3);
    const at = attacker?.alive ? attacker.pos : source;
    const away = Math.hypot(at.x - p.x, at.z - p.z);
    const yaw = away > 0.3 ? Math.atan2(at.x - p.x, at.z - p.z) : this.playerFacing;
    this.playerFacing = yaw;
    this.mage.setFacing(yaw, true);
    if (!attacker) boltCut(this.vfx.matter, source.x, source.y, source.z, yaw);
    this.mage.perform('stillwater_cut');
    // One step into them, no further than the blade needs.
    const gap = attacker ? away - attacker.radius - 1.7 : 0;
    if (gap > 0.1) this.rush(Math.min(step, gap), 0.09, yaw);
    this.blade = { id: 'stillwater', phase: 'end', t: 0, yaw };
    const power = stillwaterDamage(perfect);
    this.scheduler.schedule(0.05, () => {
      if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
      this.blow(power);
      stillwaterCut(this.vfx.matter, p.x, p.y, p.z, yaw, reach);
      this.audio.cue('stillwater_answer', { at: p });
      _a.set(p.x, p.y + 1, p.z);
      _b.set(p.x + Math.sin(yaw) * reach, p.y + 1, p.z + Math.cos(yaw) * reach);
      let landed = false;
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, halfWidth)) {
        // A guard does not help someone already in their own swing.
        this.enemies.parried(enemy);
        this.cutDown(enemy, power, 'heavy', 'stillwater');
        this.enemies.react(enemy, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), BLADES.stillwater.push, 0, 0);
        landed = true;
      }
      if (attacker?.alive && !landed) {
        this.enemies.parried(attacker);
        this.cutDown(attacker, power, 'heavy', 'stillwater');
      }
      this.clip(_a.lerp(_b, 0.25), 1.4, 0.6);
      this.strikeCover('stillwater', yaw, 2.6, 2.4);
      this.shake(0.24, 0.3);
      this.combatKick(3);
      this.showPlayerStatus(perfect ? 'STILLWATER · PERFECT' : 'STILLWATER');
      if (this.blade?.id === 'stillwater') this.endBlade();
    });
  }

  // ---- Falling Petal --------------------------------------------------------------------

  private petalFrom = 0;

  private aimPetal(aim: THREE.Vector3): void {
    const { pick, range, crouch, air, radius } = BLADES.petal;
    let target: Enemy | null = null;
    let best: number = pick;
    if (!target) {
      for (const enemy of this.enemies.all) {
        if (!enemy.alive) continue;
        const d = distanceXZ(enemy.pos, aim) - enemy.radius;
        if (d < best) {
          best = d;
          target = enemy;
        }
      }
    }
    petalLanding(this.playerPos, aim, target ? { x: target.pos.x, z: target.pos.z, radius: target.radius } : null, _land);
    this.spot.set(_land.x, 0, _land.z);
    this.spot.x = THREE.MathUtils.clamp(this.spot.x, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
    this.spot.z = THREE.MathUtils.clamp(this.spot.z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    this.carried = target;
    this.petalFrom = this.playerPos.y;
    this.blade!.yaw = Math.atan2(this.spot.x - this.playerPos.x, this.spot.z - this.playerPos.z);
    petalMark(this.vfx.matter, this.spot.x, this.spot.z, radius * 0.8, crouch + air + 0.1);
  }

  private updatePetal(b: Running, dt: number): void {
    const { crouch, air, height, damage, radius } = BLADES.petal;
    const p = this.playerPos;
    if (b.phase === 'tell' && b.t >= crouch) {
      const away = distanceXZ(p, this.spot);
      this.rush(away, air, b.yaw);
      this.airborne = true;
      this.airY = p.y;
      // No ledge catches the hero on the way (#53).
      this.jumpFromY = -Infinity;
      const over = this.carried ? Math.max(0, this.carried.model.height - 1.9) : 0;
      this.leap = { t: 0, dur: air, height: this.struckDown ? 0.6 : height + Math.min(4, over), from: p.y, to: this.world.groundAt(this.spot.x, this.spot.z, this.petalFrom + 0.6) };
      petalLeap(this.vfx.matter, p.x, p.y, p.z);
      bladeGlint(this.vfx.matter, this.mage.rig, 0.3, 0.05, 0.6);
      this.audio.cue('petal_leap', { at: p });
      this.phase('move');
    } else if (b.phase === 'move') {
      this.emit -= dt;
      if (this.emit <= 0) {
        this.emit = 0.03;
        petalTrail(this.vfx.matter, p.x, p.y, p.z);
      }
      // Past the top the body turns back to the one it leapt over.
      if (b.t > air * 0.55 && this.carried) b.yaw = Math.atan2(this.carried.pos.x - p.x, this.carried.pos.z - p.z);
      if (this.airborne) return;
      this.dash = null;
      if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
      // In the air it touched nothing: only where it left and where it lands.
      this.edge ??= this.elements.takeUp(p.x, p.z, p.x, p.z);
      this.blow(damage);
      const yaw = b.yaw;
      petalLand(this.vfx.matter, p.x, p.y, p.z, yaw);
      this.audio.cue('petal_land', { at: p });
      _a.set(p.x + Math.sin(yaw) * 1.5, p.y, p.z + Math.cos(yaw) * 1.5);
      for (const enemy of this.enemies.all) if (enemy.alive && enemy.airHeight < 2.5 && distanceXZ(enemy.pos, _a) <= radius + enemy.radius) this.cutDown(enemy, damage, 'heavy', 'petal');
      this.clip(_a, 1.7, 0.8);
      this.strikeCover('petal', yaw, 1.5, 2.2);
      this.shake(0.22, 0.3);
      this.combatKick(2.6);
      this.endBlade();
    }
  }

  // ---- Reed Storm ---------------------------------------------------------------------------

  private reedKeyHeld(): boolean {
    if (this.reedHeld > this.flurry.t) return true;
    const action = this.pilgrim ? slotActionFor(this.pilgrim.loadout, 'reed') : null;
    return action !== null && this.held(action);
  }

  private updateReed(b: Running, dt: number): void {
    const reed = BLADES.reed;
    const p = this.playerPos;
    if (b.phase === 'end') {
      if (b.t < 0.17) return;
      this.blow(reed.lastDamage);
      reedLast(this.vfx.matter, p.x, p.y, p.z, b.yaw, reed.range);
      this.audio.cue('reed_last', { at: p });
      _dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      for (const enemy of enemiesInCone(this.enemies.all, p, b.yaw, reed.range + 0.4, reed.halfAngle, true)) {
        this.cutDown(enemy, reed.lastDamage, 'heavy', 'reed');
        if (enemy.alive) this.enemies.react(enemy, _dir, reed.push, 0, 0.3);
      }
      this.clip(_a.copy(p).addScaledVector(_dir, 2.2), 1.8, 0.6);
      this.strikeCover('reed', b.yaw, 2.2, 1.8);
      this.shake(0.2, 0.28);
      this.combatKick(2.4);
      this.endBlade();
      return;
    }
    // The cone follows the cursor, slowly enough to step out of.
    const at = this.aimPoint ?? this.uncursored()?.pos;
    if (at && distanceXZ(at, p) > 0.6) b.yaw = turnToward(b.yaw, Math.atan2(at.x - p.x, at.z - p.z), 3.2 * dt);
    const cuts = this.flurry.step(dt, this.reedKeyHeld());
    for (let i = 0; i < cuts; i++) {
      const n = this.flurry.cuts - cuts + i;
      if (n % 2 === 0) this.mage.perform(n % 4 === 0 ? 'reed_a' : 'reed_b');
      reedCut(this.vfx.matter, p.x, p.y, p.z, b.yaw, reedRoll(n), reed.range, n);
      this.audio.cue('reed_cut', { at: p });
      // Arrows don't get through the flurry.
      this.strikeCover('reed', b.yaw, 1.7, 1.5);
      if (this.lastBlade && this.lastBlade.blowAt < 0) this.blow(reed.damage);
      for (const enemy of enemiesInCone(this.enemies.all, p, b.yaw, reed.range, reed.halfAngle)) this.cutDown(enemy, reed.damage, 'light', 'reed');
      if (n % 3 === 0) this.clip(_a.set(p.x + Math.sin(b.yaw) * 2.2, p.y + 0.6, p.z + Math.cos(b.yaw) * 2.2), 1.4, 0.2);
    }
    if (this.flurry.ended) {
      this.reedHeld = 0;
      this.mage.perform('reed_last');
      this.phase('end');
    }
  }

  // ---- Shield Rush ----------------------------------------------------------------------------

  protected get shieldWorn(): boolean {
    return this.pilgrim?.shieldWorn ?? false;
  }

  private updateRush(b: Running, dt: number): void {
    const { brace, length, dash, halfWidth, damage, slamDamage, slamStagger, carry } = BLADES.shieldrush;
    const p = this.playerPos;
    const shield = this.shieldWorn;
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    if (b.phase === 'tell') {
      if (this.beat === 0 && b.t > 0.05) {
        this.beat = 1;
        rushBrace(this.vfx.matter, p.x, p.y, p.z, b.yaw);
      }
      if (b.t < brace) return;
      this.spot.copy(p);
      if (this.lastBlade) this.lastBlade.shield = shield;
      this.rush(length, dash, b.yaw);
      this.audio.cue('shieldrush_run', { at: p });
      this.phase('move');
      return;
    }
    if (b.phase !== 'move') return;
    const came = this.lastBlade?.travelled ?? 0;
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    // Run up against something solid (two steps without ground gained; one can be hitstop): that is the end of it.
    this.stalled = (this.lastBlade?.travelled ?? 0) - came < (length / dash) * dt * 0.2 ? this.stalled + 1 : 0;
    if (this.stalled > 1) this.dash = null;
    this.emit -= dt;
    if (this.emit <= 0) {
      this.emit = 0.034;
      rushWake(this.vfx.matter, p.x, p.y, p.z, b.yaw, shield, this.beat++);
      rushFurrow(this.vfx.matter, this.spot.x, this.spot.z, p.x, p.z, distanceXZ(this.from, this.spot));
      this.spot.copy(p);
    }
    const front = _a.set(p.x + ux * 0.9, p.y + 1.1, p.z + uz * 0.9);
    if (shield) {
      const met = this.elements.intercept('shieldrush', front, 1.15);
      if (met > 0) this.stopShot(front, b.yaw, met);
    }
    let slam = false;
    const c = this.carried;
    if (c?.alive) {
      const ahead = c.radius + 0.85;
      if (!this.enemies.carry(c, p.x + ux * ahead, p.z + uz * ahead)) slam = true;
    } else {
      for (const enemy of this.enemies.all) {
        if (!enemy.alive || this.struck.has(enemy.id) || enemy.airHeight > 2) continue;
        const dx = enemy.pos.x - p.x;
        const dz = enemy.pos.z - p.z;
        const along = dx * ux + dz * uz;
        if (along < -0.2 || along > enemy.radius + 1.15 || Math.abs(dx * uz - dz * ux) > halfWidth * 0.8 + enemy.radius) continue;
        this.struck.add(enemy.id);
        this.takeUp(this.from);
        this.blow(damage);
        if (shield) this.enemies.guardBreak(enemy);
        this.cutDown(enemy, damage, 'medium', 'shieldrush');
        rushSlam(this.vfx.matter, this.vfx.kit, enemy.pos.x - ux * enemy.radius, p.y, enemy.pos.z - uz * enemy.radius, b.yaw, false);
        if (!enemy.alive) continue;
        if (this.enemies.resistOf(enemy) < carry || enemy.isBoss || enemy.kind === 'golem') {
          // Too heavy to move: the charge ends against it.
          this.enemies.react(enemy, _dir.set(ux, 0, uz), 0, 0, 0.5);
          this.finishRush(b, false);
          return;
        }
        this.carried = enemy;
        break;
      }
    }
    if (this.dash && !slam) return;
    // The end of the run, or something solid before it.
    const short = this.lastBlade ? this.lastBlade.travelled < length * 0.86 : false;
    if (c?.alive && (slam || short)) {
      this.finishRush(b, true);
      const at = _b.set(c.pos.x + ux * c.radius, p.y, c.pos.z + uz * c.radius);
      rushSlam(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, b.yaw, true);
      this.audio.cue('shieldrush_slam', { at: p });
      this.elements.ram('shieldrush', p, _a.set(at.x + ux * 1.2, p.y, at.z + uz * 1.2));
      this.clip(_a.set(at.x + ux * 0.5, p.y + 0.9, at.z + uz * 0.5), 1.7, 1.4);
      this.cutDown(c, slamDamage, 'medium', 'shieldrush');
      if (c.alive) {
        this.enemies.react(c, _dir.set(-ux, 0, -uz), 0.35, 0, slamStagger);
        this.showEnemyStatus(c, 'SLAMMED');
      }
      this.shake(0.42, 0.45);
      this.combatKick(4);
      return;
    }
    if (short && !c) {
      this.elements.ram('shieldrush', p, _b.set(p.x + ux * 1.4, p.y, p.z + uz * 1.4));
      this.clip(_a.set(p.x + ux * 1.1, p.y + 0.9, p.z + uz * 1.1), 1.4, 1.2);
      rushSlam(this.vfx.matter, this.vfx.kit, p.x + ux * 0.8, p.y, p.z + uz * 0.8, b.yaw, true);
    }
    this.finishRush(b, false);
    // Thrown off the shield.
    if (c?.alive) this.enemies.react(c, _dir.set(ux, 0, uz), 1.5, 0, 0.4);
  }

  private finishRush(b: Running, slammed: boolean): void {
    void b;
    this.dash = null;
    if (this.lastBlade) this.lastBlade.slammed = slammed;
    this.mage.perform('shieldrush_bash');
    this.shake(0.16, 0.22);
    this.endBlade();
  }

  private stopShot(at: THREE.Vector3, yaw: number, n: number): void {
    shieldBlock(this.vfx.matter, at.x, at.y, at.z, yaw);
    this.audio.cue('shieldrush_block', { at });
    this.shake(0.12, 0.16);
    this.showPlayerStatus('BLOCKED');
    if (this.lastBlade) this.lastBlade.taken += n;
  }

  // ---- Oath's Answer ----------------------------------------------------------------------------

  private answerOath(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !this.blade) return;
    const { range, halfAngle, base, most } = BLADES.oath;
    const power = oathDamage(this.oath.held, pilgrim.stats.maxHp, this.oath.perfect);
    const filled = (power - base) / (most - base);
    const blows = this.oath.blows;
    this.oath.lower();
    // #178: struck where the cursor is; without one, at whoever is nearest.
    const at = this.aimPoint ?? (this.uncursored() ?? this.enemies.nearest(this.playerPos, range + 1))?.pos;
    if (at && distanceXZ(at, this.playerPos) > 0.3) this.blade.yaw = Math.atan2(at.x - this.playerPos.x, at.z - this.playerPos.z);
    this.phase('end');
    const yaw = this.blade.yaw;
    this.mage.perform('oath_strike', {
      release: () => {
        if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing') return;
        const p = this.playerPos;
        this.blow(power);
        oathStrike(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, yaw, range, filled);
        this.audio.cue('oath_strike', { at: p, gain: 0.7 + filled * 0.4 });
        for (const enemy of enemiesInCone(this.enemies.all, p, yaw, range, halfAngle)) {
          this.cutDown(enemy, power, 'heavy', 'oath');
          if (blows > 0 && enemy.alive) this.enemies.react(enemy, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), 1 + filled * 2, 0, 0.4 + filled * 0.8);
        }
        this.clip(_a.set(p.x + Math.sin(yaw) * 2.4, p.y + 0.6, p.z + Math.cos(yaw) * 2.4), 1.8, power * 0.5);
        this.strikeCover('oath', yaw, 2.4, 2.4);
        this.shake(0.18 + filled * 0.3, 0.4);
        this.combatKick(2 + filled * 3);
        if (blows > 0) this.showPlayerStatus('OATH ANSWERED');
        if (this.blade?.id === 'oath') this.endBlade();
      },
    });
  }

  // ---- Sunder --------------------------------------------------------------------------------------

  private updateSunder(b: Running): void {
    const p = this.playerPos;
    const { windup, length, speed, halfWidth } = BLADES.sunder;
    if (this.beat === 0 && b.t > 0.2) {
      this.beat = 1;
      sunderHeave(this.vfx.matter, p.x, p.y, p.z);
      bladeGlint(this.vfx.matter, this.mage.rig, 0.28, 0.06, 0.8);
    }
    if (b.t < windup) return;
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    this.blow(BLADES.sunder.damage);
    _a.set(p.x + ux, p.y + 0.6, p.z + uz);
    _b.set(p.x + ux * length, this.world.heightAt(p.x + ux * length, p.z + uz * length) + 0.6, p.z + uz * length);
    // A wave of stone: raised walls it cannot break stop it.
    const shot = this.elements.launch('sunder', _a, _b, length / speed, halfWidth, 0, 'wave');
    this.split = { t: 0, done: 0, yaw: b.yaw, x: p.x, z: p.z, shot };
    this.audio.cue('sunder_split', { at: p });
    this.shake(0.55, 0.6);
    this.combatKick(5);
    this.endBlade();
  }

  // ---- Faultline, Stonebreaker (#101) --------------------------------------------------------------

  private updateFaultline(b: Running): void {
    const p = this.playerPos;
    if (this.beat === 0 && b.t > 0.22) {
      this.beat = 1;
      sunderHeave(this.vfx.matter, p.x, p.y, p.z);
    }
    if (b.t < STONE.faultline.windup) return;
    this.blow(STONE.faultline.damage);
    this.runFaultline(b.yaw);
    this.endBlade();
  }

  private updateStonebreaker(b: Running): void {
    if (this.beat === 0 && b.t > 0.1) {
      this.beat = 1;
      bladeGlint(this.vfx.matter, this.mage.rig, 0.22, 0.06, 0.7);
    }
    if (b.t < STONE.stonebreaker.windup) return;
    this.blow(STONE.stonebreaker.damage);
    this.runStonebreaker(b.yaw);
    this.endBlade();
  }

  protected override stoneHit(enemy: Enemy, power: number, weight: HitWeight, id: StoneSkillId, edge: EdgeElement | null): void {
    if (id === 'stonebreaker') this.bite(enemy, weight, id);
    super.stoneHit(enemy, power, weight, id, edge);
    if (this.lastBlade?.id === id) this.lastBlade.hits++;
  }

  /** The split runs on after the blow, whatever the hero does next. */
  private updateSplit(dt: number): void {
    const s = this.split;
    if (!s) return;
    const { length, speed, halfWidth, damage } = BLADES.sunder;
    if (!this.pilgrim || this.mode !== 'playing') {
      this.split = null;
      return;
    }
    s.t += dt;
    const ux = Math.sin(s.yaw);
    const uz = Math.cos(s.yaw);
    const steps = 10;
    while (s.done < steps) {
      const d0 = 1.5 + ((length - 1.5) * s.done) / steps;
      const d1 = 1.5 + ((length - 1.5) * (s.done + 1)) / steps;
      if (s.t * speed < d0 - 1.5) return;
      if (this.elements.at(s.shot, d0 - 1) <= 0) break;
      const u = s.done / (steps - 1);
      const x = s.x + ux * d1;
      const z = s.z + uz * d1;
      sunderBreak(this.vfx.matter, x, this.world.heightAt(x, z), z, s.yaw, u, s.done === 0);
      for (const side of [-1, 1]) {
        const out = halfWidth * (0.45 + u * 0.5);
        const sx = x - uz * side * out;
        const sz = z + ux * side * out;
        sunderBreak(this.vfx.matter, sx, this.world.heightAt(sx, sz), sz, s.yaw + side * 0.5, u, false);
      }
      this.shake(0.2, 0.16);
      this.world.breakRock(_a.set(x, this.world.heightAt(x, z) + 1.4, z), 2.4, this.footing());
      if (s.done === 0) this.openGround(s.x, s.z, ux, uz);
      // Water in its way is thrown up; fire is buried.
      _a.set(x, this.world.heightAt(x, z), z);
      if (this.elements.takeUp(x, z, x, z) === 'tide') this.vfx.matter.splash(x, _a.y + 0.2, z, 1.3, ux * 3, uz * 3);
      this.elements.mark('sunder', _a, halfWidth + 0.8);
      _a.set(s.x + ux * d0, 0, s.z + uz * d0);
      _b.set(x, 0, z);
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, halfWidth)) {
        if (this.struck.has(enemy.id) || enemy.airHeight > 2.5) continue;
        this.struck.add(enemy.id);
        this.cutDown(enemy, damage, 'heavy', 'sunder');
        // #121: thrown up with the stone, and slow to stand.
        if (enemy.alive) this.enemies.react(enemy, _dir.set(ux, 0, uz), 0.35, 7.5, 1.1);
      }
      s.done++;
    }
    this.split = null;
  }

  /** The trench, in one piece (one burst, one jolt), as far as raised stone lets it. */
  private openGround(x: number, z: number, ux: number, uz: number): void {
    const { length, damage } = BLADES.sunder;
    const y = this.world.heightAt(x, z) + 0.6;
    const met = this.elements.cover.sweep(x, y, z, x + ux * length, y, z + uz * length, 0.3);
    const reach = met ? Math.max(1.6, met.t * length) : length;
    const path = [1.5, reach].map((d) => ({ x: x + ux * d, z: z + uz * d }));
    this.world.damageDestructionPath(path, 1.7, this.pilgrim!.stats.spellPower * damage * 0.7, { heavy: true, color: 0xb59a78, cutDepth: 1.3, spare: this.footing() });
  }

  // ---- Rallying Light -------------------------------------------------------------------------------

  private rallyUp(): void {
    const p = this.playerPos;
    this.rallyTimer = BLADES.rally.seconds;
    this.mage.root.updateMatrixWorld(true);
    const tip = this.mage.rig?.tip?.getWorldPosition(_a) ?? _a.set(p.x, p.y + 2.4, p.z);
    rallyRise(this.vfx.matter, tip, p.x, p.y, p.z);
    this.audio.cue('rally_light', { at: p });
    this.showPlayerStatus('RALLYING LIGHT · 8 s');
    this.fireHint('rally', 'For 8 s light hits do not interrupt you, and every blow you land adds a little shield.', 4800);
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    if (this.rallyTimer > 0) out.push({ id: 'rally', ring: this.rallyTimer / BLADES.rally.seconds, text: `${Math.ceil(this.rallyTimer)}` });
  }

  private updateRally(dt: number): void {
    if (this.rallyTimer <= 0) return;
    this.rallyTimer = Math.max(0, this.rallyTimer - dt);
    this.gleam -= dt;
    if (this.gleam > 0) return;
    this.gleam = 0.05;
    const tip = this.mage.rig?.tip;
    if (tip?.parent) rallyGleam(this.vfx.matter, tip.getWorldPosition(_a), tip.parent.getWorldPosition(_b));
  }

  private gleam = 0;

  protected override steadyFooting(): boolean {
    return this.rallyTimer > 0;
  }

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    const pilgrim = this.pilgrim;
    if (this.rallyTimer > 0 && pilgrim && !source.startsWith('reaction:')) {
      const { perBlow, cap } = BLADES.rally;
      if (pilgrim.addShield(pilgrim.stats.maxHp * perBlow, pilgrim.stats.maxHp * cap, this.rallyTimer + 1.5) > 0) {
        rallyGain(this.vfx.matter, this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerFacing);
        this.ui.updateVitals(pilgrim, true);
      }
    }
    return killed;
  }

  /** #257: the stances that take or turn blows. */
  protected override loseGuard(): boolean {
    const b = this.blade;
    const had = b !== null && (HOLDS_OFF.has(b.id) || (b.id === 'shieldrush' && b.phase === 'move'));
    if (had) this.endBlade();
    return super.loseGuard() || had;
  }

  // ---- what reaches the hero --------------------------------------------------------------------------

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    const b = this.blade;
    if (b && this.pilgrim && this.mode === 'playing') {
      if (b.id === 'stillwater' && b.phase === 'hold' && this.still.take(amount, this.elapsed)) {
        if (this.lastBlade) this.lastBlade.taken++;
        this.answerStill(source, attacker);
        return;
      }
      // The answer is already on its way.
      if (b.id === 'stillwater' && b.phase === 'end') return;
      if (b.id === 'oath' && b.phase === 'hold' && this.oath.take(amount, this.elapsed)) {
        const p = this.playerPos;
        const at = attacker?.alive ? attacker.pos : source;
        if (distanceXZ(at, p) > 0.3) b.yaw = Math.atan2(at.x - p.x, at.z - p.z);
        if (this.lastBlade) this.lastBlade.taken++;
        const filled = Math.min(1, this.oath.held / (this.pilgrim.stats.maxHp * BLADES.oath.full));
        oathTake(this.vfx.matter, p.x, p.y, p.z, b.yaw, filled);
        oathHeld(this.vfx.matter, this.hilt(_a), b.yaw, filled);
        this.audio.cue('oath_take', { at: p });
        this.shake(0.12 + filled * 0.14, 0.2);
        this.showPlayerStatus('HELD');
        this.combatTimer = Math.max(this.combatTimer, 3);
        return;
      }
      if (b.id === 'shieldrush' && b.phase === 'move' && this.shieldWorn) {
        const at = attacker?.alive ? attacker.pos : source;
        if (fromFront(this.playerPos.x, this.playerPos.z, b.yaw, at.x, at.z)) {
          this.stopShot(_b.set(this.playerPos.x + Math.sin(b.yaw) * 0.8, this.playerPos.y + 1.1, this.playerPos.z + Math.cos(b.yaw) * 0.8), b.yaw, 1);
          return;
        }
      }
    }
    super.onPlayerHit(amount, heavy, source, attacker);
  }

  // ---- the hero meanwhile ---------------------------------------------------------------------------------

  protected override speedScale(): number {
    return super.speedScale() * (this.blade?.id === 'reed' ? BLADES.reed.speed : 1);
  }

  protected override holdsFacing(): boolean {
    return this.blade !== null || super.holdsFacing();
  }

  protected override updateFacing(dt: number): void {
    super.updateFacing(dt);
    if (!this.blade) return;
    this.playerFacing = this.blade.yaw;
    this.mage.setFacing(this.blade.yaw, false);
  }

  protected override tryBasicAttack(): boolean {
    return this.blade ? false : super.tryBasicAttack();
  }

  protected override freeAttack(): boolean {
    return this.blade ? false : super.freeAttack();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    if (this.blade && this.blade.id !== 'reed') return false;
    const gone = super.performEvade(dirX, dirZ);
    // A flurry can be left at any time; its last cut goes with it.
    if (gone) this.endBlade();
    return gone;
  }

  protected override jump(): void {
    if (!this.blade) super.jump();
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.dropBlade();
    this.queued.spell = null;
    this.split = null;
    this.rallyTimer = 0;
    this.reedHeld = 0;
    this.lastBlade = null;
  }

  /** Harness surface (`__aurelith.blades`). */
  debugBlades(): {
    state: () => { running: { id: string; phase: string; t: number; yaw: number } | null; last: BladeRecord | null; rally: number; shield: number; reedCuts: number; carrying: number | null; open: boolean; splitting: boolean };
    /** Land a blow on the hero now, from (x, z) or from an enemy. */
    strikeHero: (amount: number, x: number, z: number, enemyId?: number) => void;
  } {
    return {
      state: () => ({
        running: this.blade ? { ...this.blade } : null,
        last: this.lastBlade ? { ...this.lastBlade } : null,
        rally: this.rallyTimer,
        shield: this.pilgrim?.shield ?? 0,
        reedCuts: this.flurry.cuts,
        carrying: this.carried?.id ?? null,
        open: this.mage.action.id === 'flashcut_miss' && !this.mage.action.cancelable,
        splitting: this.split !== null,
      }),
      strikeHero: (amount, x, z, enemyId) => {
        const enemy = this.enemies.all.find((e) => e.id === enemyId && e.alive);
        this.onPlayerHit(amount, false, new THREE.Vector3(x, this.playerPos.y + 1, z), enemy);
      },
    };
  }
}

function turnToward(from: number, to: number, most: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + THREE.MathUtils.clamp(d, -most, most);
}
