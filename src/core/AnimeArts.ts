import * as THREE from 'three';
import { CORONA, CoronaRhythm } from '../combat/BlackCorona';
import { HUNDREDFOLD, pickHundredfoldTargets, scheduleHundredfold } from '../combat/hundredfold';
import { CHARGE_THRESHOLD, type ChargeSpell } from '../game/aimShapes';
import type { Enemy, HitWeight } from '../game/Enemies';
import { LOCOMOTION } from '../game/Locomotion';
import { SPELLS } from '../game/content';
import type { SpellId } from '../game/types';
import { Afterimages } from '../visuals/Afterimages';
import { fresnelShell, tickMaterial } from '../visuals/vfx/kit/materials';
import type { Shot } from '../combat/elements/clash';
import { ActionVerbs } from './ActionVerbs';

/**
 * Anime Arts I (#25): Moonfang Crescent, Hundredfold Step, Black Corona,
 * Solar Cannon and Dawnbringer Sphere. Each art is paid and cooled down by
 * the shared cast paths (`castSpell` / `executeChargedSpell`); this layer adds
 * the gameplay, the travelling/persistent effects (updated per frame without
 * allocation) and the Black Corona rhythm on basic and combo blows.
 */

const MOON = { core: 0xffffff, mid: 0xe6ddff, edge: 0x7a52ff };
const SUN = { core: 0xffffff, mid: 0xffe08a, edge: 0xff8a2a };
const DAWN = { core: 0xffffff, mid: 0xfff0c2, edge: 0xffb347 };
const CRIMSON = { core: 0xffd0d4, mid: 0xff2a3c, edge: 0x5a0010 };
const AETHER = 0x9ff6e7;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

interface Crescent {
  ox: number;
  oz: number;
  dx: number;
  dz: number;
  length: number;
  speed: number;
  span: number;
  t: number;
  spawn: number;
  charged: boolean;
  /** #77: the wave as the clash rules see it; it ends where that was stopped. */
  shot: Shot | null;
}

export interface CannonState {
  t: number;
  duration: number;
  yaw: number;
  dist: number;
  ratio: number;
  tick: number;
  carve: number;
  fx: number;
  burn: number;
  perTick: number;
  first: boolean;
  /** #77: share of its length the beam reaches (a wall or a skill holds it up). */
  reach: number;
}

interface SphereFlight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  radius: number;
  ratio: number;
  /** #77: met by a wall or another skill on the way, it goes off there. */
  shot: Shot | null;
}

function basicSource(source: string): boolean {
  return source === 'basic' || source.startsWith('combo:');
}

function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + THREE.MathUtils.clamp(d, -maxStep, maxStep);
}

export class AnimeArts extends ActionVerbs {
  protected readonly corona = new CoronaRhythm();
  private readonly crescents: Crescent[] = [];
  /** #26: protected so the Warden clash can hold and shorten the beam. */
  protected cannon: CannonState | null = null;
  private sphere: SphereFlight | null = null;
  private sphereMesh: THREE.Mesh | null = null;
  private sphereMat: THREE.ShaderMaterial | null = null;
  private gloomLevel = 0;
  private moteTimer = 0;
  private hundredfoldBusy = false;
  private coronaTick: HTMLDivElement | null = null;
  /** Harness: the per-target hit times of the last Hundredfold Step (scheduler clock). */
  private lastHundredfold: { targets: number; cutTimes: number[]; sheatheAt: number; reappearAt: number } | null = null;

  // ---- cast hooks -----------------------------------------------------------

