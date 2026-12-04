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
import { GameBase } from './GameBase';

/**
 * Third-person follow camera, title/intro/victory framing, FOV/roll kicks and trauma shake.
 * Split out of the 4.2k-line Game.ts in #3; behaviour-preserving.
 */
export class CameraDirector extends GameBase {
  protected applyCameraOverride(): void {
    if (!this.cameraOverride) return;
    this.camera.position.copy(this.cameraOverride.pos);
    this.camera.lookAt(this.cameraOverride.look);
  }

  protected updateTitleCamera(dt: number, immediate: boolean): void {
    const center = this.world.locations.start;
    const sway = Math.sin(this.elapsed * 0.13) * 1.35;
    const desiredX = center.x + 2.4 + sway;
    const desiredY = center.y + 4.2 + Math.sin(this.elapsed * 0.1) * 0.16;
    const desiredZ = center.z + 9.5;
    _vecA.set(desiredX, desiredY, desiredZ);
    _vecB.set(center.x - 0.8, center.y + 3.0, center.z - 1.0);
    if (immediate) {
      this.camera.position.copy(_vecA);
      this.cameraLookTarget.copy(_vecB);
    } else {
      const damping = 1 - Math.exp(-1.8 * dt);
      this.camera.position.lerp(_vecA, damping);
      this.cameraLookTarget.lerp(_vecB, damping);
    }
    this.camera.lookAt(this.cameraLookTarget);
  }

  protected updateIntroCamera(dt: number): void {
    const progress = smoothstep(this.introTime / INTRO_DURATION);
    const follow = _vecD.copy(this.getFollowPosition());
    const look = _vecC.copy(this.playerPos).add(_vecB.set(0, 1.55, 0));
    _vecA.copy(this.introFromPos).lerp(follow, progress);
    _vecA.y += Math.sin(progress * Math.PI) * 1.6;
    _vecA.x += Math.sin(progress * Math.PI) * 1.1;
    const damping = 1 - Math.exp(-3.6 * dt);
    this.camera.position.lerp(_vecA, damping);
    this.cameraLookTarget.lerpVectors(this.introFromLook, look, progress);
    this.camera.lookAt(this.cameraLookTarget);
  }

