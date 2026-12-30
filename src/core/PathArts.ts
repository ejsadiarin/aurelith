import type { EffectChip } from '../ui/EffectRow';
import * as THREE from 'three';
import type { BladeSkillId } from '../combat/blades';
import { chainOrder } from '../combat/chainOrder';
import { FAMILIES } from '../combat/families';
import type { Enemy, HitWeight } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { gustOff, gustTrail } from '../visuals/vfx/arts/windArts';
import {
  hallowBreath, hallowPlant, hallowShove, pointBullet, pointHit, pointThrust, silenceHush, silenceOpen, silenceStep, swallowPass, verdictLand, verdictMark, verdictFall, wakeGather, wakeOpen, wakeSlash,
} from '../visuals/vfx/arts/pathArts';
import { thunderGo } from '../visuals/vfx/arts/stormBladeArts';
import { thunderCoil } from '../visuals/vfx/arts/familyArts';
import { sheatheStar } from '../visuals/vfx/arts/steelArts';
import type { Running } from './BladeArts';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';
import { rand } from './rng';
import { StormArts } from './StormArts';

/**
 * The second pass's weapon skills (#113): the katana's Silence, which ends the
 * storm's combination; the spear's Thousand Points; the twin longswords' Swallow
 * Chain and Wake of Blades; the longsword's Hallowed Ground and Verdict.
 * Numbers: `combat/families`.
 */

interface Bullet {
  pos: THREE.Vector3;
  dx: number;
  dz: number;
  left: number;
  struck: Set<number>;
}

interface Wake {
  a: THREE.Vector3;
  b: THREE.Vector3;
  t: number;
  beat: number;
  /** What the tempo adds to each cut (share). */
  more: number;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();

function turnToward(from: number, to: number, most: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + THREE.MathUtils.clamp(d, -most, most);
}

export class PathArts extends StormArts {
  /** Silence: who is still to be passed, who was cut, and who among them carried a charge. */
  private way: Enemy[] = [];
  private cut: Array<{ enemy: Enemy; charged: boolean }> = [];
  /** The first step is done: with nobody to go to, there is no second. */
  private stepped = false;
  private readonly bullets: Bullet[] = [];
  private readonly wakes: Wake[] = [];
  private hallow: { t: number; tick: number; beat: number; at: THREE.Vector3; /** When each was last knocked back. */ shoved: Map<number, number> } | null = null;
  private verdict: { t: number; at: THREE.Vector3; on: Enemy | null; sword: number } | null = null;
  private readonly soilAt = (x: number, z: number): number => this.world.heightAt(x, z);

  protected override skillRange(spell: BladeSkillId): number {
    return spell === 'verdict' ? FAMILIES.verdict.range : super.skillRange(spell);
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'silence') this.planSilence();
    else if (id === 'verdict') this.markVerdict(aim);
    else if (id === 'swallow' || id === 'wake') {
      this.spot.copy(aim);
      if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, id === 'wake' ? 0.35 : 0.14);
    }
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'silence': this.updateSilence(b); break;
      case 'stormpoints': this.updatePoints(b, dt); break;
      case 'swallow': this.updateSwallow(b); break;
      case 'wake': this.updateWake(b); break;
      case 'hallow': this.updatePlant(b); break;
      case 'verdict': this.updateVerdictPose(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  /** A blow of something that left the hero's hands. */
  private fling(enemy: Enemy, power: number, weight: HitWeight, id: BladeSkillId): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
    if (this.lastBlade?.id === id) this.lastBlade.hits++;
  }

  private aside(enemy: Enemy, x: number, z: number, yaw: number): THREE.Vector3 {
    _dir.set(enemy.pos.x - x, 0, enemy.pos.z - z);
    if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    return _dir.normalize();
  }

  // ---- Silence ---------------------------------------------------------------------------

