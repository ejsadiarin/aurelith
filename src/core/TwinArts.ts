import type { EffectChip } from '../ui/EffectRow';
import * as THREE from 'three';
import { thunderClap, thunderGo } from '../visuals/vfx/arts/stormBladeArts';
import type { BladeSkillId } from '../combat/blades';
import { gustOff, gustTrail } from '../visuals/vfx/arts/windArts';
import { FAMILIES, Tempo, crescendoCuts, crescendoLast } from '../combat/families';
import type { Shot } from '../combat/elements/clash';
import type { EdgeElement } from '../combat/elements/table';
import { enemiesInCone } from '../combat/HitResolver';
import type { Enemy, HitWeight } from '../game/Enemies';
import { LAYER } from '../physics/Physics';
import {
  crescendoCut, crescendoEnd, emberBurn, emberGlow, emberLight, emberOut, tempoRise, thunderCoil, thunderGrounded, thunderThrough, thunderWay, windshearCut, windshearEnd, windshearFly, windshearGather,
} from '../visuals/vfx/arts/familyArts';
import type { Running } from './BladeArts';
import { distanceXZ } from './GameSupport';
import { SpearArts } from './SpearArts';

/**
 * The twin longswords (#83, #101): tempo and Crescendo, which spends it;
 * Windshear; Emberbrand (also the longsword's) and Thunderstep (also the
 * katana's). Numbers and rules: `combat/families`.
 */

/** The crossed edges in flight; they go on whatever the hero does next. */
interface Shear {
  x: number;
  z: number;
  yaw: number;
  head: number;
  length: number;
  shot: Shot | null;
  edge: EdgeElement | null;
  cut: number;
  beat: number;
  struck: Set<number>;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _tail = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _grip = new THREE.Vector3();

export class TwinArts extends SpearArts {
  private readonly tempo = new Tempo();
  /** A plain swing is out and has touched nobody yet: when it went (s). */
  private swungAt = -1;
  private readonly shears: Shear[] = [];
  private brandLeft = 0;
  private brandBeat = 0;
  private brandGlow = 0;
  private readonly lastTip = [new THREE.Vector3(), new THREE.Vector3()];
  private spent = 0;
  private cuts = 0;

  // ---- tempo -------------------------------------------------------------------

  private get twin(): boolean {
    return this.pilgrim?.family === 'twinblades';
  }

  /** The basic went: it comes sooner with tempo, and has to find someone. */
  private swung(went: boolean): boolean {
    if (went && this.twin && this.pilgrim) {
      this.pilgrim.cooldowns.bolt *= this.tempo.pace;
      this.swungAt = this.elapsed;
    }
    return went;
  }

  protected override tryBasicAttack(): boolean {
    return this.swung(super.tryBasicAttack());
  }

  protected override freeAttack(): boolean {
    return this.swung(super.freeAttack());
  }

  private loseTempo(): void {
    if (this.tempo.drop() >= 3) this.showPlayerStatus('TEMPO LOST');
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    if (this.twin) {
      const { count } = this.tempo;
      out.push({ id: 'crescendo', ring: this.tempo.left(this.elapsed), text: `${count}`, pips: FAMILIES.tempo.most, filled: count, every: FAMILIES.tempo.most / FAMILIES.crescendo.more, label: count > 0 ? `Tempo · ${crescendoCuts(count)} cuts` : 'Tempo', hot: count >= FAMILIES.tempo.most });
    }
    if (this.brandLeft > 0) out.push({ id: 'emberbrand', ring: this.brandLeft / FAMILIES.emberbrand.seconds, text: `${Math.ceil(this.brandLeft)}` });
  }

  protected tempoCount(): number {
    return this.twin ? this.tempo.count : 0;
  }

