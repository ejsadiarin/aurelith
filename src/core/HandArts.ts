import * as THREE from 'three';
import type { Enemy } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { HANDS } from '../combat/hands';
import { elsewhereCome, elsewhereGo, lodestoneHang, lodestoneShut, recoilBlast, recoilGather } from '../visuals/vfx/arts/handArts';
import { LAYER } from '../physics/Physics';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';
import { WardArts } from './WardArts';

/**
 * Bare hands (#119): Elsewhere puts the hero behind them, Lodestone draws them
 * together, Recoil drives them off. Numbers: `combat/hands`.
 */
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

type HandSkill = 'elsewhere' | 'lodestone' | 'recoil';
const isHand = (id: SpellId): id is HandSkill => id === 'elsewhere' || id === 'lodestone' || id === 'recoil';

export class HandArts extends WardArts {
  private stone: { t: number; tick: number; at: THREE.Vector3; aim: THREE.Vector3 } | null = null;
  private push: { t: number; yaw: number } | null = null;

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !isHand(spell)) {
      super.castSpell(spell);
      return;
    }
    if (this.push) return;
    const aim = this.getAimTarget(spell, spell === 'elsewhere' ? HANDS.elsewhere.range : HANDS.lodestone.range).clone();
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return;
    if (spell === 'elsewhere') this.goElsewhere(aim);
    else if (spell === 'lodestone') this.performAbility('chains', () => this.hangStone(aim));
    else {
      const p = this.playerPos;
      const yaw = distanceXZ(aim, p) > 0.2 ? Math.atan2(aim.x - p.x, aim.z - p.z) : this.playerFacing;
      this.playerFacing = yaw;
      this.mage.perform('gravity_repel');
      this.push = { t: 0, yaw };
      this.audio.cue('recoil', { at: p, part: 'release' });
    }
  }

  // ---- Elsewhere ---------------------------------------------------------------------------

  private goElsewhere(aim: THREE.Vector3): void {
    const h = HANDS.elsewhere;
    const p = this.playerPos;
    let on: Enemy | null = null;
    let best: number = h.pick;
    for (const enemy of this.enemies.all) {
      const d = distanceXZ(enemy.pos, aim) - enemy.radius;
      if (!enemy.alive || d >= best || distanceXZ(enemy.pos, p) > h.range + 3) continue;
      best = d;
      on = enemy;
    }
    let x = aim.x;
    let z = aim.z;
    let facing = distanceXZ(aim, p) > 0.2 ? Math.atan2(aim.x - p.x, aim.z - p.z) : this.playerFacing;
    if (on) {
      // On their far side, seen from here, and looking at their back.
      const yaw = distanceXZ(on.pos, p) > 0.2 ? Math.atan2(on.pos.x - p.x, on.pos.z - p.z) : this.playerFacing;
      const off = on.radius + h.behind;
      x = on.pos.x + Math.sin(yaw) * off;
      z = on.pos.z + Math.cos(yaw) * off;
      facing = yaw + Math.PI;
    }
    x = THREE.MathUtils.clamp(x, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x);
    z = THREE.MathUtils.clamp(z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    // Never into something solid: back towards where it began until there is room.
    for (let i = 0; i < 10 && this.blocked(x, z); i++) {
      x += (p.x - x) * 0.15;
      z += (p.z - z) * 0.15;
    }
    elsewhereGo(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z);
    this.audio.cue('elsewhere', { at: p, part: 'release' });
    this.blinkTo(x, z, facing);
    elsewhereCome(this.vfx.matter, this.vfx.kit, p.x, p.y, p.z, facing);
    if (this.pilgrim) this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.3);
    if (on) {
      // They lost sight of the hero.
      this.enemies.react(on, _dir.set(0, 0, 1), 0, 0, h.lost);
    }
    this.fireHint('elsewhere', 'Elsewhere. Aim at someone and you stand behind them. Twice in a row.', 4400);
  }

  private blocked(x: number, z: number): boolean {
    const y = this.world.groundAt(x, z, this.playerPos.y + 0.6) + 1;
    _a.set(x, y + 0.6, z);
    _b.set(x + 0.01, y, z);
    return this.world.physics.sphereCast(_a, _b, 0.45, LAYER.STATIC | LAYER.PROP | LAYER.MEMBER) < 1;
  }

  // ---- Lodestone ------------------------------------------------------------------------------

  private hangStone(aim: THREE.Vector3): void {
    if (this.stone) this.shutStone();
    const at = aim.clone();
    at.y = this.world.heightAt(at.x, at.z) + HANDS.lodestone.height;
    this.stone = { t: 0, tick: 0, at, aim: at.clone() };
    this.audio.cue('lodestone', { at, part: 'release' });
    this.fireHint('lodestone', 'Lodestone. It goes where you point, and takes them along.', 4400);
  }

  private stepStone(dt: number): void {
    const s = this.stone;
    if (!s || !this.pilgrim) return;
    const h = HANDS.lodestone;
    const p = this.playerPos;
    s.t += dt;
    if (s.t >= h.seconds) {
      this.shutStone();
      return;
    }
    if (this.aimPoint) s.aim.copy(this.aimPoint);
    _dir.set(s.aim.x - s.at.x, 0, s.aim.z - s.at.z);
    const far = _dir.length();
    if (far > 0.1) s.at.addScaledVector(_dir.divideScalar(far), Math.min(far, h.speed * dt));
    const away = distanceXZ(s.at, p);
    if (away > h.range + 2) s.at.lerp(_a.set(p.x, s.at.y, p.z), 1 - (h.range + 2) / away);
    s.at.y = THREE.MathUtils.damp(s.at.y, this.world.heightAt(s.at.x, s.at.z) + h.height, 8, dt);
    const u = Math.min(1, s.t / 0.25);
    lodestoneHang(this.vfx.matter, this.vfx.kit, s.at.x, s.at.y, s.at.z, 0.55 * u, h.radius, s.at.y - h.height);
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.radius)) {
      const hold = this.enemies.resistOf(enemy);
      const dx = s.at.x - enemy.pos.x;
      const dz = s.at.z - enemy.pos.z;
      const d = Math.hypot(dx, dz);
      const step = Math.min(Math.max(0, d - 0.9), h.pull * hold * u * dt);
      if (d > 0.05) {
        enemy.pos.x += (dx / d) * step;
        enemy.pos.z += (dz / d) * step;
      }
      if (hold > 0.25) enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.2);
    }
    if (s.t < s.tick) return;
    s.tick += h.every;
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.radius * 0.6)) this.handHit(enemy, h.tickDamage, 'light', 'lodestone');
    this.world.damageDestruction(_a.copy(s.at).setY(s.at.y - h.height + 0.6), 2.4, this.pilgrim.stats.spellPower * 0.5, { heavy: true, color: 0x7fbcff });
  }

  private shutStone(): void {
    const s = this.stone;
    if (!s) return;
    const h = HANDS.lodestone;
    this.stone = null;
    lodestoneShut(this.vfx.matter, this.vfx.kit, s.at.x, s.at.y, s.at.z, h.radius);
    for (const enemy of this.enemies.enemiesInRadius(s.at, h.shutRadius)) {
      this.handHit(enemy, h.shut, 'heavy', 'lodestone');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(0, 0, 1), 0, 3, h.hold);
    }
    this.elements.blast('lodestone', _a.copy(s.at).setY(s.at.y - h.height), h.shutRadius);
    this.world.damageDestruction(_a, h.shutRadius, (this.pilgrim?.stats.spellPower ?? 0) * h.shut, { heavy: true, color: 0x7fbcff, craterRadius: 2.2, craterDepth: 0.8, spare: this.footing() });
    this.world.breakRock(_a.copy(s.at), 3, this.footing());
    this.audio.cue('lodestone', { at: s.at, part: 'impact' });
    this.shake(0.45, 0.4);
  }

  // ---- Recoil ------------------------------------------------------------------------------------

  private stepPush(dt: number): void {
    const s = this.push;
    if (!s || !this.pilgrim) return;
    const h = HANDS.recoil;
    const p = this.playerPos;
    s.t += dt;
    const ux = Math.sin(s.yaw);
    const uz = Math.cos(s.yaw);
    const x = p.x + ux * 1.1;
    const y = p.y + 1.25;
    const z = p.z + uz * 1.1;
    this.playerFacing = s.yaw;
    if (s.t < h.tell) {
      recoilGather(this.vfx.matter, this.vfx.kit, x, y, z, s.t / h.tell);
      return;
    }
    this.push = null;
    recoilBlast(this.vfx.matter, this.vfx.kit, x, y, z, s.yaw, h.length, h.half);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.airHeight > 5) continue;
      const dx = enemy.pos.x - p.x;
      const dz = enemy.pos.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d - enemy.radius > h.length) continue;
      const off = Math.abs(Math.atan2(dx * uz - dz * ux, dx * ux + dz * uz));
      if (off > h.half + Math.atan2(enemy.radius, Math.max(0.6, d))) continue;
      const near = 1 - 0.4 * Math.min(1, d / h.length);
      this.handHit(enemy, h.damage * near, 'heavy', 'recoil');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(d > 0.05 ? dx / d : ux, 0, d > 0.05 ? dz / d : uz), h.knock * near, 4, h.hold);
    }
    for (let d = 2.5; d <= h.length; d += 3) {
      _a.set(p.x + ux * d, 0, p.z + uz * d);
      _a.y = this.world.heightAt(_a.x, _a.z);
      this.elements.mark('recoil', _a, 1.5 + d * 0.2);
      this.world.damageDestruction(_a, 1.6 + d * 0.22, this.pilgrim.stats.spellPower * h.damage, { heavy: true, color: 0xff7a66, craterRadius: d < 6 ? 1.9 : 0, craterDepth: 0.6, spare: this.footing() });
      this.world.breakRock(_b.copy(_a).setY(_a.y + 1.5), 2.6, this.footing());
    }
    this.audio.cue('recoil', { at: p, part: 'impact' });
    this.shake(0.65, 0.5);
    this.combatKick(6);
    this.fireHint('recoil', 'Recoil. Gather them with Lodestone first, then send them all one way.', 4400);
  }

  private handHit(enemy: Enemy, power: number, weight: 'light' | 'heavy', id: HandSkill): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, id, weight);
  }

  // ---- time ----------------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (this.pilgrim.dead) {
      this.stone = null;
      this.push = null;
      return;
    }
    this.stepStone(dt);
    this.stepPush(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    this.stone = null;
    this.push = null;
  }
}