  /** The one under the cursor first (#127, #178); from there it leaps only to those who carry a charge. */
  private planSilence(): void {
    const s = FAMILIES.silence;
    this.cut = [];
    this.way = [];
    this.stepped = false;
    const near = (e: Enemy): boolean => distanceXZ(e.pos, this.playerPos) <= s.range + e.radius;
    const all = this.enemies.all.filter((e) => e.alive && e.airHeight < 6);
    const reach = all.filter(near);
    const aimed = this.nearestAim(reach);
    const start = aimed >= 0 ? reach[aimed] : reach.length > 0 ? reach[chainOrder(reach.map((e) => ({ x: e.pos.x, z: e.pos.z, charged: e.elements.charged.t > 0 })), this.playerPos, 1, s.leap)[0]] : null;
    if (!start) return;
    const left = all;
    const order = chainOrder(
      left.map((e) => ({ x: e.pos.x, z: e.pos.z, charged: e.elements.charged.t > 0 })),
      this.playerPos,
      s.steps,
      s.leap,
      left.indexOf(start),
    );
    for (const i of order) this.way.push(left[i]);
    const first = this.way[0];
    if (first && this.blade) this.blade.yaw = Math.atan2(first.pos.x - this.playerPos.x, first.pos.z - this.playerPos.z);
  }

  /** Which of them the cursor points at, within a few steps; -1 for none. */
  private nearestAim(among: Enemy[]): number {
    if (!this.aimPoint) return -1;
    let best = -1;
    let near = 4;
    for (let i = 0; i < among.length; i++) {
      const d = distanceXZ(among[i].pos, this.aimPoint) - among[i].radius;
      if (d >= near) continue;
      near = d;
      best = i;
    }
    return best;
  }

  private nextStep(b: Running): void {
    const s = FAMILIES.silence;
    const p = this.playerPos;
    const to = this.way.shift();
    if (to?.alive) {
      b.yaw = Math.atan2(to.pos.x - p.x, to.pos.z - p.z);
      this.carried = to;
      this.rush(distanceXZ(to.pos, p) + to.radius + 1.5, s.step, b.yaw);
    } else {
      this.carried = null;
      // Nobody near: one short step ahead, and it is over.
      if (this.stepped || to) return this.sheathe();
      this.rush(s.alone, s.step * 1.4, b.yaw);
    }
    this.stepped = true;
    this.phase('move');
  }

  private sheathe(): void {
    this.phase('hold');
    this.beat = 0;
    this.mage.perform('hundredfold_sheathe');
    this.scheduler.schedule(FAMILIES.silence.hush * 0.62, () => {
      if (this.blade?.id !== 'silence') return;
      sheatheStar(this.vfx.matter, this.hilt(_a), this.playerFacing);
      this.audio.cue('hundredfold_sheathe', { at: this.playerPos });
    });
  }

