import { dice } from '../combat/damage';
import type { EffectChip } from '../ui/EffectRow';
import * as THREE from 'three';
import { CORONA, CoronaRhythm } from '../combat/BlackCorona';
import { HUNDREDFOLD, pickHundredfoldTargets, scheduleHundredfold } from '../combat/hundredfold';
import { CHARGE_THRESHOLD, type ChargeSpell, type PathPoint } from '../game/aimShapes';
import { copyShotPath, createShotPath, pathAtParam, pathEnd, pathHalfWidth, pathPointAt, pathStart, truncatePath, type ShotPath, type TravelSpell } from '../game/aimPath';
import type { CutBlade } from '../destruction/cutBlade';
import type { Enemy, HitWeight } from '../game/Enemies';
import { LOCOMOTION } from '../game/Locomotion';
import { SPELLS } from '../game/content';
import type { SpellId } from '../game/types';
import { Afterimages } from '../visuals/Afterimages';
import { sunSurface, tickMaterial } from '../visuals/vfx/kit/materials';
import { rand } from './rng';
import { gustOff, gustTrail } from '../visuals/vfx/arts/windArts';
import { cannonTorrent, dawnbringerLand, moonfangFlight } from '../visuals/vfx/arts/matterArts';
import { STEP_STEEL, sheatheStar, stepCut, stepLine } from '../visuals/vfx/arts/steelArts';
import type { Shot } from '../combat/elements/clash';
import { ActionVerbs } from './ActionVerbs';

/**
 * Anime Arts I (#25): Moonfang Crescent, Hundredfold Step, Black Corona,
 * Solar Cannon and Dawnbringer Sphere. Each art is paid and cooled down by
 * the shared cast paths (`castSpell` / `executeChargedSpell`); this layer adds
 * the gameplay, the travelling/persistent effects (updated per frame without
 * allocation) and the Black Corona rhythm on basic and combo blows.
 */

/** #107: Moonfang is plain light. */
const MOON = { core: 0xffffff, mid: 0xfff4d6, edge: 0xe0b060 };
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
  path: ShotPath;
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
  /** #96: the height it points at, and its flight this frame. */
  y: number;
  path: ShotPath;
  ratio: number;
  tick: number;
  carve: number;
  fx: number;
  burn: number;
  perTick: number;
  /** Where it is melting now, and how often it has bitten there. */
  biteX: number;
  biteZ: number;
  bites: number;
  first: boolean;
  /** #77: share of its length the beam reaches (a wall or a skill holds it up). */
  reach: number;
}

interface SphereFlight {
  path: ShotPath;
  to: THREE.Vector3;
  t: number;
  duration: number;
  radius: number;
  ratio: number;
  /** #110: Rising Sun is the same sun, heavier and faster. */
  art: 'dawnbringer' | 'risingsun';
  power: number;
  /** #77: met by a wall or another skill on the way, it goes off there. */
  shot: Shot | null;
}

function basicSource(source: string): boolean {
  return source === 'basic';
}

function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + THREE.MathUtils.clamp(d, -maxStep, maxStep);
}

/** #114: how far the two suns break the world: the blast (m), the shockwave after it (shares of the blast), the breaks round the rim. */
const SUN_BLAST = { base: 13, perCharge: 5, wave: 1.7, breaks: 8 } as const;

export class AnimeArts extends ActionVerbs {
  protected readonly corona = new CoronaRhythm();
  protected readonly crescents: Crescent[] = [];
  /** #26: protected so the Warden clash can hold and shorten the beam. */
  protected cannon: CannonState | null = null;
  protected sphere: SphereFlight | null = null;
  protected sphereMesh: THREE.Mesh | null = null;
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
    if (spell === 'hundredfold' && pilgrim.abilityUnlocked('hundredfold') && pilgrim.cooldowns.hundredfold <= 0) {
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
    const path = this.skillShotPath;
    if (spell === 'moonfang') {
      this.performAbility(ratio >= CHARGE_THRESHOLD.moonfang ? 'moonfang_charged' : 'moonfang', () => this.fireMoonfang(ratio, path));
    } else if (spell === 'cannon') {
      this.performAbility('cannon', () => this.fireCannon(ratio, path));
    } else if (spell === 'dawnbringer') {
      this.performAbility('dawnbringer', () => this.fireDawnbringer(ratio, path));
    } else {
      super.fireChargedArt(spell, ratio, aimed);
    }
  }

