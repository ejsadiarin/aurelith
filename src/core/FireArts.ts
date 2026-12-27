import * as THREE from 'three';
import type { BladeSkillId } from '../combat/blades';
import type { Shot } from '../combat/elements/clash';
import { FAMILIES, unbowedDamage } from '../combat/families';
import type { Enemy, HitWeight } from '../game/Enemies';
import type { ShotPath } from '../game/aimPath';
import type { UltimateId } from '../game/loadout';
import type { SpellId } from '../game/types';
import {
  arcBite, arcFly, axeKindle, cinderErupt, cinderSlam, sunGather, sunSend, sunrendSweep, sunrendWall, unbowedBurst, unbowedStand, unbowedTake,
} from '../visuals/vfx/arts/fireAxeArts';
import type { Running } from './BladeArts';
import { EdgeArts } from './EdgeArts';
import { distanceXZ } from './GameSupport';

/**
 * The greataxe's fire (#110): Sunrend, Cinderquake, Day's Arc, Unbowed and the
 * Ultimate Rising Sun. Sunfall and High Noon are `EdgeArts`', Faultline
 * `StoneArts`'. They light things, and Cinderquake sets off whatever burns.
 * Numbers: `combat/families`.
 */

interface FireWall {
  x: number;
  z: number;
  yaw: number;
  head: number;
  /** The ground is alight this far (m): lit in strides, not every step. */
  lit: number;
  shot: Shot | null;
  beat: number;
  struck: Set<number>;
}

interface Thrown {
  t: number;
  back: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  pos: THREE.Vector3;
  yaw: number;
  spin: number;
  /** Where the ground was last lit. */
  lit: THREE.Vector3;
  struck: Set<number>;
  clip: number;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class FireArts extends EdgeArts {
  private readonly walls: FireWall[] = [];
  private axe: Thrown | null = null;
  private axeHand: THREE.Object3D | null = null;
  private axeCopy: { source: THREE.Object3D; root: THREE.Object3D; pivot: THREE.Vector3 } | null = null;
  private borne = 0;
  private sunrise: { t: number; at: THREE.Vector3; sent: boolean } | null = null;
  private readonly soil = (x: number, z: number): number => this.world.heightAt(x, z);

  // ---- the hand is empty while the axe flies -------------------------------------------

  protected override emptyHanded(): boolean {
    if (!this.axe) return super.emptyHanded();
    this.audio.ui();
    this.showPlayerStatus('THE AXE IS AWAY');
    return true;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.sunrise || (this.axe && this.emptyHanded())) return;
    super.castSpell(spell);
  }

  protected override tryBasicAttack(): boolean {
    return this.axe || this.sunrise ? false : super.tryBasicAttack();
  }