  private riseTempo(): void {
    if (!this.tempo.hit(this.elapsed)) return;
    const n = this.tempo.count;
    this.mage.root.updateMatrixWorld(true);
    const rig = this.mage.rig;
    for (const tip of [rig?.tip, rig?.offTip]) if (tip) tempoRise(this.vfx.matter, tip.getWorldPosition(_tip), this.playerFacing, n / FAMILIES.tempo.most);
    if (n === 5 || n === FAMILIES.tempo.most) this.showPlayerStatus(n === 5 ? 'TEMPO 5' : 'FULL TEMPO');
    if (n === 5) this.fireHint('tempo', 'Tempo. Every blow you land builds it and quickens the next; a swing at nothing drops it. Crescendo spends it.', 5200);
  }

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const own = !source.startsWith('reaction:');
    if (source === 'basic') this.swungAt = -1;
    if (own && this.twin && this.blade?.id !== 'crescendo') this.riseTempo();
    // Emberbrand: whatever the steel does, it does burning.
    if (own && this.brandLeft > 0) amount *= FAMILIES.emberbrand.damage;
    const lit = own && this.burning() && this.elements.edge === null;
    if (lit) this.elements.edge = 'solar';
    const killed = super.applyHit(enemy, amount, crit, source, weight);
    if (lit) this.elements.edge = null;
    return killed;
  }

