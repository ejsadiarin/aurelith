import { PARRY_STYLES, type ParryVfx } from '../combat/parryStyles';
import * as THREE from 'three';
import { AttackBuffer } from '../combat/attackBuffer';
import { LOCK_BREAK, cycleLockTarget, pickLockTarget, type LockCandidate } from '../combat/Targeting';
import { FAMILY } from '../game/builds';
import type { Enemy } from '../game/Enemies';
import { Afterimages } from '../visuals/Afterimages';
import { LOCOMOTION } from '../game/Locomotion';
import { AttackMove, type ChaseEnd } from './AttackMove';
import { PLAYER_BOUNDS, dampAngle, distanceXZ } from './GameSupport';
import type { ActionId } from '../combat/abilityAnims';
import { keyLabel } from './bindings';

/**
 * Action-combat verbs (#15): lock-on, the evade (#87) with its perfect dodge
 * (witch time), the buffered basic attack (#86), the flight dive strike and parry.
 *
 * Poise breaks (2 s stagger, 1.3× damage) live in EnemyManager; this layer
 * only drives the hero's side.
 */

/** How the one evade (#87) looks: magic flickers, blades and bow roll or dash through smoke. */
type EvadeStyle = 'flicker' | 'roll' | 'smoke';
interface Evade { anim: ActionId; style: EvadeStyle; duration: number }

const FLICKER: Evade = { anim: 'blink', style: 'flicker', duration: 0.14 };
const ROLL: Evade = { anim: 'roll', style: 'roll', duration: 0.36 };
/** Blades take these in turn. Every evade covers `LOCOMOTION.dash.distance`. */
const BLADE_EVADES: readonly Evade[] = [
  { anim: 'dash_low', style: 'smoke', duration: 0.16 },
  ROLL,
  { anim: 'dash_guard', style: 'smoke', duration: 0.16 },
  { anim: 'vault', style: 'roll', duration: 0.36 },
];

export const VERBS = {
  iframes: 0.25,
  /** A dodge started at most this long before a blow lands is perfect. */
  perfect: 0.12,
  witchTime: 1.2,
  witchScale: 0.3,
  parryWindow: 0.18,
  parryCooldown: 0.45,
  parryFocus: 22,
} as const;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _lockAim = new THREE.Vector3();
const _candidates: LockCandidate[] = [];

export interface VerbsSnapshot {
  lock: number | null;
  attack: { swings: number; buffered: number; clip: string | null; held: boolean };
  selected: number | null;
  dodge: { cooldown: number; iframes: number; age: number; perfects: number; dodges: number; anim: string | null };
  witch: number;
  parry: { window: number; cooldown: number; parries: number; style: ParryVfx | null };
  critArmed: boolean;
  dives: number;
}

export class ActionVerbs extends AttackMove {
  protected lockTarget: Enemy | null = null;
  private readonly buffer = new AttackBuffer();
  private swings = 0;
  /** #69: the attack key is down: attack again as soon as the weapon allows. */
  private attackHeld = false;
  /** #69: the buffered press came from the attack key, so it is decided again when it fires. */
  private bufferedKey = false;

  private bladeEvades = 0;
  private lastEvade: string | null = null;
  private dodgeIframes = 0;
  private dodgeAge = Number.POSITIVE_INFINITY;
  private readonly dodgeOrigin = new THREE.Vector3();
  private dodgeCount = 0;
  protected perfectCount = 0;

  protected witchTimer = 0;
  private critArmed = false;

  private parryWindowTimer = 0;
  private parryCooldown = 0;
  protected parryCount = 0;
  /** #65: the last parry's VFX style (harness). */
  protected lastParryVfx: ParryVfx | null = null;

  private dives = 0;

  private reticle: HTMLDivElement | null = null;

  // ---- time ---------------------------------------------------------------

  /** World time scale (perfect-dodge witch time); the hero always runs at 1×. */
  protected worldTimeScale(): number {
    return this.witchTimer > 0 ? VERBS.witchScale : 1;
  }

  /** Per frame while playing (hero time). */
  protected updateVerbs(dt: number): void {
    this.dodgeIframes = Math.max(0, this.dodgeIframes - dt);
    this.dodgeAge += dt;
    this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.witchTimer > 0) {
      this.witchTimer = Math.max(0, this.witchTimer - dt);
      if (this.witchTimer === 0) this.renderer.domElement.classList.remove('witch-time');
    }

