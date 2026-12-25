import * as THREE from 'three';
import { iceToPool } from '../visuals/vfx/arts/stormBladeArts';
import { FAMILIES, pullShare, spearSeconds, tipShare } from '../combat/families';
import type { BladeSkillId } from '../combat/blades';
import { petalLanding } from '../combat/blades';
import type { Cover } from '../combat/elements/CoverField';
import type { Shot } from '../combat/elements/clash';
import type { Enemy, HitWeight } from '../game/Enemies';
import type { SpellId } from '../game/types';
import { LAYER } from '../physics/Physics';
import {
  heronLand, heronLeap, heronPlant, icicleChill, icicleRise, icicleRun, skyboltCall, skyboltCaught, skyboltCrackle, skyboltStick, skyboltStrike, skyboltThrow, skyboltWake, tipGlint,
  undertowDrip, undertowGather, undertowPoint, undertowRope, undertowStream,
} from '../visuals/vfx/arts/familyArts';
import { heronBiteGround, heronStreak } from '../visuals/vfx/arts/steelArts';
import { BladeArts, type Running } from './BladeArts';
import { PLAYER_BOUNDS, distanceXZ } from './GameSupport';

/**
 * The skills of the spear (#83, #101): Undertow, Icicle, Skybolt, Heron Vault.
 * `BladeArts` runs the one skill at a time; this layer has what each does.
 * Elemental blade skills go through `ElementSystem` like magic, so every
 * reaction holds for them. Numbers and rules: `combat/families`.
 */

interface Thrown {
  phase: 'out' | 'stuck' | 'back';
  t: number;
  seconds: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  pos: THREE.Vector3;
  /** It went into this one, and goes where they go. */
  host: Enemy | null;
  beat: number;
  struck: boolean;
  shot: Shot | null;
  hits: Set<number>;
}

const SOLID = LAYER.STATIC | LAYER.PROP | LAYER.MEMBER;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _to = { x: 0, z: 0 };
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();

export class SpearArts extends BladeArts {
  /** Undertow: the stream, and how far it has come. */
  private stream: { shot: Shot | null; head: number; length: number } | null = null;
  private readonly pulledFrom = new THREE.Vector3();
  private spikes: Cover[] = [];
  private spikeBeat = 0;
  private spear: Thrown | null = null;
  /** The weapon in the hand while its likeness flies, and that likeness. */
  private inHand: THREE.Object3D | null = null;
  private likeness: { source: THREE.Object3D; root: THREE.Object3D } | null = null;
  private vaultOver: Enemy | null = null;
  private vaultFrom = 0;
  /** #109: where the point was a frame ago. */
  private readonly vaultTip = new THREE.Vector3();

  protected override skillRange(spell: BladeSkillId): number {
    if (spell === 'heron') return FAMILIES.heron.range;
    if (spell === 'skybolt') return FAMILIES.skybolt.range;
    return super.skillRange(spell);
  }

