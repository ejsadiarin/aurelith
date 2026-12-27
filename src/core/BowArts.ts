import * as THREE from 'three';
import { BOW, besideWay, fallPlace, fanTurn, longshotDamage, type BowSkillId } from '../combat/bow';
import type { BladeSkillId } from '../combat/blades';
import type { Shot } from '../combat/elements/clash';
import { SPELLS } from '../game/content';
import type { Enemy, HitWeight } from '../game/Enemies';
import { copyShotPath, createShotPath, pathPointAt, type ShotPath } from '../game/aimPath';
import type { UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import type { EffectChip } from '../ui/EffectRow';
import type { ArrowGround } from '../visuals/vfx/arts/arrowArts';
import { bowLoose } from '../visuals/vfx/arts/arrowArts';
import {
  drawBreath, fallMark, fallWave, homeCall, homeCatch, homeOut, horizonEnd, horizonFly, horizonGather, horizonLoose, longshotLoose, longshotThrough, partingBurst, standGlint, tailwindRise, tailwindStep, volleyUp,
} from '../visuals/vfx/arts/bowArts';
import type { Running } from './BladeArts';
import { distanceXZ } from './GameSupport';
import { PathArts } from './PathArts';

/**
 * The bow (#218): Longshot, Fivefold, Arrowfall, Parting Shot, Homeward,
 * Tailwind and the Ultimate, The Loosed Horizon. Every arrow is a real one:
 * it flies, meets what is there, and stays standing until it is called home.
 * `BladeArts` runs the one skill at a time. Numbers and rules: `combat/bow`.
 */

/** An arrow in the air that this layer looks after (the basic shot's own is `updateStrikes`'). */
interface Shaft {
  /** Its handle in `vfx.arrows`. */
  arrow: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  length: number;
  seconds: number;
  t: number;
  /** Metres flown so far. */
  gone: number;
  shot: Shot | null;
  source: BowSkillId | 'basic';
  halfWidth: number;
  /** Goes on through whoever it meets. */
  through: boolean;
  ground: ArrowGround | 'air';
  struck: Set<number>;
  /** Shared by the arrows of one cast: how many went into each. */
  into: Map<number, number>;
  /** Homeward: false when a wall keeps it on the way. */
  caught?: boolean;
}

interface Fall {
  t: number;
  wave: number;
  at: THREE.Vector3;
}

interface Horizon {
  t: number;
  path: ShotPath;
  yaw: number;
  sent: boolean;
  head: number;
  dug: number;
  beat: number;
  shot: Shot | null;
  struck: Set<number>;
  first: THREE.Vector3;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _spot = { x: 0, z: 0 };
const _pt = { x: 0, y: 0, z: 0 };
const TELLS: ReadonlySet<string> = new Set(['longshot', 'fivefold', 'arrowfall', 'homeward', 'tailwind']);

export class BowArts extends PathArts {
  private readonly shafts: Shaft[] = [];
  /** Every arrow of the hero's that may still stand somewhere, the oldest first. */
  private readonly mine: number[] = [];
  private readonly falls: Fall[] = [];
  private windLeft = 0;
  private windStep = 0;
  private glint = 0;
  private glintNext = 0;
  private aimed: ShotPath | null = null;
  private great: Horizon | null = null;
  private readonly soilHere = (x: number, z: number): number => this.world.heightAt(x, z);

  // ---- casting -----------------------------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.great) return;
    if (spell === 'homeward' && !this.blade && this.pilgrim?.abilityUnlocked(spell) && this.arrowsOut() === 0) {
      this.audio.ui();
      this.showPlayerStatus('NO ARROWS STANDING');
      this.fireHint('homeward-none', `${SPELLS.homeward.name} calls back arrows that stand somewhere. Shoot a few first.`, 4200);
      return;
    }
    super.castSpell(spell);
  }

  protected override skillRange(spell: BladeSkillId): number {
    return spell === 'arrowfall' ? BOW.arrowfall.range : spell === 'fivefold' ? BOW.fivefold.length : super.skillRange(spell);
  }

  /** The whole body aims where the arrow goes: up at a flyer, down from a ledge. */
  protected override poseAim(id: BladeSkillId, aim: THREE.Vector3): THREE.Vector3 | undefined {
    if (id === 'longshot') {
      const drawnPath = this.skillShotPath;
      this.aimed = drawnPath ? copyShotPath(drawnPath, createShotPath()) : this.buildShot('longshot', 0, this.shotAim(this.uncursored()));
      pathPointAt(this.aimed, this.aimed.length, _pt);
      return _b.set(_pt.x, _pt.y, _pt.z);
    }
    if (id === 'fivefold') {
      const at = this.flyer();
      return at ? _b.copy(at.pos).setY(at.pos.y + at.model.height * 0.55) : undefined;
    }
    return super.poseAim(id, aim);
  }

  /** Somebody off the ground under the cursor or the mark. */
  private flyer(): Enemy | null {
    const at = this.hoveredEnemy?.alive ? this.hoveredEnemy : this.uncursored();
    return at?.alive && at.pos.y - this.world.heightAt(at.pos.x, at.pos.z) > 1.4 ? at : null;
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'arrowfall') this.spot.copy(aim).setY(this.world.heightAt(aim.x, aim.z));
    else if (id === 'partingshot') this.partingLeap(BOW.partingshot, 0.25);
    else if (id === 'featherstep') this.partingLeap(BOW.featherstep, BOW.featherstep.untouched);
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'longshot': this.updateLongshot(b); break;
      case 'fivefold': this.updateFivefold(b); break;
      case 'arrowfall': this.updateArrowfall(b); break;
      case 'partingshot': this.updateParting(b); break;
      case 'featherstep': this.updateFeather(b); break;
      case 'homeward': this.updateHomeward(b); break;
      case 'tailwind': this.updateTailwind(b); break;
      default: super.updateSkill(b, dt);
    }
    if (TELLS.has(b.id) && this.blade === b && b.phase === 'tell') this.moveTarget = null;
  }

  // ---- arrows ----------------------------------------------------------------------------------

  /** Where one leaves the string. */
  private string(out: THREE.Vector3): THREE.Vector3 {
    return this.mage.arrowPoint(out);
  }

  /** The basic shot's arrow, too, stays standing; in a Tailwind another flies beside it. */
  protected override onLoosed(id: number, from: THREE.Vector3, to: THREE.Vector3, seconds: number): void {
    super.onLoosed(id, from, to, seconds);
    this.keep(id);
    if (this.windLeft <= 0 || !this.pilgrim) return;
    _dir.subVectors(to, from).normalize();
    const w = BOW.tailwind.beside;
    const start = new THREE.Vector3(from.x - _dir.z * w, from.y + w, from.z + _dir.x * w);
    const end = to.clone().addScaledVector(_dir, 0.6);
    end.x -= _dir.z * w * 3;
    end.z += _dir.x * w * 3;
    this.sendShaft('basic', start, end, seconds + 0.05, 0.35, false, new Map());
  }

  private keep(id: number): void {
    this.mine.push(id);
    if (this.mine.length > BOW.homeward.arrows) this.mine.shift();
  }

  /** How many could be called home now. */
  protected arrowsOut(): number {
    let n = 0;
    for (let i = this.mine.length - 1; i >= 0; i--) {
      const state = this.vfx.arrows.whereIs(this.mine[i], _a);
      if (state === 'gone') this.mine.splice(i, 1);
      else if (state === 'stands' && distanceXZ(_a, this.playerPos) <= BOW.homeward.range) n++;
    }
    return n;
  }

  private sendShaft(source: Shaft['source'], from: THREE.Vector3, to: THREE.Vector3, seconds: number, halfWidth: number, through: boolean, into: Map<number, number>): Shaft {
    // What it would go into first, for the look and to stop there.
    const hit = this.arrowMeets(from, to);
    const ground = hit ?? 'air';
    const length = Math.max(0.01, from.distanceTo(to));
    const shot = this.elements.launch(source, from, to, seconds, 0.25, 0, 'bolt');
    const arrow = this.vfx.arrows.loose(from, to, seconds, shot, source === 'longshot' ? 2.6 : source === 'basic' ? 1 : 1.8);
    this.keep(arrow);
    const shaft: Shaft = { arrow, from: from.clone(), to: to.clone(), length, seconds, t: 0, gone: 0, shot, source, halfWidth, through, ground, struck: new Set(), into };
    this.shafts.push(shaft);
    return shaft;
  }

  /** What one arrow does to a body, in spell power; the basic's second arrow counts like a basic. */
  private powerAt(s: Shaft): number {
    switch (s.source) {
      case 'longshot': return longshotDamage(s.gone);
      case 'fivefold': return BOW.fivefold.damage;
      case 'homeward': return BOW.homeward.damage;
      case 'featherstep': return BOW.featherstep.damage;
      default: return 0;
    }
  }

  private pierce(s: Shaft, enemy: Enemy, share: number): void {
    const { pilgrim } = this;
    if (!pilgrim) return;
    const most = s.source === 'fivefold' ? BOW.fivefold.most : s.source === 'homeward' ? BOW.homeward.most : Infinity;
    const had = s.into.get(enemy.id) ?? 0;
    if (had >= most) return;
    s.into.set(enemy.id, had + 1);
    const basic = s.source === 'basic';
    const u = Math.min(1, s.gone / BOW.longshot.from);
    const weight: HitWeight = s.source === 'longshot' ? (u > 0.6 ? 'heavy' : 'medium') : 'light';
    const rolled = this.rollDamage((basic ? pilgrim.stats.basicBlow * BOW.tailwind.second : pilgrim.stats.spellPower * this.powerAt(s)) * share);
    this.applyHit(enemy, rolled.damage, rolled.crit, s.source, weight);
    if (this.lastBlade?.id === s.source) this.lastBlade.hits++;
    if (s.source === 'longshot') longshotThrough(this.vfx.matter, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, _dir.x, _dir.z, u);
  }

  /** One step of one arrow; true when it is done. */
  private flyShaft(s: Shaft, dt: number): boolean {
    s.t += dt;
    const before = s.gone;
    s.gone = Math.min(s.length, (s.t / s.seconds) * s.length);
    const share = this.elements.at(s.shot, s.gone);
    // Met on the way: `Arrows` lets it stand in the wall or break.
    if (share <= 0) return true;
    _dir.subVectors(s.to, s.from).divideScalar(s.length);
    const ax = s.from.x + _dir.x * before;
    const az = s.from.z + _dir.z * before;
    const bx = s.from.x + _dir.x * s.gone;
    const bz = s.from.z + _dir.z * s.gone;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || s.struck.has(enemy.id)) continue;
      const { gap, u } = besideWay(enemy.pos.x, enemy.pos.z, ax, az, bx, bz);
      if (gap > s.halfWidth + enemy.radius) continue;
      const along = before + (s.gone - before) * u;
      const y = s.from.y + _dir.y * along;
      if (y < enemy.pos.y - 0.35 || y > enemy.pos.y + enemy.model.height + 0.45) continue;
      s.struck.add(enemy.id);
      const full = s.source === 'fivefold' && (s.into.get(enemy.id) ?? 0) >= BOW.fivefold.most;
      this.pierce(s, enemy, share);
      if (s.through || full) continue;
      _a.copy(s.from).addScaledVector(_dir, Math.max(0, along - enemy.radius * 0.6));
      this.vfx.arrows.stick(s.arrow, _a, 'body', enemy);
      return true;
    }
    if (s.gone < s.length) return false;
    if (s.source === 'homeward') this.catchArrow(s);
    else {
      this.vfx.arrows.land(s.arrow, s.ground);
      if (s.ground !== 'air' && s.ground !== 'body') this.events.emit('meet', { matter: s.ground === 'earth' ? this.world.groundMatter(s.to.x, s.to.z, s.to.y) : s.ground, point: s.to.clone(), under: true });
    }
    return true;
  }

  // ---- Longshot --------------------------------------------------------------------------------

  private updateLongshot(b: Running): void {
    const s = BOW.longshot;
    if (b.t < s.tell) {
      if (b.t > 0.1 + this.beat * 0.055) {
        this.beat++;
        drawBreath(this.vfx.matter, this.string(_tip), b.yaw, b.t / s.tell);
      }
      return;
    }
    const path = this.aimed ?? this.buildShot('longshot', 0, this.shotAim(this.uncursored()));
    this.aimed = null;
    const from = this.string(new THREE.Vector3());
    pathPointAt(path, path.length, _pt);
    const to = new THREE.Vector3(_pt.x, _pt.y, _pt.z);
    this.blow(s.far);
    const shaft = this.sendShaft('longshot', from, to, Math.max(0.05, from.distanceTo(to) / s.speed), s.halfWidth, true, new Map());
    longshotLoose(this.vfx.matter, this.vfx.kit, shaft.from, shaft.to, this.playerPos.y);
    // Light timber in the way is split; it never digs.
    this.world.damageDestruction(shaft.to, 1.1, (this.pilgrim?.stats.spellPower ?? 0) * s.far, { heavy: true, color: 0xdfe8ec, craterRadius: 0, spare: this.footing() });
    this.audio.cue('longshot_loose', { at: this.playerPos });
    this.shake(0.16, 0.2);
    this.combatKick(3.2);
    this.fireHint('longshot', 'Longshot. The farther it has flown, the harder it hits.', 4200);
    this.endBlade();
  }

  // ---- Fivefold ------------------------------------------------------------------------------------

  private updateFivefold(b: Running): void {
    const s = BOW.fivefold;
    if (b.t < s.tell) return;
    const from = this.string(new THREE.Vector3());
    const at = this.flyer();
    // At somebody in the air all five climb; else they come down to the grass at the end of their way.
    const slope = at ? (at.pos.y + at.model.height * 0.55 - from.y) / Math.max(1, distanceXZ(at.pos, from)) : null;
    const into = new Map<number, number>();
    this.blow(s.damage * s.most);
    bowLoose(this.vfx.matter, from.x, from.y, from.z, Math.sin(b.yaw), 0, Math.cos(b.yaw), this.playerPos.y);
    for (let i = 0; i < s.arrows; i++) {
      const yaw = b.yaw + fanTurn(i);
      const to = new THREE.Vector3(from.x + Math.sin(yaw) * s.length, 0, from.z + Math.cos(yaw) * s.length);
      to.y = slope === null ? this.world.heightAt(to.x, to.z) + 0.05 : from.y + slope * s.length;
      this.sendShaft('fivefold', from, to, s.length / s.speed, s.halfWidth, false, into);
    }
    this.audio.cue('fivefold_loose', { at: this.playerPos });
    this.shake(0.12, 0.16);
    this.combatKick(2.2);
    this.fireHint('fivefold', `Fivefold. They stay standing: get behind them and ${this.artKeyOf('homeward')} calls them home.`, 4600);
    this.endBlade();
  }

  // ---- Arrowfall ---------------------------------------------------------------------------------------

  private updateArrowfall(b: Running): void {
    const s = BOW.arrowfall;
    if (b.t < s.tell) return;
    const from = this.string(new THREE.Vector3());
    volleyUp(this.vfx.matter, from, b.yaw, this.playerPos.y);
    for (let i = 0; i < 5; i++) {
      const yaw = b.yaw + (i - 2) * 0.09;
      const to = new THREE.Vector3(from.x + Math.sin(yaw) * 20, from.y + 30 + (i % 2) * 3, from.z + Math.cos(yaw) * 20);
      const id = this.vfx.arrows.loose(from, to, 0.55, null, 1.8);
      this.scheduler.schedule(0.54, () => this.vfx.arrows.take(id));
    }
    const at = this.spot.clone();
    this.falls.push({ t: 0, wave: 0, at });
    fallMark(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, s.radius, s.falls + s.waves * s.every);
    this.audio.cue('arrowfall_loose', { at: this.playerPos });
    this.combatKick(2);
    this.fireHint('arrowfall', 'Arrowfall. It comes down in a moment, and the ground stays full of arrows.', 4400);
    this.endBlade();
  }

  private stepFall(f: Fall, dt: number): boolean {
    const s = BOW.arrowfall;
    const { pilgrim } = this;
    f.t += dt;
    if (f.t < s.falls + f.wave * s.every || !pilgrim) return false;
    const under = this.enemies.enemiesInRadius(f.at, s.radius).filter((e) => e.alive && e.airHeight < 9);
    fallWave(this.vfx.matter, f.at.x, this.soilHere, f.at.z, s.radius);
    for (let k = 0; k < s.perWave; k++) {
      fallPlace(f.wave * s.perWave + k, _spot);
      // The first of a wave finds somebody, if there is anybody.
      const on = k === 0 && under.length > 0 ? under[f.wave % under.length] : null;
      const to = on
        ? new THREE.Vector3(on.pos.x, on.pos.y + on.model.height * 0.75, on.pos.z)
        : new THREE.Vector3(f.at.x + _spot.x, this.world.heightAt(f.at.x + _spot.x, f.at.z + _spot.z) + 0.02, f.at.z + _spot.z);
      const from = new THREE.Vector3(to.x + Math.sin(k * 2.1) * 1.6, to.y + 17, to.z + Math.cos(k * 2.1) * 1.6);
      const ground = on ? 'body' : (this.arrowMeets(from, to) ?? 'earth');
      const id = this.vfx.arrows.loose(from, to, 0.2, null, 1.8);
      this.keep(id);
      this.scheduler.schedule(0.2, () => {
        if (on?.alive) this.vfx.arrows.land(id, 'body', on);
        else this.vfx.arrows.land(id, ground === 'body' ? 'air' : ground);
      });
    }
    const first = f.wave === 0;
    this.scheduler.schedule(0.2, () => {
      if (!this.pilgrim || this.mode !== 'playing') return;
      for (const enemy of this.enemies.enemiesInRadius(f.at, s.radius)) {
        if (enemy.airHeight > 9) continue;
        const rolled = this.rollDamage(this.pilgrim.stats.spellPower * s.damage);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'arrowfall', 'light');
        enemy.slowFactor = Math.min(enemy.slowFactor, s.slow);
        enemy.slowTimer = Math.max(enemy.slowTimer, s.every + 0.35);
        if (this.lastBlade?.id === 'arrowfall') this.lastBlade.hits++;
      }
      if (first) this.elements.blast('arrowfall', f.at, s.radius);
      this.world.damageDestruction(f.at, s.radius * 0.8, this.pilgrim.stats.spellPower * s.damage, { heavy: false, color: 0xdfe8ec, craterRadius: 0, spare: this.footing() });
      this.audio.cue('arrowfall', { at: f.at, part: 'impact' });
    });
    f.wave++;
    return f.wave >= s.waves;
  }

  // ---- Parting Shot ---------------------------------------------------------------------------------------

  private partingLeap(s: { length: number; seconds: number; height: number }, untouched: number): void {
    const b = this.blade;
    const p = this.playerPos;
    if (!b || !this.pilgrim) return;
    this.spot.copy(p);
    this.rush(s.length, s.seconds, b.yaw + Math.PI);
    this.airborne = true;
    this.airY = p.y;
    this.jumpFromY = -Infinity;
    const x = p.x - Math.sin(b.yaw) * s.length;
    const z = p.z - Math.cos(b.yaw) * s.length;
    this.leap = { t: 0, dur: s.seconds, height: s.height, from: p.y, to: this.world.groundAt(x, z, p.y + 0.6) };
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, untouched);
    this.vfx.matter.dustRing(p.x, p.y, p.z, 0.7, 0x9c8560, 8, 0.9);
    this.audio.cue('partingshot_leap', { at: p });
  }

  private updateParting(b: Running): void {
    const s = BOW.partingshot;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t < s.looses) return;
      const from = this.string(new THREE.Vector3());
      const at = this.spot.clone().setY(this.world.heightAt(this.spot.x, this.spot.z) + 0.03);
      _dir.subVectors(at, from).normalize();
      bowLoose(this.vfx.matter, from.x, from.y, from.z, _dir.x, _dir.y, _dir.z, this.world.heightAt(p.x, p.z));
      const id = this.vfx.arrows.loose(from, at, 0.09, null, 2.2);
      this.keep(id);
      this.audio.cue('fivefold_loose', { at: p, gain: 0.7 });
      this.blow(s.damage);
      const yaw = b.yaw;
      this.scheduler.schedule(0.09, () => {
        this.vfx.arrows.land(id, 'earth');
        this.partingOff(at, yaw);
      });
      this.phase('move');
      return;
    }
    if (this.airborne) return;
    this.dash = null;
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    this.endBlade();
  }

  // ---- Featherstep (#221) ----------------------------------------------------------------

  private updateFeather(b: Running): void {
    const s = BOW.featherstep;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t < s.looses) return;
      const from = this.string(new THREE.Vector3());
      const at = this.hoveredEnemy?.alive ? this.hoveredEnemy : this.uncursored();
      const to = new THREE.Vector3();
      if (at && distanceXZ(at.pos, p) <= s.reach) to.copy(at.pos).setY(at.pos.y + at.model.height * 0.55);
      else {
        to.set(from.x + Math.sin(b.yaw) * s.reach, 0, from.z + Math.cos(b.yaw) * s.reach);
        to.y = this.world.heightAt(to.x, to.z) + 0.05;
      }
      _dir.subVectors(to, from).normalize();
      bowLoose(this.vfx.matter, from.x, from.y, from.z, _dir.x, _dir.y, _dir.z, this.world.heightAt(p.x, p.z));
      this.blow(s.damage);
      this.sendShaft('featherstep', from, to, Math.max(0.04, from.distanceTo(to) / s.speed), 0.4, false, new Map());
      this.audio.cue('fivefold_loose', { at: p, gain: 0.6 });
      this.phase('move');
      return;
    }
    if (this.airborne) return;
    this.dash = null;
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    this.endBlade();
  }

  private partingOff(at: THREE.Vector3, yaw: number): void {
    const s = BOW.partingshot;
    if (!this.pilgrim || this.mode !== 'playing') return;
    partingBurst(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, s.radius);
    for (const enemy of this.enemies.enemiesInRadius(at, s.radius)) {
      if (enemy.airHeight > 3) continue;
      const rolled = this.rollDamage(this.pilgrim.stats.spellPower * s.damage);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'partingshot', 'medium');
      if (this.lastBlade?.id === 'partingshot') this.lastBlade.hits++;
      // Away from the hero, whichever side of the arrow they stood on.
      _dir.set(enemy.pos.x - this.playerPos.x, 0, enemy.pos.z - this.playerPos.z);
      if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(yaw), 0, Math.cos(yaw));
      if (enemy.alive) this.enemies.react(enemy, _dir.normalize(), s.push, 3, s.hold);
    }
    this.elements.blast('partingshot', at, s.radius);
    this.world.damageDestruction(at, s.radius * 0.8, this.pilgrim.stats.spellPower * s.damage, { heavy: true, color: 0xdfe8ec, craterRadius: 1.1, craterDepth: 0.25, spare: this.footing() });
    this.audio.cue('partingshot', { at, part: 'impact' });
    this.shake(0.24, 0.24);
    this.combatKick(2.4);
  }

  // ---- Homeward ----------------------------------------------------------------------------------------------

  private updateHomeward(b: Running): void {
    const s = BOW.homeward;
    if (b.t < s.tell) return;
    const p = this.playerPos;
    const into = new Map<number, number>();
    let n = 0;
    homeCall(this.vfx.matter, p.x, p.y, p.z);
    for (const id of this.mine.splice(0)) {
      const from = new THREE.Vector3();
      if (this.vfx.arrows.whereIs(id, from) !== 'stands' || distanceXZ(from, p) > s.range) continue;
      const wait = n++ * s.apart;
      this.scheduler.schedule(wait, () => this.callHome(id, into));
    }
    this.blow(s.damage);
    if (this.lastBlade) this.lastBlade.taken = n;
    this.showPlayerStatus(`${n} HOME`);
    this.audio.cue('homeward_call', { at: p });
    this.combatKick(2);
    this.fireHint('homeward', 'Homeward. They fly straight to where you stand: whoever is between is in their way.', 4600);
    this.endBlade();
  }

  private callHome(id: number, into: Map<number, number>): void {
    const s = BOW.homeward;
    const from = new THREE.Vector3();
    if (!this.pilgrim || this.pilgrim.dead || this.mode !== 'playing' || this.vfx.arrows.whereIs(id, from) !== 'stands') return;
    const p = this.playerPos;
    const to = new THREE.Vector3(p.x, p.y + 1.25, p.z);
    _dir.subVectors(to, from);
    const length = Math.max(0.01, _dir.length());
    _dir.divideScalar(length);
    homeOut(this.vfx.matter, from.x, from.y, from.z, _dir.x, _dir.z);
    // Out of what it stands in first; a house or a wall on the way keeps it.
    _a.copy(from).addScaledVector(_dir, Math.min(0.6, length * 0.4));
    const ground = this.arrowMeets(_a, to);
    const seconds = Math.max(0.06, from.distanceTo(to) / s.speed);
    const shot = this.elements.launch('homeward', from, to, seconds, 0.25, 0, 'bolt');
    if (!this.vfx.arrows.recall(id, to, seconds, shot)) return;
    this.shafts.push({ arrow: id, from, to, length: from.distanceTo(to), seconds, t: 0, gone: 0, shot, source: 'homeward', halfWidth: s.halfWidth, through: true, ground: ground ?? 'air', struck: new Set(), into, caught: ground === null });
  }

  private catchArrow(s: Shaft): void {
    if (s.caught === false) {
      this.vfx.arrows.land(s.arrow, s.ground);
      this.keep(s.arrow);
      return;
    }
    this.vfx.arrows.take(s.arrow);
    homeCatch(this.vfx.matter, s.to.x, s.to.y, s.to.z, Math.atan2(s.to.x - s.from.x, s.to.z - s.from.z));
    const { pilgrim } = this;
    if (pilgrim && !pilgrim.dead) pilgrim.mana = Math.min(pilgrim.stats.maxMana, pilgrim.mana + BOW.homeward.focus);
    this.audio.cue('homeward_catch', { at: this.playerPos });
  }

  // ---- Tailwind --------------------------------------------------------------------------------------------------

  private updateTailwind(b: Running): void {
    if (b.t < 0.3) return;
    const p = this.playerPos;
    this.windLeft = BOW.tailwind.seconds;
    tailwindRise(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw);
    this.audio.cue('tailwind_rise', { at: p });
    this.endBlade();
  }

  protected override speedScale(): number {
    return super.speedScale() * (this.windLeft > 0 ? BOW.tailwind.speed : 1);
  }

  /** One standing arrow after the other gives a sign, while Homeward could call them. */
  private stepGlints(dt: number): void {
    this.glint -= dt;
    if (this.glint > 0 || !this.mine.length || !this.pilgrim?.loadout.includes('homeward')) return;
    this.glint = Math.max(0.05, 1.1 / this.mine.length);
    this.glintNext = (this.glintNext + 1) % this.mine.length;
    if (this.vfx.arrows.whereIs(this.mine[this.glintNext], _a) === 'stands') standGlint(this.vfx.matter, _a.x, _a.y, _a.z);
  }

  private stepWinds(dt: number): void {
    if (this.windLeft <= 0) return;
    this.windLeft = Math.max(0, this.windLeft - dt);
    this.windStep -= dt;
    if (this.windStep > 0 || this.playerSpeed < 2) return;
    this.windStep = 0.06;
    const p = this.playerPos;
    tailwindStep(this.vfx.matter, p.x, p.y, p.z, Math.sin(this.playerFacing), Math.cos(this.playerFacing));
  }

  // ---- The Loosed Horizon ---------------------------------------------------------------------------------------------

  protected override releaseUltimate(id: UltimateId, aim: { point: THREE.Vector3; path: ShotPath | null } | null): void {
    if (id !== 'horizon') {
      super.releaseUltimate(id, aim);
      return;
    }
    const path = aim?.path ? copyShotPath(aim.path, createShotPath()) : this.buildShot('horizon', 0, this.shotAim(this.uncursored()));
    this.lastShot = { spell: 'horizon', path };
    pathPointAt(path, path.length, _pt);
    const yaw = Math.atan2(_pt.x - this.playerPos.x, _pt.z - this.playerPos.z);
    this.dropBlade();
    this.moveTarget = null;
    this.playerFacing = yaw;
    this.mage.abortActions();
    this.mage.perform('horizon', {}, _b.set(_pt.x, _pt.y, _pt.z));
    this.great = { t: 0, path, yaw, sent: false, head: 0, dug: 2, beat: 0, shot: null, struck: new Set(), first: new THREE.Vector3() };
    this.audio.cue('horizon_gather', { at: this.playerPos });
  }

  private stepGreat(dt: number): void {
    const g = this.great;
    if (!g || !this.pilgrim) return;
    const s = BOW.horizon;
    g.t += dt;
    if (!g.sent) {
      this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.2);
      this.playerFacing = g.yaw;
      this.mage.setFacing(g.yaw, false);
      const u = Math.min(1, g.t / s.tell);
      if (g.t > 0.1 + g.beat * 0.045) {
        g.beat++;
        horizonGather(this.vfx.matter, this.vfx.kit, this.string(_tip), g.yaw, this.playerPos.y, u);
      }
      if (g.t < s.tell) return;
      g.sent = true;
      g.beat = 0;
      const p = this.string(g.first);
      horizonLoose(this.vfx.matter, this.vfx.kit, p, g.yaw, this.playerPos.y);
      this.events.emit('cast', { id: 'horizon', source: 'player', point: this.playerPos.clone() });
      g.shot = this.elements.follow('horizon', p, s.halfWidth);
      this.shake(0.7, 0.7);
      this.combatKick(7);
      return;
    }
    const power = this.pilgrim.stats.spellPower * s.damage;
    g.head = Math.min(g.path.length, g.head + s.speed * dt);
    pathPointAt(g.path, g.head, _pt);
    _a.set(_pt.x, _pt.y, _pt.z);
    const soil = this.world.heightAt(_a.x, _a.z);
    // Nothing on the field stops it, but another skill as strong may meet it.
    const goes = this.elements.carry(g.shot, _a);
    horizonFly(this.vfx.matter, this.vfx.kit, _a, g.yaw, soil, s.speed, s.halfWidth, g.beat++, g.head);
    while (g.dug + s.dig.every <= g.head) {
      g.dug += s.dig.every;
      pathPointAt(g.path, g.dug, _pt);
      _b.set(_pt.x, this.world.heightAt(_pt.x, _pt.z), _pt.z);
      this.world.damageDestruction(_b, s.dig.radius + 1.6, power, { heavy: true, color: 0xdfe8ec, craterRadius: s.dig.radius, craterDepth: s.dig.depth, spare: this.footing() });
      this.world.breakRock({ x: _pt.x, y: _pt.y, z: _pt.z }, s.halfWidth, this.footing());
      this.elements.mark('horizon', _b, s.halfWidth);
      this.shake(0.16, 0.2);
    }
    for (const { enemy, along } of this.pathEnemies(g.path, s.halfWidth)) {
      if (along > g.head || g.struck.has(enemy.id)) continue;
      g.struck.add(enemy.id);
      const rolled = this.rollDamage(power);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'horizon', 'heavy');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(Math.sin(g.yaw), 0, Math.cos(g.yaw)), 1.6, s.launch, 0.9);
    }
    if (goes && g.head < g.path.length) return;
    horizonEnd(this.vfx.matter, this.vfx.kit, _a, g.yaw, soil, s.halfWidth);
    this.audio.cue('partingshot', { at: _a, part: 'impact' });
    this.elements.end(g.shot);
    this.great = null;
  }

  private dropGreat(): void {
    if (this.great) this.elements.end(this.great.shot);
    this.great = null;
  }

  protected override steadyFooting(): boolean {
    return (this.great !== null && !this.great.sent) || super.steadyFooting();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    return this.great && !this.great.sent ? false : super.performEvade(dirX, dirZ);
  }

  protected override jump(): void {
    if (!this.great || this.great.sent) super.jump();
  }

  // ---- time --------------------------------------------------------------------------------------------------------------

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    if (this.windLeft > 0) out.push({ id: 'tailwind', ring: this.windLeft / BOW.tailwind.seconds, text: `${Math.ceil(this.windLeft)}` });
    if (!this.pilgrim?.loadout.includes('homeward')) return;
    const n = this.arrowsOut();
    if (n > 0) out.push({ id: 'homeward', ring: 1, text: `${n}`, label: `${n} standing`, hot: n >= 8 });
  }

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.pilgrim.dead) {
      this.dropGreat();
      this.windLeft = 0;
    }
    for (let i = this.shafts.length - 1; i >= 0; i--) {
      const s = this.shafts[i];
      if (!this.flyShaft(s, dt)) continue;
      this.elements.end(s.shot);
      this.shafts.splice(this.shafts.indexOf(s), 1);
    }
    for (let i = this.falls.length - 1; i >= 0; i--) if (this.stepFall(this.falls[i], dt)) this.falls.splice(i, 1);
    this.stepWinds(dt);
    this.stepGlints(dt);
    this.stepGreat(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    for (const s of this.shafts) this.elements.end(s.shot);
    this.shafts.length = 0;
    this.mine.length = 0;
    this.falls.length = 0;
    this.windLeft = 0;
    this.aimed = null;
    this.dropGreat();
  }

  override debugFamilies(): ReturnType<PathArts['debugFamilies']> & { bow: () => { standing: number; flying: number; wind: number; falls: number; great: number } } {
    return {
      ...super.debugFamilies(),
      bow: () => ({ standing: this.arrowsOut(), flying: this.shafts.length, wind: this.windLeft, falls: this.falls.length, great: this.great?.head ?? -1 }),
    };
  }
}