    // A press made during cooldown fires the moment the hero is ready (#86).
    this.buffer.update(dt);
    if (this.buffer.wantsFire(this.basicReady())) {
      if (this.bufferedKey) {
        this.buffer.clear();
        this.attackVerb(false);
      } else this.strike();
    }
    if (this.ui.hasOpenPanel()) this.attackHeld = false;
    else if (this.attackHeld && this.basicReady()) this.attackVerb(false);

    const moved = this.settings.takeMovedAttackKey();
    if (moved) this.ui.showTutorial(`Attack is on ${keyLabel(moved)}: your V stays as you set it.`, 6000);

    this.updateLock(dt);
  }

  private basicReady(): boolean {
    return Boolean(this.pilgrim && this.pilgrim.cooldowns.bolt <= 0 && !this.mage.rootLocked && !this.pilgrim.dead);
  }

  // ---- lock-on ------------------------------------------------------------

  private lockCandidates(): LockCandidate[] {
    _candidates.length = 0;
    for (const enemy of this.enemies.all) {
      if (!enemy.alive) continue;
      _candidates.push({ id: enemy.id, x: enemy.pos.x, z: enemy.pos.z });
    }
    return _candidates;
  }

  private viewDir(): { x: number; z: number } {
    return { x: -Math.sin(this.cameraYaw), z: -Math.cos(this.cameraYaw) };
  }

  private enemyById(id: number | null): Enemy | null {
    if (id === null) return null;
    return this.enemies.all.find((enemy) => enemy.id === id && enemy.alive) ?? null;
  }

  /** Lock key / Tab: lock the best target, or cycle while locked. */
  protected lockOnPressed(): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (!this.lockTarget) {
      this.setLock(this.enemyById(pickLockTarget(this.lockCandidates(), this.playerPos, this.viewDir())));
      if (!this.lockTarget) this.showPlayerStatus('NOTHING TO LOCK');
      return;
    }
    this.cycleLock(1);
  }

  /** Middle mouse: toggle. */
  protected lockToggle(): void {
    if (this.lockTarget) this.setLock(null);
    else this.lockOnPressed();
  }

  protected cycleLock(dir: 1 | -1): void {
    if (!this.lockTarget) return;
    const next = this.enemyById(cycleLockTarget(this.lockCandidates(), this.playerPos, this.viewDir(), this.lockTarget.id, dir));
    if (next) this.setLock(next);
  }

  protected setLock(enemy: Enemy | null): void {
    if (enemy === this.lockTarget) return;
    // #69: a switch of target ends the run and the held attack.
    this.endAttack();
    if (this.chase && this.chase.enemy !== enemy) this.stopChase('retarget');
    this.lockTarget = enemy;
    if (enemy) {
      this.selectEnemy(enemy);
      this.audio.ui();
    }
    this.lockFocus = enemy ? enemy.pos : null;
  }

  private updateLock(dt: number): void {
    void dt;
    const locked = this.lockTarget;
    if (locked && (!locked.alive || distanceXZ(locked.pos, this.playerPos) > LOCK_BREAK || this.mode !== 'playing')) {
      // The lock passes to the next target in view, or breaks.
      const next = locked.alive || this.mode !== 'playing' ? null : this.enemyById(pickLockTarget(this.lockCandidates(), this.playerPos, this.viewDir()));
      this.lockTarget = null;
      this.lockFocus = null;
      this.endAttack();
      if (next) this.setLock(next);
    }
    if (this.lockTarget && this.selectedEnemy !== this.lockTarget) this.selectEnemy(this.lockTarget);
    this.updateReticle();
  }

  private updateReticle(): void {
    const target = this.lockTarget;
    if (!target) {
      if (this.reticle) this.reticle.hidden = true;
      return;
    }
    if (!this.reticle) {
      const el = document.createElement('div');
      el.className = 'lock-reticle';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      this.reticle = el;
      this.disposers.push(() => el.remove());
    }
    const screen = this.projectWorld(target.pos.x, target.pos.y + target.model.height + 0.55, target.pos.z);
    this.reticle.hidden = !screen;
    if (screen) this.reticle.style.transform = `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px) translate(-50%, -50%) rotate(45deg)`;
  }

  /** Aim point while locked: projectiles and charge arts auto-aim at the target. */
  protected lockAimPoint(): THREE.Vector3 | null {
    const target = this.lockTarget;
    if (!target?.alive) return null;
    // #96: arts fly at the body, not the feet.
    this.aimSurface.copy(target.pos).y += target.model.height * 0.55;
    this.aimSurfaceOf = _lockAim;
    return _lockAim.copy(target.pos);
  }

  /** Locked on: the feet go where the keys say, the body keeps facing the target (#48). */
  protected override holdsFacing(): boolean {
    return Boolean(this.lockTarget?.alive) && !this.flight.active;
  }

  /** Face the lock target at every speed; the gait strafes, backs away and circles. */
  protected override updateFacing(dt: number): void {
    const target = this.lockTarget;
    if (target?.alive && !this.flight.active && !(this.dash && !this.dash.keepFacing)) {
      const yaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
      this.playerFacing = dampAngle(this.playerFacing, yaw, 14, dt);
    }
    super.updateFacing(dt);
  }

  // ---- evade --------------------------------------------------------------

  /** #87: the one evade (Shift, or the second key): 3.4 m, i-frames, perfect-dodge window. */
  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    const pilgrim = this.pilgrim;
    if (
      !pilgrim ||
      pilgrim.dead ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.flight.active ||
      this.dash ||
      this.dashCooldown > 0 ||
      this.mage.rootLocked ||
      // An art's recovery cancels only once its cancel window opens (#12).
      !this.mage.tryCancelAction()
    ) {
      return false;
    }
    const family = FAMILY[pilgrim.family];
    const evade = family.casting ? FLICKER : family.blade ? BLADE_EVADES[this.bladeEvades++ % BLADE_EVADES.length] : ROLL;
    let dx = dirX ?? 0;
    let dz = dirZ ?? 0;
    if (dirX === undefined || Math.hypot(dx, dz) < 0.01) {
      const intent = this.readMoveIntent();
      dx = intent.dirX;
      dz = intent.dirZ;
      if (intent.magnitude <= 0 || Math.hypot(dx, dz) < 0.01) {
        // No direction held: go the way the hero faces.
        dx = Math.sin(this.playerFacing);
        dz = Math.cos(this.playerFacing);
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const distance = LOCOMOTION.dash.distance;
    const nextX = THREE.MathUtils.clamp(this.playerPos.x + dx * distance, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x);
    const nextZ = THREE.MathUtils.clamp(this.playerPos.z + dz * distance, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    const from = this.playerPos.clone();
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    // A roll or dash turns into its travel; a flicker keeps facing the fight.
    const keepFacing = evade.style === 'flicker';
    if (!keepFacing) this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.jumpWindup = 0;
    this.stopChase('dash');
    this.cancelCharge();
    this.dash = { from, to, t: 0, dur: evade.duration, keepFacing, style: evade.style };
    this.dashEmit = 0;
    this.dashGhostTimer = 0;
    this.dashCooldown = LOCOMOTION.dash.cooldown;
    this.dodgeIframes = VERBS.iframes;
    this.dodgeAge = 0;
    this.dodgeOrigin.copy(this.playerPos);
    this.dodgeCount++;
    this.lastEvade = evade.anim;
    pilgrim.invuln = Math.max(pilgrim.invuln, VERBS.iframes);
    const color = pilgrim.heroClass.dashColor;
    this.dashColor = color;
    this.mage.perform(evade.anim);
    if (evade.style === 'flicker') {
      if (!this.afterimages) {
        this.afterimages = new Afterimages(this.scene, this.mage.root, LOCOMOTION.dash.ghosts, LOCOMOTION.dash.ghostLife);
        this.disposers.push(() => this.afterimages?.dispose());
      }
      this.afterimages.spawn(color);
      this.vfx.streakBurst(from, color, 0.9, 8);
      this.vfx.impact(_v.set(to.x, to.y + 1, to.z), color, 0.6);
    } else {
      this.vfx.jumpDust(from, 0xe8dcc0, 0.7);
    }
    this.audio.cue('dodge', { at: this.playerPos });
    this.fovKick = Math.min(9, this.fovKick + 2.4);
    return true;
  }

  /** A blow landed (or would have landed) on the hero: i-frames, perfect dodge, parry. */
  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    if (this.pilgrim && this.mode === 'playing') {
      if (this.parryWindowTimer > 0) {
        this.parrySuccess(source, attacker);
        return;
      }
      if (this.dodgeIframes > 0) {
        if (this.dodgeAge <= VERBS.perfect) this.perfectDodge(source);
        else this.showPlayerStatus('DODGED');
        return;
      }
    }
    super.onPlayerHit(amount, heavy, source, attacker);
  }

  /** A blow landed near the hero: perfect if a fresh dodge carried them out of it. */
  protected onNearMiss(source: THREE.Vector3, radius: number): void {
    if (this.dodgeAge > VERBS.perfect || this.mode !== 'playing') return;
    if (distanceXZ(this.dodgeOrigin, source) > radius + 0.6) return;
    this.perfectDodge(source);
  }

  private perfectDodge(source: THREE.Vector3): void {
    if (this.witchTimer > 0) return;
    this.perfectCount++;
    this.witchTimer = VERBS.witchTime;
    this.critArmed = true;
    this.dodgeAge = Number.POSITIVE_INFINITY;
    this.renderer.domElement.classList.add('witch-time');
    this.audio.witchTime();
    this.showPlayerStatus('PERFECT DODGE');
    this.vfx.streakBurst(this.playerPos, 0xcfe8ff, 1.2, 12);
    this.fovKick = Math.min(10, this.fovKick + 3);
    void source;
  }

  // ---- parry --------------------------------------------------------------

  protected performParry(): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.parryCooldown > 0) return;
    if (!this.mage.tryCancelAction()) return;
    this.parryWindowTimer = VERBS.parryWindow;
    this.parryCooldown = VERBS.parryCooldown;
    // #65: each class guards its own way (pose + guard visual), from `PARRY_STYLES`.
    const style = PARRY_STYLES[pilgrim.classId];
    this.mage.perform(style.anim);
    this.vfx.parryGuard(style.vfx, this.playerPos, this.guardDirection(_w));
    this.lastParryVfx = style.vfx;
    this.combatTimer = Math.max(this.combatTimer, 3);
  }

  private parrySuccess(source: THREE.Vector3, attacker?: Enemy): void {
    const pilgrim = this.pilgrim!;
    this.parryCount++;
    this.parryWindowTimer = 0;
    this.parryCooldown = 0;
    pilgrim.mana = Math.min(pilgrim.stats.maxMana, pilgrim.mana + VERBS.parryFocus);
    pilgrim.invuln = Math.max(pilgrim.invuln, 0.3);
    const at = attacker?.pos ?? source;
    const dir = _w.set(at.x - this.playerPos.x, 0, at.z - this.playerPos.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
    dir.normalize();
    if (attacker?.alive) {
      this.enemies.parried(attacker);
      this.feedback?.parry(attacker, dir.clone(), _v.set(attacker.pos.x, attacker.pos.y + attacker.model.height * 0.6, attacker.pos.z).clone());
    } else {
      this.feedback?.impact('parry', _v.copy(this.playerPos).setY(this.playerPos.y + 1.2).clone());
    }
    // #65: the class break (rune flare / shield flash / crossing gust), its cue,
    // and its body move: the warrior shoves into the attacker, the ranger skids clear.
    const style = PARRY_STYLES[pilgrim.classId];
    this.playerFacing = Math.atan2(dir.x, dir.z);
    this.vfx.parryBreak(style.vfx, this.playerPos, dir, style.spark);
    this.audio.parry(style.cue);
    if (style.shake > 0) this.shake(style.shake, 0.32);
    if (style.move !== 0 && !this.dash && !this.flight.active) {
      const to = this.playerPos.clone().addScaledVector(dir, style.move);
      this.dash = { from: this.playerPos.clone(), to, t: 0, dur: 0.16, keepFacing: true, quiet: true };
    }
    this.lastParryVfx = style.vfx;
    this.showPlayerStatus(style.label);
    this.ui.updateVitals(pilgrim, true);
  }

  /** The direction a guard faces: the locked target if any, else where the hero faces. */
  private guardDirection(out: THREE.Vector3): THREE.Vector3 {
    const target = this.lockTarget?.alive ? this.lockTarget : null;
    if (target) {
      out.set(target.pos.x - this.playerPos.x, 0, target.pos.z - this.playerPos.z);
      if (out.lengthSq() > 1e-4) return out.normalize();
    }
    return out.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
  }

  // ---- attacks ------------------------------------------------------------

  /** The attack button went down (left mouse on a target). */
  protected attackPress(): void {}

  // ---- the attack key (#69) -----------------------------------------------

  /** The attack key went down. */
  protected pressAttack(): void {
    this.attackHeld = true;
    this.attackPress();
    this.attackVerb(true);
  }

  /** The attack key came up: no more repeats (a buffered tap still fires). */
  protected releaseAttack(): void {
    this.attackHeld = false;
  }

  /** WASD, a jump, an evade, a skill or a new target: the attack stops. */
  protected endAttack(): void {
    this.attackHeld = false;
    if (this.bufferedKey) this.buffer.clear();
  }

  protected override stopChase(reason: ChaseEnd): void {
    if (reason === 'jump' || reason === 'dash' || reason === 'cast' || reason === 'ground') this.endAttack();
    super.stopChase(reason);
  }

  /**
   * One attack from the key: at the locked target (running to it when it is out
   * of reach), else towards the cursor without marking anything. `press` is a
   * fresh key press: only that one is buffered.
   */
  private attackVerb(press: boolean): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    const lock = this.lockTarget?.alive ? this.lockTarget : null;
    this.breakTarget = null;
    // In flight: the dive strike, as for a click.
    if (this.flight.active) {
      this.tryBasicAttack();
      return;
    }
    if (lock) {
      if (this.chase && this.chase.enemy !== lock) this.stopChase('retarget');
      if (this.selectedEnemy !== lock) this.selectEnemy(lock);
      if (this.chase) return; // The run strikes on arrival and on cooldown.
      if (distanceXZ(lock.pos, this.playerPos) > this.basicReach()) {
        if (press || !this.movingByKeys()) this.startAttack({ enemy: lock }, true);
        return;
      }
    } else this.stopChase('retarget');
    if (!this.basicReady()) {
      if (press) {
        this.buffer.press();
        this.bufferedKey = true;
      }
      return;
    }
    if (lock) this.tryBasicAttack();
    else if (this.freeAttack()) {
      this.buffer.clear();
      this.swings++;
    }
  }

  private movingByKeys(): boolean {
    return this.held('moveForward') || this.held('moveBack') || this.held('moveLeft') || this.held('moveRight');
  }

  /** A basic attack: one swing; a press during cooldown waits up to 0.25 s. */
  protected override tryBasicAttack(): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return false;
    if (this.flight.active && !this.breakTarget) return this.diveStrike();
    if (!this.basicReady()) {
      this.buffer.press();
      this.bufferedKey = false;
      return false;
    }
    return this.strike();
  }

  private strike(): boolean {
    if (!super.tryBasicAttack()) return false;
    this.buffer.clear();
    this.swings++;
    return true;
  }

  protected override rollDamage(base: number, spread?: number): { damage: number; crit: boolean } {
    if (this.critArmed && this.pilgrim) {
      // Witch time's reward: the next blow is a guaranteed critical.
      this.critArmed = false;
      return { damage: base * this.pilgrim.stats.critMultiplier, crit: true };
    }
    return super.rollDamage(base, spread);
  }

  /** A cratering blow at `center` in `delay` s (the dive strike). */
  private queueCrater(center: THREE.Vector3, damage: number, color: number, delay: number): void {
    this.strikeQueue.push({
      source: 'basic',
      timer: delay,
      kind: 'area',
      center,
      radius: 3.4,
      baseDamage: damage,
      color,
      heavy: true,
      weight: 'heavy',
      craterRadius: 2.8,
      craterDepth: 0.55,
      frame: 'heavy',
    });
  }

  /** Attacking while flying: dive onto the target with a cratering strike. */
  private diveStrike(): boolean {
    const pilgrim = this.pilgrim!;
    const cls = pilgrim.heroClass;
    const target = this.selectedEnemy?.alive ? this.selectedEnemy : this.enemies.nearest(this.playerPos, 26);
    if (!target || pilgrim.cooldowns.bolt > 0) return false;
    if (distanceXZ(target.pos, this.playerPos) > 30) {
      this.showPlayerStatus('Out of range');
      return false;
    }
    this.dives++;
    pilgrim.startCooldown('bolt', cls.basicCooldown * 1.6);
    this.flight.reset();
    this.flightAmount = 0;
    this.flightSpeed = 0;
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.airborne = true;
    this.airY = this.playerPos.y;
    // A dive strike never turns into a ledge mantle (#53).
    this.jumpFromY = -Infinity;
    this.jumpVelocity = -16;
    const dir = _w.set(target.pos.x - this.playerPos.x, 0, target.pos.z - this.playerPos.z);
    const len = dir.length();
    dir.multiplyScalar(len > 1e-3 ? 1 / len : 0);
    const stop = Math.max(0, len - 1.4);
    const to = new THREE.Vector3(this.playerPos.x + dir.x * stop, 0, this.playerPos.z + dir.z * stop);
    to.y = this.world.heightAt(to.x, to.z);
    this.playerFacing = Math.atan2(dir.x, dir.z);
    this.dash = { from: this.playerPos.clone(), to, t: 0, dur: 0.32 };
    pilgrim.invuln = Math.max(pilgrim.invuln, 0.4);
    this.showPlayerStatus('DIVE STRIKE');
    this.mage.perform('dive');
    const center = new THREE.Vector3(target.pos.x, this.world.heightAt(target.pos.x, target.pos.z) + 0.3, target.pos.z);
    this.queueCrater(center, pilgrim.stats.attackPower * cls.basicDamage * 2.2, cls.basicColor, 0.32);
    this.audio.dash();
    this.fovKick = Math.min(10, this.fovKick + 3.6);
    return true;
  }

  // ---- debug ----------------------------------------------------------------

  /** `__aurelith.verbs` (#15). */
  protected override weaponWanted(): boolean {
    return super.weaponWanted() || this.lockTarget !== null;
  }

  debugVerbs(): {
    state: () => VerbsSnapshot;
    lock: (id?: number) => number | null;
    cycle: (dir?: 1 | -1) => number | null;
    unlock: () => void;
    dodge: (x?: number, z?: number) => boolean;
    parry: () => void;
    attack: () => boolean;
    press: () => boolean;
    jump: () => void;
    enemy: (id: number) => { airHeight: number; broken: number; stagger: number; poise: number; maxPoise: number; alive: boolean; windup: number; guardBroken: number } | null;
  } {
    return {
      state: () => this.verbsSnapshot(),
      lock: (id) => {
        if (id === undefined) this.lockOnPressed();
        else this.setLock(this.enemyById(id));
        return this.lockTarget?.id ?? null;
      },
      cycle: (dir = 1) => {
        this.cycleLock(dir);
        return this.lockTarget?.id ?? null;
      },
      unlock: () => this.setLock(null),
      dodge: (x, z) => this.performEvade(x, z),
      parry: () => this.performParry(),
      attack: () => this.tryBasicAttack(),
      press: () => {
        this.attackPress();
        return this.tryBasicAttack();
      },
      jump: () => this.jump(),
      enemy: (id) => {
        const enemy = this.enemies.all.find((e) => e.id === id);
        if (!enemy) return null;
        return {
          airHeight: enemy.airHeight,
          broken: enemy.broken,
          stagger: enemy.staggerTimer,
          poise: enemy.poise,
          maxPoise: enemy.maxPoise,
          alive: enemy.alive,
          windup: enemy.dummy?.windup ?? -1,
          guardBroken: enemy.dummy?.guardBroken ?? 0,
        };
      },
    };
  }

  protected verbsSnapshot(): VerbsSnapshot {
    return {
      lock: this.lockTarget?.id ?? null,
      attack: { swings: this.swings, buffered: this.buffer.left, clip: this.lastSwing, held: this.attackHeld },
      selected: this.selectedEnemy?.alive ? this.selectedEnemy.id : null,
      dodge: {
        cooldown: this.dashCooldown,
        iframes: this.dodgeIframes,
        age: Number.isFinite(this.dodgeAge) ? this.dodgeAge : -1,
        perfects: this.perfectCount,
        dodges: this.dodgeCount,
        anim: this.lastEvade,
      },
      witch: this.witchTimer,
      parry: { window: this.parryWindowTimer, cooldown: this.parryCooldown, parries: this.parryCount, style: this.lastParryVfx },
      critArmed: this.critArmed,
      dives: this.dives,
    };
  }

  protected resetVerbs(): void {
    this.setLock(null);
    this.buffer.clear();
    this.attackHeld = false;
    this.dodgeIframes = 0;
    this.dodgeAge = Number.POSITIVE_INFINITY;
    this.witchTimer = 0;
    this.renderer.domElement.classList.remove('witch-time');
    this.critArmed = false;
    this.parryWindowTimer = 0;
    this.parryCooldown = 0;
    this.bladeEvades = 0;
  }
}