  // ---- the skills -----------------------------------------------------------------

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'crescendo') {
      this.spent = this.tempo.drop();
      this.cuts = 0;
      this.turnToNearest();
    }
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'windshear': this.updateWindshear(b); break;
      case 'emberbrand': this.updateBrand(b); break;
      case 'thunderstep': this.updateThunderstep(b); break;
      case 'crescendo': this.updateCrescendo(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  // ---- Windshear ---------------------------------------------------------------------

  private updateWindshear(b: Running): void {
    const w = FAMILIES.windshear;
    const p = this.playerPos;
    if (this.beat === 0 && b.t > 0.04) {
      this.beat = 1;
      windshearGather(this.vfx.matter, p.x, p.y, p.z);
    }
    if (b.t < w.tell) return;
    this.blow(w.damage * 2);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    // Timber gives; the hills do not.
    _a.set(p.x, p.y + 1.1, p.z);
    _b.set(p.x + ux * w.length, this.world.heightAt(p.x + ux * w.length, p.z + uz * w.length) + 1.1, p.z + uz * w.length);
    const length = Math.max(2, w.length * Math.min(1, this.world.physics.sphereCast(_a, _b, 0.3, LAYER.STATIC)));
    this.elements.edge = this.edge === 'solar' ? 'solar' : null;
    const shot = this.elements.launch('windshear', _a, _b, w.length / w.speed, w.halfWidth, 0, 'wave');
    this.shears.push({ x: p.x, z: p.z, yaw: b.yaw, head: 0.8, length, shot, edge: this.elements.edge, cut: 0, beat: 0, struck: new Set() });
    this.elements.edge = null;
    gustOff(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw, 1.8);
    this.audio.cue('windshear_fly', { at: p });
    this.shake(0.2, 0.26);
    this.combatKick(3);
    this.endBlade();
  }

  /** One step of a flight; true when it is over. */
  private flyShear(s: Shear, dt: number): boolean {
    const w = FAMILIES.windshear;
    const ux = Math.sin(s.yaw);
    const uz = Math.cos(s.yaw);
    const from = s.head;
    s.head = Math.min(s.length, s.head + w.speed * dt);
    const share = this.elements.at(s.shot, s.head);
    _a.set(s.x + ux * from, this.world.heightAt(s.x + ux * from, s.z + uz * from), s.z + uz * from);
    _b.set(s.x + ux * s.head, this.world.heightAt(s.x + ux * s.head, s.z + uz * s.head), s.z + uz * s.head);
    const m = this.vfx.matter;
    if (share <= 0) {
      windshearEnd(m, _a.x, _a.y, _a.z, s.yaw);
      return true;
    }
    // Fire on its way is fanned, and goes along with it from there; water puts that out.
    const met = this.elements.takeUp(_a.x, _a.z, _b.x, _b.z);
    // Once every two metres: wind fans a fire on, it does not breed it.
    if (Math.floor(from / 2) !== Math.floor(s.head / 2)) this.elements.mark('windshear', _b, 1.2);
    if (met === 'solar') s.edge = 'solar';
    else if (met === 'tide' && s.edge) s.edge = null;
    this.elements.edge = s.edge;
    if (s.edge && s.beat % 3 === 0) this.elements.mark('windshear', _b, 0.8);
    this.elements.edge = null;
    // The wind that comes after it.
    if (s.beat % 6 === 5) {
      const back = Math.max(0.6, s.head - 6.5);
      _tail.set(s.x + ux * back, this.world.heightAt(s.x + ux * back, s.z + uz * back), s.z + uz * back);
      gustTrail(m, this.vfx.kit, _tail, _b, 1.9, 6);
    }
    windshearFly(m, _b.x, _b.y, _b.z, s.yaw, w.roll, w.top, s.edge !== null, s.beat++);
    for (const enemy of this.enemies.enemiesAlongLine(_a, _b, w.halfWidth)) {
      if (s.struck.has(enemy.id) || enemy.airHeight > w.top) continue;
      s.struck.add(enemy.id);
      this.shearThrough(enemy, s, share);
    }
    // The cut in the world is the cross itself: both tilts, as tall as it is.
    while (s.cut < s.head - 0.01) {
      const to = Math.min(s.length, s.cut + 4);
      if (s.head < to) break;
      const path = [{ x: s.x + ux * Math.max(1, s.cut), z: s.z + uz * Math.max(1, s.cut) }, { x: s.x + ux * to, z: s.z + uz * to }];
      for (const side of [-1, 1]) this.world.slicePath(path, 0.35, { x: s.x, z: s.z }, null, { roll: w.roll * side, top: w.top, rock: false });
      s.cut = to;
    }
    if (s.head < s.length) return false;
    windshearEnd(m, _b.x, _b.y, _b.z, s.yaw);
    return true;
  }

  private shearThrough(enemy: Enemy, s: Shear, share: number): void {
    const w = FAMILIES.windshear;
    for (const side of [1, -1]) {
      this.scheduler.schedule(side > 0 ? 0 : w.between, () => {
        if (!this.pilgrim || this.mode !== 'playing' || !enemy.alive) return;
        windshearCut(this.vfx.matter, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, s.yaw, w.roll * side);
        const rolled = this.rollDamage(this.pilgrim.stats.spellPower * w.damage * share);
        this.elements.edge = s.edge;
        this.applyHit(enemy, rolled.damage, rolled.crit, 'windshear', side > 0 ? 'medium' : 'heavy');
        this.elements.edge = null;
        if (this.lastBlade?.id === 'windshear') this.lastBlade.hits++;
      });
    }
  }

  // ---- Emberbrand ----------------------------------------------------------------------

  private updateBrand(b: Running): void {
    if (b.t < FAMILIES.emberbrand.light) return;
    this.brandLeft = FAMILIES.emberbrand.seconds;
    this.brandBeat = 0;
    const p = this.playerPos;
    this.eachBlade((grip, tip, i) => {
      emberLight(this.vfx.matter, grip, tip, p.x, p.y, p.z);
      this.lastTip[i].copy(tip);
    });
    this.audio.cue('emberbrand_light', { at: p });
    this.showPlayerStatus('EMBERBRAND · 8 s');
    this.shake(0.1, 0.2);
    this.fireHint('emberbrand', 'Emberbrand. For 8 s your steel burns what it touches, skills too. Keep out of the water.', 4800);
    this.endBlade();
  }

  protected eachBlade(visit: (grip: THREE.Vector3, tip: THREE.Vector3, i: number) => void): void {
    const rig = this.mage.rig;
    this.mage.root.updateMatrixWorld(true);
    [rig?.tip, rig?.offTip].forEach((tip, i) => {
      if (tip?.parent) visit(tip.parent.getWorldPosition(_grip), tip.getWorldPosition(_tip), i);
    });
  }

  private burnBrand(dt: number): void {
    if (this.brandLeft <= 0) return;
    this.brandLeft -= dt;
    const p = this.playerPos;
    const pilgrim = this.pilgrim!;
    // The burning weapon was put down for good: the fire stayed on it.
    if (this.brandLeft <= 0 || !(pilgrim.carries('twinblades') || pilgrim.carries('longsword'))) {
      this.brandLeft = 0;
      return;
    }
    const wet = this.elements.hero.soaked.t > 0 || (p.y - this.world.heightAt(p.x, p.z) < 0.5 && this.elements.takeUp(p.x, p.z, p.x, p.z) === 'tide');
    if (wet) {
      this.brandLeft = 0;
      emberOut(this.vfx.matter, p.x, p.y, p.z);
      this.elements.bring('steam', p, 1.1);
      this.audio.cue('emberbrand_out', { at: p });
      this.showPlayerStatus('PUT OUT');
      return;
    }
    this.brandBeat -= dt;
    this.brandGlow -= dt;
    if (this.brandBeat > 0 || !this.burning()) return;
    this.brandBeat = 0.022;
    this.eachBlade((grip, tip, i) => {
      const last = this.lastTip[i];
      const k = 1 / 0.022;
      for (let n = 0; n < 2; n++) emberBurn(this.vfx.matter, grip, tip, THREE.MathUtils.clamp((tip.x - last.x) * k, -9, 9), THREE.MathUtils.clamp((tip.y - last.y) * k, -9, 9), THREE.MathUtils.clamp((tip.z - last.z) * k, -9, 9));
      last.copy(tip);
      if (i === 0 && this.brandGlow <= 0) {
        this.brandGlow = 0.3;
        emberGlow(this.vfx.matter, tip);
      }
    });
  }

  /** The steel is alight: whatever it does, it does burning. */
  protected burning(): boolean {
    const { hand } = this.mage;
    return this.brandLeft > 0 && (hand === 'twinblades' || hand === 'longsword');
  }

  /** #100: burning steel stays burning steel, whatever it is drawn through. */
  protected override takeUp(from: THREE.Vector3): void {
    super.takeUp(from);
    if (this.burning()) this.edge = 'solar';
  }

  /** A plain swing with burning steel marks the ground it falls on. */
  protected override updateStrikes(dt: number): void {
    if (this.burning()) this.elements.edge = 'solar';
    super.updateStrikes(dt);
    this.elements.edge = null;
  }

  // ---- Thunderstep -----------------------------------------------------------------------

  /** Wet where the step begins, or the hero is: water carries it. */
  private wetStart(yaw: number): boolean {
    if (this.elements.hero.soaked.t > 0) return true;
    const p = this.playerPos;
    for (let d = 0; d <= FAMILIES.thunderstep.from; d += 1) {
      const x = p.x + Math.sin(yaw) * d;
      const z = p.z + Math.cos(yaw) * d;
      if (this.elements.takeUp(x, z, x, z) === 'tide') return true;
    }
    return false;
  }

  private stepWet = false;

  /** #214: how far to the place just behind the last one on its way; nobody there: all of it. */
  private behind(yaw: number, length: number): number {
    const t = FAMILIES.thunderstep;
    const p = this.playerPos;
    let far = 0;
    _b.set(p.x + Math.sin(yaw) * length, p.y, p.z + Math.cos(yaw) * length);
    for (const enemy of this.enemies.enemiesAlongLine(p, _b, t.halfWidth)) if (enemy.airHeight <= 2.5) far = Math.max(far, distanceXZ(enemy.pos, p) + enemy.radius + t.past);
    return far > 0 ? Math.min(length, far) : length;
  }

  private updateThunderstep(b: Running): void {
    const t = FAMILIES.thunderstep;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (b.t > this.beat * 0.03) thunderCoil(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, Math.min(1, this.beat++ / 5));
      if (b.t < t.tell) return;
      this.stepWet = this.wetStart(b.yaw);
      this.airReach = Math.min(this.airReach, this.behind(b.yaw, this.stepWet ? t.wet : t.length));
      this.rush(this.stepWet ? t.wet : t.length, t.dash, b.yaw);
      thunderGo(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
      this.audio.cue('thunderstep_go', { at: p });
      this.fovKick = Math.min(9, this.fovKick + 4);
      this.phase('move');
      return;
    }
    if (b.phase !== 'move' || this.dash) return;
    const length = Math.min(this.airReach, this.stepWet ? t.wet : t.length);
    const went = distanceXZ(this.from, p);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    if (this.lastBlade) this.lastBlade.travelled = went;
    this.blow(t.damage);
    _a.copy(this.from);
    _b.copy(p);
    thunderWay(this.vfx.matter, this.vfx.kit, _a, _b, this.stepWet);
    thunderClap(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw);
    _b.set(p.x + ux * 0.8, p.y, p.z + uz * 0.8);
    let hits = 0;
    for (const enemy of this.enemies.enemiesAlongLine(this.from, _b, t.halfWidth)) {
      if (enemy.airHeight > 2.5) continue;
      hits++;
      thunderThrough(this.vfx.matter, this.vfx.kit, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, b.yaw);
      const landed = this.debugHitCount;
      this.cutDown(enemy, t.damage, 'heavy', 'thunderstep');
      if (this.debugHitCount > landed && enemy.alive) this.enemies.stun(enemy, t.stun);
    }
    for (let u = 0.25; u <= 1; u += 0.25) this.clip(_a.lerpVectors(this.from, p, u).setY(p.y + 0.9), 0.9, 0.5);
    if (this.stepWet) this.showPlayerStatus('THE WATER CARRIES YOU');
    // Stone takes lightning into the ground.
    const wall = went < length - 0.6 ? this.elements.cover.sweep(p.x, p.y + 1, p.z, p.x + ux * 1.6, p.y + 1, p.z + uz * 1.6, 0.3) : null;
    this.strikeCover('thunderstep', b.yaw, 1, 1.5);
    this.shake(0.4, 0.38);
    this.combatKick(4.6);
    if (wall?.cover.kind === 'stone') {
      thunderGrounded(this.vfx.matter, this.vfx.kit, p.x + ux * 0.9, p.y, p.z + uz * 0.9);
      this.showPlayerStatus('GROUNDED');
      if (this.lastBlade) this.lastBlade.missed = true;
      this.mage.perform('overbalanced');
    }
    if (hits === 0 && this.twin) this.loseTempo();
    this.endBlade();
  }

  // ---- Crescendo --------------------------------------------------------------------------

  /** #178: whoever the cursor is nearest to, within reach; without a cursor, whoever is nearest. */
  private partner(reach: number): Enemy | null {
    const p = this.playerPos;
    if (!this.aimPoint) return this.enemies.nearest(p, reach);
    let best: Enemy | null = null;
    let near = Number.POSITIVE_INFINITY;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || distanceXZ(enemy.pos, p) >= reach + enemy.radius) continue;
      const d = distanceXZ(enemy.pos, this.aimPoint);
      if (d >= near) continue;
      near = d;
      best = enemy;
    }
    return best;
  }

  private turnToNearest(): void {
    const at = this.partner(FAMILIES.crescendo.range + 1.5);
    if (at && this.blade) this.blade.yaw = Math.atan2(at.pos.x - this.playerPos.x, at.pos.z - this.playerPos.z);
  }

  private updateCrescendo(b: Running): void {
    const c = FAMILIES.crescendo;
    const p = this.playerPos;
    const most = crescendoCuts(this.spent);
    if (b.phase === 'end') {
      if (b.t < c.gather) return;
      const power = crescendoLast(this.spent);
      const u = this.spent / FAMILIES.tempo.most;
      this.blow(power);
      this.takeUp(p);
      crescendoEnd(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw, c.range, u);
      this.audio.cue('crescendo_last', { at: p });
      _dir.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      for (const enemy of enemiesInCone(this.enemies.all, p, b.yaw, c.range + 0.4, c.halfAngle)) {
        this.cutDown(enemy, power, 'heavy', 'crescendo');
        if (enemy.alive) this.enemies.react(enemy, _dir, 0.3, 0, 0.12);
      }
      const from = { x: p.x, z: p.z };
      const path = [{ x: p.x + _dir.x, z: p.z + _dir.z }, { x: p.x + _dir.x * c.range, z: p.z + _dir.z * c.range }];
      for (const side of [-1, 1]) this.world.slicePath(path, 0.35, from, null, { roll: side * 0.78, top: 2.6, rock: false });
      this.clip(_a.copy(p).addScaledVector(_dir, 2.2).setY(p.y + 0.8), 1.7, power * 0.6);
      this.strikeCover('crescendo', b.yaw, 2.2, 2);
      this.shake(0.2 + u * 0.22, 0.34);
      this.combatKick(2.6 + u * 2.4);
      if (this.spent > 0) this.showPlayerStatus(`CRESCENDO · ${this.spent}`);
      this.endBlade();
      return;
    }
    if (b.t < c.first + this.cuts * c.every) return;
    const at = this.partner(c.range + 1.2);
    if (at) b.yaw = Math.atan2(at.pos.x - p.x, at.pos.z - p.z);
    const right = this.cuts % 2 === 0;
    // The pose of the press is the first cut; each step brings the next.
    if (this.cuts > 0) this.mage.perform(right ? 'crescendo_r' : 'crescendo_l');
    crescendoCut(this.vfx.matter, p.x, p.y, p.z, b.yaw, right, c.range, this.cuts / Math.max(1, most));
    this.audio.cue('crescendo_cut', { at: p });
    this.takeUp(p);
    if (this.lastBlade && this.lastBlade.blowAt < 0) this.blow(c.damage);
    const met = enemiesInCone(this.enemies.all, p, b.yaw, c.range, c.halfAngle);
    for (const enemy of met) this.cutDown(enemy, c.damage, 'light', 'crescendo');
    this.strikeCover('crescendo', b.yaw, 1.7, 1.3);
    this.cuts++;
    if (met.length === 0) {
      // The rhythm broke.
      if (this.lastBlade) this.lastBlade.missed = true;
      this.mage.perform('overbalanced');
      this.showPlayerStatus('TEMPO LOST');
      this.vfx.matter.smokeTrail(p.x, p.y, p.z, Math.sin(b.yaw), Math.cos(b.yaw), 0.8);
      this.endBlade();
      return;
    }
    const gap = at ? distanceXZ(at.pos, p) - at.radius - 1.4 : 0;
    if (gap > 0.1) this.rush(Math.min(c.step, gap), c.every * 0.8, b.yaw);
    if (this.cuts >= most) {
      this.mage.perform('crescendo_last');
      this.phase('end');
    }
  }

  // ---- time ----------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    for (let i = this.shears.length - 1; i >= 0; i--) {
      const s = this.shears[i];
      if (!this.flyShear(s, dt)) continue;
      this.elements.end(s.shot);
      if (s.struck.size === 0 && this.twin) this.loseTempo();
      this.shears.splice(i, 1);
    }
    this.burnBrand(dt);
    this.tempo.settle(this.elapsed);
    if (this.swungAt >= 0 && this.elapsed - this.swungAt > FAMILIES.tempo.miss) {
      this.swungAt = -1;
      this.loseTempo();
    }
    if (!this.twin) this.tempo.drop();
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.tempo.drop();
    this.swungAt = -1;
    this.shears.length = 0;
    this.brandLeft = 0;
    this.spent = 0;
  }

  override debugFamilies(): ReturnType<SpearArts['debugFamilies']> & { twin: () => { tempo: number; brand: number; shears: Array<{ head: number; edge: string | null }>; cuts: number; spent: number } } {
    return {
      ...super.debugFamilies(),
      twin: () => ({ tempo: this.tempo.count, brand: this.brandLeft, shears: this.shears.map((s) => ({ head: s.head, edge: s.edge })), cuts: this.cuts, spent: this.spent }),
    };
  }
}