  /** The Hollow an art flies at when there was no cursor to aim it: the marked one. */
  private markedEnemy(): Enemy | null {
    if (this.frozenAim) return null;
    return this.uncursored();
  }

  /** #96: the dawnbringer leaves the raised hands and lands a sphere's height over the spot. */
  protected override pathOrigin(spell: TravelSpell, ratio: number, aim: PathPoint, out: PathPoint): PathPoint {
    if (spell !== 'dawnbringer') return super.pathOrigin(spell, ratio, aim, out);
    out.x = this.playerPos.x;
    out.y = this.playerPos.y + 2.6 + sphereRadius(ratio);
    out.z = this.playerPos.z;
    return out;
  }

  protected override shapeAim(spell: TravelSpell, ratio: number, aim: PathPoint): void {
    if (spell !== 'dawnbringer') return super.shapeAim(spell, ratio, aim);
    // Never a sun on the hero's own head: at least 6 m out on level ground.
    const dx = aim.x - this.playerPos.x;
    const dz = aim.z - this.playerPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 6 && this.playerPos.y - aim.y < 4) {
      const fx = d > 0.01 ? dx / d : Math.sin(this.playerFacing);
      const fz = d > 0.01 ? dz / d : Math.cos(this.playerFacing);
      aim.x = this.playerPos.x + fx * 6;
      aim.z = this.playerPos.z + fz * 6;
      aim.y = this.world.heightAt(aim.x, aim.z);
    }
    // The sphere's centre stops above the surface it breaks on.
    aim.y += sphereRadius(ratio) * 0.6;
  }

  /** Harness (#96): where the travelling effects are this frame. */
  protected liveEffects(): Array<{ kind: string; x: number; y: number; z: number }> {
    const out: Array<{ kind: string; x: number; y: number; z: number }> = [];
    for (const c of this.crescents) out.push({ kind: 'moonfang', ...pathPointAt(c.path, Math.min(c.length, c.t * c.speed), { x: 0, y: 0, z: 0 }) });
    if (this.sphere && this.sphereMesh) {
      const at = this.sphereMesh.position;
      out.push({ kind: 'dawnbringer', x: at.x, y: at.y, z: at.z });
    }
    if (this.cannon) out.push({ kind: 'cannon', ...pathEnd(this.cannon.path, { x: 0, y: 0, z: 0 }) });
    return out;
  }

  // ---- Moonfang Crescent ---------------------------------------------------

  protected fireMoonfang(ratio: number, committed: ShotPath | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const charged = ratio >= CHARGE_THRESHOLD.moonfang;
    const path = committed ?? this.buildShot('moonfang', ratio, this.shotAim(this.markedEnemy()));
    this.lastShot = { spell: 'moonfang', path };
    const line = this.pathLine(path);
    const origin = line[0];
    const end = line[line.length - 1];
    _dir.set(end.x - origin.x, 0, end.z - origin.z);
    if (_dir.lengthSq() < 0.01) _dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    _dir.normalize();
    this.playerFacing = Math.atan2(_dir.x, _dir.z);
    const length = path.length;
    const speed = charged ? 90 : 80;
    const span = 11 + 9 * THREE.MathUtils.clamp(ratio, 0, 1);
    const halfWidth = pathHalfWidth('moonfang', charged, ratio);
    const damage = pilgrim.stats.spellPower * (2.75 + 2.3 * ratio);
    // #107: a light skill now: no ink over the screen, however long it was held.
    const weight: HitWeight = 'heavy';

    // #77: a wide wave: walls it doesn't cut stop it, hostile skills weaken it.
    const wave = this.elements.launch('moonfang', origin, end, length / speed, halfWidth, ratio, 'wave');
    this.elements.sweepLine('moonfang', wave, origin, end, halfWidth, length / speed);
    this.crescents.push({ path, speed, span, t: 0, spawn: 0, charged, shot: wave, length });
    // The cut line left hanging in the air.
    const cut = this.pathPoints(path, 12);
    this.vfx.kit.ribbon('trail', cut, cut.length, { width: charged ? 0.12 : 0.08, duration: 0.9, reveal: (length / speed) / 1.2, erode: 0.55, taper: false, ...MOON, intensity: 1.1 });
    this.vfx.streakBurst(origin, MOON.mid, 0.7, 5);

    // Damage follows the crescent: each victim when the fang reaches it.
    for (const { enemy, along } of this.pathEnemies(path, halfWidth)) {
      this.scheduler.schedule(along / speed, () => {
        const carried = this.elements.at(wave, along);
        if (!this.pilgrim || this.mode !== 'playing' || !enemy.alive || carried <= 0) return;
        const rolled = this.rollDamage(damage * carried);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'moonfang', weight);
      });
    }
    // The world: the trench and every slice, segment by segment as it passes near the ground.
    const segments = Math.ceil(length / 7.5);
    const cutDepth = 0.55 + 0.75 * ratio;
    const from = { x: this.playerPos.x, z: this.playerPos.z };
    // #102: the cut is the crescent's: upright, as tall as it, through rock only when it has grown.
    const blade: CutBlade = { roll: Math.PI / 2, top: span * 0.9, rock: charged };
    if (path.end === 'surface' && !charged) {
      const hit = pathEnd(path, { x: 0, y: 0, z: 0 });
      this.scheduler.schedule(length / speed, () => {
        if (!this.pilgrim || this.mode !== 'playing' || this.elements.at(wave, length - 0.5) <= 0) return;
        const flat = Math.hypot(end.x - origin.x, end.z - origin.z) || 1;
        this.world.scratch(hit.x, hit.z, (end.x - origin.x) / flat, (end.z - origin.z) / flat, blade.top);
        this.vfx.matter.dustRing(hit.x, this.world.heightAt(hit.x, hit.z), hit.z, 1.6, 0xb08a62, 9);
      });
    }
    for (let k = 0; k < segments; k++) {
      const a = pathPointAt(path, (length * k) / segments, { x: 0, y: 0, z: 0 });
      const b = pathPointAt(path, (length * (k + 1)) / segments, { x: 0, y: 0, z: 0 });
      if (a.y - this.world.heightAt(a.x, a.z) > 3 && b.y - this.world.heightAt(b.x, b.z) > 3) continue;
      const seg = [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
      this.scheduler.schedule((length * k) / segments / speed, () => {
        if (!this.pilgrim || this.mode !== 'playing' || this.elements.at(wave, (length * k) / segments) <= 0) return;
        this.world.slicePath(seg, 0.35, from, null, blade);
        this.world.damageDestructionPath(seg, 0.8 + 0.7 * ratio, damage * 0.6, { heavy: true, color: MOON.mid, cutDepth, spare: this.footing() });
      });
    }
    this.castKind = 'beam';
    this.castTimer = 0.55;
    this.shake(charged ? 0.42 : 0.22, charged ? 0.6 : 0.34);
    this.combatKick(charged ? 6 : 3.2);
    this.fovKick = Math.min(9, this.fovKick + (charged ? 4 : 2));
  }

  private updateCrescents(dt: number): void {
    for (let i = this.crescents.length - 1; i >= 0; i--) {
      const c = this.crescents[i];
      c.t += dt;
      if (c.shot?.dead) c.length = Math.min(c.length, c.shot.travelled);
      const travelled = Math.min(c.length, c.t * c.speed);
      const p = pathPointAt(c.path, travelled, _on);
      const ahead = pathPointAt(c.path, travelled + 0.5, _ahead);
      const behind = pathPointAt(c.path, travelled - 0.5, _behind);
      c.spawn -= dt;
      if (c.spawn <= 0 && travelled < c.length) {
        c.spawn = 0.028;
        // The fang rides the path: its foot a little under it, never under the ground.
        const foot = Math.max(this.world.heightAt(p.x, p.z), p.y - 1.1);
        const yaw = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
        moonfangFlight(this.vfx.matter, p.x, foot, p.z, yaw, c.span, c.charged);
      }
      if (travelled >= c.length) {
        const y = this.world.heightAt(p.x, p.z) + 1;
        if (p.y < y + 2) this.vfx.matter.dustRing(p.x, y - 1, p.z, c.span * 0.16, 0xa88f6c, 10);
        this.crescents.splice(i, 1);
      }
    }
  }

  // ---- Hundredfold Step -----------------------------------------------------

  private castHundredfold(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    // The one the player marked first, then whoever is near.
    const targets = pickHundredfoldTargets(this.playerPos, this.enemies.all, this.markedEnemy());
    if (targets.length === 0) return;
    const home = this.playerPos.clone();
    const homeFacing = this.playerFacing;
    const damage = pilgrim.stats.spellPower * 4.6;
    const color = STEP_STEEL;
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
        _pts[0].copy(prev);
        _pts[1].set(x, this.playerPos.y, z);
        stepLine(this.vfx.matter, _pts[0], _pts[1]);
        gustOff(this.vfx.matter, this.vfx.kit, prev.x, prev.y, prev.z, Math.atan2(x - prev.x, z - prev.z), i === 0 ? 1.3 : 1);
        gustTrail(this.vfx.matter, this.vfx.kit, _pts[0], _pts[1], 1, targets.length > 3 ? 4 : 6);
        this.vfx.matter.smokeTrail(x, this.playerPos.y, z, _dir.x, _dir.z, 0.8);
        this.vfx.matter.dustRing(x, this.playerPos.y, z, 0.5, 0x9c8560, 6, 0.9);
        this.fovKick = Math.min(9, this.fovKick + 2.2);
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
        stepLine(this.vfx.matter, prev, home);
        gustTrail(this.vfx.matter, this.vfx.kit, prev, home, 1.1, 7);
        this.vfx.matter.smokeTrail(home.x, home.y, home.z, home.x - prev.x > 0 ? 1 : -1, 0, 0.8);
        this.blinkTo(home.x, home.z, homeFacing);
      },
      sheathe: () => {
        record.sheatheAt = this.scheduler.time;
        if (!this.pilgrim) return;
        this.mage.perform('hundredfold_sheathe');
        const grip = this.mage.rig?.tip?.parent;
        sheatheStar(this.vfx.matter, grip ? grip.getWorldPosition(_a) : _a.copy(this.playerPos).setY(this.playerPos.y + 1), this.playerFacing);
        this.audio.cue('hundredfold_sheathe', { at: this.playerPos });
        this.showPlayerStatus('…');
      },
      cut: (i) => {
        const enemy = targets[i];
        record.cutTimes.push(this.scheduler.time);
        stepCut(this.vfx.matter, cuts[i].a, cuts[i].b);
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

  protected spawnGhost(color: number): void {
    if (!this.afterimages) {
      this.afterimages = new Afterimages(this.scene, this.mage.root, LOCOMOTION.dash.ghosts, LOCOMOTION.dash.ghostLife);
      this.disposers.push(() => this.afterimages?.dispose());
    }
    this.afterimages.spawn(color);
  }

  protected blinkTo(x: number, z: number, facing: number): void {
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
    if (this.corona.active) this.coronaRhythmTick(enemy);
    return killed;
  }

  protected override critChance(): number {
    return super.critChance() + (this.corona.active ? CORONA.critBonus : 0);
  }

  protected override effects(out: EffectChip[]): void {
    super.effects(out);
    const c = this.corona;
    if (c.active) out.push({ id: 'corona', ring: c.activeTimer / CORONA.activeDuration, text: `${Math.ceil(c.activeTimer)}` });
    // The Coronas struck in time: each widens the next one's moment.
    if (c.stacks > 0) out.push({ id: 'corona', ring: c.buffTimer / CORONA.buffDuration, text: `×${c.stacks}`, hot: true });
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
  protected coronaRhythmTick(enemy: Enemy): void {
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

  protected fireCannon(ratio: number, committed: ShotPath | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const path = committed ?? this.buildShot('cannon', ratio, this.shotAim(this.markedEnemy()));
    // The live path turns with the beam; the record keeps the one it opened with.
    this.lastShot = { spell: 'cannon', path: copyShotPath(path, createShotPath()) };
    const aim = pathEnd(path, _on);
    const yaw = Math.atan2(aim.x - this.playerPos.x, aim.z - this.playerPos.z);
    const dist = Math.hypot(aim.x - this.playerPos.x, aim.z - this.playerPos.z);
    const total = pilgrim.stats.spellPower * (3.05 + 1.5 * ratio);
    this.cannon = { t: 0, duration: 3, yaw, dist, y: aim.y, path, ratio, tick: 0, carve: 0, fx: 0, burn: 0, perTick: total / 20, first: true, biteX: Infinity, biteZ: Infinity, bites: 0, reach: 1 };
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
    // Steer slowly toward the cursor: around, out and up or down (#96).
    const locked = this.uncursored();
    if (locked || this.aimPoint) {
      const goal = this.shotAim(locked, _goal);
      const wantYaw = Math.atan2(goal.x - this.playerPos.x, goal.z - this.playerPos.z);
      c.yaw = turnToward(c.yaw, wantYaw, 0.8 * dt);
      const wantDist = Math.min(46, Math.hypot(goal.x - this.playerPos.x, goal.z - this.playerPos.z));
      c.dist += THREE.MathUtils.clamp(wantDist - c.dist, -7 * dt, 7 * dt);
      c.y += THREE.MathUtils.clamp(goal.y - c.y, -6 * dt, 6 * dt);
    }
    this.playerFacing = c.yaw;
    _goal.x = this.playerPos.x + Math.sin(c.yaw) * c.dist;
    _goal.z = this.playerPos.z + Math.cos(c.yaw) * c.dist;
    _goal.y = c.y;
    const path = this.buildShot('cannon', c.ratio, _goal, c.path);
    truncatePath(path, c.reach);
    const s = pathStart(path, _on);
    const from = _a.set(s.x, s.y, s.z);
    const e = pathEnd(path, _on);
    const hit = _b.set(e.x, e.y, e.z);
    // It melts what it touches: the ground, or the rock it ends on.
    const low = hit.y - this.world.heightAt(hit.x, hit.z) < 1.5;
    const touching = low || path.end === 'surface';
    const kit = this.vfx.kit;
    c.fx -= dt;
    if (c.fx <= 0) {
      c.fx = 0.045;
      cannonTorrent(this.vfx.matter, kit, this.pathLine(path), c.ratio, low);
    }
    // Damage ticks along the beam; the touch point melts a trench.
    c.tick -= dt;
    if (c.tick <= 0) {
      c.tick = 0.15;
      const weight: HitWeight = c.first && c.ratio >= 0.98 ? 'cataclysm' : 'heavy';
      c.first = false;
      // #77: the whole beam is tried again each tick: what holds it up burns away.
      const whole = this.buildShot('cannon', c.ratio, _goal, _wholePath);
      const end = pathEnd(whole, _on);
      c.reach = this.elements.beam('cannon', from, _c.set(end.x, end.y, end.z), 0.9, c.ratio).t;
      for (const { enemy } of this.pathEnemies(path, pathHalfWidth('cannon', false, 0))) {
        const rolled = this.rollDamage(c.perTick);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'cannon', weight);
      }
      const scar = this.pathScar(path);
      if (scar) this.world.damageDestructionLine(scar.from, scar.to, 1.2, c.perTick * 0.6, { color: SUN.mid, pushX: Math.sin(c.yaw) * 3, pushZ: Math.cos(c.yaw) * 3 });
      this.shake(0.06, 0.12);
    }
    c.carve -= dt;
    // Three bites melt a spot down; more would only pile its rim higher.
    if (Math.hypot(hit.x - c.biteX, hit.z - c.biteZ) > 1.1) {
      c.biteX = hit.x;
      c.biteZ = hit.z;
      c.bites = 0;
    }
    if (c.carve <= 0 && touching) {
      c.carve = 0.22;
      this.elements.mark('cannon', hit, 1.9);
      if (c.bites < 3) {
        c.bites++;
        this.world.damageDestruction(hit, 1.8, c.perTick, { color: 0xff7a2a, craterRadius: 1.6 + c.ratio * 0.6, craterDepth: 0.9 + c.ratio * 0.5, spare: this.footing() });
      }
    }
  }

  // ---- Dawnbringer Sphere -----------------------------------------------------

  protected fireDawnbringer(ratio: number, committed: ShotPath | null): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const path = committed ?? this.buildShot('dawnbringer', ratio, this.shotAim(this.markedEnemy()));
    this.lastShot = { spell: 'dawnbringer', path };
    this.throwSun('dawnbringer', path, ratio, 9, 1);
  }

  /** #110: the greataxe's sun, full grown. */
  protected sendSun(art: 'risingsun', path: ShotPath, speed: number, power: number): void {
    this.throwSun(art, path, 1, speed, power);
  }

  private throwSun(art: SphereFlight['art'], path: ShotPath, ratio: number, speed: number, power: number): void {
    const radius = sphereRadius(ratio);
    const s = pathStart(path, _on);
    const from = new THREE.Vector3(s.x, s.y, s.z);
    const e = pathEnd(path, _on);
    const to = new THREE.Vector3(e.x, e.y, e.z);
    this.playerFacing = Math.atan2(to.x - from.x, to.z - from.z);
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    this.sphere = { path, to, t: 0, duration: Math.max(art === 'risingsun' ? 0.85 : 1.1, dist / speed), radius, ratio, art, power, shot: this.elements.follow(art, from, Math.min(2.4, radius), ratio) };
    const mesh = this.ensureSphere();
    mesh.visible = true;
    mesh.position.copy(from);
    mesh.scale.setScalar(radius);
    this.gloomLevel = Math.max(this.gloomLevel, 0.7 * ratio);
  }

  protected override warmArts(): void {
    super.warmArts();
    this.ensureSphere();
  }

  private ensureSphere(): THREE.Mesh {
    if (!this.sphereMesh) {
      const geometry = new THREE.SphereGeometry(1, 40, 24);
      const material = sunSurface();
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

  /** #110: a sun that is not thrown yet, hanging where it is told. */
  protected showSun(at: THREE.Vector3, radius: number): void {
    const mesh = this.ensureSphere();
    mesh.visible = true;
    mesh.position.copy(at);
    mesh.scale.setScalar(radius);
    mesh.rotation.y = this.elapsed * 0.8;
    if (this.sphereMat) tickMaterial(this.sphereMat, this.elapsed);
  }

  protected hideSun(): void {
    if (!this.sphere && this.sphereMesh) this.sphereMesh.visible = false;
    this.gathered = 0;
  }

  /** The day darkens while light is gathered (0–1). */
  protected gatherLight(u: number): void {
    this.gathered = u;
  }

  private gathered = 0;

  private updateSphere(dt: number): void {
    const s = this.sphere;
    const mesh = this.sphereMesh;
    if (!s || !mesh) return;
    s.t += dt;
    const u = Math.min(1, s.t / s.duration);
    // A slow, heavy arc: rises a little, then falls onto the mark.
    const at = pathAtParam(s.path, u, _on);
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.y += dt * 0.8;
    if (this.sphereMat) tickMaterial(this.sphereMat, this.elapsed);
    const { x, y, z } = mesh.position;
    for (let n = dt * 60; n > Math.random(); n--) {
      const a = Math.random() * Math.PI * 2;
      const r = s.radius * 0.72;
      this.vfx.matter.fireTrail(x + Math.cos(a) * r, y + (Math.random() - 0.5) * r * 1.6, z + Math.sin(a) * r, s.radius * 0.75, 'sun');
    }
    this.vfx.matter.light(x, y - s.radius * 0.6, z, 0xffb866, 9 * s.radius, s.radius * 6, 0.12);
    if (this.elements.carry(s.shot, mesh.position)) {
      if (u < 1) return;
    } else s.to.copy(mesh.position);
    // It breaks on the ground beneath where the flight ends.
    s.to.y = Math.max(this.world.heightAt(s.to.x, s.to.z), s.to.y - s.radius * 0.6);
    this.elements.end(s.shot);
    this.sphere = null;
    mesh.visible = false;
    this.dawnbringerImpact(s);
  }

  private dawnbringerImpact(s: SphereFlight): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing') return;
    const center = s.to;
    const blast = SUN_BLAST.base + SUN_BLAST.perCharge * s.ratio;
    const damage = pilgrim.stats.spellPower * (7 + 4 * s.ratio) * s.power;
    this.elements.blast(s.art, center, blast, s.ratio);
    let hits = 0;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      const d = Math.hypot(enemy.pos.x - center.x, enemy.pos.z - center.z);
      if (d > blast + enemy.radius) continue;
      const falloff = 1 - 0.4 * THREE.MathUtils.clamp(d / blast, 0, 1);
      const rolled = this.rollDamage(damage * falloff);
      this.applyHit(enemy, rolled.damage, rolled.crit, s.art, 'cataclysm');
      hits++;
    }
    if (hits === 0) this.events.emit('land', { source: s.art, point: center.clone() });
    this.world.damageDestruction(center, blast, damage, {
      heavy: true,
      color: DAWN.mid,
      craterRadius: center.y - this.world.heightAt(center.x, center.z) < 5 ? blast * 0.86 : 0,
      craterDepth: 4.5 + 3 * s.ratio,
    });
    this.world.breakRock(center, blast * 0.8);
    this.world.debrisStorm(center.x, center.z, blast, 48);
    this.sunShockwave(center.clone(), blast, damage);
    const kit = this.vfx.kit;
    const y = center.y;
    dawnbringerLand(this.vfx.matter, kit, center.x, y, center.z, blast);
    this.feedback?.impact('cataclysm', center);
    if (hits === 0) this.audio.cue(s.art, { at: center, part: 'impact' });
    this.shake(0.95, 1.1);
    this.combatKick(9);
    this.gloomLevel = 0;
  }

  /** #114: a moment later it runs on outward: whatever still stands goes down, and the rim breaks open. */
  private sunShockwave(center: THREE.Vector3, blast: number, damage: number): void {
    const reach = blast * SUN_BLAST.wave;
    const turn = rand() * Math.PI * 2;
    this.scheduler.schedule(0.22, () => {
      if (!this.pilgrim || this.mode !== 'playing') return;
      this.world.damageDestruction(center, reach, damage * 0.5, { heavy: true, color: DAWN.mid });
      this.vfx.kit.distort(center.x, center.y + 1, center.z, 1);
      this.shake(0.6, 0.7);
      for (const enemy of this.enemies.all) {
        const d = Math.hypot(enemy.pos.x - center.x, enemy.pos.z - center.z);
        if (!enemy.alive || d <= blast + enemy.radius || d > reach + enemy.radius) continue;
        const rolled = this.rollDamage(damage * 0.25);
        this.applyHit(enemy, rolled.damage, rolled.crit, 'dawnbringer', 'medium');
        _dir.set(enemy.pos.x - center.x, 0, enemy.pos.z - center.z).normalize();
        if (enemy.alive) this.enemies.react(enemy, _dir, 1.4, 5, 0.8);
      }
    });
    for (let i = 0; i < SUN_BLAST.breaks; i++) {
      const a = turn + (i / SUN_BLAST.breaks) * Math.PI * 2;
      const x = center.x + Math.cos(a) * blast * 1.12;
      const z = center.z + Math.sin(a) * blast * 1.12;
      this.scheduler.schedule(0.3 + i * 0.05, () => {
        if (!this.pilgrim || this.mode !== 'playing') return;
        const at = new THREE.Vector3(x, this.world.heightAt(x, z), z);
        this.world.damageDestruction(at, 3.4, damage * 0.3, { heavy: true, color: 0xff8a3a, craterRadius: 3, craterDepth: 1.2, spare: this.footing() });
        this.world.breakRock(at.clone().setY(at.y + 2), 3.5, this.footing());
        this.vfx.matter.fireBurst(at.x, at.y, at.z, 2, 'sun');
      });
    }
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
    if (this.gathered > 0) {
      gloom = this.gloomLevel = this.gathered * 0.8;
      this.gathered = 0;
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
    /** Blows without the ±10 % roll, to weigh skills. */
    evenRolls: (on: boolean) => void;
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
      evenRolls: (on) => {
        dice.even = on;
      },
      face: (yaw) => {
        this.playerFacing = yaw;
        this.mage.root.rotation.y = yaw;
      },
    };
  }
}

/** Radius of the gathered sun (m). */
function sphereRadius(ratio: number): number {
  return (4 + 8 * THREE.MathUtils.clamp(ratio, 0, 1)) / 2;
}

const _on: PathPoint = { x: 0, y: 0, z: 0 };
const _ahead: PathPoint = { x: 0, y: 0, z: 0 };
const _behind: PathPoint = { x: 0, y: 0, z: 0 };
const _goal: PathPoint = { x: 0, y: 0, z: 0 };
const _wholePath = createShotPath();