  /** #83: the spear is out there: nothing to strike or cast with until it is back. */
  protected emptyHanded(): boolean {
    if (!this.spear) return false;
    this.audio.ui();
    this.showPlayerStatus('THE SPEAR IS AWAY');
    return true;
  }

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    if (this.spear && this.emptyHanded()) return;
    super.castSpell(spell);
  }

  protected override tryBasicAttack(): boolean {
    return this.spear ? false : super.tryBasicAttack();
  }

  protected override freeAttack(): boolean {
    return this.spear ? false : super.freeAttack();
  }

  // ---- shared -------------------------------------------------------------------

  /** The weapon's point in the world, as the body is now. */
  protected point(out: THREE.Vector3): THREE.Vector3 {
    this.mage.root.updateMatrixWorld(true);
    return this.mage.rig?.tip?.getWorldPosition(out) ?? out.copy(this.playerPos).setY(this.playerPos.y + 1.3);
  }

  /** How far `length` metres ahead of the hero are clear of walls. */
  protected clearAhead(yaw: number, length: number, up = 1): number {
    const p = this.playerPos;
    _a.set(p.x, p.y + up, p.z);
    _b.set(p.x + Math.sin(yaw) * length, p.y + up, p.z + Math.cos(yaw) * length);
    return length * Math.min(1, this.world.physics.sphereCast(_a, _b, 0.25, SOLID));
  }

  /** A blow of the spear at `enemy`: its point does more. */
  private pointed(enemy: Enemy, power: number, reach: number, weight: HitWeight, id: BladeSkillId): void {
    const share = tipShare(distanceXZ(enemy.pos, this.playerPos) - enemy.radius, reach);
    if (share > 1) this.glintAt(enemy);
    this.cutDown(enemy, power * share, weight, id);
  }

  private glintAt(enemy: Enemy): void {
    const p = this.playerPos;
    const yaw = Math.atan2(enemy.pos.x - p.x, enemy.pos.z - p.z);
    tipGlint(this.vfx.matter, enemy.pos.x - Math.sin(yaw) * enemy.radius, enemy.pos.y + enemy.model.height * 0.58, enemy.pos.z - Math.cos(yaw) * enemy.radius, yaw);
  }

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const pilgrim = this.pilgrim;
    if (source === 'basic' && pilgrim?.family === 'spear') {
      const share = tipShare(distanceXZ(enemy.pos, this.playerPos) - enemy.radius, pilgrim.heroClass.basicRange);
      if (share > 1) this.glintAt(enemy);
      amount *= share;
    }
    return super.applyHit(enemy, amount, crit, source, weight);
  }

  protected override beginSkill(id: BladeSkillId, aim: THREE.Vector3): void {
    if (id === 'heron') this.aimVault(aim);
    else if (id === 'skybolt') this.spot.copy(aim);
  }

  protected override updateSkill(b: Running, dt: number): void {
    switch (b.id) {
      case 'undertow': this.updateUndertow(b, dt); break;
      case 'icicle': this.updateIcicle(b); break;
      case 'skybolt': this.updateThrow(b); break;
      case 'heron': this.updateVault(b); break;
      default: super.updateSkill(b, dt);
    }
  }

  // ---- Undertow --------------------------------------------------------------------

  private updateUndertow(b: Running, dt: number): void {
    const u = FAMILIES.undertow;
    const p = this.playerPos;
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    if (b.phase === 'tell') {
      if (b.t > 0.06 + this.beat * 0.07 && this.beat < 3) {
        this.beat++;
        undertowGather(this.vfx.matter, this.point(_tip), p.x, p.y, p.z);
      }
      if (b.t < u.tell) return;
      const length = Math.max(1.5, this.clearAhead(b.yaw, u.length));
      this.blow(u.damage);
      this.point(_tip);
      _a.set(p.x + ux * 0.6, p.y + 1.05, p.z + uz * 0.6);
      _b.set(p.x + ux * length, this.world.heightAt(p.x + ux * length, p.z + uz * length) + 0.95, p.z + uz * length);
      this.stream = { shot: this.elements.launch('undertow', _a, _b, length / u.speed, u.halfWidth, 0, 'wave'), head: 0, length };
      undertowStream(this.vfx.matter, _tip, b.yaw, Math.max(1, length - 1.4), length / u.speed);
      // Water shoves what is loose; it cuts nothing and digs nothing.
      this.world.damageDestructionLine(_a, _b, 0.6, (this.pilgrim?.stats.spellPower ?? 0) * u.damage * 0.4, { color: 0xbfe2ee });
      this.audio.cue('undertow_stream', { at: p });
      this.shake(0.16, 0.24);
      this.combatKick(2.4);
      this.phase('move');
      return;
    }
    const s = this.stream;
    if (b.phase === 'move' && s) {
      const from = s.head;
      s.head = Math.min(s.length, s.head + u.speed * dt);
      _a.set(p.x + ux * from, this.world.heightAt(p.x + ux * from, p.z + uz * from), p.z + uz * from);
      _b.set(p.x + ux * s.head, this.world.heightAt(p.x + ux * s.head, p.z + uz * s.head), p.z + uz * s.head);
      if (this.elements.at(s.shot, s.head) <= 0) {
        this.vfx.matter.splash(_a.x, _a.y + 0.6, _a.z, 1.2, -ux * 2, -uz * 2);
        this.endUndertow();
        return;
      }
      this.elements.markLine('undertow', _a, _b, u.halfWidth);
      undertowDrip(this.vfx.matter, _b.x, _b.y + 0.9, _b.z, b.yaw);
      let first: Enemy | null = null;
      let least = Infinity;
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, u.halfWidth)) {
        const d = distanceXZ(enemy.pos, p);
        if (enemy.airHeight > 2.5 || d >= least) continue;
        least = d;
        first = enemy;
      }
      if (first) {
        this.elements.end(s.shot);
        this.cutDown(first, u.damage, 'medium', 'undertow');
        // Too heavy for water, or already dead: only wet.
        if (!first.alive || first.isBoss || first.kind === 'golem' || this.enemies.resistOf(first) < u.carry) {
          this.vfx.matter.splash(first.pos.x, first.pos.y + 0.5, first.pos.z, 1, ux * 2, uz * 2);
          if (first.alive) this.showEnemyStatus(first, 'HOLDS FAST');
          this.endUndertow();
          return;
        }
        this.carried = first;
        this.pulledFrom.copy(first.pos);
        this.emit = 0;
        this.mage.perform('undertow_haul');
        this.audio.cue('undertow_haul', { at: p });
        this.phase('hold');
        return;
      }
      if (s.head >= s.length) {
        this.vfx.matter.splash(_b.x, _b.y, _b.z, 0.9, ux * 2, uz * 2);
        this.endUndertow();
      }
      return;
    }
    // The pull: along the line, to a spear's length away.
    const c = this.carried;
    if (!c?.alive) {
      this.endUndertow();
      return;
    }
    const share = pullShare(b.t);
    const away = distanceXZ(this.pulledFrom, p);
    const keep = Math.min(away, u.stop + c.radius);
    const d = away + (keep - away) * share;
    _dir.set(this.pulledFrom.x - p.x, 0, this.pulledFrom.z - p.z).normalize();
    this.enemies.carry(c, p.x + _dir.x * d, p.z + _dir.z * d);
    b.yaw = Math.atan2(c.pos.x - p.x, c.pos.z - p.z);
    this.emit -= dt;
    if (this.emit <= 0) {
      this.emit = 0.05;
      const y = this.world.heightAt(c.pos.x, c.pos.z);
      undertowRope(this.vfx.matter, this.point(_tip), c.pos.x, y, c.pos.z, c.model.height, Math.atan2(-_dir.x, -_dir.z));
      _a.set(c.pos.x, y, c.pos.z);
      this.elements.mark('undertow', _a, 0.8);
    }
    if (b.t < u.pull) return;
    undertowPoint(this.vfx.matter, c.pos.x, c.pos.y, c.pos.z, c.model.height, b.yaw);
    this.audio.cue('undertow', { at: c.pos, part: 'impact' });
    if (this.lastBlade) this.lastBlade.travelled = away - d;
    this.cutDown(c, u.point, 'heavy', 'undertow');
    if (c.alive) this.enemies.react(c, _dir, 0.1, 0, 0.7);
    this.shake(0.24, 0.3);
    this.combatKick(3);
    this.endUndertow();
  }

  private endUndertow(): void {
    this.elements.end(this.stream?.shot ?? null);
    this.stream = null;
    this.endBlade();
  }

  // ---- Icicle ------------------------------------------------------------------------

  private updateIcicle(b: Running): void {
    const c = FAMILIES.icicle;
    const p = this.playerPos;
    if (this.beat === 0 && b.t > 0.14) {
      this.beat = 1;
      icicleChill(this.vfx.matter, this.point(_tip));
    }
    if (b.phase === 'tell') {
      if (b.t < c.tell) return;
      const ux = Math.sin(b.yaw);
      const uz = Math.cos(b.yaw);
      const clear = Math.max(1.2, this.clearAhead(b.yaw, c.reach, 0.8));
      this.blow(c.damage);
      _a.set(p.x + ux * 0.8, p.y, p.z + uz * 0.8);
      _b.set(p.x + ux * (clear - 0.4), p.y, p.z + uz * (clear - 0.4));
      for (const enemy of this.enemies.enemiesAlongLine(_a, _b, c.halfWidth)) if (enemy.airHeight < 2) this.pointed(enemy, c.damage, c.reach, 'heavy', 'icicle');
      icicleRun(this.vfx.matter, p.x, p.y, p.z, b.yaw, Math.min(clear, c.at), Math.min(clear, c.reach));
      // Walls and shots in its way first; then the ground, then the spike of its own.
      this.strikeCover('icicle', b.yaw, 2.6, 1.6);
      this.elements.markLine('icicle', _a, _b, 1);
      this.world.damageDestructionLine(_a, _b, 0.6, (this.pilgrim?.stats.spellPower ?? 0) * c.damage * 0.6, { heavy: true, color: 0xcfe8f6 });
      this.shake(0.26, 0.3);
      this.combatKick(3);
      if (clear < c.at) {
        this.endBlade();
        return;
      }
      this.from.set(p.x + ux * c.at, 0, p.z + uz * c.at);
      this.phase('end');
    } else if (b.t > 0.07) {
      this.raiseSpike(b.yaw);
      this.endBlade();
    }
  }

  private raiseSpike(yaw: number): void {
    const c = FAMILIES.icicle;
    const { x, z } = this.from;
    const y = this.world.heightAt(x, z);
    const cover = this.elements.raiseIce([{ x, z, yaw: yaw + 0.4, halfWidth: c.half, halfThick: c.half, height: c.height, order: 0 }], { hp: c.hp, life: c.life });
    icicleRise(this.vfx.matter, this.vfx.kit, x, y, z, yaw, c.half, c.height);
    this.audio.cue('icicle_grow', { at: _a.set(x, y + 1, z) });
    if (!cover) return;
    this.spikes = this.spikes.filter((s) => s.active && s !== cover);
    this.spikes.push(cover);
    for (const enemy of this.enemies.all) {
      if (!enemy.alive || enemy.airHeight > 1) continue;
      const ex = enemy.pos.x;
      const ez = enemy.pos.z;
      if (!this.elements.cover.pushOut(enemy.pos, enemy.radius)) continue;
      this.enemies.react(enemy, _dir.set(enemy.pos.x - ex, 0, enemy.pos.z - ez).normalize(), 0.3, 3, 0.4);
    }
    this.fireHint('icicle', 'Icicle. The spike stands for 10 s: it stops shots, breaks under a strong blow, and fire turns it to water.', 4800);
  }

  /** Fire under or beside a spike melts it: a puddle where it stood. */
  private meltSpikes(dt: number): void {
    if (this.spikes.length === 0) return;
    this.spikeBeat -= dt;
    if (this.spikeBeat > 0) return;
    this.spikeBeat = 0.2;
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const cover = this.spikes[i];
      const s = cover.segments[0];
      if (!cover.active || !s.standing) {
        // Whatever took it, its collar goes too.
        this.vfx.matter.shatterIce(s.x, s.z, 1.5, 5);
        this.spikes.splice(i, 1);
        continue;
      }
      let hot = 0;
      for (let k = 0; k < 4; k++) hot = Math.max(hot, this.elements.surfaces.sample(s.x + (k < 2 ? k * 2 - 1 : 0) * 0.95, s.z + (k < 2 ? 0 : k * 2 - 5) * 0.95).burning);
      if (hot < 0.3) continue;
      this.elements.cover.taken(s.index);
      this.vfx.matter.shatterIce(s.x, s.z, 1.5, 1.4);
      this.spikes.splice(i, 1);
      _a.set(s.x, s.y, s.z);
      this.elements.mark('undertow', _a, 2);
      this.elements.bring('melt', _a, 1.2);
    }
  }

  // ---- Skybolt -------------------------------------------------------------------------

  private updateThrow(b: Running): void {
    const p = this.playerPos;
    if (this.beat < 5 && b.t > 0.08 + this.beat * 0.06) {
      this.beat++;
      this.point(_tip);
      skyboltCrackle(this.vfx.kit, _tip.x, _tip.y, _tip.z, 0.55);
    }
    if (b.t < FAMILIES.skybolt.throw) return;
    this.blow(FAMILIES.skybolt.damage);
    this.throwSpear(b.yaw);
    skyboltThrow(this.vfx.matter, p.x, p.y, p.z, this.spear!.from, b.yaw);
    this.audio.cue('skybolt_throw', { at: p });
    this.combatKick(2.6);
    this.shake(0.14, 0.2);
    this.endBlade();
  }

  private throwSpear(yaw: number): void {
    const s = FAMILIES.skybolt;
    const p = this.playerPos;
    const held = this.mage.rig?.tip?.parent ?? null;
    this.point(_tip);
    const from = held ? held.getWorldPosition(new THREE.Vector3()) : _tip.clone();
    // At the locked one's body, or the aimed point on the ground.
    const lock = this.lockTarget?.alive ? this.lockTarget : null;
    const to = new THREE.Vector3();
    const reach = Math.min(s.range, Math.max(3, distanceXZ(this.spot, p)));
    if (lock && distanceXZ(lock.pos, p) <= s.range) to.copy(lock.pos).setY(lock.pos.y + lock.model.height * 0.55);
    else to.set(p.x + Math.sin(yaw) * reach, this.world.heightAt(p.x + Math.sin(yaw) * reach, p.z + Math.cos(yaw) * reach), p.z + Math.cos(yaw) * reach);
    const clear = this.world.physics.sphereCast(from, to, 0.08, SOLID | LAYER.TERRAIN);
    if (clear < 1) to.lerpVectors(from, to, Math.max(0.05, clear));
    const seconds = spearSeconds(from.distanceTo(to));
    this.spear = { phase: 'out', t: 0, seconds, from, to, pos: from.clone(), host: null, beat: 0, struck: false, shot: this.elements.launch('skyspear', from, to, seconds, 0.2, 0, 'bolt'), hits: new Set() };
    if (held) {
      this.inHand = held;
      held.visible = false;
      if (this.likeness?.source !== held) {
        this.likeness?.root.removeFromParent();
        const root = held.clone(true);
        root.name = 'thrown-spear';
        this.likeness = { source: held, root };
        this.scene.add(root);
      }
      held.getWorldScale(this.likeness!.root.scale);
    }
    if (this.likeness) this.likeness.root.visible = true;
    _dir.subVectors(to, from).normalize();
    this.pointSpear(_dir);
  }

  /** The likeness lies along `dir`, its point ahead. */
  private pointSpear(dir: THREE.Vector3): void {
    const root = this.likeness?.root;
    if (!root || !this.spear) return;
    root.position.copy(this.spear.pos);
    root.quaternion.setFromUnitVectors(_up, dir);
  }

  private updateSpear(dt: number): void {
    const s = this.spear;
    if (!s) return;
    const cfg = FAMILIES.skybolt;
    s.t += dt;
    const m = this.vfx.matter;
    if (s.phase === 'out') {
      const u = Math.min(1, s.t / s.seconds);
      _a.copy(s.pos);
      s.pos.lerpVectors(s.from, s.to, u);
      _dir.subVectors(s.to, s.from).normalize();
      this.pointSpear(_dir);
      skyboltWake(m, s.pos.x, s.pos.y, s.pos.z, _dir.x, _dir.y, _dir.z);
      skyboltCrackle(this.vfx.kit, s.pos.x, s.pos.y, s.pos.z, 0.5);
      if (this.elements.at(s.shot, s.from.distanceTo(s.pos)) <= 0) {
        // Struck out of the air: it falls where it is, and the sky still finds it.
        this.stick(s, null);
        return;
      }
      for (const enemy of this.enemies.enemiesAlongLine(_a, s.pos, cfg.halfWidth)) {
        if (s.pos.y > enemy.pos.y + enemy.model.height + 0.6 || s.pos.y < enemy.pos.y - 0.4) continue;
        s.pos.set(enemy.pos.x - _dir.x * enemy.radius * 0.5, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z - _dir.z * enemy.radius * 0.5);
        this.strikeWith(enemy, cfg.damage, 'medium', 'skyspear');
        if (enemy.alive) this.enemies.react(enemy, _dir, 0.35, 0, 0.45);
        this.stick(s, enemy);
        return;
      }
      if (u >= 1) this.stick(s, null);
      return;
    }
    if (s.phase === 'stuck') {
      if (s.host?.alive) {
        // The shaft stands out of them on the side it came from.
        _dir.subVectors(s.to, s.from).normalize();
        s.pos.set(s.host.pos.x, s.host.pos.y + s.host.model.height * 0.55, s.host.pos.z).addScaledVector(_dir, -1.1);
        this.pointSpear(_dir);
      }
      if (s.t < cfg.wait) {
        if (s.t > s.beat * 0.06) {
          s.beat++;
          this.foot(s, _a);
          skyboltCall(m, this.vfx.kit, _a.x, _a.y, _a.z, this.strikeRadius(s), s.t / cfg.wait);
          skyboltCrackle(this.vfx.kit, s.pos.x, s.pos.y + 0.8, s.pos.z, 0.7);
        }
        return;
      }
      if (!s.struck) {
        s.struck = true;
        this.callLightning(s);
      }
      if (s.t < cfg.wait + 0.12) return;
      s.phase = 'back';
      s.t = 0;
      s.from.copy(s.pos);
      return;
    }
    // Home: butt first, over the shoulder of the one who threw it.
    const u = Math.min(1, s.t / cfg.back);
    const p = this.playerPos;
    const f = this.playerFacing;
    _b.set(p.x - Math.cos(f) * 0.35 + Math.sin(f) * 0.4, p.y + 1.6, p.z + Math.sin(f) * 0.35 + Math.cos(f) * 0.4);
    const e = u * u * (1.6 - 0.6 * u);
    s.pos.lerpVectors(s.from, _b, e);
    s.pos.y += Math.sin(Math.PI * u) * 1.6;
    _dir.subVectors(s.from, _b);
    if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(f), 0, Math.cos(f));
    this.pointSpear(_dir.normalize());
    skyboltCrackle(this.vfx.kit, s.pos.x, s.pos.y, s.pos.z, 0.45);
    if (u < 1) return;
    this.recoverSpear();
    skyboltCaught(m, this.vfx.kit, _b.x, _b.y, _b.z, f);
    this.audio.cue('skybolt_stick', { at: p, gain: 0.6 });
    if (!this.mage.rootLocked && this.mage.tryCancelAction() && !this.dash) this.mage.perform('skybolt_catch');
  }

  private stick(s: Thrown, host: Enemy | null): void {
    this.elements.end(s.shot);
    s.phase = 'stuck';
    s.t = 0;
    s.beat = 0;
    s.host = host;
    if (!host) {
      const ground = this.world.heightAt(s.pos.x, s.pos.z);
      // Into the soil to the leaf of the blade, and standing.
      if (s.pos.y - ground < 1.2) {
        s.pos.y = ground + 1;
        _dir.subVectors(s.to, s.from).setY(0).normalize().multiplyScalar(0.55).setY(-1).normalize();
        s.from.copy(s.pos);
        s.to.copy(s.pos).add(_dir);
        s.pos.addScaledVector(_dir, -0.1);
        this.pointSpear(_dir);
      }
    }
    skyboltStick(this.vfx.matter, s.pos.x, host ? s.pos.y : this.world.heightAt(s.pos.x, s.pos.z), s.pos.z, host !== null);
    this.audio.cue('skybolt_stick', { at: s.pos });
    this.shake(0.12, 0.18);
  }

  private wetAt(s: Thrown): boolean {
    return (s.host?.alive && s.host.elements.soaked.t > 0) || this.elements.takeUp(this.foot(s, _b).x, _b.z, _b.x, _b.z) === 'tide';
  }

  private strikeRadius(s: Thrown): number {
    return this.wetAt(s) ? FAMILIES.skybolt.wetRadius : FAMILIES.skybolt.radius;
  }

  /** The ground under it, or under whoever it stands in. */
  private foot(s: Thrown, out: THREE.Vector3): THREE.Vector3 {
    const at = s.host?.alive ? s.host.pos : s.pos;
    return out.set(at.x, this.world.heightAt(at.x, at.z), at.z);
  }

  /** #111: lightning bursts ice into water, which the bolt then runs through. Returns how much of it there was. */
  protected iceToWater(from: THREE.Vector3, to: THREE.Vector3, radius: number): number {
    const n = this.elements.burstIce(from.x, from.z, to.x, to.z, radius, this.burstAt);
    for (let i = 0; i < Math.min(n, 5); i++) iceToPool(this.vfx.matter, this.vfx.kit, this.burstAt[i * 2], this.world.heightAt(this.burstAt[i * 2], this.burstAt[i * 2 + 1]), this.burstAt[i * 2 + 1]);
    return n;
  }

  private readonly burstAt: number[] = [];

  private callLightning(s: Thrown): void {
    const cfg = FAMILIES.skybolt;
    this.foot(s, _b);
    this.iceToWater(_b, _b, cfg.radius);
    const wet = this.wetAt(s);
    const radius = wet ? cfg.wetRadius : cfg.radius;
    const at = this.foot(s, new THREE.Vector3());
    if (this.lastBlade?.id === 'skybolt') this.lastBlade.power = cfg.bolt;
    _a.set(at.x + 2, at.y + 19, at.z - 2);
    this.vfx.lightning(_a.clone(), new THREE.Vector3(at.x, Math.max(at.y + 0.4, at.y + 1.6 + 0.6), at.z), 0xbfe9ff, 1.6);
    skyboltStrike(this.vfx.matter, this.vfx.kit, at.x, at.y, at.z, radius, wet);
    this.elements.blast('skybolt', at, radius);
    if (wet) this.elements.shock(at.x, at.z);
    for (const enemy of this.enemies.enemiesInRadius(at, radius)) {
      if (enemy.airHeight > 4) continue;
      const near = 1 - 0.3 * Math.min(1, distanceXZ(enemy.pos, at) / radius);
      this.strikeWith(enemy, cfg.bolt * near, 'heavy', 'skybolt');
      _dir.set(enemy.pos.x - at.x, 0, enemy.pos.z - at.z);
      if (_dir.lengthSq() < 0.01) _dir.set(0, 0, 1);
      if (enemy.alive) this.enemies.react(enemy, _dir.normalize(), 0.5, 2, 0.6);
    }
    this.world.damageDestruction(at, 2, (this.pilgrim?.stats.spellPower ?? 0) * cfg.bolt * 0.8, { heavy: true, color: 0xbfe9ff, craterRadius: 1.25, craterDepth: 0.4, spare: this.footing() });
    this.audio.cue('skybolt_strike', { at });
    this.shake(0.42, 0.45);
    this.combatKick(4);
    if (wet) this.showPlayerStatus('THE WATER CARRIES IT');
  }

  /** A blow of a skill that is no longer running. */
  private strikeWith(enemy: Enemy, power: number, weight: HitWeight, source: string): void {
    if (!enemy.alive || !this.pilgrim) return;
    const rolled = this.rollDamage(this.pilgrim.stats.spellPower * power);
    this.applyHit(enemy, rolled.damage, rolled.crit, source, weight);
    if (this.lastBlade?.id === 'skybolt') this.lastBlade.hits++;
  }

  /** #160: the weapon has left the hand and is coming back to it. */
  protected get weaponAway(): boolean {
    return this.spear !== null;
  }

  private recoverSpear(): void {
    this.elements.end(this.spear?.shot ?? null);
    this.spear = null;
    if (this.inHand) this.inHand.visible = this.pilgrim?.carries('spear') ?? false;
    this.inHand = null;
    if (this.likeness) this.likeness.root.visible = false;
  }

  // ---- Heron Vault -------------------------------------------------------------------------

  private aimVault(aim: THREE.Vector3): void {
    const h = FAMILIES.heron;
    const p = this.playerPos;
    const locked = this.lockTarget?.alive ? this.lockTarget : null;
    let over: Enemy | null = locked && distanceXZ(locked.pos, p) <= h.range + locked.radius ? locked : null;
    let best: number = h.pick;
    if (!over) {
      for (const enemy of this.enemies.all) {
        if (!enemy.alive) continue;
        const d = distanceXZ(enemy.pos, aim) - enemy.radius;
        if (d >= best) continue;
        best = d;
        over = enemy;
      }
    }
    petalLanding(p, aim, over ? { x: over.pos.x, z: over.pos.z, radius: over.radius } : null, _to, h.past + 0.6);
    this.spot.set(THREE.MathUtils.clamp(_to.x, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x), 0, THREE.MathUtils.clamp(_to.z, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax));
    this.vaultOver = over;
    this.vaultFrom = p.y;
    if (this.blade) this.blade.yaw = Math.atan2(this.spot.x - p.x, this.spot.z - p.z);
    this.fireHint('heron', 'Heron Vault. You land a spear’s length behind them, where the point does most. Walls are no higher than you are.', 4600);
  }

  /** How high the leap has to go to pass over what is raised on the way (at mid-leap; more for a wall near either end). */
  private vaultClears(from: number): number {
    const p = this.playerPos;
    let need = 0;
    for (let i = 1; i < 16; i++) {
      const u = i / 16;
      const x = p.x + (this.spot.x - p.x) * u;
      const z = p.z + (this.spot.z - p.z) * u;
      const wall = this.elements.cover.near(x, z, 0.6);
      if (!wall) continue;
      const s = wall.segments[wall.segment];
      need = Math.max(need, (s.y + s.height * s.rise + 0.35 - from) / (4 * u * (1 - u)));
    }
    return Math.min(FAMILIES.heron.most, need);
  }

  private updateVault(b: Running): void {
    const h = FAMILIES.heron;
    const p = this.playerPos;
    if (b.phase === 'tell') {
      if (this.beat === 0 && b.t > 0.14) {
        this.beat = 1;
        heronPlant(this.vfx.matter, p.x + Math.sin(b.yaw) * 1.1, p.y, p.z + Math.cos(b.yaw) * 1.1);
        heronBiteGround(this.vfx.matter, p.x + Math.sin(b.yaw) * 1.1, p.y, p.z + Math.cos(b.yaw) * 1.1, b.yaw);
      }
      if (b.t < h.plant) return;
      this.rush(distanceXZ(p, this.spot), h.air, b.yaw);
      this.airborne = true;
      this.airY = p.y;
      this.jumpFromY = -Infinity;
      const tall = this.vaultOver ? Math.max(0, this.vaultOver.model.height - 2) : 0;
      this.leap = { t: 0, dur: h.air, height: Math.max(h.height + Math.min(4, tall), this.vaultClears(p.y)), from: p.y, to: this.world.groundAt(this.spot.x, this.spot.z, this.vaultFrom + 0.6) };
      heronLeap(this.vfx.matter, p.x, p.y, p.z, b.yaw);
      this.mage.rig?.tip?.getWorldPosition(this.vaultTip);
      this.audio.cue('heron_leap', { at: p });
      this.phase('move');
      return;
    }
    if (b.phase !== 'move') return;
    // Over the top the body comes round to face them.
    const over = this.vaultOver;
    if (this.airborne && this.mage.rig?.tip) heronStreak(this.vfx.matter, this.vaultTip, this.mage.rig.tip.getWorldPosition(_a));
    if (over?.alive && b.t > h.air * 0.45) b.yaw = Math.atan2(over.pos.x - p.x, over.pos.z - p.z);
    if (this.airborne) return;
    this.dash = null;
    if (this.lastBlade) this.lastBlade.travelled = distanceXZ(this.from, p);
    this.edge ??= this.elements.takeUp(p.x, p.z, p.x, p.z);
    this.blow(h.damage);
    const ux = Math.sin(b.yaw);
    const uz = Math.cos(b.yaw);
    _a.set(p.x + ux * 0.4, p.y, p.z + uz * 0.4);
    _b.set(p.x + ux * (h.reach - h.halfWidth * 0.5), p.y, p.z + uz * (h.reach - h.halfWidth * 0.5));
    heronLand(this.vfx.matter, p.x, p.y, p.z, b.yaw, h.reach);
    this.audio.cue('heron_land', { at: p });
    for (const enemy of this.enemies.enemiesAlongLine(_a, _b, h.halfWidth)) if (enemy.airHeight < 2.5) this.pointed(enemy, h.damage, h.reach, 'heavy', 'heron');
    this.clip(_a.set(p.x + ux * 3, p.y + 1, p.z + uz * 3), 1.3, h.damage * 0.4);
    this.strikeCover('heron', b.yaw, 3, 1.5);
    this.shake(0.22, 0.3);
    this.combatKick(2.8);
    this.endBlade();
  }

  // ---- time -----------------------------------------------------------------------------------

  protected override updateBladeArts(dt: number): void {
    super.updateBladeArts(dt);
    if (!this.pilgrim || this.mode !== 'playing') return;
    this.updateSpear(dt);
    this.meltSpikes(dt);
  }

  protected override resetBladeArts(): void {
    super.resetBladeArts();
    if (this.spear) this.recoverSpear();
    this.stream = null;
    this.spikes.length = 0;
    this.vaultOver = null;
  }

  /** Harness surface (`__aurelith.families`). */
  debugFamilies(): { state: () => { spear: { phase: string; t: number; x: number; y: number; z: number; host: number | null } | null; inHand: boolean; spikes: number } } {
    return {
      state: () => ({
        spear: this.spear ? { phase: this.spear.phase, t: this.spear.t, x: this.spear.pos.x, y: this.spear.pos.y, z: this.spear.pos.z, host: this.spear.host?.id ?? null } : null,
        inHand: this.inHand === null,
        spikes: this.spikes.filter((s) => s.active).length,
      }),
    };
  }
}
