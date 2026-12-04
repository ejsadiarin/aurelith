import * as THREE from 'three';
import { AudioDirector } from '../audio/Audio';
import { DetailLod, pruneShadowCasters } from './DetailLod';
import { Mage } from '../visuals/Mage';
import { SpellVfx } from '../visuals/Vfx';
import { World } from '../world/World';
import type { BreakableTarget } from '../world/Destruction';
import { EnemyManager, type Enemy } from '../game/Enemies';
import { FlightController } from '../game/Flight';
import {
  SPELLS,
  TIDAL_FORMS,
  TIDAL_MODE_DRAIN,
  TIDAL_MODE_DURATION,
  createItem,
  itemScore,
} from '../game/content';
import { Pilgrim } from '../game/Pilgrim';
import { HERO_CLASSES, type HeroClassDefinition } from '../game/classes';
import type { ClassId, HeroId, SaveData, ShrineId, SkillId, SpellId } from '../game/types';
import { UI, type QuestState } from '../ui/UI';
import { PerfHud } from '../ui/PerfHud';
import { createRenderer, renderPixelRatio } from './Renderer';
import { PostFx } from './PostFx';
import { getSeed, rand, setSeed } from './rng';
import { rollDamage as rollDamageRoll } from '../combat/damage';
import { CombatScheduler } from '../combat/CombatScheduler';
import { enemiesAlongPath as resolveAlongPath, enemiesInCone as resolveCone } from '../combat/HitResolver';
import { TypedEventBus, type CombatEventMap, type HitWeight } from './events';
import type { HitInfo } from '../game/Enemies';
import { GameMode, QualityPreset, GameOptions, GameStateSnapshot, PerfSnapshot, PendingStrike, PendingArt, ClickRipple, PendingBeam, PendingNova, InteractTarget, INTRO_DURATION, PLAYER_BOUNDS, FLIGHT_BOUNDS, FLIGHT_COLOR, ARCANE, VOID, AZURE, TIDE, STORM, CHARGE_MAX, CHARGE_KEYS, TIDAL_FORM_TOTALS, TIDAL_FORM_KEYS, _vecA, _vecB, _vecC, _vecD, _screen, smoothstep, distanceXZ, distanceToSegmentXZ, hexColor, dampAngle, parseShrineGroup, RARITY_INDEX } from './GameSupport';
import { CameraDirector } from './CameraDirector';

