import * as THREE from 'three';
import type { BladeSkillId } from '../combat/blades';
import { FAMILIES } from '../combat/families';
import { SHIELD, needsShield } from '../combat/shield';
import type { Enemy } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { tollStrike, waterRing, waterTurn, waterWheel, wheelBite, wheelCatch, wheelFly, wheelThrow } from '../visuals/vfx/arts/shieldArts';
import type { Running } from './BladeArts';
import { BowArts } from './BowArts';
import { distanceXZ } from './GameSupport';

/**
 * The shield as a second weapon (#221): Sunwheel throws it and catches it again, Toll rings it on the
 * ground. Shield Rush is `BladeArts`', Parry and Tower Guard are `GuardArts`'. Also Breakwater, the
 * spear's guard. Numbers: `combat/shield`, `combat/families`.
 */

interface Wheel {
  t: number;
  back: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  pos: THREE.Vector3;
  yaw: number;
  spin: number;
  beat: number;
  beatAt: number;
  clip: number;
  struck: Set<number>;
}

const _a = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class ShieldArts extends BowArts {
  private flung: Wheel | null = null;
  private worn: THREE.Object3D | null = null;
  private wheelCopy: { source: THREE.Object3D; root: THREE.Object3D } | null = null;

  /** True (and said) when the shield is still on its way. */
  protected shieldAway(spell: string): boolean {
    if (!this.flung || !needsShield(spell)) return false;
    this.audio.ui();
    this.showPlayerStatus('THE SHIELD IS AWAY');
    return true;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.shieldAway(spell)) return;
    super.castSpell(spell);
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    super.beginSkill(id, aim);
    if (id === 'sunwheel') this.spot.copy(aim);
    else if (id === 'breakwater' && this.blade) {
      this.blade.phase = 'hold';
      const p = this.playerPos;
      waterWheel(this.vfx, p.x, p.y, p.z, this.blade.yaw);
      this.fireHint('breakwater', 'Breakwater. It turns what comes now, and keeps them at the length of your spear.', 4600);
    }
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'sunwheel': if (b.t >= SHIELD.sunwheel.tell) this.throwShield(b.yaw); break;
      case 'toll': if (b.t >= SHIELD.toll.tell) this.ring(b.yaw); break;
      case 'breakwater': this.updateBreakwater(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    this.updateFlung(dt);
  }

  // ---- Sunwheel ------------------------------------------------------------------------------

  private throwShield(yaw: number): void {
    const s = SHIELD.sunwheel;
    const p = this.playerPos;
    const reach = THREE.MathUtils.clamp(distanceXZ(this.spot, p), s.least, s.range);
    // A wall ends its way out early; it comes back all the same.
    const clear = Math.max(1.5, this.clearAhead(yaw, reach, 1.1));
    const x = p.x + Math.sin(yaw) * clear;
    const z = p.z + Math.cos(yaw) * clear;
    this.mage.root.updateMatrixWorld(true);
    const worn = this.mage.root.getObjectByName('shield') ?? null;
    const from = worn ? worn.getWorldPosition(new THREE.Vector3()) : p.clone().setY(p.y + 1.2);
    this.blow(s.damage);
    this.flung = { t: 0, back: false, from, to: new THREE.Vector3(x, this.world.heightAt(x, z) + 1.1, z), pos: from.clone(), yaw, spin: yaw, beat: 0, beatAt: 0, clip: 0, struck: new Set() };
    if (worn) {
      this.worn = worn;
      if (this.wheelCopy?.source !== worn) {
        this.wheelCopy?.root.removeFromParent();
        const root = worn.clone(true);
        root.name = 'thrown-shield';
        this.wheelCopy = { source: worn, root };
        this.scene.add(root);
      }
      // A little larger than life: it is seen from far behind.
      worn.getWorldScale(this.wheelCopy!.root.scale).multiplyScalar(1.3);
      this.wheelCopy!.root.visible = true;
      worn.visible = false;
    }
    wheelThrow(this.vfx, p.x, p.y + 1.1, p.z, yaw);
    this.combatKick(2.4);
    this.shake(0.14, 0.2);
    this.fireHint('sunwheel', 'Sunwheel. It comes back through them. Until then you have no shield.', 4600);
    this.endBlade();
  }

  private updateFlung(dt: number): void {
    const w = this.flung;
    if (!w) return;
    const s = SHIELD.sunwheel;
    const p = this.playerPos;
    if (!this.pilgrim || !this.shieldWorn) {
      this.recoverShield();
      return;
    }
    if (this.worn) this.worn.visible = false;
    w.t += dt;
    const u = Math.min(1, w.t / (w.back ? s.back : s.out));
    const e = w.back ? u * u * (1.5 - 0.5 * u) : 1 - (1 - u) ** 1.9;
    _a.copy(w.pos);
    if (w.back) w.to.set(p.x, p.y + 1.2, p.z);
    w.pos.lerpVectors(w.from, w.to, e);
    const side = Math.sin(Math.PI * e) * s.bow * (w.back ? -1 : 1);
    w.pos.x += -Math.cos(w.yaw) * side;
    w.pos.z += Math.sin(w.yaw) * side;
    w.spin += dt * 24;
    if (this.wheelCopy) {
      // Flat, its face to the sky and a little to whoever watches.
      _z.set(-Math.sin(w.yaw) * 0.32, 0.95, -Math.cos(w.yaw) * 0.32).normalize();
      _x.set(Math.sin(w.spin), 0, Math.cos(w.spin));
      _x.addScaledVector(_z, -_x.dot(_z)).normalize();
      _y.crossVectors(_z, _x);
      this.wheelCopy.root.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
      this.wheelCopy.root.position.copy(w.pos);
    }
    const vx = (w.pos.x - _a.x) / Math.max(dt, 1e-3);
    const vz = (w.pos.z - _a.z) / Math.max(dt, 1e-3);
    w.beatAt -= dt;
    if (w.beatAt <= 0) {
      w.beatAt = 0.03;
      wheelFly(this.vfx.matter, w.pos, vx, vz, this.world.heightAt(w.pos.x, w.pos.z), w.beat++);
    }
    const yaw = Math.atan2(vx, vz);
    this.elements.cutFlying(w.pos.x, w.pos.z, s.knocks, (shot) => {
      wheelBite(this.vfx, shot.x, w.pos.y, shot.z, yaw);
      this.audio.cue('shieldrush_block', { at: w.pos, gain: 0.8 });
      return true;
    });
    for (const enemy of this.enemies.enemiesAlongLine(_a, w.pos, s.halfWidth)) {
      if (w.struck.has(enemy.id) || enemy.pos.y > w.pos.y + 1 || enemy.pos.y + enemy.model.height < w.pos.y - 1) continue;
      w.struck.add(enemy.id);
      wheelBite(this.vfx, enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z, yaw);
      this.burn(enemy, s.damage, 'medium', 'sunwheel');
      if (enemy.alive) this.enemies.react(enemy, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), w.back ? 0.6 : 0.3, 0, s.stagger);
    }
    w.clip -= dt;
    if (w.clip <= 0) {
      w.clip = 0.1;
      this.clip(w.pos, 0.9, 0.5);
    }
    if (u < 1) return;
    if (!w.back) {
      w.back = true;
      w.t = 0;
      w.from.copy(w.pos);
      w.struck.clear();
      return;
    }
    this.recoverShield();
    this.audio.cue('sunwheel_catch', { at: p });
    wheelCatch(this.vfx, p.x, p.y + 1.2, p.z, this.playerFacing);
    if (!this.blade && !this.dash && !this.mage.rootLocked && this.mage.action.id === null) this.mage.perform('sunwheel_catch');
  }

  private recoverShield(): void {
    this.flung = null;
    if (this.worn) this.worn.visible = this.shieldWorn;
    this.worn = null;
    if (this.wheelCopy) this.wheelCopy.root.visible = false;
  }

  // ---- Toll ------------------------------------------------------------------------------------

  private ring(yaw: number): void {
    const s = SHIELD.toll;
    const p = this.playerPos;
    const at = _a.set(p.x + Math.sin(yaw) * 0.8, p.y, p.z + Math.cos(yaw) * 0.8).clone();
    this.blow(s.damage);
    tollStrike(this.vfx, at.x, at.y, at.z, yaw, s.radius);
    this.audio.cue('toll_ring', { at });
    this.elements.mark('toll', at, s.radius * 0.7);
    this.clip(at, s.radius * 0.7, 1.2);
    for (const enemy of this.enemies.enemiesInRadius(at, s.radius)) {
      // Whoever is off the ground hears it and no more.
      if (enemy.airHeight > 1.4) continue;
      this.burn(enemy, s.damage, 'heavy', 'toll');
      if (!enemy.alive) continue;
      this.enemies.react(enemy, this.awayFrom(enemy, at, yaw), s.push, 0, 0);
      this.enemies.stun(enemy, s.stun);
    }
    this.shake(0.5, 0.5);
    this.combatKick(4);
    this.fireHint('toll', 'Toll. They are stunned: strike now.', 4200);
    this.endBlade();
  }

  // ---- Breakwater ---------------------------------------------------------------------------------

  private updateBreakwater(b: Running): void {
    const s = FAMILIES.breakwater;
    const p = this.playerPos;
    if (this.beat === 0 && b.t >= s.pushes) {
      this.beat = 1;
      waterRing(this.vfx, p.x, p.y, p.z, s.radius);
      this.elements.mark('breakwater', p, s.radius * 0.8);
      this.blow(s.damage);
      for (const enemy of this.enemies.enemiesInRadius(p, s.radius)) {
        if (enemy.airHeight > 2.4) continue;
        this.burn(enemy, s.damage, 'medium', 'breakwater');
        if (enemy.alive) this.enemies.react(enemy, this.awayFrom(enemy, p, b.yaw), s.push, 0, 0.3);
      }
    }
    if (b.t >= s.window) this.endBlade();
  }

  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    const b = this.blade;
    if (b?.id !== 'breakwater' || b.phase !== 'hold' || !this.pilgrim || this.mode !== 'playing') {
      super.onPlayerHit(amount, heavy, source, attacker);
      return;
    }
    const p = this.playerPos;
    const at = attacker?.alive ? attacker.pos : source;
    const yaw = distanceXZ(at, p) > 0.3 ? Math.atan2(at.x - p.x, at.z - p.z) : b.yaw;
    waterTurn(this.vfx, p.x + Math.sin(yaw) * 0.95, p.y + 1.2, p.z + Math.cos(yaw) * 0.95, yaw);
    this.audio.parry('parry:ring');
    this.shake(0.18, 0.24);
    // One turned blow counts, however many follow in the same whirl.
    if (this.lastBlade && this.lastBlade.taken++ === 0) this.parryCount++;
    if (attacker?.alive) this.enemies.react(attacker, _dir.set(Math.sin(yaw), 0, Math.cos(yaw)), 0.4, 0, FAMILIES.breakwater.stagger);
    this.showPlayerStatus('TURNED');
    this.combatTimer = Math.max(this.combatTimer, 3);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    if (this.flung) this.recoverShield();
  }
}
