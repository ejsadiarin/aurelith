import { PARRY_STYLES, type ParryVfx } from '../combat/parryStyles';
import * as THREE from 'three';
import { COMBOS, COMBO_TUNING, ComboTracker, type ComboFire } from '../combat/Combo';
import { LOCK_BREAK, cycleLockTarget, pickLockTarget, type LockCandidate } from '../combat/Targeting';
import type { HitWeight } from './events';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { Enemy } from '../game/Enemies';
import type { ClassId } from '../game/types';
import { Afterimages } from '../visuals/Afterimages';
import { LOCOMOTION } from '../game/Locomotion';
import { AttackMove } from './AttackMove';
import { PLAYER_BOUNDS, dampAngle, distanceXZ } from './GameSupport';

/**
 * Action-combat verbs (#15): lock-on, dodge + perfect dodge (witch time),
 * class combo strings with a buffer and a held charged finisher, launchers
 * and air juggles with a slam-down, the flight dive strike and parry.
 *
 * Poise breaks (2 s stagger, 1.3× damage) live in EnemyManager; this layer
 * only drives the hero's side.
 */

/** Dodge per class: the Mage blinks, the Sunblade rolls, the Veilrunner backflips. */
const DODGE: Record<ClassId, { distance: number; duration: number; anim: 'blink' | 'roll' | 'backflip'; back: boolean }> = {
  mage: { distance: 6, duration: 0.08, anim: 'blink', back: true },
  warrior: { distance: 4.6, duration: 0.36, anim: 'roll', back: false },
  ranger: { distance: 4.4, duration: 0.42, anim: 'backflip', back: true },
};

export const VERBS = {
  iframes: 0.25,
  dodgeCooldown: 0.6,
  /** A dodge started at most this long before a blow lands is perfect. */
  perfect: 0.12,
  witchTime: 1.2,
  witchScale: 0.3,
  parryWindow: 0.18,
  parryCooldown: 0.45,
  parryFocus: 22,
  /** Space this recently + attack during a combo = launcher. */
  launcherWindow: 0.35,
  airHits: 4,
  doubleTap: 0.25,
} as const;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _lockAim = new THREE.Vector3();
const _candidates: LockCandidate[] = [];

export interface VerbsSnapshot {
  lock: number | null;
  combo: { index: number; since: number; buffered: number; held: boolean; holdTime: number };
  last: { kind: string; index: number; charged: boolean; finisher: boolean } | null;
  dodge: { cooldown: number; iframes: number; age: number; perfects: number; dodges: number };
  witch: number;
  parry: { window: number; cooldown: number; parries: number; style: ParryVfx | null };
  critArmed: boolean;
  air: { target: number | null; hits: number; launches: number; slams: number };
  dives: number;
}

export class ActionVerbs extends AttackMove {
  protected lockTarget: Enemy | null = null;
  protected readonly combo = new ComboTracker(COMBOS.mage);
  private comboClass: ClassId | null = null;
  protected attackHeld = false;
  private lastFire: ComboFire | null = null;

  private dodgeCooldown = 0;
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

  private sinceJumpPress = Number.POSITIVE_INFINITY;
  /** Seconds the buffered launcher stays armed (Space + attack, #15). */
  private launchArmed = 0;
  private airTarget: Enemy | null = null;
  private airHits = 0;
  private launches = 0;
  private slams = 0;
  private dives = 0;

  private lastTapCode = '';
  private lastTapTime = -1;
  private reticle: HTMLDivElement | null = null;

  // ---- time ---------------------------------------------------------------

  /** World time scale (perfect-dodge witch time); the hero always runs at 1×. */
  protected worldTimeScale(): number {
    return this.witchTimer > 0 ? VERBS.witchScale : 1;
  }