  private updateSilence(b: Running): void {
    const s = FAMILIES.silence;
    const p = this.playerPos;
    // Untouched on the way; in the breath before the cuts open the hero stands there for all to strike.
    if (this.pilgrim && b.phase !== 'hold') this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.12);
    if (b.phase === 'tell') {
      if (b.t > this.beat * 0.03) thunderCoil(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, Math.min(1, this.beat++ / 4));
      if (b.t < s.tell) return;
      thunderGo(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
      this.nextStep(b);
      return;
    }
    if (b.phase === 'move') {
      if (this.dash) return;
      silenceStep(this.vfx.matter, this.vfx.kit, this.from, p);
      this.audio.cue('silence_step', { at: p });
      this.fovKick = Math.min(9, this.fovKick + 2.5);
      this.shake(0.16, 0.14);
      _b.copy(p);
      for (const enemy of this.enemies.enemiesAlongLine(this.from, _b, 1.2)) {
        if (!this.cut.some((c) => c.enemy === enemy)) this.cut.push({ enemy, charged: enemy.elements.charged.t > 0 });
        this.enemies.freeze(enemy, s.hush + 0.2);
      }
      this.nextStep(b);
      return;
    }
    if (b.phase !== 'hold') return;
    if (b.t > this.beat * 0.06) {
      this.beat++;
      for (const { enemy } of this.cut) if (enemy.alive) silenceHush(this.vfx.kit, enemy.pos.x, enemy.pos.y, enemy.pos.z, enemy.model.height);
    }
    if (b.t < s.hush) return;
    this.blow(s.damage);
    let charged = 0;
    for (const c of this.cut) {
      const e = c.enemy;
      if (!e.alive) continue;
      if (c.charged) charged++;
      silenceOpen(this.vfx.matter, this.vfx.kit, e.pos.x, e.pos.y, e.pos.z, e.model.height, b.yaw);
      this.elements.shock(e.pos.x, e.pos.z);
      this.world.damageDestruction(_a.set(e.pos.x, this.soilAt(e.pos.x, e.pos.z), e.pos.z), 2.2, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: true, color: 0xbfe9ff, craterRadius: 1.5, craterDepth: 0.45, spare: this.footing() });
      this.cutDown(e, s.damage * (c.charged ? s.charged : 1), 'heavy', 'silence');
      if (e.alive) this.enemies.react(e, this.aside(e, p.x, p.z, b.yaw), 0.3, 6, 0.9);
    }
    if (this.cut.length > 0) {
      this.audio.cue('silence', { at: p, part: 'impact' });
      this.shake(0.8, 0.7);
      this.combatKick(7);
      if (charged > 0) this.showPlayerStatus(`SILENCE ×${this.cut.length}`);
    } else if (this.lastBlade) this.lastBlade.missed = true;
    this.fireHint('silence', 'Silence. It leaps on only to those who carry a charge: charge them first, then end on it.', 4600);
    this.cut = [];
    this.endBlade();
  }

  // ---- Thousand Points ------------------------------------------------------------------------

  private updatePoints(b: Running, dt: number): void {
    const s = FAMILIES.stormpoints;
    const p = this.playerPos;
    // The point goes where the cursor goes, all the while.
    const at = this.aimPoint ?? this.uncursored()?.pos;
    if (at && distanceXZ(at, p) > 0.6) b.yaw = turnToward(b.yaw, Math.atan2(at.x - p.x, at.z - p.z), s.turn * dt);
    this.playerFacing = b.yaw;
    if (b.phase === 'tell') {
      if (b.t < s.tell) return;
      this.beat = 0;
      this.phase('hold');
      this.blow(s.bullet);
      this.fireHint('stormpoints', 'Thousand Points. The spear follows your cursor for as long as it lasts.', 4600);
    }
    while (b.t >= this.beat * s.every && this.beat * s.every < s.seconds) {
      const beat = this.beat++;
      if (beat % 2 === 0) this.mage.perform(beat % 4 === 0 ? 'points_a' : 'points_b');
      this.point(_tip);
      const ux = Math.sin(b.yaw);
      const uz = Math.cos(b.yaw);
      _tip.set(p.x + ux * 2.2, p.y + 1.15, p.z + uz * 2.2);
      pointThrust(this.vfx.matter, this.vfx.kit, _tip, b.yaw, s.reach - 0.6, beat);
      this.audio.cue('stormpoints_thrust', { at: p });
      _a.set(p.x + ux * s.reach, p.y, p.z + uz * s.reach);
      for (const enemy of this.enemies.enemiesAlongLine(p, _a, s.halfWidth)) if (enemy.airHeight < 3) this.cutDown(enemy, s.point, 'light', 'stormpoints');
      if (beat % 4 === 0) this.clip(_a.set(p.x + ux * 3, p.y + 1, p.z + uz * 3), 1.1, 0.4);
      const yaw = b.yaw + (rand() - 0.5) * s.spread;
      this.bullets.push({ pos: _tip.clone(), dx: Math.sin(yaw), dz: Math.cos(yaw), left: Math.max(0.5, this.clearAhead(yaw, s.range, 1.15) - 2.2), struck: new Set() });
      if (beat % 3 === 0) this.shake(0.07, 0.1);
    }
    if (b.t < s.seconds) return;
    // The last one with the whole body behind it.
    if (this.lastBlade) this.lastBlade.taken = this.beat;
    this.endBlade();
  }

  private flyBullet(w: Bullet, dt: number): boolean {
    const s = FAMILIES.stormpoints;
    const go = Math.min(w.left, s.speed * dt);
    _a.copy(w.pos);
    w.pos.x += w.dx * go;
    w.pos.z += w.dz * go;
    // Over the ground, whatever the ground does.
    w.pos.y = Math.max(w.pos.y, this.soilAt(w.pos.x, w.pos.z) + 0.7);
    w.left -= go;
    pointBullet(this.vfx.matter, this.vfx.kit, _a.x, _a.y, _a.z, w.pos.x, w.pos.y, w.pos.z);
    for (const enemy of this.enemies.enemiesAlongLine(_a, w.pos, 0.55)) {
      if (enemy.airHeight > 3) continue;
      pointHit(this.vfx.matter, this.vfx.kit, enemy.pos.x, w.pos.y, enemy.pos.z);
      this.fling(enemy, s.bullet, 'light', 'stormpoints');
      return true;
    }
    if (w.left > 0) return false;
    pointHit(this.vfx.matter, this.vfx.kit, w.pos.x, w.pos.y, w.pos.z);
    if (rand() < 0.3) this.clip(w.pos, 1, 0.5);
    return true;
  }

  // ---- Swallow Chain ------------------------------------------------------------------------------

  private updateSwallow(b: Running): void {
    const s = FAMILIES.swallow;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t < s.tell) return;
      // Through the one it was aimed at, never short of them.
      const reach = s.length;
      this.rush(reach, s.dash, b.yaw);
      this.audio.cue('swallow_go', { at: p });
      this.phase('move');
      return;
    }
    if (b.phase !== 'move' || this.dash) return;
    const last = (this.pilgrim?.repeatsLeft('swallow') ?? 0) === 0;
    const power = last ? s.last : s.damage;
    this.blow(power);
    this.takeUp(this.from);
    swallowPass(this.vfx.matter, this.from, p, this.chain++, last);
    gustOff(this.vfx.matter, this.vfx.kit, this.from.x, this.from.y, this.from.z, b.yaw, last ? 1.3 : 1);
    gustTrail(this.vfx.matter, this.vfx.kit, this.from, p, last ? 1.4 : 1.1, last ? 9 : 7);
    _b.set(p.x + Math.sin(b.yaw) * 0.8, p.y, p.z + Math.cos(b.yaw) * 0.8);
    let hits = 0;
    for (const enemy of this.enemies.enemiesAlongLine(this.from, _b, s.halfWidth)) {
      if (enemy.airHeight > 3) continue;
      hits++;
      this.cutDown(enemy, power, last ? 'heavy' : 'medium', 'swallow');
      if (enemy.alive && last) this.enemies.react(enemy, this.aside(enemy, this.from.x, this.from.z, b.yaw), 0.4, 4, 0.7);
    }
    for (let u = 0.3; u <= 1; u += 0.35) this.clip(_a.lerpVectors(this.from, p, u).setY(p.y + 0.9), 0.9, 0.5);
    this.strikeCover('swallow', b.yaw, 1, 1.4);
    this.shake(last ? 0.34 : 0.14, 0.2);
    this.combatKick(last ? 4.4 : 1.8);
    if (hits === 0) {
      // Nobody there: the chain is broken.
      this.pilgrim?.endRepeats('swallow');
      this.chain = 0;
      if (this.lastBlade) this.lastBlade.missed = true;
    } else if (!last) this.fireHint('swallow', 'Swallow Chain. Every dash that lands opens the next one: up to five.', 4400);
    if (last) this.chain = 0;
    this.endBlade();
  }
  private chain = 0;

  // ---- Wake of Blades --------------------------------------------------------------------------------

  private updateWake(b: Running): void {
    const s = FAMILIES.wake;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t > this.beat * 0.02) {
        this.beat++;
        wakeGather(this.vfx.matter, p.x, p.y, p.z, b.yaw, b.t / s.tell);
      }
      if (b.t < s.tell) return;
      this.rush(s.length, s.dash, b.yaw);
      this.audio.cue('wake', { at: p, part: 'impact' });
      this.fovKick = Math.min(9, this.fovKick + 4);
      this.phase('move');
      return;
    }
    if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.08);
    if (b.phase !== 'move' || this.dash) return;
    this.blow(s.damage);
    const tempo = this.tempoCount();
    const a = this.from.clone();
    const to = p.clone();
    wakeOpen(this.vfx.matter, this.vfx.kit, a, to);
    gustOff(this.vfx.matter, this.vfx.kit, a.x, a.y, a.z, b.yaw, 1.3);
    gustTrail(this.vfx.matter, this.vfx.kit, a, to, 1.2, 8);
    for (const enemy of this.enemies.enemiesAlongLine(a, to, s.halfWidth)) if (enemy.airHeight < 3) this.cutDown(enemy, s.damage, 'heavy', 'wake');
    for (let u = 0.15; u <= 1; u += 0.2) this.clip(_a.lerpVectors(a, to, u).setY(p.y + 0.9), 1.3, 0.8);
    this.world.slicePath([{ x: a.x, z: a.z }, { x: to.x, z: to.z }], 0.8, { x: a.x, z: a.z }, null, { roll: 0.5, top: 2.6, rock: false });
    this.wakes.push({ a, b: to, t: 0, beat: 0, more: tempo * s.perTempo });
    this.shake(0.4, 0.35);
    this.combatKick(4.6);
    this.fireHint('wake', 'Wake of Blades. What you left behind keeps cutting: hold them in it.', 4800);
    this.endBlade();
  }

  private runWake(w: Wake, dt: number): boolean {
    const s = FAMILIES.wake;
    w.t += dt;
    if (w.t < 0.12 + w.beat * s.every) return false;
    const last = w.beat >= s.cuts;
    w.beat++;
    wakeSlash(this.vfx.matter, w.a, w.b, s.halfWidth, last ? 16 : 8, last);
    this.audio.cue(last ? 'wake_last' : 'wake_cut', { at: _a.lerpVectors(w.a, w.b, 0.5) });
    for (const enemy of this.enemies.enemiesAlongLine(w.a, w.b, s.halfWidth)) {
      if (enemy.airHeight > 3) continue;
      this.fling(enemy, (last ? s.last : s.cut) * (1 + w.more), last ? 'heavy' : 'light', 'wake');
      enemy.slowFactor = Math.min(enemy.slowFactor, s.slow);
      enemy.slowTimer = Math.max(enemy.slowTimer, 0.8);
    }
    if (last) {
      this.shake(0.3, 0.3);
      for (let u = 0.2; u <= 1; u += 0.3) this.clip(_a.lerpVectors(w.a, w.b, u).setY(w.a.y + 0.9), 1.6, 0.8);
    }
    return last;
  }

  // ---- Hallowed Ground -----------------------------------------------------------------------------------

  private updatePlant(b: Running): void {
    const s = FAMILIES.hallow;
    if (b.t < s.tell) return;
    const p = this.playerPos;
    const at = new THREE.Vector3(p.x, this.soilAt(p.x, p.z), p.z);
    this.blow(s.damage);
    hallowPlant(this.vfx.matter, this.vfx.kit, at, s.radius, s.seconds);
    this.hallow = { t: 0, tick: 0, beat: 0, at, shoved: new Map() };
    for (const enemy of this.enemies.enemiesInRadius(at, s.radius)) {
      if (enemy.airHeight > 3) continue;
      this.cutDown(enemy, s.damage, 'medium', 'hallow');
      // A step back, no more.
      if (enemy.alive) this.enemies.react(enemy, this.aside(enemy, at.x, at.z, b.yaw), s.push, 0, 0.2);
      this.hallow.shoved.set(enemy.id, 0);
    }
    this.world.damageDestruction(at, 2.4, (this.pilgrim?.stats.spellPower ?? 0) * s.damage, { heavy: true, color: 0xffdf8a, craterRadius: 0, spare: this.footing() });
    this.audio.cue('hallow', { at, part: 'impact' });
    this.shake(0.5, 0.45);
    this.combatKick(4);
    this.showPlayerStatus(`HALLOWED GROUND · ${s.seconds} s`);
    this.fireHint('hallow', 'Hallowed Ground. It goes with you: it heals you, blows do less, nothing knocks you down, and they can hardly move.', 5200);
    this.endBlade();
  }

  private hallowed(): boolean {
    return this.hallow !== null;
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    const h = this.hallow;
    if (h) out.push({ id: 'hallow', ring: 1 - h.t / FAMILIES.hallow.seconds, text: `${Math.ceil(FAMILIES.hallow.seconds - h.t)}` });
  }

  private stepHallow(dt: number): void {
    const h = this.hallow;
    if (!h || !this.pilgrim) return;
    const s = FAMILIES.hallow;
    h.t += dt;
    h.at.set(this.playerPos.x, this.soilAt(this.playerPos.x, this.playerPos.z), this.playerPos.z);
    if (h.t >= s.seconds) {
      this.hallow = null;
      return;
    }
    let shoved = false;
    for (const enemy of this.enemies.enemiesInRadius(h.at, s.radius)) {
      if (enemy.airHeight > 1.5 || h.t - (h.shoved.get(enemy.id) ?? -Infinity) < s.again) continue;
      h.shoved.set(enemy.id, h.t);
      const out = this.aside(enemy, h.at.x, h.at.z, this.playerFacing);
      this.enemies.react(enemy, out, s.shove, 0, 0.12);
      hallowShove(this.vfx.matter, this.vfx.kit, enemy.pos.x, enemy.pos.y, enemy.pos.z, out.x, out.z);
      shoved = true;
    }
    if (shoved) this.audio.cue('ward_hit', { at: h.at });
    if (h.t < h.tick) return;
    h.tick += s.every;
    hallowBreath(this.vfx.matter, this.vfx.kit, h.at.x, this.soilAt, h.at.z, s.radius, h.beat++);
    for (const enemy of this.enemies.enemiesInRadius(h.at, s.radius + s.past)) {
      enemy.slowFactor = Math.min(enemy.slowFactor, s.slow);
      enemy.slowTimer = Math.max(enemy.slowTimer, s.every + 0.2);
      if (distanceXZ(enemy.pos, h.at) <= s.radius + enemy.radius) this.fling(enemy, s.tick, 'light', 'hallow');
    }
    const healed = this.pilgrim.heal(this.pilgrim.stats.maxHp * s.heal);
    if (healed > 0) this.showPlayerHeal(healed);
  }

  protected override steadyFooting(): boolean {
    return this.hallowed() || super.steadyFooting();
  }

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    const held = this.hallowed() && !this.unguarded;
    super.onPlayerHit(held ? amount * FAMILIES.hallow.through : amount, held ? false : heavy, source, attacker);
  }

  // ---- Verdict ----------------------------------------------------------------------------------------------

  private markVerdict(aim: THREE.Vector3): void {
    const s = FAMILIES.verdict;
    let on: Enemy | null = null;
    let best: number = s.pick;
    if (!on) for (const enemy of this.enemies.all) {
      const d = distanceXZ(enemy.pos, aim) - enemy.radius;
      if (!enemy.alive || d >= best) continue;
      best = d;
      on = enemy;
    }
    const at = (on ? on.pos : aim).clone();
    at.y = this.soilAt(at.x, at.z);
    const yaw = distanceXZ(at, this.playerPos) > 0.2 ? Math.atan2(at.x - this.playerPos.x, at.z - this.playerPos.z) : this.playerFacing;
    // The flat of it toward the caster.
    this.verdict = { t: -s.tell, at, on, sword: this.vfx.goldSword.call(yaw) };
    if (this.blade) this.blade.yaw = yaw;
    verdictMark(this.vfx.kit, at.x, at.y, at.z, s.radius, s.tell + s.fall);
  }

  private updateVerdictPose(b: Running): void {
    // Raised, and called down: the sword of light falls by itself.
    if (b.t >= FAMILIES.verdict.tell) this.endBlade();
  }

  private stepVerdict(dt: number): void {
    const v = this.verdict;
    if (!v || !this.pilgrim) return;
    const s = FAMILIES.verdict;
    v.t += dt;
    if (v.on?.alive && v.t < s.fall * 0.7) {
      // It follows them until it is nearly down.
      v.at.x = THREE.MathUtils.damp(v.at.x, v.on.pos.x, 9, dt);
      v.at.z = THREE.MathUtils.damp(v.at.z, v.on.pos.z, 9, dt);
      v.at.y = this.soilAt(v.at.x, v.at.z);
    }
    if (v.t < s.fall) {
      const u = Math.max(0, v.t / s.fall);
      this.vfx.goldSword.place(v.sword, v.at.x, v.at.y, v.at.z, Math.min(1, (v.t + s.tell) / s.tell), u);
      if (u > 0) verdictFall(this.vfx.motes, v.at.x, v.at.y, v.at.z, u);
      return;
    }
    this.verdict = null;
    this.vfx.goldSword.land(v.sword);
    verdictLand(this.vfx.matter, this.vfx.kit, v.at.x, v.at.y, v.at.z, s.radius);
    let hits = 0;
    for (const enemy of this.enemies.enemiesInRadius(v.at, s.radius)) {
      if (enemy.airHeight > 5) continue;
      hits++;
      this.fling(enemy, s.damage, 'heavy', 'verdict');
      if (enemy.alive) this.enemies.react(enemy, this.aside(enemy, v.at.x, v.at.z, 0), 0.05, 0, s.hold);
    }
    this.elements.blast('verdict', v.at, s.radius);
    this.world.damageDestruction(v.at, s.radius, this.pilgrim.stats.spellPower * s.damage, { heavy: true, color: 0xffdf8a, craterRadius: 2.1, craterDepth: 0.7, spare: this.footing() });
    this.world.breakRock(_a.copy(v.at).setY(v.at.y + 1.6), 2.6, this.footing());
    this.audio.cue('verdict', { at: v.at, part: 'impact' });
    this.shake(0.6, 0.5);
    this.combatKick(5);
    if (hits === 0) return;
    const healed = this.pilgrim.heal(this.pilgrim.stats.maxHp * s.heal);
    if (healed > 0) this.showPlayerHeal(healed);
    this.pilgrim.addShield(this.pilgrim.stats.maxHp * s.shield, this.pilgrim.stats.maxHp * 0.2, 6);
    this.fireHint('verdict', 'Verdict. It holds whoever it strikes, heals you and leaves a shield.', 4400);
  }

  // ---- time ----------------------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.pilgrim.dead) {
      this.clearPaths();
      return;
    }
    for (let i = this.bullets.length - 1; i >= 0; i--) if (this.flyBullet(this.bullets[i], dt)) this.bullets.splice(i, 1);
    for (let i = this.wakes.length - 1; i >= 0; i--) if (this.runWake(this.wakes[i], dt)) this.wakes.splice(i, 1);
    this.stepHallow(dt);
    this.stepVerdict(dt);
  }

  private clearPaths(): void {
    this.vfx.goldSword.clear();
    this.bullets.length = 0;
    this.wakes.length = 0;
    this.hallow = null;
    this.verdict = null;
    this.way = [];
    this.cut = [];
    this.chain = 0;
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.clearPaths();
  }

  /** #122: cast again on the key itself, without aiming: the chain keeps its speed. */
  protected quickRepeat(spell: SpellId): boolean {
    return (spell === 'swallow' || spell === 'elsewhere' || spell === 'frostbreak') && (this.pilgrim?.repeatsLeft(spell) ?? 0) > 0;
  }
}