  protected override freeAttack(): boolean {
    return this.axe || this.sunrise ? false : super.freeAttack();
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'dayarc') this.spot.copy(aim);
    else if (id === 'unbowed' && this.blade) {
      this.blade.phase = 'hold';
      this.borne = 0;
      this.fireHint('unbowed', 'Unbowed. Let them hit you. All of it goes back.', 4600);
    }
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'sunrend': this.updateSunrend(b, dt); break;
      case 'cinderquake': this.updateCinderquake(b, dt); break;
      case 'dayarc': this.updateThrowAxe(b, dt); break;
      case 'unbowed': this.updateUnbowed(b, dt); break;
      default: super.updateSkill(b, dt);
    }
  }

  private kindle(dt: number, u: number): void {
    this.emit -= dt;
    if (this.emit > 0) return;
    this.emit = 0.03;
    axeKindle(this.vfx.matter, this.hilt(_grip), this.point(_tip), u);
  }

  /** A blow of something that is no longer in the hero's hands. */
  protected burn(enemy: Enemy, power: number, weight: HitWeight, source: BladeSkillId): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, source, weight);
    if (this.lastBlade?.id === source) this.lastBlade.hits++;
  }

  protected awayFrom(enemy: Enemy, at: { x: number; z: number }, yaw: number): THREE.Vector3 {
    _dir.set(enemy.pos.x - at.x, 0, enemy.pos.z - at.z);
    if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    return _dir.normalize();
  }

  // ---- Sunrend --------------------------------------------------------------------------------

  private updateSunrend(b: Running, dt: number): void {
    const s = FAMILIES.sunrend;
    this.kindle(dt, b.t / s.tell);
    if (b.t < s.tell) return;
    const p = this.playerPos;
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    this.blow(s.damage);
    sunrendSweep(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, b.yaw, 4.4);
    _a.set(p.x + ux, p.y + 0.9, p.z + uz);
    _b.set(p.x + ux * s.length, this.soil(p.x + ux * s.length, p.z + uz * s.length) + 0.9, p.z + uz * s.length);
    this.walls.push({ x: p.x, z: p.z, yaw: b.yaw, head: 0.6, lit: 1.2, shot: this.elements.launch('sunrend', _a, _b, (s.length - 1) / s.speed, 3.4, 0, 'wave'), beat: 0, struck: new Set() });
    this.audio.cue('sunrend', { at: p, part: 'impact' });
    this.shake(0.4, 0.45);
    this.combatKick(4.6);
    this.fireHint('sunrend', 'Sunrend. What it passes keeps burning, and Cinderquake sets off everything that burns.', 4800);
    this.endBlade();
  }

  private stepWall(w: FireWall, dt: number): boolean {
    const s = FAMILIES.sunrend;
    const ux = Math.sin(w.yaw);
    const uz = Math.cos(w.yaw);
    const from = w.head;
    w.head = Math.min(s.length, w.head + s.speed * dt);
    const share = this.elements.at(w.shot, Math.max(0, w.head - 1));
    if (share <= 0) return true;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || w.struck.has(enemy.id) || enemy.airHeight > 3) continue;
      const dx = enemy.pos.x - w.x;
      const dz = enemy.pos.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d - enemy.radius > w.head || d + enemy.radius < from - 1) continue;
      // Someone wide, or close, is caught by the edge of it.
      const off = Math.abs(Math.atan2(dx * uz - dz * ux, dx * ux + dz * uz));
      if (off > s.half + Math.atan2(enemy.radius, Math.max(0.6, d))) continue;
      w.struck.add(enemy.id);
      this.burn(enemy, s.damage * share, 'heavy', 'sunrend');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(dx, 0, dz).normalize(), 0.9, 0, 0.5);
    }
    if (w.head > 1.4) {
      const light = w.head - w.lit > 2.4 || w.head >= s.length;
      const gap = (s.half * 2) / s.spokes;
      for (let i = 0; i < s.spokes; i++) {
        const yaw = w.yaw + (i - (s.spokes - 1) / 2) * gap;
        const sx = Math.sin(yaw);
        const sz = Math.cos(yaw);
        const half = Math.max(0.5, Math.tan(gap / 2) * w.head);
        _b.set(w.x + sx * w.head, 0, w.z + sz * w.head);
        // Every other spoke each step: the front is wide, the fire stays as thick.
        if ((w.beat + i) % 2 === 0) sunrendWall(this.vfx.matter, _b.x, this.soil, _b.z, yaw, half, s.speed, w.head / s.length, w.beat >> 1);
        if (light) {
          _a.set(w.x + sx * w.lit, 0, w.z + sz * w.lit);
          this.elements.markLine('sunrend', _a, _b, Math.max(0.9, half * 0.85));
        }
        if (w.beat % 5 === i) this.clip(_b.setY(this.soil(_b.x, _b.z) + 0.9), 1.7, 0.7);
      }
      if (light) w.lit = w.head;
    }
    w.beat++;
    return w.head >= s.length;
  }

  // ---- Cinderquake --------------------------------------------------------------------------------

  private updateCinderquake(b: Running, dt: number): void {
    const c = FAMILIES.cinderquake;
    this.kindle(dt, b.t / c.tell);
    if (b.t < c.tell) return;
    const p = this.playerPos;
    this.blow(c.damage);
    const at = new THREE.Vector3(p.x, this.soil(p.x, p.z), p.z);
    // What burns before the blow goes up with it; what the blow lights does not.
    const bodies = this.enemies.all.filter((e) => e.alive && e.elements.burning.t > 0 && distanceXZ(e.pos, at) <= c.reach + e.radius);
    const patches: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 140 && patches.length < c.patches; i++) {
      const r = c.reach * Math.sqrt((i + 0.5) / 140);
      const x = at.x + Math.cos(i * 2.39996) * r;
      const z = at.z + Math.sin(i * 2.39996) * r;
      if (r < 1.3 || !this.elements.isBurning(x, z)) continue;
      if (patches.some((q) => Math.hypot(q.x - x, q.z - z) < c.apart) || bodies.some((e) => Math.hypot(e.pos.x - x, e.pos.z - z) < c.apart * 0.8)) continue;
      patches.push({ x, z });
    }
    for (const enemy of this.enemies.enemiesInRadius(at, c.radius)) {
      if (enemy.airHeight > 2.5) continue;
      const u = Math.min(1, Math.max(0, distanceXZ(enemy.pos, at) - enemy.radius) / c.radius);
      this.cutDown(enemy, c.damage * (1 - (1 - c.rim) * u), 'heavy', 'cinderquake');
      if (enemy.alive) this.enemies.react(enemy, this.awayFrom(enemy, at, b.yaw), 0.5, 5, 0.7);
    }
    // The slabs stand close round the axe; the fire goes on to the edge.
    cinderSlam(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, c.radius * 0.62, this.soil);
    this.elements.blast('cinderquake', at, c.radius);
    this.world.damageDestruction(at, c.radius, (this.pilgrim?.stats.spellPower ?? 0) * c.damage, { heavy: true, color: 0xff8a3a, craterRadius: c.crater, craterDepth: 0.75, spare: this.footing() });
    this.world.debrisStorm(at.x, at.z, c.radius, 14);
    // #115: the ground breaks again further out, a moment later, and takes down what stands there.
    const turn = this.elapsed;
    for (let i = 0; i < 9; i++) {
      const a = turn + (i / 9) * Math.PI * 2;
      const x = at.x + Math.cos(a) * c.reach * 0.8;
      const z = at.z + Math.sin(a) * c.reach * 0.8;
      this.scheduler.schedule(0.16 + (i % 3) * 0.05, () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        const spot = new THREE.Vector3(x, this.soil(x, z), z);
        cinderErupt(this.vfx.matter, this.vfx.kit, x, spot.y, z, true);
        this.world.damageDestruction(spot, 3, this.pilgrim.stats.spellPower * c.damage, { heavy: true, color: 0xff8a3a, craterRadius: 0.9, craterDepth: 0.25, spare: this.footing() });
        this.world.breakRock(spot.setY(spot.y + 1.4), 2.6, this.footing());
      });
    }
    this.audio.cue('cinderquake', { at, part: 'impact' });
    this.shake(0.9, 0.8);
    this.combatKick(7.5);
    const caught = new Map<number, number>();
    const erupt = (where: () => { x: number; z: number }, big: boolean, delay: number): void => {
      this.scheduler.schedule(delay, () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        const { x, z } = where();
        const spot = new THREE.Vector3(x, this.soil(x, z), z);
        cinderErupt(this.vfx.matter, this.vfx.kit, x, spot.y, z, big);
        this.elements.mark('cinderquake', spot, 1.4);
        this.audio.cue('cinderquake', { at: spot, part: 'impact', gain: 0.55, aside: true });
        this.shake(0.2, 0.2);
        for (const enemy of this.enemies.enemiesInRadius(spot, big ? c.bodyRadius : c.groundRadius)) {
          const n = caught.get(enemy.id) ?? 0;
          if (n >= c.most || enemy.airHeight > 3.5) continue;
          caught.set(enemy.id, n + 1);
          this.burn(enemy, big ? c.body : c.ground, 'medium', 'cinderquake');
          if (enemy.alive) this.enemies.react(enemy, this.awayFrom(enemy, spot, 0), 0.2, 4, 0.4);
        }
      });
    };
    // It runs outward from the axe.
    for (const e of bodies) erupt(() => e.pos, true, 0.12 + distanceXZ(e.pos, at) * 0.045);
    for (const q of patches) erupt(() => q, false, 0.12 + Math.hypot(q.x - at.x, q.z - at.z) * 0.045);
    if (this.lastBlade) this.lastBlade.taken = bodies.length + patches.length;
    if (bodies.length + patches.length > 2) this.showPlayerStatus(`EVERYTHING BURNS ×${bodies.length + patches.length}`);
    this.fireHint('cinderquake', 'Cinderquake. Every fire near you goes up: light them first, with Sunrend or the fault.', 4800);
    this.endBlade();
  }

  // ---- Day's Arc ---------------------------------------------------------------------------------------

  private updateThrowAxe(b: Running, dt: number): void {
    const d = FAMILIES.dayarc;
    this.kindle(dt, b.t / d.tell);
    if (b.t < d.tell) return;
    this.blow(d.damage);
    const p = this.playerPos;
    const held = this.mage.rig?.tip?.parent ?? null;
    this.point(_tip);
    const from = held ? held.getWorldPosition(new THREE.Vector3()) : _tip.clone();
    const reach = THREE.MathUtils.clamp(distanceXZ(this.spot, p), d.least, d.range);
    // A wall ends its way out early; it comes back all the same.
    const clear = Math.max(2, this.clearAhead(b.yaw, reach, 1.1));
    const x = p.x + Math.sin(b.yaw) * clear;
    const z = p.z + Math.cos(b.yaw) * clear;
    this.axe = { t: 0, back: false, from, to: new THREE.Vector3(x, this.soil(x, z) + 1.1, z), pos: from.clone(), yaw: b.yaw, spin: b.yaw, lit: from.clone(), struck: new Set(), clip: 0 };
    if (held) {
      this.axeHand = held;
      if (this.axeCopy?.source !== held) {
        this.axeCopy?.root.removeFromParent();
        const root = held.clone(true);
        root.name = 'thrown-axe';
        this.axeCopy = { source: held, root, pivot: (this.mage.rig?.tip?.position ?? _tip.set(0, 1, 0)).clone().multiplyScalar(0.6) };
        this.scene.add(root);
      }
      // A little larger than life: it is seen from far behind.
      held.getWorldScale(this.axeCopy!.root.scale).multiplyScalar(1.35);
      this.axeCopy!.root.visible = true;
      held.visible = false;
    }
    this.audio.cue('dayarc', { at: p, part: 'impact' });
    this.combatKick(3);
    this.shake(0.2, 0.25);
    this.endBlade();
  }

  private updateAxe(dt: number): void {
    const a = this.axe;
    if (!a) return;
    const d = FAMILIES.dayarc;
    const p = this.playerPos;
    a.t += dt;
    const u = Math.min(1, a.t / (a.back ? d.back : d.out));
    // Out it slows into the turn; home it falls faster and faster. It swings wide the same way round both times.
    const e = a.back ? u * u * (1.5 - 0.5 * u) : 1 - (1 - u) ** 1.9;
    _a.copy(a.pos);
    if (a.back) a.to.set(p.x, p.y + 1.25, p.z);
    a.pos.lerpVectors(a.from, a.to, e);
    const side = Math.sin(Math.PI * e) * d.bow * (a.back ? -1 : 1);
    a.pos.x += -Math.cos(a.yaw) * side;
    a.pos.z += Math.sin(a.yaw) * side;
    a.spin += dt * 26;
    // Laid flat, whirling round its middle.
    _y.set(Math.sin(a.spin), 0.1, Math.cos(a.spin)).normalize();
    _z.set(0, 1, 0);
    _x.crossVectors(_y, _z).normalize();
    _z.crossVectors(_x, _y);
    const copy = this.axeCopy;
    const long = copy ? copy.pivot.length() * copy.root.scale.y : 0.8;
    if (copy) {
      copy.root.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      copy.root.position.copy(copy.pivot).multiply(copy.root.scale).applyQuaternion(copy.root.quaternion).negate().add(a.pos);
    }
    const vx = (a.pos.x - _a.x) / Math.max(dt, 1e-3);
    const vz = (a.pos.z - _a.z) / Math.max(dt, 1e-3);
    _tip.copy(a.pos).addScaledVector(_y, long * 0.75);
    arcFly(this.vfx.matter, _tip, vx, vz, this.soil(a.pos.x, a.pos.z));
    const yaw = Math.atan2(vx, vz);
    for (const enemy of this.enemies.enemiesAlongLine(_a, a.pos, d.halfWidth)) {
      if (a.struck.has(enemy.id) || enemy.pos.y > a.pos.y + 1 || enemy.pos.y + enemy.model.height < a.pos.y - 1) continue;
      a.struck.add(enemy.id);
      arcBite(this.vfx.matter, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, yaw);
      this.burn(enemy, d.damage, 'medium', 'dayarc');
      // Home, it brings them along a little.
      if (enemy.alive) this.enemies.react(enemy, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), a.back ? 0.5 : 0.25, 0, 0.35);
    }
    if (distanceXZ(a.lit, a.pos) > 2.2) {
      this.elements.markLine('dayarc', a.lit, a.pos, 0.6);
      a.lit.copy(a.pos);
    }
    a.clip -= dt;
    if (a.clip <= 0) {
      a.clip = 0.1;
      this.clip(a.pos, 1.1, 0.5);
    }
    if (u < 1) return;
    if (!a.back) {
      a.back = true;
      a.t = 0;
      a.from.copy(a.pos);
      a.struck.clear();
      this.audio.cue('dayarc', { at: a.pos, part: 'release', gain: 0.7, aside: true });
      return;
    }
    this.recoverAxe();
    this.audio.cue('skybolt_stick', { at: p, gain: 0.6 });
    this.shake(0.1, 0.14);
    if (!this.mage.rootLocked && this.mage.tryCancelAction() && !this.dash) this.mage.perform('dayarc_catch');
  }

  protected override get weaponAway(): boolean {
    return this.axe !== null || super.weaponAway;
  }

  private recoverAxe(): void {
    this.axe = null;
    if (this.axeHand) this.axeHand.visible = this.pilgrim?.carries('greataxe') ?? false;
    this.axeHand = null;
    if (this.axeCopy) this.axeCopy.root.visible = false;
  }

  // ---- Unbowed ----------------------------------------------------------------------------------------------

  private filled(): number {
    return Math.min(1, this.borne / ((this.pilgrim?.stats.maxHp ?? 1) * FAMILIES.unbowed.full));
  }

  private updateUnbowed(b: Running, dt: number): void {
    const s = FAMILIES.unbowed;
    const p = this.playerPos;
    const u = this.filled();
    this.emit -= dt;
    if (this.emit <= 0 && b.t > 0.12) {
      this.emit = 0.03;
      unbowedStand(this.vfx.matter, this.point(_tip), p.x, p.y, p.z, u, b.t / s.hold);
    }
    if (b.t < s.hold) return;
    const power = unbowedDamage(this.borne, this.pilgrim?.stats.maxHp ?? 1);
    this.blow(power);
    unbowedBurst(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, s.radius, u);
    for (const enemy of this.enemies.enemiesInRadius(p, s.radius)) {
      if (enemy.airHeight > 3) continue;
      this.cutDown(enemy, power, u > 0.4 ? 'heavy' : 'medium', 'unbowed');
      if (enemy.alive) this.enemies.react(enemy, this.awayFrom(enemy, p, b.yaw), 0.9 + u, 0, 0.5 + u * 0.3);
    }
    this.elements.blast('unbowed', _a.copy(p), s.radius);
    this.audio.cue('unbowed', { at: p, part: 'impact' });
    this.shake(0.26 + u * 0.34, 0.4);
    this.combatKick(2.6 + u * 2.6);
    this.endBlade();
  }

  private standing(): boolean {
    return this.blade?.id === 'unbowed' && this.blade.phase === 'hold';
  }

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    if (!this.standing() || !this.pilgrim) {
      super.onPlayerHit(amount, heavy, source, attacker);
      return;
    }
    const s = FAMILIES.unbowed;
    const p = this.playerPos;
    this.borne += amount;
    this.noon.feed(s.noon);
    if (this.lastBlade) this.lastBlade.taken++;
    const at = attacker?.alive ? attacker.pos : source;
    unbowedTake(this.vfx.matter, p.x, p.y, p.z, distanceXZ(at, p) > 0.2 ? Math.atan2(at.x - p.x, at.z - p.z) : this.playerFacing, this.filled());
    this.showPlayerStatus('UNBOWED');
    super.onPlayerHit(amount * s.through, false, source, attacker);
  }

  protected override steadyFooting(): boolean {
    return this.standing() || this.sunrise !== null || super.steadyFooting();
  }

  // ---- Rising Sun ------------------------------------------------------------------------------------------------

  protected override releaseUltimate(id: UltimateId, aim: { point: THREE.Vector3; path: ShotPath | null } | null): void {
    if (id !== 'risingsun') {
      super.releaseUltimate(id, aim);
      return;
    }
    const p = this.playerPos;
    const at = aim?.point.clone() ?? this.getAimTarget('risingsun', 45).clone();
    if (distanceXZ(at, p) > 0.3) this.playerFacing = Math.atan2(at.x - p.x, at.z - p.z);
    this.dropBlade();
    this.moveTarget = null;
    this.mage.abortActions();
    this.mage.perform('risingsun');
    this.sunrise = { t: 0, at, sent: false };
    this.showSun(this.point(_tip), 0.12);
  }

  private updateSunrise(dt: number): void {
    const s = this.sunrise;
    if (!s || !this.pilgrim) return;
    const r = FAMILIES.risingsun;
    const p = this.playerPos;
    s.t += dt;
    // Nothing stops it now, and nothing reaches him through that heat.
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.2);
    const yaw = Math.atan2(s.at.x - p.x, s.at.z - p.z);
    this.playerFacing = yaw;
    this.mage.setFacing(yaw, false);
    const u = Math.min(1, Math.max(0, (s.t - 0.3) / (r.gather - 0.5)));
    // Small on the axe, then growing and climbing off it.
    const size = 0.15 + (r.radius - 0.15) * u * u * (3 - 2 * u);
    this.point(_tip);
    const rest = p.y + 2.6 + r.radius;
    _a.set(THREE.MathUtils.lerp(_tip.x, p.x, u), Math.max(_tip.y + size * 0.9, THREE.MathUtils.lerp(_tip.y, rest, u)), THREE.MathUtils.lerp(_tip.z, p.z, u));
    this.showSun(_a, size);
    this.gatherLight(u * 0.8);
    this.emit -= dt;
    if (this.emit <= 0) {
      this.emit = 0.02;
      sunGather(this.vfx.matter, _a, size, p.x, p.z, this.soil, u);
      this.vfx.matter.light(_a.x, _a.y - size, _a.z, 0xffa040, 10 + size * 9, 10 + size * 6, 0.14);
    }
    if (s.t < r.gather) return;
    this.sunrise = null;
    sunSend(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, yaw);
    this.audio.cue('risingsun', { at: p, part: 'release', aside: true });
    this.shake(0.5, 0.5);
    this.combatKick(6);
    this.sendSun('risingsun', this.buildShot('dawnbringer', 1, { x: s.at.x, y: this.world.heightAt(s.at.x, s.at.z), z: s.at.z }), r.speed, r.damage);
  }

  // ---- time ------------------------------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.pilgrim.dead) {
      if (this.axe) this.recoverAxe();
      if (this.sunrise) this.dropSun();
      return;
    }
    for (let i = this.walls.length - 1; i >= 0; i--) {
      if (!this.stepWall(this.walls[i], dt)) continue;
      this.elements.end(this.walls[i].shot);
      this.walls.splice(i, 1);
    }
    this.updateAxe(dt);
    this.updateSunrise(dt);
  }

  private dropSun(): void {
    this.sunrise = null;
    this.hideSun();
  }

  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    return this.sunrise ? false : super.performEvade(dirX, dirZ);
  }

  protected override jump(): void {
    if (!this.sunrise) super.jump();
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.walls.length = 0;
    if (this.axe) this.recoverAxe();
    if (this.sunrise) this.dropSun();
    this.borne = 0;
  }

  override debugFamilies(): ReturnType<EdgeArts['debugFamilies']> & { fire: () => { walls: number; axe: { x: number; y: number; z: number; back: boolean } | null; borne: number; sunrise: number } } {
    return {
      ...super.debugFamilies(),
      fire: () => ({ walls: this.walls.length, axe: this.axe ? { x: this.axe.pos.x, y: this.axe.pos.y, z: this.axe.pos.z, back: this.axe.back } : null, borne: this.borne, sunrise: this.sunrise?.t ?? -1 }),
    };
  }
}
