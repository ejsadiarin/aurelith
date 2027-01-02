import * as THREE from 'three';
import { AttackBuffer } from '../combat/attackBuffer';
import { LOCK_BREAK, cycleLockTarget, pickLockTarget, type LockCandidate } from '../combat/Targeting';
import { FAMILY } from '../game/builds';
import type { Enemy } from '../game/Enemies';
import { Afterimages } from '../visuals/Afterimages';
import { LOCOMOTION } from '../game/Locomotion';
import { aimFacing } from '../game/crosshair';
import { AttackMove, type ChaseEnd } from './AttackMove';
import { PLAYER_BOUNDS, dampAngle, distanceXZ } from './GameSupport';
import type { ActionId } from '../combat/abilityAnims';
import { keyLabel } from './bindings';

/**
 * Action-combat verbs (#15): lock-on, the evade (#87) with its perfect dodge
 * (witch time), the buffered basic attack (#86) and the flight dive strike. Parry is a skill
 * since #97 (`GuardArts`).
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

/** The dive strike hits a body like this many basic blows: near a skill, for the height it takes. */
const DIVE_BLOWS = 5;

export const VERBS = {
  /** #103: the attack key held this long with no lock shows the reach ring (s). */
  holdRing: 0.2,
  iframes: 0.25,
  /** A dodge started at most this long before a blow lands is perfect. */
  perfect: 0.12,
  witchTime: 1.2,
  witchScale: 0.3,
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _candidates: LockCandidate[] = [];

export interface VerbsSnapshot {
  lock: number | null;
  attack: { swings: number; buffered: number; clip: string | null; held: boolean };
  selected: number | null;
  dodge: { cooldown: number; iframes: number; age: number; perfects: number; dodges: number; anim: string | null };
  witch: number;
  /** #97: the guard skills, in the verb's old shape. */
  parry: { window: number; cooldown: number; parries: number; style: string | null };
  critArmed: boolean;
  dives: number;
}

export class ActionVerbs extends AttackMove {
  protected lockTarget: Enemy | null = null;
  private readonly buffer = new AttackBuffer();
  private swings = 0;
  /** #69: the attack key is down: locked, attack again as soon as the weapon allows. */
  private attackHeld = false;
  /** #103: seconds the attack key has been down (-1: up). Walking doesn't reset it. */
  private attackDown = -1;
  /** #69: the buffered press came from the attack key, so it is decided again when it fires. */
  private bufferedKey = false;

  private bladeEvades = 0;
  private lastEvade: string | null = null;
  protected dodgeIframes = 0;
  private dodgeAge = Number.POSITIVE_INFINITY;
  private readonly dodgeOrigin = new THREE.Vector3();
  private dodgeCount = 0;
  protected perfectCount = 0;

  protected witchTimer = 0;
  private critArmed = false;

  /** #97: timed guards (the gauge watches it). */
  protected parryCount = 0;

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
    if (this.ui.hasOpenPanel()) this.releaseAttack();
    else if (this.attackHeld && (this.crosshairOn || this.lockTarget?.alive) && this.basicReady()) this.attackVerb(false);
    // #103: with no lock a hold only shows the reach (counted after the repeat above).
    if (this.attackDown >= 0) this.attackDown += dt;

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

  /** A lock key, if the player bound one: lock the best target, or cycle while locked. */
  protected lockOnPressed(): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (!this.lockTarget) {
      this.setLock(this.enemyById(pickLockTarget(this.lockCandidates(), this.playerPos, this.viewDir())));
      if (!this.lockTarget) this.showPlayerStatus('NOTHING TO LOCK');
      return;
    }
    this.cycleLock(1);
  }

  /**
   * #103: middle mouse. With no lock it takes the Hollow under or near the cursor, in a fight else the best in view;
   * #246: with nobody there it locks the view behind the hero, weapon drawn or not, or lets it go.
   * With a lock it lets go and the mark is gone; only a click right on another Hollow moves the lock there
   * (one merely near the cursor must not: in a crowd there would be no way out).
   */
  protected lockClick(under: Enemy | null, near: Enemy | null): void {
    if (!this.pilgrim || this.mode !== 'playing') return;
    if (!this.lockTarget) {
      const enemy = under ?? near;
      if (enemy) this.setLock(enemy);
      else {
        // A locked view is let go before anybody further off is taken, or in a fight there would be no way out of it.
        if (this.inCombat && !this.viewLocked) this.setLock(this.enemyById(pickLockTarget(this.lockCandidates(), this.playerPos, this.viewDir())));
        if (!this.lockTarget) this.toggleViewLock();
      }
    } else if (under && under !== this.lockTarget) this.setLock(under);
    else {
      this.setLock(null);
      this.clearTarget();
      this.audio.ui();
    }
  }

  /**
   * #246, #249: the view stays behind the hero, on foot and in the saddle, and comes to one distance; the wheel
   * still zooms from there. Let go, the distance chosen before it is back.
   */
  protected toggleViewLock(): void {
    this.viewLocked = !this.viewLocked;
    if (this.viewLocked) this.settleDistance(this.cameraDistanceTarget);
    else this.cameraDistanceTarget = this.ownDistance;
    this.audio.ui();
    this.showPlayerStatus(this.viewLocked ? 'VIEW LOCKED' : 'VIEW FREE');
  }

  /** #246: a right click (no drag) on an enemy marks them. */
  protected rightClick(enemy: Enemy | null): void {
    if (this.pilgrim && this.mode === 'playing' && enemy) this.setLock(enemy);
  }

  /** #178: a tap turns the camera to the marked enemy once. */
  protected lookPressed(): void {
    if (this.lockTarget?.alive) this.lookLeft = 0.6;
    else this.showPlayerStatus('NOBODY MARKED');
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
    } else {
      // #103: an old mark no longer turns the hero: V goes where the body faces.
      this.markFacingOff = true;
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
    if (this.lockTarget && this.selectedEnemy !== this.lockTarget) {
      // A click on the ground takes the mark off: the lock puts it back, and the walk goes on.
      const walk = this.moveTarget;
      this.selectEnemy(this.lockTarget);
      this.moveTarget = walk;
    }
    this.updateReticle();
  }

  protected updateReticle(): void {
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

  /** With the camera on the mark (#178, a setting): the feet go where the keys say, the body keeps facing it (#48). */
  protected override holdsFacing(): boolean {
    if (this.crosshairOn) return !this.gliding;
    return this.cameraFollowsMark && Boolean(this.lockTarget?.alive) && !this.flight.active && !this.gliding;
  }

  /** Then it faces the mark at every speed; the gait strafes, backs away and circles. */
  protected override updateFacing(dt: number): void {
    const target = this.lockTarget;
    // #305: with the crosshair on the body faces where one aims, whoever is marked.
    if (this.crosshairOn) {
      if (!this.gliding && !(this.dash && !this.dash.keepFacing)) this.playerFacing = dampAngle(this.playerFacing, aimFacing(this.playerPos, this.aimPoint, this.cameraYaw), 14, dt);
    } else if (this.cameraFollowsMark && target?.alive && !this.flight.active && !this.gliding && !(this.dash && !this.dash.keepFacing)) {
      const yaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
      this.playerFacing = dampAngle(this.playerFacing, yaw, 14, dt);
    }
    super.updateFacing(dt);
  }

  // ---- evade --------------------------------------------------------------

  /** #87: the one evade (Shift, or the second key): 3.4 m, i-frames, perfect-dodge window. */
  protected override performEvade(dirX?: number, dirZ?: number): boolean {
    const pilgrim = this.pilgrim;
    // Held, the same key is the gallop.
    if (this.ride.mounted) return false;
    if (this.swim.active && pilgrim && !pilgrim.dead && this.mode === 'playing' && !this.ui.hasOpenPanel()) {
      if (!this.swimDive()) return false;
      this.dodgeIframes = VERBS.iframes;
      this.dodgeAge = 0;
      this.dodgeOrigin.copy(this.playerPos);
      pilgrim.invuln = Math.max(pilgrim.invuln, VERBS.iframes);
      return true;
    }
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
        // No direction held: go the way the hero faces; with the crosshair on, where one aims.
        if (this.crosshairOn) this.playerFacing = aimFacing(this.playerPos, this.aimPoint, this.cameraYaw);
        dx = Math.sin(this.playerFacing);
        dz = Math.cos(this.playerFacing);
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const distance = LOCOMOTION.dash.distance;
    const nextX = THREE.MathUtils.clamp(this.playerPos.x + dx * distance, PLAYER_BOUNDS.xMin, PLAYER_BOUNDS.x);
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
      if (!this.inWater) this.vfx.jumpDust(from, 0xe8dcc0, 0.7);
    }
    this.audio.cue('dodge', { at: this.playerPos });
    this.fovKick = Math.min(9, this.fovKick + 2.4);
    return true;
  }

  /** A blow landed (or would have landed) on the hero: i-frames, perfect dodge. */
  protected override onPlayerHit(amount: number, heavy: boolean, source: THREE.Vector3, attacker?: Enemy): void {
    if (this.pilgrim && this.mode === 'playing') {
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

  /** #259: were they out of it only just: how fresh the dodge is, and from where. */
  protected leapt(covers: (x: number, y: number, z: number) => boolean): boolean {
    const from = this.dodgeOrigin;
    return this.dodgeAge <= VERBS.perfect && this.witchTimer <= 0 && covers(from.x, from.y, from.z);
  }

  protected perfectDodge(source: THREE.Vector3): void {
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

  // ---- guards -------------------------------------------------------------

  /** #97: the parry verb is the guard skill this weapon has (`GuardArts`). */
  protected performParry(): void {}

  /** The direction a guard faces: where the cursor is (#178: a mark raises no shield for you), else where the hero faces. */
  protected guardDirection(out: THREE.Vector3): THREE.Vector3 {
    if (this.aimPoint) {
      out.set(this.aimPoint.x - this.playerPos.x, 0, this.aimPoint.z - this.playerPos.z);
      if (out.lengthSq() > 0.09) return out.normalize();
    }
    return out.set(Math.sin(this.playerFacing), 0, Math.cos(this.playerFacing));
  }

  // ---- attacks ------------------------------------------------------------

  /** The attack button went down (left mouse on a target). */
  protected attackPress(): void {}

  // ---- the attack key (#69) -----------------------------------------------

  /** The attack key went down. */
  protected pressAttack(): void {
    if (this.afloat()) return;
    this.attackHeld = true;
    this.attackDown = 0;
    this.ensureAimPreview();
    this.attackPress();
    this.attackVerb(true);
  }

  /** The attack key came up: no more repeats (a buffered tap still fires). */
  protected releaseAttack(): void {
    this.attackHeld = false;
    this.attackDown = -1;
  }

  /** #103: the ring a held key shows with nothing locked: is anything within reach? */
  protected override heldReach(): boolean | null {
    if (this.crosshairOn || this.attackDown < VERBS.holdRing || this.lockTarget?.alive || this.flight.active) return null;
    return this.enemies.nearest(this.playerPos, this.basicReach()) !== null;
  }

  /** WASD, a jump, an evade, a skill or a new target: the attack stops. */
  protected override endAttack(): void {
    this.attackHeld = false;
    if (this.bufferedKey) this.buffer.clear();
  }

  protected override stopChase(reason: ChaseEnd): void {
    if (reason === 'jump' || reason === 'dash' || reason === 'cast' || reason === 'ground') this.endAttack();
    super.stopChase(reason);
  }

  /**
   * One attack from the key: at the locked target (running to it when it is out
   * of reach), else one blow the way the hero faces (#103: no turning, the cursor
   * plays no part). `press` is a fresh key press: only that one is buffered.
   */
  private attackVerb(press: boolean): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim || pilgrim.dead || this.mode !== 'playing' || this.ui.hasOpenPanel()) return;
    // #305: the crosshair aims, never a mark.
    const lock = !this.crosshairOn && this.lockTarget?.alive ? this.lockTarget : null;
    this.breakTarget = null;
    // In flight: the dive strike, as for a click.
    if (this.flight.active || this.divesFromGlide()) {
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
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.afloat(true)) return false;
    if ((this.flight.active || this.divesFromGlide()) && !this.breakTarget) return this.diveStrike();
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

  /** #163: high enough on the wind, with someone to fall on. Else an attack is an ordinary blow. */
  private divesFromGlide(): boolean {
    return this.gliding && this.clearance() > LOCOMOTION.glide.dive && Boolean(this.selectedEnemy?.alive || this.enemies.nearest(this.playerPos, 26));
  }

  /** Attacking while flying or gliding: dive onto the target with a cratering strike. */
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
    this.leaveFlight();
    this.endGlide();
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
    this.queueCrater(center, pilgrim.stats.basicBlow * DIVE_BLOWS, cls.basicColor, 0.32);
    this.audio.dash();
    this.fovKick = Math.min(10, this.fovKick + 3.6);
    return true;
  }

  // ---- debug ----------------------------------------------------------------

  /** `__aurelith.verbs` (#15). */
  protected override weaponWanted(): boolean {
    return super.weaponWanted() || this.lockTarget !== null || this.crosshairOn;
  }

  debugVerbs(): {
    state: () => VerbsSnapshot;
    lock: (id?: number) => number | null;
    cycle: (dir?: 1 | -1) => number | null;
    unlock: () => void;
    dodge: (x?: number, z?: number) => boolean;
    parry: () => void;
    attack: () => boolean;
    drop: () => void;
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
      // #163: out of flight into a free fall.
      drop: () => this.leaveFlight(),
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
      parry: { window: 0, cooldown: 0, parries: this.parryCount, style: null },
      critArmed: this.critArmed,
      dives: this.dives,
    };
  }

  protected resetVerbs(): void {
    this.setLock(null);
    this.buffer.clear();
    this.releaseAttack();
    this.dodgeIframes = 0;
    this.dodgeAge = Number.POSITIVE_INFINITY;
    this.witchTimer = 0;
    this.renderer.domElement.classList.remove('witch-time');
    this.critArmed = false;
    this.bladeEvades = 0;
  }
}