/**
 * Locomotion feel, facing, jump, dash, flight integration and the hero animation hand-off.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class PlayerController extends CameraDirector {
  protected updateMovement(dt: number): number {
    if (!this.pilgrim || this.pilgrim.dead) return 0;
    if (this.heroFreeze > 0) {
      this.heroFreeze = Math.max(0, this.heroFreeze - dt);
      return 0;
    }
    if (this.flight.active) return this.updateFlight(dt);
    this.updateJump(dt);
    if (this.dash) {
      const dash = this.dash;
      dash.t += dt;
      const u = Math.min(1, dash.t / dash.dur);
      const ease = 1 - (1 - u) * (1 - u) * (1 - u);
      this.playerPos.x = THREE.MathUtils.lerp(dash.from.x, dash.to.x, ease);
      this.playerPos.z = THREE.MathUtils.lerp(dash.from.z, dash.to.z, ease);
      this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z) + this.jumpOffset;
      this.playerFacing = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
      this.dashEmit -= dt;
      if (this.dashEmit <= 0 && u < 0.92) {
        this.dashEmit = 0.045;
        this.vfx.stepTrail(this.playerPos, this.dashColor);
      }
      if (u >= 1) {
        this.dash = null;
        this.vfx.streakBurst(this.playerPos, this.dashColor, 0.85, 6);
      }
      return 9.2 * (1 - u * 0.55);
    }
    let dx = 0;
    let dz = 0;
    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      dx += forwardX;
      dz += forwardZ;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      dx -= forwardX;
      dz -= forwardZ;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      dx += rightX;
      dz += rightZ;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      dx -= rightX;
      dz -= rightZ;
    }

    const usingKeys = Math.hypot(dx, dz) > 0.01;
    if (usingKeys) {
      this.moveTarget = null;
    } else if (this.moveTarget) {
      dx = this.moveTarget.x - this.playerPos.x;
      dz = this.moveTarget.z - this.playerPos.z;
      if (Math.hypot(dx, dz) < 0.24) {
        this.moveTarget = null;
        return 0;
      }
    }

    const length = Math.hypot(dx, dz);
    if (length < 0.001) {
      const ground = this.world.heightAt(this.playerPos.x, this.playerPos.z);
      this.playerPos.y = this.airborne
        ? ground + this.jumpOffset
        : THREE.MathUtils.damp(this.playerPos.y, ground, 18, dt);
      return 0;
    }
    dx /= length;
    dz /= length;
    const speed = this.pilgrim.stats.moveSpeed * (this.chargeState.active ? 0.68 : 1) * (this.tidalTimer > 0 ? 1.1 : 1);
    const arrival = this.moveTarget
      ? 0.28 + 0.72 * smoothstep(Math.min(1, distanceXZ(this.playerPos, this.moveTarget) / 1.6))
      : 1;
    const step = speed * dt * arrival;
    let nextX = THREE.MathUtils.clamp(this.playerPos.x + dx * step, -PLAYER_BOUNDS.x, PLAYER_BOUNDS.x);
    let nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * step,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );

    if (this.moveTarget) {
      const remaining = Math.hypot(this.moveTarget.x - nextX, this.moveTarget.z - nextZ);
      if (remaining < 0.2) {
        nextX = this.moveTarget.x;
        nextZ = this.moveTarget.z;
        this.moveTarget = null;
      }
    }

    const nextHeight = this.world.heightAt(nextX, nextZ);
    const currentHeight = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    // Keep the pilgrim off near-vertical cliff faces while allowing rolling meadow slopes.
    const slope = Math.abs(nextHeight - currentHeight) / Math.max(0.001, step);
    if (slope < 2.1) {
      this.playerPos.x = nextX;
      this.playerPos.z = nextZ;
      this.playerPos.y = this.airborne
        ? nextHeight + this.jumpOffset
        : THREE.MathUtils.damp(this.playerPos.y, nextHeight, 24, dt);
      this.playerFacing = Math.atan2(dx, dz);
      return speed * arrival;
    }
    if (this.moveTarget) this.moveTarget = null;
    this.playerFacing = Math.atan2(dx, dz);
    return 0;
  }

  protected updateFacing(dt: number): void {
    if (!this.mage) return;
    // While running, the body follows the feet. On a planted cast, it turns to the mark.
    if (this.playerSpeed < 0.2 && this.selectedEnemy?.alive) {
      const dist = distanceXZ(this.playerPos, this.selectedEnemy.pos);
      if (dist < 16) {
        this.playerFacing = Math.atan2(
          this.selectedEnemy.pos.x - this.playerPos.x,
          this.selectedEnemy.pos.z - this.playerPos.z,
        );
      }
    }
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, false);
    void dt;
  }

  protected updateMage(dt: number): void {
    if (!this.mage) return;
    this.mageLod.update(this.camera.position.distanceTo(this.playerPos));
    this.mage.root.position.copy(this.playerPos);
    this.mage.setFacing(this.playerFacing, false);
    const jumpLean = this.airborne
      ? THREE.MathUtils.clamp(this.jumpVelocity * 0.014, -0.07, 0.075)
      : 0;
    const flightLean = this.flightPitch * this.flightAmount;
    this.mage.root.rotation.x = THREE.MathUtils.damp(
      this.mage.root.rotation.x,
      jumpLean + flightLean,
      8.5,
      dt,
    );
    this.mage.root.rotation.z = THREE.MathUtils.damp(
      this.mage.root.rotation.z,
      this.flightBank * this.flightAmount,
      7.5,
      dt,
    );
    if (this.castTimer > 0) this.castTimer = Math.max(0, this.castTimer - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.mage.update(dt, this.elapsed, {
      speed: this.flight.active ? this.flightSpeed : this.playerSpeed,
      casting: this.castTimer > 0 ? this.castKind : null,
      hurt: this.hurtTimer > 0,
      flight: this.flightAmount,
      flightBank: this.flightBank,
      flightPitch: this.flightPitch,
    });

    if (this.pilgrim) {
      let alpha = 1;
      if (this.pilgrim.dead) {
        alpha = 0.42;
      } else if (this.pilgrim.invuln > 0) {
        alpha = 0.78 + Math.sin(this.elapsed * 34) * 0.12;
      }
      if (alpha !== this.lastAlpha) {
        this.mage.setTransparent(alpha);
        this.lastAlpha = alpha;
      }
    }
  }

  protected updateJump(dt: number): void {
    if (!this.airborne) return;
    this.jumpVelocity -= 16.5 * dt;
    this.jumpOffset += this.jumpVelocity * dt;
    if (this.jumpOffset <= 0) {
      this.jumpOffset = 0;
      this.jumpVelocity = 0;
      this.airborne = false;
      this.vfx.jumpDust(this.playerPos.clone(), 0xf0e2c4, 1.2);
    }
  }

  protected jump(): void {
    if (
      !this.pilgrim ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.pilgrim.dead ||
      this.flight.active
    ) {
      return;
    }
    if (this.airborne) {
      this.enterFlight(true);
      return;
    }
    this.airborne = true;
    this.jumpVelocity = 5.6;
    this.jumpOffset = 0.001;
    this.vfx.jumpDust(this.playerPos.clone(), 0xf0e2c4, 0.85);
    this.audio.jump();
  }

  protected toggleFlight(): void {
    if (!this.pilgrim || this.mode !== 'playing' || this.ui.hasOpenPanel() || this.pilgrim.dead) {
      return;
    }
    if (this.flight.active) {
      if (this.flight.landing) {
        this.flight.cancelLanding();
        this.showPlayerStatus('FLIGHT RESUMED');
        return;
      }
      this.flight.requestLanding();
      this.ui.setFlight({
        speed: this.flightSpeed,
        altitude: this.playerPos.y - this.world.heightAt(this.playerPos.x, this.playerPos.z),
        landing: true,
        boosting: false,
      });
      this.audio.ui();
      return;
    }
    this.enterFlight(false);
  }

  protected enterFlight(fromDoubleJump: boolean): void {
    if (!this.pilgrim || this.flight.active) return;
    this.cancelCharge();
    this.cancelCleave();
    this.clearTarget();
    this.moveTarget = null;
    this.dash = null;
    this.dashCooldown = 0;
    this.airborne = false;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    const ground = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.playerPos.y = Math.max(this.playerPos.y, ground + 1.35);
    const heading = this.cameraYaw + Math.PI;
    this.flight.enter(heading, fromDoubleJump ? 6.8 : 5.4);
    this.flightAmount = Math.max(this.flightAmount, 0.16);
    this.flightBank = 0;
    this.flightPitch = 0;
    this.playerSpeed = this.flight.velocity.length();
    this.vfx.flightBurst(this.playerPos.clone(), FLIGHT_COLOR, fromDoubleJump ? 1.2 : 1);
    this.audio.dash();
    this.fovKick = Math.min(9, this.fovKick + 3.2);
    this.combatTimer = Math.max(this.combatTimer, 2);
  }

  protected updateFlight(dt: number): number {
    if (!this.pilgrim || !this.flight.active) return 0;
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const lift =
      (this.keys.has('Space') ? 1 : 0) -
      (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight') ? 1 : 0);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const wasBoosting = this.flightBoosting;
    const frame = this.flight.update(
      dt,
      this.playerPos,
      { forward, strafe, lift, boost, yaw: this.cameraYaw },
      (x, z) => this.world.heightAt(x, z),
      FLIGHT_BOUNDS,
    );
    if (this.world.resolveFlightCollision(this.playerPos, 1.2)) {
      this.flight.velocity.multiplyScalar(0.62);
      this.shake(0.12, 0.18);
    }
    this.flightSpeed = frame.speed;
    this.flightBoosting = frame.boosting;
    this.flightAmount = THREE.MathUtils.damp(this.flightAmount, frame.active ? 1 : 0, 6.5, dt);
    this.flightBank = THREE.MathUtils.damp(this.flightBank, frame.bank, 7.5, dt);
    this.flightPitch = THREE.MathUtils.damp(this.flightPitch, frame.pitch, 6.5, dt);
    if (frame.speed > 0.35) {
      const heading = Math.atan2(this.flight.velocity.x, this.flight.velocity.z);
      this.playerFacing = dampAngle(this.playerFacing, heading, 7.5, dt);
    }
    this.vfx.setFlightStreaks(
      frame.active,
      this.playerPos,
      this.flight.velocity,
      frame.speed,
      frame.boosting ? 1 : 0,
    );
    if (frame.boosting && !wasBoosting) {
      this.vfx.flightBurst(this.playerPos.clone(), 0xffe3a4, 1.25);
      this.fovKick = Math.min(10, this.fovKick + 2.2);
      this.audio.dash();
    }
    if (frame.landed) this.finishFlightLanding();
    return frame.speed;
  }

  protected finishFlightLanding(): void {
    if (!this.pilgrim) return;
    this.playerPos.y = this.world.heightAt(this.playerPos.x, this.playerPos.z);
    this.flightAmount = 0;
    this.flightBank = 0;
    this.flightPitch = 0;
    this.flightSpeed = 0;
    this.flightBoosting = false;
    this.vfx.setFlightStreaks(false, this.playerPos, this.flight.velocity, 0, 0);
    this.vfx.flightLand(this.playerPos.clone(), FLIGHT_COLOR);
    this.audio.jump();
    this.ui.showTutorial('The wind sets you down. Press F to take flight again.', 3600);
    this.showPlayerStatus('TOUCHED DOWN');
  }

  protected performShiftDash(): void {
    if (
      !this.pilgrim ||
      this.mode !== 'playing' ||
      this.ui.hasOpenPanel() ||
      this.pilgrim.dead ||
      this.dash ||
      this.dashCooldown > 0
    ) {
      return;
    }
    let dx = 0;
    let dz = 0;
    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      dx += forwardX;
      dz += forwardZ;
    }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      dx -= forwardX;
      dz -= forwardZ;
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      dx += rightX;
      dz += rightZ;
    }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      dx -= rightX;
      dz -= rightZ;
    }
    if (Math.hypot(dx, dz) < 0.01) {
      dx = -Math.sin(this.cameraYaw);
      dz = -Math.cos(this.cameraYaw);
    }
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const distance = 3.4;
    const from = this.playerPos.clone();
    const nextX = THREE.MathUtils.clamp(
      this.playerPos.x + dx * distance,
      -PLAYER_BOUNDS.x,
      PLAYER_BOUNDS.x,
    );
    const nextZ = THREE.MathUtils.clamp(
      this.playerPos.z + dz * distance,
      PLAYER_BOUNDS.zMin,
      PLAYER_BOUNDS.zMax,
    );
    const to = new THREE.Vector3(nextX, this.world.heightAt(nextX, nextZ), nextZ);
    this.playerFacing = Math.atan2(dx, dz);
    this.moveTarget = null;
    this.dashColor = HERO_CLASSES[this.pilgrim.classId].dashColor;
    this.dash = { from, to, t: 0, dur: 0.14 };
    this.dashEmit = 0;
    this.dashCooldown = 0.5;
    this.pilgrim.invuln = Math.max(this.pilgrim.invuln, 0.12);
    this.vfx.stepTrail(from, this.dashColor);
    this.vfx.streakBurst(from, this.dashColor, 0.55, 4);
    this.audio.dash();
    this.fovKick = Math.min(9, this.fovKick + 3.4);
    this.rollKick += (Math.random() - 0.5) * 0.012;
  }
}