  protected getFollowPosition(): THREE.Vector3 {
    const horizontal = Math.cos(this.cameraPitch) * this.cameraDistance;
    const vertical = Math.sin(this.cameraPitch) * this.cameraDistance;
    _vecA.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * horizontal,
      this.playerPos.y + vertical + 1.1,
      this.playerPos.z + Math.cos(this.cameraYaw) * horizontal,
    );
    const floor = this.world.heightAt(_vecA.x, _vecA.z) + 0.8;
    if (_vecA.y < floor) _vecA.y = floor;
    return _vecA;
  }

  protected updateFollowCamera(dt: number, slow: boolean): void {
    const pullTarget =
      this.flight.active && this.mode === 'playing'
        ? 1.2 + Math.min(1.8, this.flightSpeed * 0.045)
        : 0;
    this.flightCameraPull = THREE.MathUtils.damp(this.flightCameraPull, pullTarget, 3.4, dt);
    this.cameraDistance = THREE.MathUtils.damp(
      this.cameraDistance,
      this.cameraDistanceTarget + this.flightCameraPull,
      this.flight.active ? 4.2 : 8,
      dt,
    );
    const damping = 1 - Math.exp(-(slow ? 2.1 : 6.2) * dt);
    const lookDamping = 1 - Math.exp(-(slow ? 2.8 : 8.5) * dt);
    const desired = this.getFollowPosition();
    this.camera.position.lerp(desired, damping);

    if (this.flight.active && this.flightSpeed > 0.6) {
      const inv = 1 / Math.max(0.001, Math.hypot(this.flight.velocity.x, this.flight.velocity.z));
      const lead = Math.min(2.1, 0.55 + this.flightSpeed * 0.04);
      this.cameraLeadTarget.set(
        this.flight.velocity.x * inv * lead,
        Math.min(0.25, this.flight.velocity.y * 0.02),
        this.flight.velocity.z * inv * lead,
      );
    } else if (this.mode === 'playing' && this.playerSpeed > 0.35) {
      const lead = Math.min(1, this.playerSpeed / 6.35) * 0.55;
      this.cameraLeadTarget.set(Math.sin(this.playerFacing) * lead, 0, Math.cos(this.playerFacing) * lead);
    } else {
      this.cameraLeadTarget.set(0, 0, 0);
    }
    this.cameraLead.lerp(this.cameraLeadTarget, 1 - Math.exp(-2.8 * dt));

    _vecB
      .copy(this.playerPos)
      .add(_vecA.set(0, 1.55, 0))
      .add(this.cameraLead);
    this.cameraLookTarget.lerp(_vecB, lookDamping);

    if (this.mode === 'playing' && this.pilgrim && !this.pilgrim.dead) {
      this.cameraLookTarget.x += Math.sin(this.elapsed * 1.6) * 0.035;
    }

    // Trauma² shake with smooth multi-frequency noise (no per-frame jitter).
    this.trauma = Math.max(0, this.trauma - 1.6 * dt);
    const trauma = this.trauma * this.trauma;
    if (trauma > 0.0001) {
      const t = this.elapsed;
      const sx = (Math.sin(t * 37.1) + Math.sin(t * 61.7 + 1.3)) * 0.5;
      const sy = (Math.sin(t * 43.7 + 0.7) + Math.sin(t * 71.3 + 2.1)) * 0.5;
      const sz = (Math.sin(t * 53.3 + 1.9) + Math.sin(t * 67.9 + 0.4)) * 0.5;
      this.camera.position.x += sx * trauma * 0.32;
      this.camera.position.y += sy * trauma * 0.22;
      this.camera.position.z += sz * trauma * 0.32;
    }
    // Directional kick spring (critically damped).
    const kickAccelX = -this.kickOffset.x * 52 - this.kickVelocity.x * 11;
    const kickAccelY = -this.kickOffset.y * 52 - this.kickVelocity.y * 11;
    const kickAccelZ = -this.kickOffset.z * 52 - this.kickVelocity.z * 11;
    this.kickVelocity.x += kickAccelX * dt;
    this.kickVelocity.y += kickAccelY * dt;
    this.kickVelocity.z += kickAccelZ * dt;
    this.kickOffset.addScaledVector(this.kickVelocity, dt);
    this.camera.position.add(this.kickOffset);
    this.camera.lookAt(this.cameraLookTarget);
    if (trauma > 0.0001) {
      const t = this.elapsed;
      this.camera.rotateX(Math.sin(t * 31.7 + 0.9) * trauma * 0.01);
      this.camera.rotateY(Math.sin(t * 41.3 + 2.2) * trauma * 0.012);
      this.camera.rotateZ(Math.sin(t * 47.9 + 1.4) * trauma * 0.016);
    }

    const speedFov = Math.min(2.2, Math.max(0, this.playerSpeed - 2.5) * 0.36);
    const flightFov = this.flight.active ? Math.min(9.2, this.flightSpeed * 0.24) : 0;
    const targetFov = 55 + speedFov + flightFov + this.fovKick;
    this.fovKick = THREE.MathUtils.damp(this.fovKick, 0, 4.6, dt);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.2, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.002) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.rollKick = THREE.MathUtils.damp(this.rollKick, 0, 5.8, dt);
    this.flightCameraRoll = THREE.MathUtils.damp(
      this.flightCameraRoll,
      this.flight.active ? -this.flightBank * 0.16 : 0,
      3.8,
      dt,
    );
    const roll = this.rollKick + this.flightCameraRoll;
    if (Math.abs(roll) > 0.0004) this.camera.rotateZ(roll);
  }

  protected combatKick(strength: number): void {
    this.fovPunch(strength);
    this.addTrauma(strength * 0.055);
    this.rollKick += Math.sin(this.elapsed * 17 + strength) * strength * 0.0012;
  }

  /** Accumulate camera trauma (0..1); shake is trauma² (#6). */
  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** Directional camera punch away from the hit direction. */
  cameraKick(dir: THREE.Vector3, amount: number): void {
    if (amount <= 0) return;
    this.kickVelocity.x += -dir.x * amount * 0.085;
    this.kickVelocity.y += amount * 0.02;
    this.kickVelocity.z += -dir.z * amount * 0.085;
  }

  fovPunch(amount: number): void {
    this.fovKick = Math.min(10, this.fovKick + amount);
  }

  protected updateVictoryCamera(dt: number): void {
    const orbit = this.elapsed * 0.045;
    const desired = _vecA.set(
      this.playerPos.x + Math.sin(orbit) * 10.5,
      this.playerPos.y + 4.8,
      this.playerPos.z + Math.cos(orbit) * 10.5,
    );
    const damping = 1 - Math.exp(-1.2 * dt);
    this.camera.position.lerp(desired, damping);
    _vecB.copy(this.playerPos).add(_vecA.set(0, 2.0, 0));
    this.cameraLookTarget.lerp(_vecB, damping);
    this.camera.lookAt(this.cameraLookTarget);
  }

  protected shake(amount: number, duration: number): void {
    void duration;
    this.addTrauma(amount * 1.15);
    this.fovPunch(amount * 1.5);
  }
}