  protected override castSpell(spell: Exclude<SpellId, 'bolt'>): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || (spell !== 'hundredfold' && spell !== 'corona')) {
      if (this.cannon && spell !== 'cannon') this.stopCannon();
      super.castSpell(spell);
      return;
    }
    if (spell === 'hundredfold' && pilgrim.abilityUnlocked('hundredfold') && this.tidalTimer <= 0 && pilgrim.cooldowns.hundredfold <= 0) {
      if (this.hundredfoldBusy) return;
      if (pickHundredfoldTargets(this.playerPos, this.enemies.all).length === 0) {
        this.audio.ui();
        this.showPlayerStatus('NO HOLLOW IN REACH');
        return;
      }
    }
    const before = pilgrim.cooldowns[spell];
    super.castSpell(spell);
    if (!(before <= 0 && pilgrim.cooldowns[spell] > 0)) return; // refused (cost, lock, tide…)
    if (spell === 'hundredfold') this.castHundredfold();
    else this.castCorona();
  }

  protected override executeChargedSpell(spell: ChargeSpell, ratio: number): boolean {
    if (spell === 'cannon' && ratio < CHARGE_THRESHOLD.cannon) {
      // Released before 0.8 s: the sun was not gathered. Nothing is spent.
      this.audio.ui();
      this.showPlayerStatus('GATHER LONGER');
      return false;
    }
    if (this.cannon && spell !== 'cannon') this.stopCannon();
    return super.executeChargedSpell(spell, ratio);
  }

  protected override fireChargedArt(spell: ChargeSpell, ratio: number, aimed: THREE.Vector3 | null): void {
    // Fix the aim when the art is released, not when its pose reaches the release marker.
    const aim = aimed ?? this.aimPoint?.clone() ?? null;
    if (spell === 'moonfang') {
      this.performAbility(ratio >= CHARGE_THRESHOLD.moonfang ? 'moonfang_charged' : 'moonfang', () => this.fireMoonfang(ratio, aim));
    } else if (spell === 'cannon') {
      this.performAbility('cannon', () => this.fireCannon(ratio, aim));
    } else if (spell === 'dawnbringer') {
      this.performAbility('dawnbringer', () => this.fireDawnbringer(ratio, aim));
    } else {
      super.fireChargedArt(spell, ratio, aim);
    }
  }

  /** Aim point for a charged art: the skill-shot point, the lock, the cursor or ahead. */
  private artAim(spell: Exclude<SpellId, 'bolt'>, aimed: THREE.Vector3 | null, range: number): THREE.Vector3 {
    if (aimed) return aimed.clone();
    const locked = this.lockTarget?.alive ? this.lockTarget : this.selectedEnemy?.alive ? this.selectedEnemy : null;
    if (locked) return locked.pos.clone();
    return this.getAimTarget(spell, range);
  }

  // ---- Moonfang Crescent ---------------------------------------------------

  protected fireMoonfang(ratio: number, aimed: THREE.Vector3 | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const charged = ratio >= CHARGE_THRESHOLD.moonfang;
    const aim = this.artAim('moonfang', aimed, 60);
    _dir.set(aim.x - this.playerPos.x, 0, aim.z - this.playerPos.z);
    if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    _dir.normalize();
    this.playerFacing = Math.atan2(_dir.x, _dir.z);
    const length = charged ? 90 : 60;
    const speed = charged ? 90 : 80;
    const span = 12 + 28 * THREE.MathUtils.clamp(ratio, 0, 1);
    const halfWidth = 1.6 + 1.8 * ratio;
    const damage = pilgrim.stats.spellPower * (2.75 + 2.3 * ratio);
    const weight: HitWeight = charged ? 'cataclysm' : 'heavy';
    const origin = this.playerPos.clone();
    const end = origin.clone().addScaledVector(_dir, length);
    const dx = _dir.x;
    const dz = _dir.z;

    // #77: a wide wave: walls it doesn't cut stop it, hostile skills weaken it.
    const wave = this.elements.launch('moonfang', _a.set(origin.x, origin.y + 1.1, origin.z), _b.set(end.x, this.world.heightAt(end.x, end.z) + 1.1, end.z), length / speed, halfWidth, ratio, 'wave');
    this.elements.markLine('moonfang', origin, end, halfWidth);
    this.crescents.push({ ox: origin.x, oz: origin.z, dx, dz, length, speed, span, t: 0, spawn: 0, charged, shot: wave });
    // The cut line left hanging in the air.
    const h = 1.3;
    _pts[0].set(origin.x + dx * 1.5, this.world.heightAt(origin.x, origin.z) + h, origin.z + dz * 1.5);
    _pts[1].set(end.x, this.world.heightAt(end.x, end.z) + h, end.z);
    this.vfx.kit.ribbon('trail', _pts, 2, { width: charged ? 0.32 : 0.18, duration: 1.9, reveal: (length / speed) / 1.9, erode: 0.55, taper: false, ...MOON, intensity: 2.6 });
    this.vfx.streakBurst(_a.set(origin.x, origin.y + 1.1, origin.z), MOON.mid, charged ? 1.4 : 0.9, 8);

    // Damage follows the crescent: each victim when the fang reaches it.
    const from = _a.set(origin.x, origin.y + 1, origin.z);
    const to = _b.set(end.x, end.y + 1, end.z);
    for (const enemy of this.enemies.enemiesAlongLine(from, to, halfWidth)) {
      const along = (enemy.pos.x - origin.x) * dx + (enemy.pos.z - origin.z) * dz;
      this.scheduler.schedule(Math.max(0, along) / speed, () => {
        const carried = this.elements.at(wave, along);
        if (!this.pilgrim || this.mode !== 'playing' || !enemy.alive || carried <= 0) return;
        const rolled = this.rollDamage(damage * carried);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'moonfang', weight);
      });
    }
    // The world: the trench and every slice, segment by segment as it passes.
    const segments = Math.ceil(length / 7.5);
    const cutDepth = 0.55 + 0.75 * ratio;
    for (let k = 0; k < segments; k++) {
      const t0 = k / segments;
      const t1 = (k + 1) / segments;
      const seg = [
        { x: origin.x + dx * length * t0, z: origin.z + dz * length * t0 },
        { x: origin.x + dx * length * t1, z: origin.z + dz * length * t1 },
      ];
      this.scheduler.schedule((length * t0) / speed, () => {
        if (!this.pilgrim || this.mode !== 'playing' || this.elements.at(wave, length * t0) <= 0) return;
        this.world.slicePath(seg, 0.35, { x: origin.x, z: origin.z });
        this.world.damageDestructionPath(seg, 1.1 + 0.8 * ratio, damage * 0.6, { heavy: true, color: MOON.mid, cutDepth, spare: this.footing() });
      });
    }
    this.castKind = 'beam';
    this.castTimer = 0.55;
    this.shake(charged ? 0.42 : 0.22, charged ? 0.6 : 0.34);
    this.combatKick(charged ? 6 : 3.2);
    if (charged) this.feedback?.impact('cataclysm', origin);
    else this.impactFrame('heavy', '#e6ddff');
    this.fovKick = Math.min(9, this.fovKick + (charged ? 4 : 2));
  }

  private updateCrescents(dt: number): void {
    const kit = this.vfx.kit;
    for (let i = this.crescents.length - 1; i >= 0; i--) {
      const c = this.crescents[i];
      c.t += dt;
      if (c.shot?.dead) c.length = Math.min(c.length, c.shot.travelled);
      const travelled = Math.min(c.length, c.t * c.speed);
      c.spawn -= dt;
      if (c.spawn <= 0 && travelled < c.length) {
        c.spawn = 0.028;
        const s = c.span / 1.82;
        const fx = c.ox + c.dx * travelled;
        const fz = c.oz + c.dz * travelled;
        const ground = this.world.heightAt(fx, fz);
        const yaw = Math.atan2(c.dx, c.dz);
        const cx = fx - c.dx * s * 0.92;
        const cz = fz - c.dz * s * 0.92;
        const cy = ground + c.span * 0.42;
        kit.spawn('arc', { x: cx, y: cy, z: cz, yaw, roll: 1.2, from: [s, 1, s], to: [s * 1.05, 1, s * 1.05], duration: 0.12, erode: 0.5, ...MOON, intensity: c.charged ? 1.45 : 1.3 });
        // A thin white leading rim.
        kit.spawn('arc', { x: cx + c.dx * 0.3, y: cy, z: cz + c.dz * 0.3, yaw, roll: 1.2, from: [s * 1.02, 1, s * 1.02], to: [s * 1.06, 1, s * 1.06], duration: 0.08, erode: 0.35, core: 0xffffff, mid: 0xffffff, edge: MOON.mid, intensity: 1.7 });
      }
      if (travelled >= c.length) {
        const ex = c.ox + c.dx * c.length;
        const ez = c.oz + c.dz * c.length;
        const y = this.world.heightAt(ex, ez) + 1;
        kit.spawn('ring', { x: ex, y, z: ez, normal: _dir.set(c.dx, 0, c.dz), from: c.span * 0.1, to: c.span * 0.45, duration: 0.5, erode: 0.35, ...MOON, intensity: 2 });
        this.crescents.splice(i, 1);
      }
    }
  }

  // ---- Hundredfold Step -----------------------------------------------------

  private castHundredfold(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const targets = pickHundredfoldTargets(this.playerPos, this.enemies.all);
    if (targets.length === 0) return;
    const home = this.playerPos.clone();
    const homeFacing = this.playerFacing;
    const damage = pilgrim.stats.spellPower * 4.6;
    const color = AETHER;
    this.hundredfoldBusy = true;
    pilgrim.invuln = Math.max(pilgrim.invuln, HUNDREDFOLD.invuln);
    this.stopChase('cast');
    this.cancelCharge();
    this.performAbility('hundredfold', () => undefined);
    const record = { targets: targets.length, cutTimes: [] as number[], sheatheAt: -1, reappearAt: -1 };
    this.lastHundredfold = record;
    const cuts: Array<{ a: THREE.Vector3; b: THREE.Vector3 }> = targets.map(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3() }));
    let prev = home.clone();
    scheduleHundredfold(this.scheduler, targets.length, {
      blink: (i) => {
        const enemy = targets[i];
        if (!this.pilgrim || this.mode !== 'playing') return;
        // Land just past the target, on the far side from where we came.
        _dir.set(enemy.pos.x - prev.x, 0, enemy.pos.z - prev.z);
        if (_dir.lengthSq() < 0.01) _dir.set(0, 0, 1);
        _dir.normalize();
        const r = enemy.radius + 1.1;
        const x = enemy.pos.x + _dir.x * r;
        const z = enemy.pos.z + _dir.z * r;
        this.spawnGhost(color);
        this.blinkTo(x, z, Math.atan2(enemy.pos.x - x, enemy.pos.z - z));
        _pts[0].set(prev.x, prev.y + 1.1, prev.z);
        _pts[1].set(x, this.playerPos.y + 1.1, z);
        this.vfx.kit.ribbon('trail', _pts, 2, { width: 0.5, duration: 0.32, reveal: 0.25, erode: 0.4, core: 0xffffff, mid: color, edge: 0x2f8f8a, intensity: 2.2 });
        this.vfx.streakBurst(_a.set(x, this.playerPos.y + 1, z), color, 0.8, 6);
        this.fovKick = Math.min(9, this.fovKick + 1.2);
        // The cut that will appear: a diagonal through the body, remembered now.
        const top = enemy.pos.y + enemy.model.height * 0.9;
        const side = i % 2 === 0 ? 1 : -1;
        cuts[i].a.set(enemy.pos.x - _dir.z * 1.2 * side, top, enemy.pos.z + _dir.x * 1.2 * side);
        cuts[i].b.set(enemy.pos.x + _dir.z * 1.2 * side, enemy.pos.y + 0.2, enemy.pos.z - _dir.x * 1.2 * side);
        prev = new THREE.Vector3(x, this.playerPos.y, z);
        this.audio.cue('hundredfold', { at: this.playerPos, part: 'release', gain: 0.7 });
      },
      reappear: () => {
        record.reappearAt = this.scheduler.time;
        if (!this.pilgrim) return;
        this.spawnGhost(color);
        _pts[0].set(prev.x, prev.y + 1.1, prev.z);
        _pts[1].set(home.x, home.y + 1.1, home.z);
        this.vfx.kit.ribbon('trail', _pts, 2, { width: 0.5, duration: 0.3, reveal: 0.25, erode: 0.4, core: 0xffffff, mid: color, edge: 0x2f8f8a, intensity: 2.2 });
        this.blinkTo(home.x, home.z, homeFacing);
      },
      sheathe: () => {
        record.sheatheAt = this.scheduler.time;
        if (!this.pilgrim) return;
        this.mage.perform('hundredfold_sheathe');
        this.audio.cue('hundredfold_sheathe', { at: this.playerPos });
        this.showPlayerStatus('…');
      },
      cut: (i) => {
        const enemy = targets[i];
        record.cutTimes.push(this.scheduler.time);
        _pts[0].copy(cuts[i].a);
        _pts[1].copy(cuts[i].b);
        this.vfx.kit.ribbon('trail', _pts, 2, { width: 0.22, duration: 0.7, reveal: 0.05, erode: 0.35, taper: false, core: 0xffffff, mid: 0xffffff, edge: color, intensity: 3.2 });
        if (!this.pilgrim || this.mode !== 'playing' || !enemy.alive) return;
        const rolled = this.rollDamage(damage);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'hundredfold', 'heavy');
      },
      afterCut: () => {
        this.hundredfoldBusy = false;
        this.shake(0.34, 0.45);
        this.combatKick(4.5);
        this.showPlayerStatus('HUNDREDFOLD');
      },
    });
  }

  private spawnGhost(color: number): void {
    if (!this.afterimages) {
      this.afterimages = new Afterimages(this.scene, this.mage.root, LOCOMOTION.dash.ghosts, LOCOMOTION.dash.ghostLife);
      this.disposers.push(() => this.afterimages?.dispose());
    }
    this.afterimages.spawn(color);
  }

  private blinkTo(x: number, z: number, facing: number): void {
    this.playerPos.set(x, this.world.heightAt(x, z), z);
    this.mage.root.position.copy(this.playerPos);
    this.playerFacing = facing;
    this.dash = null;
    this.moveTarget = null;
    this.resetLocomotion();
  }

  // ---- Black Corona -----------------------------------------------------------

  private castCorona(): void {
    this.corona.activate();
    this.performAbility('corona', () => {
      const kit = this.vfx.kit;
      const p = this.playerPos;
      kit.spawn('ring', { x: p.x, y: p.y + 0.1, z: p.z, from: 0.6, to: 4.2, duration: 0.6, erode: 0.35, ...CRIMSON, intensity: 2.2, spin: 4 });
      kit.spawn('sigil', { x: p.x, y: p.y + 0.06, z: p.z, from: 1.6, to: 2.4, duration: 0.9, erode: 0.4, ...CRIMSON, intensity: 1.8, spin: -2 });
      this.vfx.streakBurst(_a.set(p.x, p.y + 1.1, p.z), CRIMSON.mid, 1, 8);
    });
    this.showPlayerStatus('BLACK CORONA · 6 s');
    this.fireHint('corona', 'Strike again the instant a blow lands. The sun goes black.', 5200);
  }

  protected override attackPress(): void {
    super.attackPress();
    if (!this.pilgrim?.abilityUnlocked('corona')) return;
    if (this.corona.press(this.elapsed)) this.coronaEarned();
  }

  protected override applyHit(enemy: Enemy, amount: number, crit: boolean, source: string, weight: HitWeight): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || !basicSource(source) || !pilgrim.abilityUnlocked('corona')) {
      return super.applyHit(enemy, amount, crit, source, weight);
    }
    let blackCorona = false;
    if (this.corona.consume()) {
      blackCorona = true;
      amount = (amount / (crit ? pilgrim.stats.critMultiplier : 1)) * CORONA.critMult;
      crit = true;
    }
    const killed = super.applyHit(enemy, amount, crit, source, blackCorona ? 'heavy' : weight);
    if (blackCorona) this.coronaBlow(enemy);
    if (this.corona.contact(this.elapsed)) this.coronaEarned();
    this.coronaRhythmTick(enemy);
    return killed;
  }

  private coronaEarned(): void {
    this.coronaTickEl().classList.add('is-earned');
  }

  /** A Black Corona lands: black-and-crimson arcs, red sparks, a 2-frame inverted frame. */
  private coronaBlow(enemy: Enemy): void {
    const at = _c.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.55, enemy.pos.z);
    const kit = this.vfx.kit;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random();
      _pts[0].copy(at);
      _pts[1].set(at.x + Math.sin(a) * 1.4, at.y + (Math.random() - 0.3) * 1.6, at.z + Math.cos(a) * 1.4);
      _pts[2].set(at.x + Math.sin(a + 0.4) * 2.6, at.y + (Math.random() - 0.5) * 2.2, at.z + Math.cos(a + 0.4) * 2.6);
      kit.ribbon('bolt', _pts, 3, { width: 0.2, jitter: 0.25, duration: 0.24, erode: 0.3, ...CRIMSON, intensity: 2.8 });
    }
    kit.spawn('ring', { x: at.x, y: at.y, z: at.z, normal: _dir.subVectors(this.camera.position, at).normalize(), from: 0.4, to: 3, duration: 0.3, erode: 0.3, ...CRIMSON, intensity: 2.6 });
    this.vfx.streakBurst(at, CRIMSON.mid, 1.1, 12);
    this.feedback?.impact('corona', at);
    this.audio.cue('corona', { at, part: 'impact' });
    this.showPlayerStatus(this.corona.stacks > 1 ? `BLACK CORONA ×${this.corona.stacks}` : 'BLACK CORONA');
    this.coronaTickEl().classList.remove('is-earned');
  }

  /** The rhythm tick: a ring on the target that closes over the window. */
  private coronaRhythmTick(enemy: Enemy): void {
    const el = this.coronaTickEl();
    _c.set(enemy.pos.x, enemy.pos.y + enemy.model.height * 0.6, enemy.pos.z).project(this.camera);
    if (_c.z > 1) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    el.style.transform = `translate(${rect.left + (_c.x * 0.5 + 0.5) * rect.width}px, ${rect.top + (-_c.y * 0.5 + 0.5) * rect.height}px)`;
    el.style.setProperty('--corona-window', `${Math.round(this.corona.window * 1000)}ms`);
    el.classList.remove('is-ticking');
    void el.offsetWidth;
    el.classList.add('is-ticking');
  }

  private coronaTickEl(): HTMLDivElement {
    if (!this.coronaTick) {
      const el = document.createElement('div');
      el.className = 'corona-tick';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      this.coronaTick = el;
      this.disposers.push(() => el.remove());
    }
    return this.coronaTick;
  }

  // ---- Solar Cannon -----------------------------------------------------------

  protected fireCannon(ratio: number, aimed: THREE.Vector3 | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const aim = this.artAim('cannon', aimed, 46);
    const yaw = Math.atan2(aim.x - this.playerPos.x, aim.z - this.playerPos.z);
    const dist = THREE.MathUtils.clamp(Math.hypot(aim.x - this.playerPos.x, aim.z - this.playerPos.z), 10, 46);
    const total = pilgrim.stats.spellPower * (3.05 + 1.5 * ratio);
    this.cannon = { t: 0, duration: 3, yaw, dist, ratio, tick: 0, carve: 0, fx: 0, burn: 0, perTick: total / 20, first: true, reach: 1 };
    this.playerFacing = yaw;
    if (ratio >= 0.98) this.feedback?.impact('cataclysm', this.playerPos);
    else this.impactFrame('heavy', '#ffe08a');
    this.shake(0.2 + ratio * 0.3, 0.4);
    this.combatKick(3 + ratio * 4);
    this.fireHint('cannon', 'Move the cursor slowly: the beam follows. It melts what it touches.', 5200);
  }

  protected stopCannon(): void {
    if (!this.cannon) return;
    this.cannon = null;
    this.audio.chargeStop(false);
  }

  private updateCannon(dt: number): void {
    const c = this.cannon;
    if (!c) return;
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing') {
      this.stopCannon();
      return;
    }
    c.t += dt;
    if (c.t >= c.duration) {
      this.stopCannon();
      return;
    }
    // Steer slowly toward the cursor (or the lock).
    const locked = this.lockTarget?.alive ? this.lockTarget.pos : null;
    const goal = locked ?? this.aimPoint;
    if (goal) {
      const wantYaw = Math.atan2(goal.x - this.playerPos.x, goal.z - this.playerPos.z);
      c.yaw = turnToward(c.yaw, wantYaw, 0.8 * dt);
      const wantDist = THREE.MathUtils.clamp(Math.hypot(goal.x - this.playerPos.x, goal.z - this.playerPos.z), 10, 46);
      c.dist += THREE.MathUtils.clamp(wantDist - c.dist, -7 * dt, 7 * dt);
    }
    this.playerFacing = c.yaw;
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(_a);
    const px = this.playerPos.x + Math.sin(c.yaw) * c.dist * c.reach;
    const pz = this.playerPos.z + Math.cos(c.yaw) * c.dist * c.reach;
    const hit = _b.set(px, this.world.heightAt(px, pz) + 0.2, pz);
    const dx = hit.x - from.x;
    const dy = hit.y - from.y;
    const dz = hit.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    const pitch = Math.asin(THREE.MathUtils.clamp(-dy / Math.max(0.01, len), -1, 1));
    const kit = this.vfx.kit;
    c.fx -= dt;
    if (c.fx <= 0) {
      c.fx = 0.045;
      const w = 0.9 + c.ratio * 0.9;
      kit.spawn('beam', { x: from.x, y: from.y, z: from.z, yaw: c.yaw, pitch, from: [w, w, len], to: [w * 1.15, w * 1.15, len], duration: 0.1, erode: 0.6, ...SUN, intensity: 2.4 });
      kit.spawn('beam', { x: from.x, y: from.y, z: from.z, yaw: c.yaw, pitch, from: [w * 0.35, w * 0.35, len], to: [w * 0.4, w * 0.4, len], duration: 0.08, erode: 0.5, core: 0xffffff, mid: 0xffffff, edge: SUN.mid, intensity: 3 });
    }
    c.burn -= dt;
    if (c.burn <= 0) {
      c.burn = 0.12;
      kit.spawn('plume', { x: hit.x, y: hit.y - 0.2, z: hit.z, yaw: Math.random() * Math.PI * 2, from: [1.6, 0.3, 1.6], to: [2, 2.6 + c.ratio * 1.6, 2], duration: 0.5, erode: 0.3, core: 0xfff3c0, mid: 0xff9a3a, edge: 0xc2381a, intensity: 2.2 });
      kit.spawn('ring', { x: hit.x, y: hit.y, z: hit.z, from: 0.5, to: 2.6, duration: 0.3, erode: 0.3, ...SUN, intensity: 2 });
    }
    // Damage ticks along the beam; the touch point melts a trench.
    c.tick -= dt;
    if (c.tick <= 0) {
      c.tick = 0.15;
      const weight: HitWeight = c.first && c.ratio >= 0.98 ? 'cataclysm' : 'heavy';
      c.first = false;
      // #77: the whole beam is tried again each tick: what holds it up burns away.
      const fx = this.playerPos.x + Math.sin(c.yaw) * c.dist;
      const fz = this.playerPos.z + Math.cos(c.yaw) * c.dist;
      c.reach = this.elements.beam('cannon', from, _c.set(fx, this.world.heightAt(fx, fz) + 0.2, fz), 0.9, c.ratio).t;
      for (const enemy of this.enemies.enemiesAlongLine(from, hit, 1.5)) {
        const rolled = this.rollDamage(c.perTick);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'cannon', weight);
      }
      this.world.damageDestructionLine(from, hit, 1.2, c.perTick * 0.6, { color: SUN.mid, pushX: Math.sin(c.yaw) * 3, pushZ: Math.cos(c.yaw) * 3 });
      this.shake(0.06, 0.12);
    }
    c.carve -= dt;
    if (c.carve <= 0) {
      c.carve = 0.22;
      this.elements.mark('cannon', hit, 1.9);
      this.world.damageDestruction(hit, 1.8, c.perTick, { color: 0xff7a2a, craterRadius: 1.6 + c.ratio * 0.6, craterDepth: 0.9 + c.ratio * 0.5, spare: this.footing() });
      kit.spawn('crack', { x: hit.x, y: hit.y - 0.15, z: hit.z, yaw: Math.random() * Math.PI * 2, from: 2.6, to: 2.8, duration: 2.4, erode: 0.2, core: 0xfff0b0, mid: 0xff7a2a, edge: 0x8a1a08, intensity: 2.3 });
    }
  }

  // ---- Dawnbringer Sphere -----------------------------------------------------

  protected fireDawnbringer(ratio: number, aimed: THREE.Vector3 | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const aim = this.artAim('dawnbringer', aimed, 30);
    const d = Math.hypot(aim.x - this.playerPos.x, aim.z - this.playerPos.z);
    const dist = THREE.MathUtils.clamp(d, 6, 30);
    const k = d > 0.01 ? dist / d : 0;
    const tx = d > 0.01 ? this.playerPos.x + (aim.x - this.playerPos.x) * k : this.playerPos.x + Math.sin(this.playerFacing) * dist;
    const tz = d > 0.01 ? this.playerPos.z + (aim.z - this.playerPos.z) * k : this.playerPos.z + Math.cos(this.playerFacing) * dist;
    const radius = (4 + 8 * THREE.MathUtils.clamp(ratio, 0, 1)) / 2;
    this.playerFacing = Math.atan2(tx - this.playerPos.x, tz - this.playerPos.z);
    const from = this.playerPos.clone().add(_a.set(0, 2.6 + radius, 0));
    const to = new THREE.Vector3(tx, this.world.heightAt(tx, tz), tz);
    this.sphere = { from, to, t: 0, duration: Math.max(1.1, dist / 9), radius, ratio, shot: this.elements.follow('dawnbringer', from, Math.min(2.4, radius), ratio) };
    const mesh = this.ensureSphere();
    mesh.visible = true;
    mesh.position.copy(from);
    mesh.scale.setScalar(radius);
    this.gloomLevel = Math.max(this.gloomLevel, 0.7 * ratio);
  }

  private ensureSphere(): THREE.Mesh {
    if (!this.sphereMesh) {
      const geometry = new THREE.SphereGeometry(1, 40, 24);
      const material = fresnelShell({ core: 0xffffff, mid: 0xfff0c2, edge: 0xffb347, intensity: 2.2, power: 1.6, fill: 0.85 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.sphereMesh = mesh;
      this.sphereMat = material;
      this.disposers.push(() => {
        mesh.removeFromParent();
        geometry.dispose();
        material.dispose();
      });
    }
    return this.sphereMesh;
  }

  private updateSphere(dt: number): void {
    const s = this.sphere;
    const mesh = this.sphereMesh;
    if (!s || !mesh) return;
    s.t += dt;
    const u = Math.min(1, s.t / s.duration);
    // A slow, heavy arc: rises a little, then falls onto the mark.
    mesh.position.lerpVectors(s.from, _a.copy(s.to).setY(s.to.y + s.radius * 0.6), u);
    mesh.position.y += Math.sin(u * Math.PI) * 3;
    mesh.rotation.y += dt * 0.8;
    if (this.sphereMat) tickMaterial(this.sphereMat, this.elapsed);
    if (Math.random() < dt * 14) {
      this.vfx.kit.spawn('orb', { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z, from: s.radius * 0.9, to: s.radius * 1.25, duration: 0.3, erode: 0.4, ...DAWN, intensity: 1.4, opacity: 0.6 });
    }
    if (this.elements.carry(s.shot, mesh.position)) {
      if (u < 1) return;
    } else s.to.set(mesh.position.x, this.world.heightAt(mesh.position.x, mesh.position.z), mesh.position.z);
    this.elements.end(s.shot);
    this.sphere = null;
    mesh.visible = false;
    this.dawnbringerImpact(s);
  }

  private dawnbringerImpact(s: SphereFlight): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing') return;
    const center = s.to;
    const blast = 10 + 3 * s.ratio;
    const damage = pilgrim.stats.spellPower * (4.7 + 3 * s.ratio);
    this.elements.blast('dawnbringer', center, blast, s.ratio);
    let hits = 0;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const d = Math.hypot(enemy.pos.x - center.x, enemy.pos.z - center.z);
      if (d > blast + enemy.radius) continue;
      const falloff = 1 - 0.4 * THREE.MathUtils.clamp(d / blast, 0, 1);
      const rolled = this.rollDamage(damage * falloff);
      this.applyHit(enemy, rolled.damage, rolled.crit, 'dawnbringer', 'cataclysm');
      hits++;
    }
    this.world.damageDestruction(center, blast, damage, {
      heavy: true,
      color: DAWN.mid,
      craterRadius: 10 + 2 * s.ratio,
      craterDepth: 3.2 + 2 * s.ratio,
    });
    this.world.debrisStorm(center.x, center.z, blast, 32);
    const kit = this.vfx.kit;
    const y = center.y;
    kit.spawn('disc', { x: center.x, y: y + 0.4, z: center.z, from: blast * 0.8, to: blast * 2.4, duration: 0.2, erode: 0.1, core: 0xffffff, mid: 0xffffff, edge: DAWN.mid, intensity: 2.6 });
    kit.spawn('dome', { x: center.x, y, z: center.z, from: blast * 0.3, to: blast * 1.3, duration: 1.1, erode: 0.25, ...DAWN, intensity: 1.4 });
    kit.spawn('ring', { x: center.x, y: y + 0.2, z: center.z, from: blast * 0.4, to: blast * 2.2, duration: 0.9, erode: 0.35, ...DAWN, intensity: 2.2 });
    kit.spawn('ring', { x: center.x, y: y + 0.15, z: center.z, from: blast * 0.2, to: blast * 1.4, duration: 0.6, delay: 0.1, erode: 0.3, core: 0xffffff, mid: 0xffffff, edge: DAWN.mid, intensity: 2.4 });
    kit.spawn('crack', { x: center.x, y: y + 0.05, z: center.z, yaw: Math.random() * Math.PI * 2, from: blast * 2.2, to: blast * 2.4, duration: 3.6, erode: 0.15, ...DAWN, intensity: 2.4 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.random() * 0.6;
      const r = blast * (0.25 + Math.random() * 0.4);
      kit.spawn('plume', { x: center.x + Math.sin(a) * r, y, z: center.z + Math.cos(a) * r, yaw: Math.random() * Math.PI * 2, from: [blast * 0.3, 0.3, blast * 0.3], to: [blast * 0.36, blast * (0.9 + Math.random() * 0.5), blast * 0.36], duration: 1.2, delay: i * 0.05, erode: 0.3, ...DAWN, intensity: 2.2 });
    }
    kit.distort(center.x, y + 1, center.z, 1);
    this.feedback?.impact('cataclysm', center);
    if (hits === 0) this.audio.cue('dawnbringer', { at: center, part: 'impact' });
    this.shake(0.95, 1.1);
    this.combatKick(9);
    this.gloomLevel = 0;
  }

  // ---- per frame -------------------------------------------------------------

  protected updateAnimeArts(dt: number): void {
    this.corona.update(dt);
    this.updateCrescents(dt);
    this.updateCannon(dt);
    this.updateSphere(dt);
    // Dawnbringer's gathering: the light drains toward the raised hands.
    const gathering = this.chargeState.active && this.chargeState.spell === 'dawnbringer';
    let gloom = this.sphere ? this.gloomLevel : 0;
    if (gathering) {
      const r = this.chargeState.ratio;
      gloom = 0.7 * r;
      this.gloomLevel = gloom;
      this.moteTimer -= dt;
      if (this.moteTimer <= 0) {
        this.moteTimer = 0.05;
        this.mage.root.updateMatrixWorld(true);
        const hands = this.mage.staffOrb.getWorldPosition(_b);
        const a = Math.random() * Math.PI * 2;
        const d = 12 + Math.random() * 14;
        const mx = this.playerPos.x + Math.sin(a) * d;
        const mz = this.playerPos.z + Math.cos(a) * d;
        _pts[0].set(mx, this.world.heightAt(mx, mz) + 0.3 + Math.random() * 9, mz);
        _pts[1].copy(hands);
        this.vfx.kit.ribbon('trail', _pts, 2, { width: 0.14 + r * 0.12, duration: 0.42, reveal: 0.75, erode: 0.5, ...DAWN, intensity: 2 });
      }
    }
    const shown = THREE.MathUtils.damp(this.lastGloom, gloom, gloom > this.lastGloom ? 6 : 3, dt);
    this.lastGloom = shown < 1e-3 ? 0 : shown;
    this.world.setGloom(this.lastGloom, gathering ? this.chargeState.ratio : 0);
  }

  private lastGloom = 0;

  /** Drop every running art (run reset, death, title). */
  protected resetAnimeArts(): void {
    this.crescents.length = 0;
    this.cannon = null;
    this.sphere = null;
    // Built with the run, not on the first cast: no GPU allocation mid-fight.
    this.ensureSphere().visible = false;
    this.gloomLevel = 0;
    this.lastGloom = 0;
    this.world.setGloom(0, 0);
    this.corona.reset();
    this.hundredfoldBusy = false;
  }

  /** Harness surface (`__aurelith.arts`). */
  debugArts(): {
    state: () => {
      crescents: number;
      cannon: { t: number; yaw: number; dist: number } | null;
      aim: { x: number; z: number } | null;
      sphere: { t: number; duration: number; radius: number } | null;
      corona: { window: number; stacks: number; pending: number; active: number; count: number; lastContact: number; now: number };
      hundredfold: { targets: number; cutTimes: number[]; sheatheAt: number; reappearAt: number } | null;
      gloom: number;
    };
    coronaPress: () => boolean;
    resetCorona: () => void;
    /** Turn the hero to face a yaw (rad, atan2(x, z)). */
    face: (yaw: number) => void;
    /** Focus cost of an ability. */
    cost: (id: string) => number;
    /** The hero's critical-hit multiplier (balance maths). */
    critMultiplier: () => number;
  } {
    return {
      state: () => ({
        crescents: this.crescents.length,
        cannon: this.cannon ? { t: this.cannon.t, yaw: this.cannon.yaw, dist: this.cannon.dist } : null,
        aim: this.aimPoint ? { x: this.aimPoint.x, z: this.aimPoint.z } : null,
        sphere: this.sphere ? { t: this.sphere.t, duration: this.sphere.duration, radius: this.sphere.radius } : null,
        corona: {
          window: this.corona.window,
          stacks: this.corona.stacks,
          pending: this.corona.pending,
          active: this.corona.activeTimer,
          count: this.corona.count,
          lastContact: Number.isFinite(this.corona.lastContact) ? this.corona.lastContact : -1,
          now: this.elapsed,
        },
        hundredfold: this.lastHundredfold ? { ...this.lastHundredfold, cutTimes: [...this.lastHundredfold.cutTimes] } : null,
        gloom: this.lastGloom,
      }),
      coronaPress: () => this.corona.press(this.elapsed),
      resetCorona: () => this.corona.reset(),
      cost: (id) => SPELLS[id as SpellId]?.cost ?? 0,
      critMultiplier: () => this.pilgrim?.stats.critMultiplier ?? 1,
      face: (yaw) => {
        this.playerFacing = yaw;
        this.mage.root.rotation.y = yaw;
      },
    };
  }
}