  /** Per frame while playing (hero time). */
  protected updateVerbs(dt: number): void {
    const pilgrim = this.pilgrim;
    if (pilgrim && this.comboClass !== pilgrim.classId) {
      this.comboClass = pilgrim.classId;
      this.combo.setChain(COMBOS[pilgrim.classId]);
    }
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.dodgeIframes = Math.max(0, this.dodgeIframes - dt);
    this.dodgeAge += dt;
    this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    this.sinceJumpPress += dt;
    this.launchArmed = Math.max(0, this.launchArmed - dt);
    if (this.witchTimer > 0) {
      this.witchTimer = Math.max(0, this.witchTimer - dt);
      if (this.witchTimer === 0) this.renderer.domElement.classList.remove('witch-time');
    }

    // Combo buffer: a press made during cooldown fires the moment the hero is ready.
    this.combo.update(dt);
    if (this.combo.wantsFire(this.basicReady())) super.tryBasicAttack();

    if (this.airTarget && (!this.airTarget.alive || (this.airTarget.airHeight <= 0.05 && this.airTarget.juggle <= 0 && !this.airTarget.slamming))) {
      this.airTarget = null;
      this.airHits = 0;
    }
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

  // ---- dodge --------------------------------------------------------------

  /** Double-tap a direction to dodge that way. Returns true if it dodged. */
  protected directionTap(code: string, dirX: number, dirZ: number): boolean {
    const now = this.elapsed;
    const doubled = this.lastTapCode === code && now - this.lastTapTime <= VERBS.doubleTap;
    this.lastTapCode = doubled ? '' : code;
    this.lastTapTime = now;
    if (!doubled) return false;
    return this.performDodge(dirX, dirZ);
  }

  /** Camera-relative unit direction for a movement action. */
  protected moveActionDir(action: 'moveForward' | 'moveBack' | 'moveLeft' | 'moveRight'): { x: number; z: number } {
    const fx = -Math.sin(this.cameraYaw);
    const fz = -Math.cos(this.cameraYaw);
    if (action === 'moveForward') return { x: fx, z: fz };
    if (action === 'moveBack') return { x: -fx, z: -fz };
    // Right = forward rotated −90° about +y.
    const rx = Math.cos(this.cameraYaw);
    const rz = -Math.sin(this.cameraYaw);
    return action === 'moveRight' ? { x: rx, z: rz } : { x: -rx, z: -rz };
  }

  protected performDodge(dirX?: number, dirZ?: number): boolean {
    const pilgrim = this.pilgrim;
    if (
      !pilgrim ||
      pilgrim.dead ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.flight.active ||
      this.dodgeCooldown > 0 ||
      (this.dash && !this.dash.dodge) ||
      !this.mage.tryCancelAction()
    ) {
      return false;
    }
    const spec = DODGE[pilgrim.classId];
    let dx = dirX ?? 0;
    let dz = dirZ ?? 0;
    if (dirX === undefined || Math.hypot(dx, dz) < 0.01) {
      const intent = this.readMoveIntent();
      dx = intent.dirX;
      dz = intent.dirZ;
      if (intent.magnitude <= 0 || Math.hypot(dx, dz) < 0.01) {
        // No direction: roll forward, or blink/backflip away from where the hero faces.
        const sign = spec.back ? -1 : 1;
        dx = Math.sin(this.playerFacing) * sign;
        dz = Math.cos(this.playerFacing) * sign;
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    const nextX = THREE.MathUtils.clamp(this.playerPos.x + dx * spec.distance, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x);
    const nextZ = THREE.MathUtils.clamp(this.playerPos.z + dz * spec.distance, PLAYER_BOUNDS.zMin, PLAYER_BOUNDS.zMax);
    const from = this.playerPos.clone();
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    // The roll turns into its travel; a backflip and a blink keep facing the fight.
    const keepFacing = spec.anim !== 'roll';
    if (!keepFacing) this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.stopChase('dash');
    this.cancelCharge();
    this.dash = { from, to, t: 0, dur: spec.duration, keepFacing, dodge: true };
    this.dashEmit = 0;
    this.dashGhostTimer = 0;
    this.dodgeCooldown = VERBS.dodgeCooldown;
    this.dodgeIframes = VERBS.iframes;
    this.dodgeAge = 0;
    this.dodgeOrigin.copy(this.playerPos);
    this.dodgeCount++;
    pilgrim.invuln = Math.max(pilgrim.invuln, VERBS.iframes);
    const color = HERO_CLASSES[pilgrim.classId].dashColor;
    this.dashColor = color;
    if (!this.afterimages) {
      this.afterimages = new Afterimages(this.scene, this.mage.root, LOCOMOTION.dash.ghosts, LOCOMOTION.dash.ghostLife);
      this.disposers.push(() => this.afterimages?.dispose());
    }
    this.afterimages.spawn(color);
    this.mage.perform(spec.anim);
    if (spec.anim === 'blink') {
      this.vfx.streakBurst(from, color, 0.9, 8);
      this.vfx.impact(_v.set(to.x, to.y + 1, to.z), color, 0.6);
    } else {
      this.vfx.stepTrail(from, color);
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

  protected override jump(): void {
    this.sinceJumpPress = 0;
    super.jump();
  }

  /** Attack button pressed/released (left mouse on a target): drives the charged finisher. */
  protected attackPress(): void {
    this.attackHeld = true;
    // Space then attack arms the launcher until the next blow lands, even if
    // the hero first has to close in (input buffering, not a frame-perfect window).
    if (this.sinceJumpPress <= VERBS.launcherWindow) this.launchArmed = 0.8;
  }

  protected attackRelease(): void {
    this.attackHeld = false;
    this.combo.release();
  }

  /** Buffered basic attack: a press during cooldown waits up to 0.25 s; a held finisher charges. */
  protected override tryBasicAttack(): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel()) return false;
    if (this.flight.active && !this.breakTarget) return this.diveStrike();
    const holdFinisher = this.attackHeld && this.combo.nextIsFinisher() && !this.breakTarget;
    if (!this.basicReady() || holdFinisher) {
      if (this.combo.buffered <= 0) this.combo.press(this.attackHeld);
      return false;
    }
    return super.tryBasicAttack();
  }

  protected override rollDamage(base: number): { damage: number; crit: boolean } {
    if (this.critArmed && this.pilgrim) {
      // Witch time's reward: the next blow is a guaranteed critical.
      this.critArmed = false;
      return { damage: base * this.pilgrim.stats.critMultiplier, crit: true };
    }
    return super.rollDamage(base);
  }

  protected override comboStrike(target: Enemy, facing: number, rawDamage: number, cls: HeroClassDefinition): boolean {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return false;
    this.playerFacing = facing;
    this.combatTimer = 5;
    this.ui.pulseSpell('bolt');
    this.events.emit('cast', { id: 'basic', source: 'player', point: target.pos.clone() });

    // Air combo: keep a juggled target aloft; the fourth hit slams it down.
    if (this.airTarget === target && target.alive && (target.juggle > 0 || target.airHeight > 0.6)) {
      return this.airStrike(target, facing, rawDamage, cls);
    }
    // Launcher: Space + attack during an open combo.
    const comboOpen = this.combo.index >= 0 && this.combo.since <= COMBO_TUNING.window;
    if (comboOpen && (this.sinceJumpPress <= VERBS.launcherWindow || this.launchArmed > 0) && !target.isBoss && this.airTarget !== target) {
      this.launchArmed = 0;
      return this.launcher(target, facing, rawDamage, cls);
    }

    const fire = this.combo.fire();
    this.lastFire = fire;
    const step = fire.step;
    const charged = fire.charged;
    const damage = rawDamage * step.mult * (charged ? COMBO_TUNING.chargedMult : 1);
    const scale = charged ? COMBO_TUNING.chargedScale : 1;
    pilgrim.startCooldown('bolt', cls.basicCooldown * step.cooldown);
    if (fire.finisher) this.showPlayerStatus(charged ? `${step.label.toUpperCase()} · CHARGED` : step.label.toUpperCase());
    const forward = _w.set(Math.sin(facing), 0, Math.cos(facing));
    this.castKind = 'bolt';
    this.castTimer = 0.4;

    switch (step.kind) {
      case 'slash':
      case 'spin': {
        const spin = step.kind === 'spin';
        this.performAbility('basic', () => {
          this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, spin ? 4.8 : 4.2);
          if (spin) this.vfx.meleeSlash(this.playerPos, facing + Math.PI, cls.basicColor, 4.8);
          this.audio.impact(spin);
          const center = this.playerPos.clone();
          if (!spin) center.addScaledVector(_w.set(Math.sin(facing), 0, Math.cos(facing)), 2);
          center.y = this.world.heightAt(center.x, center.z) + 0.35;
          this.queueArea(center, spin ? 3.6 : 2.8, damage, cls.basicColor, step.weight, false);
        });
        return true;
      }
      case 'slam': {
        const center = this.playerPos.clone().addScaledVector(forward, 2.2);
        this.performAbility('slam', () => {
          this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.6);
          center.y = this.world.heightAt(center.x, center.z) + 0.3;
          this.queueArea(center, 3 * scale, damage, cls.basicColor, 'heavy', true, 2.2 * scale);
        });
        return true;
      }
      case 'bolt':
      case 'shot':
      case 'fan':
      case 'double': {
        const targets = step.kind === 'fan' ? this.fanTargets(target, cls.basicRange + 2) : [target, target];
        const count = step.kind === 'fan' ? 3 : step.kind === 'double' ? 2 : 1;
        this.performAbility('basic', () => {
          for (let i = 0; i < count; i++) {
            const victim = targets[i % targets.length];
            this.fireBolt(victim, damage, cls, step.weight, i * (step.kind === 'double' ? 0.1 : 0.04), i);
          }
        });
        return true;
      }
      case 'burst': {
        this.performAbility('burst', () => {
          if (!target.alive) return;
          const center = target.pos.clone();
          center.y = this.world.heightAt(center.x, center.z) + 0.3;
          this.mage.root.updateMatrixWorld(true);
          const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
          this.vfx.bolt(from, _v.set(center.x, center.y + 1, center.z), cls.basicColor, 1.4);
          this.queueArea(center, 3.4 * scale, damage, cls.basicColor, 'heavy', true, 1.6 * scale, 0.2, true);
        });
        return true;
      }
      case 'pierce': {
        this.performAbility('pierce', () => {
          this.mage.root.updateMatrixWorld(true);
          const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
          const dir = _w.set(target.pos.x - from.x, 0, target.pos.z - from.z);
          if (dir.lengthSq() < 1e-6) dir.set(Math.sin(facing), 0, Math.cos(facing));
          dir.normalize();
          const reach = 22 * scale;
          const to = from.clone().addScaledVector(dir, reach);
          to.y = this.world.heightAt(to.x, to.z) + 1.1;
          const open = this.elements.beam('basic', from, to, 0.4).t >= 1;
          this.vfx.bolt(from, to, cls.basicColor, charged ? 1.3 : 1);
          this.vfx.streakBurst(from, cls.basicColor, 0.7, 6);
          this.audio.cast('bolt');
          const hits = this.enemies.enemiesAlongLine(from, to, charged ? 1.6 : 1.2);
          if (open && !hits.includes(target) && target.alive) hits.push(target);
          for (const enemy of hits) {
            const rolled = this.rollDamage(damage);
            this.applyHit(enemy, rolled.damage, rolled.crit, 'combo:pierce', 'heavy');
          }
          this.shake(0.18, 0.26);
          this.combatKick(1.6);
        });
        return true;
      }
    }
    return false;
  }

  private queueArea(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    color: number,
    weight: HitWeight,
    heavy: boolean,
    craterRadius?: number,
    timer = 0.02,
    nova = false,
  ): void {
    this.strikeQueue.push({
      source: 'basic',
      timer,
      kind: 'area',
      center,
      radius,
      baseDamage: damage,
      color,
      heavy,
      weight,
      nova,
      craterRadius,
      craterDepth: craterRadius ? 0.55 : undefined,
      frame: heavy ? 'heavy' : undefined,
    });
  }

  private fanTargets(primary: Enemy, range: number): Enemy[] {
    const out = [primary];
    let last: Enemy | null = primary;
    for (let i = 0; i < 2 && last; i++) {
      const next = this.enemies.nearest(this.playerPos, range, null);
      last = null;
      if (next && !out.includes(next)) {
        out.push(next);
        last = next;
      } else {
        for (const enemy of this.enemies.all) {
          if (!enemy.alive || out.includes(enemy) || distanceXZ(enemy.pos, this.playerPos) > range) continue;
          out.push(enemy);
          last = enemy;
          break;
        }
      }
    }
    return out;
  }

  private fireBolt(victim: Enemy, damage: number, cls: HeroClassDefinition, weight: HitWeight, delay: number, index: number): void {
    if (!victim.alive) return;
    this.mage.root.updateMatrixWorld(true);
    const from = this.mage.staffOrb.getWorldPosition(new THREE.Vector3());
    const to = new THREE.Vector3(victim.pos.x, victim.pos.y + victim.model.height * (cls.basicKind === 'arrow' ? 0.62 : 0.55), victim.pos.z);
    // Fanned bolts leave at a slight spread.
    if (index > 0) to.x += (index % 2 === 0 ? -1 : 1) * 0.15;
    this.vfx.bolt(from, to, cls.basicColor, cls.basicKind === 'arrow' ? 0.68 : 1);
    this.audio.cast('bolt');
    const rolled = this.rollDamage(damage);
    const flight = 0.22 + THREE.MathUtils.clamp(from.distanceTo(to) * 0.0022, 0, 0.06) + delay;
    this.strikeQueue.push({
      source: 'basic',
      // #77: `delay` staggers the volley; the bolt itself is under way at once.
      shot: this.elements.launch('basic', from, to, flight, 0.25, 0, 'bolt'),
      timer: flight,
      kind: 'single',
      center: to,
      radius: 0,
      baseDamage: rolled.damage,
      color: cls.basicColor,
      heavy: weight === 'heavy',
      weight: rolled.crit && weight === 'light' ? 'medium' : weight,
      enemy: victim,
      crit: rolled.crit,
    });
  }

  private launcher(target: Enemy, facing: number, rawDamage: number, cls: HeroClassDefinition): boolean {
    const pilgrim = this.pilgrim!;
    pilgrim.startCooldown('bolt', cls.basicCooldown * 0.9);
    this.airTarget = target;
    this.airHits = 0;
    this.launches++;
    this.showPlayerStatus('LAUNCHER');
    this.castKind = 'bolt';
    this.castTimer = 0.4;
    this.performAbility('launcher', () => {
      if (!target.alive) return;
      const rolled = this.rollDamage(rawDamage * 1.2);
      this.applyHit(target, rolled.damage, rolled.crit, 'combo:launcher', 'medium');
      this.enemies.juggleEnemy(target, 10.5, 1.5);
      this.vfx.meleeSlash(this.playerPos, facing, cls.basicColor, 4.4);
      this.vfx.streakBurst(_v.set(target.pos.x, target.pos.y + 0.8, target.pos.z), cls.basicColor, 0.9, 8);
      this.audio.impact(true);
      // Jump-follow.
      if (!this.airborne && !this.flight.active) this.launchJump();
    });
    return true;
  }

  private airStrike(target: Enemy, facing: number, rawDamage: number, cls: HeroClassDefinition): boolean {
    const pilgrim = this.pilgrim!;
    this.airHits++;
    const slam = this.airHits >= VERBS.airHits;
    pilgrim.startCooldown('bolt', cls.basicCooldown * (slam ? 1.2 : 0.75));
    this.castKind = 'bolt';
    this.castTimer = 0.35;
    if (slam) this.showPlayerStatus('SLAM DOWN');
    this.performAbility(slam ? 'slam' : 'basic', () => {
      if (!target.alive) return;
      const hit = this.rollDamage(rawDamage * (slam ? 1.6 : 0.9));
      this.applyHit(target, hit.damage, hit.crit, slam ? 'combo:slam' : 'combo:air', slam ? 'heavy' : 'light');
      if (!target.alive) return;
      if (slam) {
        this.enemies.slamEnemy(target);
        this.slams++;
        this.airTarget = null;
        this.airHits = 0;
      } else {
        this.enemies.juggleEnemy(target, 4.2, 1.1);
      }
      this.vfx.meleeSlash(_v.set(this.playerPos.x, target.pos.y - 0.6, this.playerPos.z), facing, cls.basicColor, 4);
      this.audio.impact(slam);
    });
    return true;
  }

  /** The slammed target hit the ground: a crater and a heavy bounce. */
  protected onSlamLand(enemy: Enemy): void {
    const pilgrim = this.pilgrim;
    if (!pilgrim) return;
    const cls = HERO_CLASSES[pilgrim.classId];
    const center = _v.set(enemy.pos.x, this.world.heightAt(enemy.pos.x, enemy.pos.z) + 0.2, enemy.pos.z).clone();
    this.queueArea(center, 2.6, pilgrim.stats.attackPower * cls.basicDamage * 0.8, cls.basicColor, 'heavy', true, 2.4, 0);
  }

  /** Attacking while flying: dive onto the target with a cratering strike. */
  private diveStrike(): boolean {
    const pilgrim = this.pilgrim!;
    const cls = HERO_CLASSES[pilgrim.classId];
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
    this.dash = { from: this.playerPos.clone(), to, t: 0, dur: 0.32, dodge: true };
    pilgrim.invuln = Math.max(pilgrim.invuln, 0.4);
    this.showPlayerStatus('DIVE STRIKE');
    this.mage.perform('dive');
    const center = new THREE.Vector3(target.pos.x, this.world.heightAt(target.pos.x, target.pos.z) + 0.3, target.pos.z);
    this.queueArea(center, 3.4, pilgrim.stats.attackPower * cls.basicDamage * 2.2, cls.basicColor, 'heavy', true, 2.8, 0.32);
    this.audio.dash();
    this.fovKick = Math.min(10, this.fovKick + 3.6);
    return true;
  }

  // ---- debug ----------------------------------------------------------------

  /** `__aurelith.verbs` (#15). */
  debugVerbs(): {
    state: () => VerbsSnapshot;
    lock: (id?: number) => number | null;
    cycle: (dir?: 1 | -1) => number | null;
    unlock: () => void;
    dodge: (x?: number, z?: number) => boolean;
    parry: () => void;
    attack: () => boolean;
    press: () => boolean;
    release: () => void;
    jump: () => void;
    enemy: (id: number) => { airHeight: number; juggle: number; broken: number; stagger: number; poise: number; maxPoise: number; alive: boolean; windup: number; guardBroken: number } | null;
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
      dodge: (x, z) => this.performDodge(x, z),
      parry: () => this.performParry(),
      attack: () => this.tryBasicAttack(),
      press: () => {
        this.attackPress();
        return this.tryBasicAttack();
      },
      release: () => this.attackRelease(),
      jump: () => this.jump(),
      enemy: (id) => {
        const enemy = this.enemies.all.find((e) => e.id === id);
        if (!enemy) return null;
        return {
          airHeight: enemy.airHeight,
          juggle: enemy.juggle,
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
    const last = this.lastFire;
    return {
      lock: this.lockTarget?.id ?? null,
      combo: {
        index: this.combo.index,
        since: Number.isFinite(this.combo.since) ? this.combo.since : -1,
        buffered: this.combo.buffered,
        held: this.combo.held,
        holdTime: this.combo.holdTime,
      },
      last: last ? { kind: last.step.kind, index: last.index, charged: last.charged, finisher: last.finisher } : null,
      dodge: {
        cooldown: this.dodgeCooldown,
        iframes: this.dodgeIframes,
        age: Number.isFinite(this.dodgeAge) ? this.dodgeAge : -1,
        perfects: this.perfectCount,
        dodges: this.dodgeCount,
      },
      witch: this.witchTimer,
      parry: { window: this.parryWindowTimer, cooldown: this.parryCooldown, parries: this.parryCount, style: this.lastParryVfx },
      critArmed: this.critArmed,
      air: { target: this.airTarget?.id ?? null, hits: this.airHits, launches: this.launches, slams: this.slams },
      dives: this.dives,
    };
  }

  protected resetVerbs(): void {
    this.setLock(null);
    this.combo.reset();
    this.attackHeld = false;
    this.dodgeCooldown = 0;
    this.dodgeIframes = 0;
    this.dodgeAge = Number.POSITIVE_INFINITY;
    this.witchTimer = 0;
    this.renderer.domElement.classList.remove('witch-time');
    this.critArmed = false;
    this.parryWindowTimer = 0;
    this.parryCooldown = 0;
    this.launchArmed = 0;
    this.airTarget = null;
    this.airHits = 0;
  }
}
